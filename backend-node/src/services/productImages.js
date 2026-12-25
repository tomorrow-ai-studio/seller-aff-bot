const fs = require('fs');
const path = require('path');
const { createHash } = require('crypto');
const sharp = require('sharp');

const MAX_BYTES = 20 * 1024 * 1024;
// Địa chỉ ảnh lấy từ trang web nên chỉ tải từ kho ảnh của TikTok
const IMAGE_HOSTS = ['ibyteimg.com', 'tiktokcdn.com', 'tiktokcdn-us.com', 'tiktokcdn-eu.com', 'ttcdn-row.com', 'ttcdn-us.com', 'ttcdn-eu.com', 'byteimg.com'];
const KEEP = { jpeg: 'jpg', png: 'png', webp: 'webp' };

function allowed(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && IMAGE_HOSTS.some((h) => u.hostname === h || u.hostname.endsWith('.' + h));
  } catch (_) {
    return false;
  }
}

async function fetchImage(url) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  if (Number(res.headers.get('content-length')) > MAX_BYTES) throw new Error('Ảnh quá lớn');
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_BYTES) throw new Error('Ảnh quá lớn');
  return buffer;
}

/** Lưu ảnh theo mã băm nội dung: cùng một ảnh thì cùng một tệp */
async function saveImage(buffer, dir) {
  const meta = await sharp(buffer).metadata();
  const ext = KEEP[meta.format];
  const name = createHash('sha256').update(buffer).digest('hex').slice(0, 20) + '.' + (ext || 'jpg');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, ext ? buffer : await sharp(buffer).rotate().jpeg({ quality: 95 }).toBuffer());
  return { name, width: meta.width, height: meta.height };
}

/** Ảnh nào hỏng thì bỏ qua và đếm lại; giữ thứ tự gốc */
async function downloadImages(images, dir, { fetchOne = fetchImage, log } = {}) {
  const results = new Array(images.length).fill(null);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < images.length) {
      const i = next++;
      for (const url of images[i].urls.filter(allowed)) {
        try {
          results[i] = { ...(await saveImage(await fetchOne(url), dir)), source: images[i].source };
          break;
        } catch (e) {
          log?.warn('Không tải được ảnh sản phẩm', { error: e.message });
        }
      }
    }
  }));
  const seen = new Set();
  const saved = results.filter((x) => x && !seen.has(x.name) && seen.add(x.name));
  return { saved, failed: results.filter((x) => !x).length };
}

const CELL = 640;
/** Ghép 6 ảnh một tờ, mỗi ô có số thứ tự, để AI xem nhiều ảnh trong một lượt */
async function contactSheets(files) {
  const sheets = [];
  for (let from = 0; from < files.length; from += 6) {
    const part = files.slice(from, from + 6);
    const layers = [];
    for (let i = 0; i < part.length; i++) {
      const left = (i % 3) * CELL;
      const top = Math.floor(i / 3) * CELL;
      const image = await sharp(part[i]).rotate().resize(CELL - 8, CELL - 8, { fit: 'contain', background: '#fff' }).toBuffer();
      const label = `<svg width="84" height="56"><rect width="84" height="56" fill="#000"/><text x="42" y="42" font-size="40" font-family="Arial" font-weight="bold" fill="#fff" text-anchor="middle">${from + i + 1}</text></svg>`;
      layers.push({ input: image, left: left + 4, top: top + 4 }, { input: Buffer.from(label), left, top });
    }
    const buffer = await sharp({ create: { width: CELL * 3, height: CELL * Math.ceil(part.length / 3), channels: 3, background: '#888' } })
      .composite(layers).jpeg({ quality: 88 }).toBuffer();
    sheets.push({ from: from + 1, to: from + part.length, buffer });
  }
  return sheets;
}

/** Cắt một khung [trái, trên, phải, dưới] theo điểm ảnh, nới mép một chút; khung sai hoặc quá nhỏ thì trả null */
async function cropImage(buffer, box) {
  const { width, height } = await sharp(buffer).metadata();
  if (!Array.isArray(box) || box.length !== 4 || !box.every(Number.isFinite)) return null;
  const pad = 0.03 * Math.max(box[2] - box[0], box[3] - box[1]);
  const left = Math.max(0, Math.floor(box[0] - pad));
  const top = Math.max(0, Math.floor(box[1] - pad));
  const w = Math.min(width, Math.ceil(box[2] + pad)) - left;
  const h = Math.min(height, Math.ceil(box[3] + pad)) - top;
  if (w < width / 8 || h < height / 8) return null;
  return sharp(buffer).extract({ left, top, width: w, height: h }).resize(1024, 1024, { fit: 'inside' }).jpeg({ quality: 92 }).toBuffer();
}

module.exports = { downloadImages, saveImage, contactSheets, cropImage };
