/** Đọc và đo tệp media cho studio. Mọi lệnh ffmpeg chạy bất đồng bộ để không chặn server. */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { getFfmpegPath, getFfprobePath } = require('../utils/ffmpegPath');

const SILENT_MAX_DB = -45;
const PEAKS_PER_SEC = 20;

/** Đường dẫn tuyệt đối của tệp trong thư mục lưu trữ; ra ngoài thư mục thì báo lỗi */
function resolveInside(storageRoot, rel) {
  const root = path.resolve(storageRoot);
  const full = path.resolve(root, String(rel || ''));
  if (!full.startsWith(root + path.sep)) throw new Error('Đường dẫn tệp không hợp lệ');
  return full;
}

/** Chạy chương trình, trả { stdout, stderr }. onLine nhận từng dòng stdout; signal để huỷ. */
function run(bin, args, { cwd, signal, onLine } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, signal, stdio: ['ignore', 'pipe', 'pipe'] });
    const out = [];
    let err = '';
    let rest = '';
    child.stdout.on('data', (d) => {
      if (!onLine) return out.push(d);
      const lines = (rest + d).split('\n');
      rest = lines.pop();
      lines.forEach(onLine);
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-8000); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err });
      else reject(new Error(`ffmpeg lỗi: ${err.trim().split('\n').slice(-3).join(' ').slice(-500) || `mã ${code}`}`));
    });
  });
}

const ffmpeg = (args, opts) => run(getFfmpegPath(), ['-hide_banner', '-y', ...args], opts);

async function probeMedia(file) {
  const { stdout } = await run(getFfprobePath(), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height,duration', '-of', 'json', file]);
  const info = JSON.parse(stdout.toString() || '{}');
  const streams = info.streams || [];
  const video = streams.find((s) => s.codec_type === 'video');
  return {
    duration: Number(video?.duration) || Number(info.format?.duration) || 0,
    width: video?.width || 0,
    height: video?.height || 0,
    audio: streams.some((s) => s.codec_type === 'audio'),
  };
}

/** Có tiếng nghe được hay không: rãnh tiếng câm vẫn tính là không có */
async function isAudible(file) {
  const { stderr } = await ffmpeg(['-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const max = /max_volume: (-?[\d.]+) dB/.exec(stderr);
  return !!max && Number(max[1]) >= SILENT_MAX_DB;
}

const peakCache = new Map();

/** Biên độ lớn nhất (0..1) của mỗi 1/20 giây; tệp không có tiếng trả mảng rỗng */
async function waveform(file) {
  const key = `${file}:${fs.statSync(file).mtimeMs}`;
  if (peakCache.has(key)) return peakCache.get(key);
  const rate = 8000;
  const { stdout } = (await probeMedia(file)).audio
    ? await ffmpeg(['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'])
    : { stdout: Buffer.alloc(0) };
  const step = rate / PEAKS_PER_SEC;
  const total = Math.floor(stdout.length / 2);
  const peaks = [];
  for (let i = 0; i < total; i += step) {
    let max = 0;
    for (let j = i; j < Math.min(i + step, total); j++) max = Math.max(max, Math.abs(stdout.readInt16LE(j * 2)));
    peaks.push(Math.round((max / 32768) * 1000) / 1000);
  }
  if (peakCache.size > 500) peakCache.delete(peakCache.keys().next().value);
  peakCache.set(key, peaks);
  return peaks;
}

/** Âm lượng (dB) của mỗi `step` giây trong dải tiếng nói; tệp không có tiếng trả mảng rỗng */
async function loudness(file, step) {
  if (!(await probeMedia(file)).audio) return [];
  const rate = 8000;
  const { stdout } = await ffmpeg(['-v', 'error', '-i', file, '-vn', '-ac', '1', '-af', 'highpass=f=120', '-ar', String(rate), '-f', 's16le', '-']);
  const size = Math.round(rate * step);
  const total = Math.floor(stdout.length / 2);
  const levels = [];
  for (let i = 0; i + size <= total; i += size) {
    let sum = 0;
    for (let j = i; j < i + size; j++) sum += (stdout.readInt16LE(j * 2) / 32768) ** 2;
    levels.push(Math.max(-90, 10 * Math.log10(sum / size + 1e-12)));
  }
  return levels;
}

/** Chạy fn cho từng phần tử, tối đa `limit` việc cùng lúc, giữ thứ tự kết quả */
async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }));
  return results;
}

module.exports = { resolveInside, ffmpeg, probeMedia, isAudible, waveform, loudness, mapLimit, PEAKS_PER_SEC };
