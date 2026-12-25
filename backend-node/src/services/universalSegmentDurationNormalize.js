/**
 * Chuẩn hoá thời lượng của các dòng "Phân cảnh k: X giây:" trong đoạn mô tả toàn năng:
 * chỉ một dòng thì khớp với tổng thời lượng; nhiều dòng thì co giãn theo tỉ lệ để tổng số giây bằng totalSec.
 * @param {string} text
 * @param {string} durationLabel tổng thời lượng để hiển thị (khớp totalSec, vd "15" hoặc "5.5")
 * @param {number} totalSec tổng số giây của phân cảnh trong DB / đoạn gửi API
 */
function normalizeUniversalSegmentShotDurations(text, durationLabel, totalSec) {
  if (!text || typeof text !== 'string' || !durationLabel) return text;
  const total = Number(totalSec);
  if (!Number.isFinite(total) || total <= 0) return text;

  const lines = text.split(/\r?\n/);
  /** @type {{ i: number, k: number, sec: number, rest: string }[]} */
  const hits = [];
  const headRe = /^\s*(Phân[ \t]+cảnh|Cảnh)\s*(\d+)\s*[:\uff1a]\s*([\d.]+)\s*giây\s*[:\uff1a]\s*/iu;
  const formatHead = (line, k, lab) => {
    const m = line.match(headRe);
    const head = `Phân cảnh ${k}: ${lab} giây: `;
    return head + line.slice(m ? m[0].length : 0);
  };
  for (let i = 0; i < lines.length; i++) {
    // Chuẩn hoá NFC để "Phân cảnh" dạng tổ hợp dấu cũng khớp
    lines[i] = lines[i].normalize('NFC');
    const m = lines[i].match(headRe);
    if (!m) continue;
    const k = Number(m[2]);
    const sec = Number(m[3]);
    const rest = lines[i].slice(m[0].length);
    if (Number.isFinite(k) && k >= 1) hits.push({ i, k, sec: Number.isFinite(sec) && sec > 0 ? sec : 1, rest });
  }
  if (hits.length === 0) return text;

  hits.sort((a, b) => a.k - b.k || a.i - b.i);
  const uniq = [];
  const seenK = new Set();
  for (const h of hits) {
    if (seenK.has(h.k)) continue;
    seenK.add(h.k);
    uniq.push(h);
  }
  if (uniq.length === 0) return text;

  const fmt = (x) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 10) / 10));

  if (uniq.length === 1 && uniq[0].k === 1) {
    const { i } = uniq[0];
    lines[i] = formatHead(lines[i], 1, durationLabel);
    return lines.join('\n');
  }

  const weights = uniq.map((h) => Math.max(0.05, h.sec));
  const wsum = weights.reduce((a, b) => a + b, 0);
  let allocated = 0;
  const newSecs = uniq.map((_, idx) => {
    if (idx === uniq.length - 1) {
      const last = Math.round((total - allocated) * 10) / 10;
      return Math.max(0.1, last);
    }
    const raw = (total * weights[idx]) / wsum;
    const v = Math.max(0.1, Math.round(raw * 10) / 10);
    allocated += v;
    return v;
  });
  const sumMid = newSecs.slice(0, -1).reduce((a, b) => a + b, 0);
  newSecs[newSecs.length - 1] = Math.max(0.1, Math.round((total - sumMid) * 10) / 10);
  const sumAll = newSecs.reduce((a, b) => a + b, 0);
  if (sumAll > total + 0.05 || newSecs[newSecs.length - 1] < 0.09) {
    const each = Math.max(0.1, Math.round((total / uniq.length) * 10) / 10);
    for (let i = 0; i < uniq.length - 1; i++) newSecs[i] = each;
    newSecs[uniq.length - 1] = Math.max(0.1, Math.round((total - each * (uniq.length - 1)) * 10) / 10);
  }

  for (let j = 0; j < uniq.length; j++) {
    const { i, k } = uniq[j];
    const lab = fmt(newSecs[j]);
    lines[i] = formatHead(lines[i], k, lab);
  }
  return lines.join('\n');
}

module.exports = { normalizeUniversalSegmentShotDurations };
