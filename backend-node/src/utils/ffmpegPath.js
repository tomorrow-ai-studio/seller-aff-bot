/**
 * Tìm đường dẫn thực thi ffmpeg / ffprobe. Thứ tự ưu tiên:
 * 1. Biến môi trường FFMPEG_PATH / FFPROBE_PATH
 * 2. process.cwd()/tools/ffmpeg/  ← sau khi đóng gói cwd = userData/backend, người dùng đặt ffmpeg ở đây
 * 3. <thư mục exe>/tools/ffmpeg/  ← người dùng đặt ffmpeg trong tools/ffmpeg cạnh exe
 * 4. Thư mục chứa exe (đặt thẳng cạnh exe)
 * 5. Thư mục mã nguồn backend-node/tools/ffmpeg/ (khi phát triển)
 * 6. ffmpeg trong PATH hệ thống (dự phòng)
 */
const path = require('path');
const fs = require('fs');

const isWin = process.platform === 'win32';
const ffmpegName = isWin ? 'ffmpeg.exe' : 'ffmpeg';
const ffprobeName = isWin ? 'ffprobe.exe' : 'ffprobe';

/** Gốc backend-node (đúng khi chạy từ mã nguồn; sau đóng gói trỏ vào asar, chỉ dự phòng) */
const backendRoot = path.resolve(__dirname, '..', '..');
const toolsFfmpegDir = path.join(backendRoot, 'tools', 'ffmpeg');

/**
 * Trả mọi đường dẫn ứng viên (theo thứ tự ưu tiên, không gồm biến môi trường).
 * Sau đóng gói process.cwd() = userData/backend; process.execPath = đường dẫn exe thật.
 */
function getCandidatePaths(name) {
  const candidates = [];
  // cwd/tools/ffmpeg — sau đóng gói là userData/backend/tools/ffmpeg, người dùng đặt ffmpeg ở đây
  candidates.push(path.join(process.cwd(), 'tools', 'ffmpeg', name));
  // <thư mục exe>/tools/ffmpeg — người dùng đặt ffmpeg trong tools/ffmpeg cạnh exe
  try {
    const exeDir = path.dirname(process.execPath);
    candidates.push(path.join(exeDir, 'tools', 'ffmpeg', name));
    // đặt thẳng cạnh exe
    candidates.push(path.join(exeDir, name));
  } catch (_) {}
  // thư mục mã nguồn (khi phát triển)
  candidates.push(path.join(toolsFfmpegDir, name));
  return candidates;
}

function resolveFfmpegBin(name) {
  const fromEnv = process.env[name === ffmpegName ? 'FFMPEG_PATH' : 'FFPROBE_PATH'];
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;
  for (const p of getCandidatePaths(name)) {
    if (fs.existsSync(p)) return p;
  }
  return name; // dự phòng: dựa vào PATH hệ thống
}

/**
 * Trả đường dẫn thực thi ffmpeg (cho spawn/exec).
 */
function getFfmpegPath() {
  return resolveFfmpegBin(ffmpegName);
}

/**
 * Trả đường dẫn thực thi ffprobe.
 */
function getFfprobePath() {
  return resolveFfmpegBin(ffprobeName);
}

/**
 * Có tìm thấy ffmpeg không (true nếu có đường dẫn ứng viên, biến môi trường hoặc trong PATH).
 */
function hasLocalFfmpeg() {
  const fromEnv = process.env.FFMPEG_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return true;
  if (getCandidatePaths(ffmpegName).some((p) => fs.existsSync(p))) return true;
  
  // Kiểm tra PATH hệ thống có ffmpeg không
  try {
    const { spawnSync } = require('child_process');
    const res = spawnSync(ffmpegName, ['-version']);
    if (res.status === 0) return true;
  } catch (_) {}
  
  return false;
}

module.exports = {
  getFfmpegPath,
  getFfprobePath,
  hasLocalFfmpeg,
  toolsFfmpegDir,
};
