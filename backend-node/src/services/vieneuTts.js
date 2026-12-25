/**
 * Giọng đọc tiếng Việt VieNeu v3 Turbo, chạy trên máy (không cần mạng, không tốn phí).
 * Thư mục cài đặt lấy theo thứ tự: Base URL của cấu hình (đường dẫn tuyệt đối), biến VIENEU_HOME, backend-node/data.
 * Trong thư mục đó cần: tools/vieneu (môi trường Python), dl/vieneu-v3-turbo (mô hình), tools/hf (bộ giải mã).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { getFfmpegPath } = require('../utils/ffmpegPath');

const run = promisify(execFile);
const DEFAULT_VOICE = 'Hải Đăng';

function runtime(baseUrl) {
  const given = String(baseUrl || '').trim();
  const root = path.isAbsolute(given) ? given : (process.env.VIENEU_HOME || path.join(__dirname, '..', '..', 'data'));
  const paths = {
    python: path.join(root, 'tools/vieneu/bin/python'),
    model: path.join(root, 'dl/vieneu-v3-turbo'),
    cache: path.join(root, 'tools/hf'),
  };
  if (!fs.existsSync(paths.python) || !fs.existsSync(path.join(paths.model, 'onnx_update'))) {
    throw new Error(`Chưa cài VieNeu trong thư mục ${root}. Hãy điền đúng thư mục vào ô Base URL của cấu hình.`);
  }
  return paths;
}

/** Đọc một đoạn lời, trả về Buffer mp3. */
async function synthesize({ text, voice, baseUrl, speed }) {
  const { python, model, cache } = runtime(baseUrl);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'vieneu-'));
  try {
    const job = path.join(temp, 'job.json');
    fs.writeFileSync(job, JSON.stringify({ text, voice: voice || DEFAULT_VOICE, model, out: temp }));
    try {
      await run(python, ['-I', '-B', path.join(__dirname, 'vieneuWorker.py'), job], {
        env: { ...process.env, HF_HOME: cache, HF_HUB_OFFLINE: '1' },
        timeout: 10 * 60 * 1000,
        maxBuffer: 16 * 1024 * 1024,
      });
    } catch (e) {
      throw new Error(`VieNeu lỗi: ${String(e.stderr || e.message).slice(-500)}`);
    }
    const mp3 = path.join(temp, 'voice.mp3');
    const tempo = speed && speed !== 1 ? ['-af', `atempo=${Math.min(2, Math.max(0.5, speed))}`] : [];
    await run(getFfmpegPath(), ['-y', '-i', path.join(temp, '0.wav'), ...tempo, '-c:a', 'libmp3lame', '-q:a', '2', mp3]);
    return fs.readFileSync(mp3);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { synthesize, runtime };
