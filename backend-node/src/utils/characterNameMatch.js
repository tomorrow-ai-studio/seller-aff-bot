/**
 * Tìm tên nhân vật trong văn bản, khớp trọn từ. Trả vị trí đầu tiên (tính trên văn bản đã chuẩn hoá NFC), không có thì -1.
 * Tên một chữ ("Bé", "Lan") phải đúng chữ hoa/thường để không nhầm với từ thường ("nhỏ bé");
 * tên nhiều chữ ("Chị Cốc") không phân biệt hoa/thường.
 */
function indexOfCharacterName(text, name) {
  const n = String(name || '').normalize('NFC').trim();
  if (!n) return -1;
  const pattern = n.split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const flags = /\s/.test(n) ? 'iu' : 'u';
  // Chỉ chữ Latinh và số mới tách từ bằng dấu cách
  const wordChar = '[\\p{Script=Latin}\\p{M}\\p{N}]';
  return String(text || '').normalize('NFC')
    .search(new RegExp(`(?<!${wordChar})${pattern}(?!${wordChar})`, flags));
}

function mentionsCharacterName(text, name) {
  return indexOfCharacterName(text, name) >= 0;
}

module.exports = { indexOfCharacterName, mentionsCharacterName };
