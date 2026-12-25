/**
 * Định dạng thống nhất của universal_segment_text ở chế độ toàn năng: nhiều đoạn phân cảnh con (khớp với API generate/polish)
 */

const DEFAULT_LINE3 =
  'Môi trường, ánh sáng và bài trí lấy @ảnh1 làm tham chiếu định tính. Nếu @ảnh1 là ảnh dạng lưới hoặc ghép nhiều hình, cấm video thành phẩm sao chép lối chia ô hay bố cục đặt cạnh nhau, chỉ rút ra ngữ nghĩa thống nhất về không gian và ánh sáng; bắt buộc là khung hình một cảnh quay trọn vẹn, liên tục.';

const STYLE_LABEL = 'Phong cách và thể loại hình ảnh:';
const STYLE_LINE_RE = /^\s*Phong cách và thể loại hình ảnh:([\s\S]*?)(?=\s*\n|\s*Tạo một video gồm|\s*$)/i;
/** Thẻ chất liệu hình AI hay tự thêm: phong cách phim đã nêu đủ nên bỏ, kể cả với phim tả thực. */
const GENERIC_STYLE_TAG_RE =
  /người thật|người đóng|photo-?realis|live[- ]action|^(phong cách )?(siêu |chân )?(tả )?thực$|^(phong cách )?điện ảnh$|^chất lượng (HD|cao|4K|8K)$/i;

const splitTags = (s) => String(s || '').split(',').map((t) => t.trim()).filter(Boolean);
const tagKey = (t) => t.normalize('NFC').toLowerCase().replace(/^phong cách /, '').replace(/[.\s]+$/, '');

/**
 * Ép dòng 1 theo phong cách phim: phong cách phim đứng đầu, giữ lại thể loại/tông màu riêng của cảnh.
 * Nhận cả văn bản nhiều dòng lẫn đã gộp một dòng; không phải khối nhiều phân cảnh con thì trả nguyên.
 * @param {string} [oldStyle] phong cách cũ cần gỡ khi phim đổi phong cách
 */
function applyFilmStyleLine(text, filmStyle, oldStyle = '') {
  const style = trim(filmStyle);
  if (!text || !style) return text;
  const src = String(text);
  const m = STYLE_LINE_RE.exec(src);
  if (!m) return /^\s*Tạo một video gồm/i.test(src) ? `${STYLE_LABEL} ${style}\n${src.trimStart()}` : src;
  const drop = new Set([...splitTags(style), ...splitTags(oldStyle)].map(tagKey));
  const own = splitTags(m[1]).filter((t) => !drop.has(tagKey(t)) && !GENERIC_STYLE_TAG_RE.test(t.replace(/[.\s]+$/, '')));
  return `${STYLE_LABEL} ${[style, ...own].join(', ')}${src.slice(m[0].length)}`;
}

function trim(s) {
  return s != null && String(s).trim() ? String(s).trim() : '';
}

/** Giữ nhiều dòng, chỉ chuẩn hoá ký tự xuống dòng */
function normalizeUniversalSegmentTextNewlines(text) {
  if (!text) return '';
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim();
}

/** Chọn số phân cảnh con M theo tổng số giây (khoảng 5 giây một nhịp, 1–8) */
function chooseBeatCount(durationSec) {
  const dur = Math.max(1, Math.min(120, Math.round(Number(durationSec) || 5)));
  return Math.min(8, Math.max(1, Math.round(dur / 5)));
}

/** Chia tổng số giây thành M số nguyên dương có tổng bằng dur */
function splitDurationSeconds(dur, m) {
  const base = Math.floor(dur / m);
  const rem = dur - base * m;
  return Array.from({ length: m }, (_, i) => base + (i < rem ? 1 : 0));
}

/**
 * Bản dự phòng nhiều dòng khi tạo phân cảnh hàng loạt mà model không trả về universal_segment_text
 */
function buildFallbackUniversalMultiBeatText(sb, d, styleHint) {
  const dur = Math.max(1, Number(d.durationSec) || 5);
  const M = chooseBeatCount(dur);
  const secs = splitDurationSeconds(dur, M);
  const loc = [sb?.location, sb?.time].filter(Boolean).join(', ').trim() || 'không gian kể chuyện';
  const act = trim(d.action) || 'nhân vật thực hiện hành động trọng tâm của cảnh quay trong bối cảnh';
  const res = trim(d.result);
  const dia = trim(d.dialogue);
  const narr = trim(d.narration);
  const atm = trim(sb?.atmosphere);
  const styleTail = trim(styleHint) || 'kể chuyện đậm chất điện ảnh';
  const styleLine = `${STYLE_LABEL} ${styleTail}`;

  const lines = [styleLine, `Tạo một video gồm ${M} phân cảnh sau.`, DEFAULT_LINE3];

  for (let k = 0; k < M; k++) {
    const tk = secs[k];
    const isFirst = k === 0;
    const isLast = k === M - 1;
    let body = '';
    if (isFirst) {
      body = `Máy quay bắt đầu từ khung thiết lập ${loc} theo @ảnh1, đẩy chậm và đều về điểm nhấn của cảnh; @ảnh2 đang ${act.slice(0, 80)}, ${atm ? `${atm}, ` : ''}ánh sáng trải theo chiều sâu không gian.`;
    } else if (isLast) {
      body = `Máy quay từ từ kéo ra hoặc đẩy vào để kết cảnh; @ảnh2 ${res || 'hoàn tất giai đoạn hành động của cảnh quay'}, điểm rơi cảm xúc rõ ràng.`;
    } else {
      body = `Máy quay tiếp tục tiến, bám theo nhịp hành động của @ảnh2, ${act.slice(0, 100)}, chuyển máy nối giữa máy cố định và đẩy ray chậm.`;
    }
    if (dia && (isLast || (M <= 2 && k === M - 1))) {
      body += ` @ảnh2 nói: "${dia.replace(/"/g, '')}"`;
    } else if (!dia && k === M - 1) {
      body += ' Không có thoại.';
    } else if (!dia && k < M - 1) {
      body += ' Không có thoại.';
    }
    if (narr && isLast) {
      body += ` Lời dẫn (khung hình không tiếng): "${narr.replace(/"/g, '')}"`;
    }
    lines.push(`Phân cảnh ${k + 1}: ${tk} giây: ${body}`);
  }
  return lines.join('\n');
}

module.exports = {
  STYLE_LABEL,
  applyFilmStyleLine,
  DEFAULT_LINE3,
  normalizeUniversalSegmentTextNewlines,
  chooseBeatCount,
  splitDurationSeconds,
  buildFallbackUniversalMultiBeatText,
};
