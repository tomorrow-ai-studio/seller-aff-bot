/** Quy định của TikTok Shop về video do AI tạo: vai nhân vật bị cấm và video gần như giống nhau */
// Không dùng \b vì \b không hiểu chữ tiếng Việt có dấu
const word = (list) => new RegExp(`(?<!\\p{L})(${list.join('|')})(?!\\p{L})`, 'giu');
// Các đoạn loại trừ là chữ ghép nhầm: "thi công an toàn", "cận cảnh sát mặt vải", "cơ quan chức năng", "nhà sư tử"
const ROLES = [
  ['y tế', ['bác s[iĩỹ]', 'dược s[iĩỹ]', 'nha s[iĩỹ]', 'y s[iĩỹ]', 'y tá', 'điều dưỡng viên', 'nữ điều dưỡng', 'hộ sinh', 'lương y', 'thầy thuốc', 'chuyên gia (?:y tế|s[ứu]c kh(?:ỏe|oẻ)|dinh dưỡng|da liễu)', 'áo (?:blouse|bờ lu|blu)', 'doctor', 'nurse', 'pharmacist']],
  ['công an, quân đội', ['công an(?! toàn)', '(?<!(?:cận|toàn|trung|quay) )cảnh sát', 'bộ đội', 'quân nhân', 'sĩ quan', 'chiến sĩ', 'quân phục', 'police(?:man)?', 'soldier']],
  ['quan chức, chính trị gia', ['chính trị gia', 'quan chức(?! năng)', 'tổng thống', 'thủ tướng', 'chủ tịch nước', 'bộ trưởng', 'đại biểu quốc hội']],
  ['tôn giáo', ['nhà sư(?! tử)', '(?<!gia )sư (?:thầy|cô)', 'ni cô', 'h(?:òa|oà) thượng', 'linh mục', 'mục sư(?! tử)', 'giám mục', 'tu sĩ', 'nữ tu', 'thầy tu', 'áo cà sa']],
  ['người nổi tiếng', ['người nổi tiếng', 'ca sĩ', 'diễn viên', 'hoa hậu', 'cầu thủ', 'celebrity']],
].map(([group, words]) => [group, word(words)]);
// "không có bác sĩ" và "đồ chơi bác sĩ" không phải nhân vật
const NOT_A_PERSON = /(?<!\p{L})(?:(?:không|đừng|chẳng|tránh)(?: (?:phải|có|là|mặc|giống|thêm|dùng|vẽ|xuất hiện))*(?: (?:một|người|ai))?|(?:đồ chơi|mô hình|búp bê|hình|h(?:ọa|oạ) tiết|truyện|tranh|sách)(?: (?:chú|cô|nhân vật))?)\s*$/iu;
const SELF = /(?<!\p{L})(?:tôi|mình|em|tớ|anh|chị|cô|chú) (?:đang |vốn |cũng )?(?:là|làm)(?: một)?\s*$/iu;

// "không có bác sĩ, y tá hay công an": chữ "không" áp cho cả dãy
const NEGATED = /(?<!\p{L})(?:không|đừng|chẳng|tránh)(?!\p{L})[^.;!?]*$/iu;
const LISTED = /^\s*(?:,|\/|và|hoặc|hay|,\s*(?:và|hoặc|hay))\s*(?:(?:có|là|một|người)\s+)*$/iu;

function findRole(text, accept) {
  const s = String(text || '').normalize('NFC').replace(/\s+/g, ' ');
  const found = ROLES.flatMap(([group, re]) => [...s.matchAll(re)].map((m) => ({ word: m[0], group, at: m.index }))).sort((a, b) => a.at - b.at);
  let end = -1; // chỗ kết thúc của vai vừa được bỏ qua nhờ chữ "không"
  for (const x of found) {
    const before = s.slice(Math.max(0, x.at - 40), x.at);
    const listed = end >= 0 && LISTED.test(s.slice(end, x.at));
    if (!listed && accept(before)) return { word: x.word.toLowerCase(), group: x.group };
    end = listed || NEGATED.test(before) ? x.at + x.word.length : -1;
  }
  return null;
}

/** Vai bị cấm trong mô tả hình hoặc ngoại hình; null nếu không có */
const bannedRole = (text) => findRole(text, (before) => !NOT_A_PERSON.test(before));
/** Lời tự xưng là người thuộc vai bị cấm, ví dụ "mình là dược sĩ" */
const claimedRole = (voice) => findRole(voice, (before) => SELF.test(before));
const roleMessage = (role) => `TikTok cấm nhân vật AI thuộc nhóm ${role.group} ("${role.word}"). Hãy đổi thành người dùng bình thường`;

const wordsOf = (text) => String(text || '').normalize('NFC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
/** Các cụm ba từ liền nhau của một văn bản */
function grams(text) {
  const w = wordsOf(text);
  return new Set(w.slice(2).map((_, i) => w.slice(i, i + 3).join(' ')));
}
/** Phần cụm từ trùng nhau, từ 0 đến 1 */
function overlap(a, b) {
  if (!a.size || !b.size) return 0;
  let same = 0;
  for (const x of a) if (b.has(x)) same++;
  return (2 * same) / (a.size + b.size);
}

const SIMILAR = 0.5;
/** Bài đã có gần giống bài mới nhất, theo lời đọc hoặc mô tả hình; null nếu đủ khác */
function tooSimilar(script, others) {
  const all = (x, key) => grams((x.shots || []).map((s) => s[key]).join(' '));
  const [voice, visual] = [all(script, 'voice'), all(script, 'visual')];
  const best = others.map((x) => ({ title: x.title || '', score: Math.max(overlap(voice, all(x, 'voice')), overlap(visual, all(x, 'visual'))) }))
    .sort((a, b) => b.score - a.score)[0];
  return best?.score >= SIMILAR ? { ...best, percent: Math.round(best.score * 100) } : null;
}

/** Quy định TikTok Shop cho video AI, đưa vào lúc viết để kịch bản đúng từ đầu; lượt soát dùng lại đúng danh sách này */
const SCRIPT_RULES = `- Hàng trong hình phải đúng như ảnh thật: màu, hoạ tiết, hình dáng, chất liệu, cỡ; không bày nhiều hơn số lượng bán. Không thêm phụ kiện, chi tiết, quà không có trong thông tin.
- Không có cảnh trước và sau khi dùng, không diễn hiệu quả phóng đại hay kết quả tức thì.
- Không nói hay diễn công dụng chữa bệnh, trị bệnh, giảm cân, làm đẹp da.
- Người trong hình là người bình thường. Không có nhân vật y tế, công an, quân nhân, quan chức, chính trị gia, người tu hành, người nổi tiếng; lời đọc cũng không tự xưng là những người đó.
- Không dựng chuyện buồn, bệnh tật, tai nạn, thiên tai để bán hàng.
- Phải có cảnh cho thấy món hàng đang được dùng hoặc cầm trên tay, không chỉ có hình đứng yên.`;

/** Người bán hay viết sai ("mặc tất"), nên cả lúc rút thông tin, viết lời và soát đều nhắc cùng một câu */
const WORD_RULE = 'Dùng đúng động từ và lượng từ người Việt hay nói với món hàng: đi tất, đi giày, đi dép; mặc áo, mặc quần, mặc váy; đội mũ; đeo kính, đeo khẩu trang, đeo găng tay, đeo đồng hồ; quàng khăn; thắt dây lưng; rút một tờ giấy, đắp chăn, gối đầu. Món khác cũng theo cách nói quen miệng. Câu lược mất tên món vẫn phải đúng: nói về tất thì là "bé tự đi được tất", không phải "bé tự mặc được".';

module.exports = { SCRIPT_RULES, WORD_RULE, SIMILAR, tooSimilar, bannedRole, claimedRole, roleMessage, grams, overlap };
