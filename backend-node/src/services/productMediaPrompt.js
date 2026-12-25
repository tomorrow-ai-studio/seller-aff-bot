/** Lời nhắc và ảnh mẫu cho ảnh, video bán hàng */
// Có cụm NO TEXT AT ALL thì imageClient không chèn quy tắc "mọi chữ phải là tiếng Việt", quy tắc đó làm hỏng chữ trên bao bì thật
const NO_TEXT = 'NO TEXT AT ALL: không thêm chữ, nhãn giá, logo hay phụ đề; chỉ giữ chữ in sẵn trên bao bì thật của sản phẩm.';
/** Bảng nhân vật khổ ngang 3:2, tỉ lệ mà mọi mô hình ảnh đang hỗ trợ đều nhận hoặc có mức gần nhất */
const PRESENTER_SIZE = '1536x1024';

const noteLine = (note) => (note ? `Yêu cầu thêm: ${note}` : '');
const join = (...lines) => lines.filter(Boolean).join('\n');

/** Tên gọn để AI vẽ đúng món: bỏ khuyến mãi trong ngoặc, số lượng của bộ, quà tặng, số đo, giấy chứng nhận và lời khen */
function productName(title) {
  const plain = title.replace(/\[[^\]]*\]|【[^】]*】/g, ' ').replace(/\s+/g, ' ').trim();
  const [first = '', ...rest] = plain.split(/\s*,\s*/);
  const name = first.replace(/^(?:combo|set|sét|bộ)\s+\d+\s+\S+\s*/iu, '').replace(/\s(?:với|chất|mang lại|giúp)\s.*$/iu, '');
  const extra = rest.filter((x) => x && !/^(?:làm từ|không)\s|\d|tặng|quà|đạt|tiêu chuẩn|quy chuẩn|chính hãng/iu.test(x));
  return [name, ...extra].filter(Boolean).join(', ') || title;
}

/**
 * Chỉ ảnh có cảnh dùng tới, theo thứ tự cảnh; ảnh nhiều chữ thì gửi bản đã cắt riêng món hàng.
 * path là tệp gửi đi, image là ảnh gốc mà cảnh chọn.
 */
function productRefs(images, picked) {
  const used = images.filter((x) => x.use);
  const chosen = [...new Set(picked)].map((path) => used.find((x) => x.path === path)).filter(Boolean);
  const spare = used.find((x) => x.main) || used.find((x) => x.kind === 'sach') || used[0];
  const list = chosen.length || !spare ? chosen : [spare];
  return list.map((x) => {
    const cut = x.kind === 'nhieu_chu' && x.cut;
    return { path: cut || x.path, image: x.path, look: (cut && x.cut_look) || x.look || '' };
  });
}

/** Các món thay được cho người dẫn bằng ảnh mẫu: cut là cách tách món khỏi ảnh mẫu, rule là cách dùng món đó */
const SAMPLE_KINDS = {
  trang_phuc: { name: 'trang phục', cut: 'bộ trang phục mặc trên ma-nơ-canh vô hình (chỉ thấy quần áo, không thấy da, đầu, tay, chân), đúng kiểu dáng, màu, chất liệu và hoạ tiết', rule: 'mặc cho người dẫn đúng trang phục này, bỏ hết quần áo cũ' },
  kieu_toc: { name: 'kiểu tóc', cut: 'bộ tóc giả đúng kiểu, độ dài và màu tóc trong ảnh, đội trên đầu ma-nơ-canh trắng trơn không có mắt mũi miệng', rule: 'làm đúng kiểu, độ dài và màu tóc này, bỏ kiểu tóc cũ' },
  giay: { name: 'giày', cut: 'đôi giày đặt riêng, đúng kiểu dáng, màu và chất liệu', rule: 'cho người dẫn đi đúng đôi này, bỏ giày cũ' },
  phu_kien: { name: 'phụ kiện', cut: 'phụ kiện (như túi, mũ, kính, trang sức) đặt riêng, đúng kiểu dáng, màu và chất liệu', rule: 'cho người dẫn đeo đúng phụ kiện này ở vị trí tự nhiên' },
};
const kindNames = (kinds) => kinds.map((k) => SAMPLE_KINDS[k].name).join(' và ');

/** Gộp theo ảnh: một ảnh có thể vừa là mẫu trang phục vừa là mẫu tóc. clean: ảnh đã tách món, chưa có thì bỏ trống */
function sampleRefs(samples) {
  const byPath = new Map();
  for (const { kind, path, clean } of samples) {
    if (!byPath.has(path)) byPath.set(path, { path, clean: clean || '', kinds: [] });
    byPath.get(path).kinds.push(kind);
  }
  return [...byPath.values()];
}

/**
 * Tách món khỏi ảnh mẫu trước khi thay cho người dẫn. Còn người trong ảnh mẫu thì mô hình
 * lấy luôn gương mặt và vóc dáng người đó, dặn trong lời nhắc hay che mặt đều không chặn được.
 */
const cutPrompt = (kinds) => join(
  `Từ ảnh gửi kèm, tạo ảnh chụp sản phẩm trên nền trắng trơn, không có người: ${kinds.map((k) => SAMPLE_KINDS[k].cut).join('; bên cạnh là ')}.`,
  `Chỉ có ${kindNames(kinds)}, không kèm món nào khác trong ảnh.`,
  NO_TEXT,
);

/** Người dẫn lấy từ ảnh đang dùng (Ảnh 1), không từ mô tả: mô tả còn tả quần áo và tóc cũ */
const swapLines = (samples) => [
  'Ảnh 1 là người dẫn. Kết quả vẫn là chính người này: giữ nguyên khuôn mặt, làn da, tuổi và vóc dáng của Ảnh 1.',
  ...sampleRefs(samples).map(({ kinds }, i) => `Ảnh ${i + 2} là mẫu ${kindNames(kinds)}: ${kinds.map((k) => SAMPLE_KINDS[k].rule).join('; ')}.`),
  'Những gì không có mẫu, kể cả quần áo, tóc, giày và trang sức, giữ như Ảnh 1. Mọi hình trong bảng đều đã thay đủ các món trên.',
];

/** Một ảnh gồm 3 góc toàn thân và 4 chân dung của cùng một người, để video giữ đúng người ở mọi góc quay */
const presenterPrompt = (appearance, note, samples = []) => join(
  'Bảng tham chiếu nhân vật, ảnh chụp studio chân thật như người thật, khổ ngang 3:2, nền xám trơn đồng nhất, ánh sáng mềm và đều. Mọi hình là CÙNG MỘT người: cùng gương mặt, kiểu tóc, quần áo, giày và trang sức.',
  ...(samples.length ? swapLines(samples) : [`Nhân vật: ${String(appearance).trim().replace(/[.\s]+$/, '')}.`]),
  'Bên trái, chiếm hơn nửa chiều ngang: ba hình toàn thân từ đầu đến giày, cao bằng nhau, đứng thẳng, hai tay buông tự nhiên và không cầm gì, ngăn nhau bằng vạch trắng mảnh. Lần lượt: nhìn chính diện, quay nghiêng, nhìn từ phía sau.',
  'Bên phải: bốn ô chân dung từ vai trở lên, bo góc, viền trắng mảnh, xếp 2 hàng 2 cột. Hàng trên: chính diện, nghiêng hoàn toàn. Hàng dưới: phía sau đầu, góc 3/4. Nét mặt cười nhẹ.',
  'Dưới mỗi hình có một nhãn nhỏ, cả bảy nhãn cùng một kiểu: chữ trắng trên nền xám đậm bo tròn, viết đúng dấu tiếng Việt. Ba hình toàn thân: "Chính diện", "Bên phải", "Phía sau". Bốn chân dung: "Chân dung chính diện", "Chân dung nghiêng", "Chân dung phía sau", "Chân dung 3/4". Ngoài các nhãn này không có chữ, logo hay hình mờ nào khác.',
  noteLine(note));

/** Độ dài video gửi đi: giây chẵn, không ngắn hơn kịch bản */
const videoSeconds = (shots) => Math.ceil(shots.reduce((n, x) => n + x.duration, 0));
const secondText = (n) => String(Math.round(n * 10) / 10).replace('.', ',');

/** Cỡ cảnh và góc máy khi mô tả cảnh chưa ghi */
const FRAMES = {
  nguoi_dan: 'Trung cảnh từ thắt lưng trở lên, máy ngang tầm mắt',
  can_canh: 'Cận cảnh sản phẩm, máy ngang tầm món hàng',
  su_dung: 'Cận cảnh thao tác với sản phẩm, máy hơi chếch từ trên xuống',
};
const FRAMED = /cận cảnh|trung cảnh|toàn cảnh|cận tay|góc máy|góc nhìn/iu;
const frameLine = (x) => (FRAMES[x.type] && !FRAMED.test(String(x.visual).normalize('NFC')) ? FRAMES[x.type] + '.' : '');

/** Lời của một cảnh: người dẫn có mặt thì nói khớp môi, cảnh khác thì vẫn giọng đó nhưng không thấy người nói */
function spokenLine(shot, hosted) {
  const line = String(shot.voice || '').trim().replace(/["“”]/g, "'");
  if (!line) return 'Cảnh này không có lời.';
  if (shot.type === 'nguoi_dan') return `Người dẫn nhìn ống kính và nói, khớp môi: "${line}"`;
  return `${hosted ? 'Giọng người dẫn' : 'Giọng đọc'} ngoài hình nói: "${line}"`;
}

/**
 * Cả kịch bản là một video liền, các cảnh chia theo mốc giây. Ảnh nhân vật và ảnh sản phẩm là ảnh tham chiếu.
 * products: kết quả của productRefs. refs theo đúng thứ tự @ảnh1, @ảnh2… trong lời nhắc. Chưa có ảnh nhân vật thì tả bằng chữ.
 */
function videoRequest({ shots, title, scene, presenter, appearance, products, note }) {
  const hosted = shots.some((x) => x.type === 'nguoi_dan');
  const face = hosted ? presenter : '';
  const refs = [...(face ? [face] : []), ...products.map((x) => x.path)];
  const first = face ? 2 : 1; // số của ảnh sản phẩm đầu tiên
  const productLabel = ({ image, look }) => {
    const at = shots.flatMap((x, i) => (x.image === image ? [i + 1] : [])).join(', ');
    return `ảnh thật của sản phẩm${at ? `, dùng cho cảnh ${at}` : ''}${look ? `: ${look.replace(/[.\s]+$/, '')}` : ''}. Giữ đúng màu sắc, hoạ tiết, hình dáng và chữ in.`;
  };
  const labels = refs.map((_, i) => `@ảnh${i + 1} : ` + (face && i === 0
    ? 'người dẫn, giữ đúng gương mặt, tóc và quần áo. Nếu ảnh gồm nhiều góc chụp thì đó đều là một người: mỗi cảnh chỉ có một hình của người này, ở bối cảnh bên dưới.'
    : productLabel(products[i + 1 - first])));
  const setting = [scene?.location, scene?.prompt].filter(Boolean).join('. ').replace(/\.$/, '');
  const seconds = videoSeconds(shots);
  const spoken = shots.some((x) => String(x.voice || '').trim());
  let at = 0;
  const lines = shots.map((x, i) => {
    const from = at;
    at = i === shots.length - 1 ? seconds : at + x.duration;
    const n = x.image ? products.findIndex((p) => p.image === x.image) : -1;
    return [`Cảnh ${i + 1} (giây ${secondText(from)}–${secondText(at)}):`, frameLine(x), `${String(x.visual).trim().replace(/[.\s]+$/, '')}.`,
      x.image ? (n >= 0 ? `Sản phẩm giống @ảnh${n + first} .` : '') : 'Chưa có sản phẩm trong cảnh này.', spoken ? spokenLine(x, hosted) : ''].filter(Boolean).join(' ');
  });
  return {
    refs,
    prompt: join(
      `Một video bán hàng dài ${seconds} giây, quay bằng điện thoại cầm tay, rung nhẹ, khổ dọc 9:16 đầy khung, ánh sáng tự nhiên. Video gồm ${shots.length} cảnh nối tiếp nhau bằng cắt thẳng, đúng thứ tự và mốc giây dưới đây, mỗi lúc một hình duy nhất đầy màn hình.`,
      labels.length ? `Ảnh tham chiếu, chỉ lấy người và món hàng trong ảnh, bối cảnh theo mô tả bên dưới:\n${labels.join('\n')}` : '',
      hosted ? `Người dẫn: ${face ? 'người trong @ảnh1 ' : appearance}. Cùng một người, cùng quần áo ở mọi cảnh; biểu cảm theo từng cảnh, cử động tự nhiên${spoken ? ', chỉ mở miệng khi có lời' : ', miệng khép, không nói'}.` : '',
      setting ? `Bối cảnh chung, cảnh nào ghi nơi khác thì theo cảnh đó: ${setting}.` : '',
      lines.join('\n'),
      'Hành động chính của mỗi cảnh diễn ra ngay khi cảnh bắt đầu, chuyển động chậm rãi, tự nhiên.',
      products.length
        ? `Sản phẩm là "${productName(title)}". Món hàng trông y như ảnh thật ở mọi cảnh: cùng màu, hoạ tiết, hình dáng và chữ in.`
        : 'Không có sản phẩm nào có nhãn trong khung hình.',
      'Khung hình sạch: chữ duy nhất nhìn thấy là chữ in sẵn trên chính sản phẩm.',
      spoken
        ? `Âm thanh: ${hosted ? 'một giọng duy nhất của người dẫn' : 'một giọng nữ trẻ duy nhất'} xuyên suốt video, tiếng Việt chuẩn giọng miền Bắc, phát âm rõ, đủ dấu, tự nhiên như đang trò chuyện. Đọc đúng nguyên văn từng câu trong ngoặc kép, đúng mốc giây của cảnh, không thêm, bớt hay lặp lời, không nói tiếng khác. Có tiếng động nhỏ của cảnh, không nhạc.`
        : 'Không lời thoại, không nhạc.',
      noteLine(note)),
  };
}

// Nhãn trỏ tới ảnh không còn dùng: hiện ra để bạn thấy, và chặn khi lưu
const LOST_REF = '@ảnh đã bỏ';

/** Đổi số trong @ảnhN khi danh sách ảnh đổi thứ tự hoặc bớt ảnh */
const remapRefs = (text, before, after) => text.replace(/@ảnh(\d+)/g, (_, n) => {
  const i = after.indexOf(before[n - 1]);
  return i < 0 ? LOST_REF : `@ảnh${i + 1}`;
});

/** Bản gửi cho dịch vụ video: mô hình nhận ảnh tham chiếu qua nhãn @Image1, đúng chữ hoa */
const sentPrompt = (text) => text.replace(/@ảnh(?=\d)/g, '@Image');

/** Câu báo lỗi nếu mô tả nhắc tới ảnh không được gửi đi; rỗng nếu ổn */
function refProblem(text, count) {
  if (text.includes(LOST_REF)) return 'Mô tả còn nhắc tới ảnh không còn dùng. Hãy xoá chữ "@ảnh đã bỏ" hoặc gõ @ để chọn ảnh khác';
  const bad = [...text.matchAll(/@ảnh(\d+)/g)].find((m) => +m[1] < 1 || +m[1] > count);
  return bad ? `Mô tả nhắc tới ${bad[0]} nhưng video này ${count ? `chỉ có ${count} ảnh` : 'không dùng ảnh nào'}` : '';
}

module.exports = { remapRefs, refProblem, productRefs, presenterPrompt, cutPrompt, sampleRefs, SAMPLE_KINDS, PRESENTER_SIZE, videoRequest, videoSeconds, productName, sentPrompt };
