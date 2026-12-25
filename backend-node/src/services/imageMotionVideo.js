/**
 * "Video từ ảnh": dựng video phân cảnh bằng ffmpeg ngay trên máy (ảnh có sẵn đứng yên suốt cảnh),
 * không gọi mô hình video nên không tốn phí.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { randomUUID } = require('crypto');
const { getFfmpegPath } = require('../utils/ffmpegPath');
const taskService = require('./taskService');
const storageLayout = require('./storageLayout');

const FPS = 30;

function frameSize(aspectRatio, resolution) {
  const short = { '480p': 480, '720p': 720, '1080p': 1080 }[resolution] || 720;
  const m = String(aspectRatio || '').match(/^(\d+)\s*:\s*(\d+)$/);
  const ratio = m && Number(m[1]) && Number(m[2]) ? Number(m[1]) / Number(m[2]) : 16 / 9;
  const long = Math.round((short * Math.max(ratio, 1 / ratio)) / 2) * 2;
  return ratio >= 1 ? { w: long, h: short } : { w: short, h: long };
}

/** Trả đường dẫn file trong storage, hoặc null nếu là địa chỉ từ xa cần tải. */
function resolveImagePath(imageUrl, storageRoot) {
  let p = String(imageUrl || '').trim();
  const isHttp = /^https?:\/\//i.test(p);
  if (isHttp) p = new URL(p).pathname;
  const staticAt = p.indexOf('/static/');
  if (isHttp && staticAt !== 0) return null;
  if (staticAt === 0) p = p.slice('/static/'.length);
  else p = p.replace(/^\//, '');
  const root = path.resolve(storageRoot);
  const abs = path.resolve(root, decodeURIComponent(p.split('?')[0]));
  if (!abs.startsWith(root + path.sep)) throw new Error('Đường dẫn ảnh nằm ngoài thư mục lưu trữ');
  if (fs.existsSync(abs)) return abs;
  if (isHttp) return null;
  throw new Error('Không tìm thấy file ảnh của phân cảnh');
}

function renderImageMotion({ imagePath, outPath, width, height, durationSec }) {
  const frames = Math.max(1, Math.round(durationSec * FPS));
  const args = [
    '-loop', '1', '-framerate', String(FPS), '-i', imagePath,
    '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
    // Cắt ảnh cho đầy khung, không zoom/lia
    '-filter_complex', `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,format=yuv420p[v]`,
    '-map', '[v]', '-map', '1:a',
    '-t', String(frames / FPS),
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20',
    '-c:a', 'aac', '-ar', '44100', '-ac', '2',
    '-movflags', '+faststart',
    '-y', outPath,
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(getFfmpegPath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (d) => { stderr = (stderr + d).slice(-600); });
    child.on('error', (e) => reject(new Error(`Không chạy được ffmpeg: ${e.message}`)));
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg lỗi: ${stderr}`))));
  });
}

async function downloadImage(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ảnh phân cảnh (HTTP ${res.status})`);
  const file = path.join(os.tmpdir(), `image-motion-${randomUUID()}`);
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  return file;
}

function firstReference(json) {
  try {
    return JSON.parse(json || '[]')[0];
  } catch (_) {
    return null;
  }
}

function getStorageRoot() {
  const cfg = require('../config').loadConfig();
  return path.resolve(process.cwd(), cfg.storage?.local_path || './data/storage');
}

/** Xử lý một bản ghi video_generations có provider = local_image. */
async function runImageMotion(db, log, videoGenId, options = {}) {
  const row = db.prepare('SELECT * FROM video_generations WHERE id = ? AND deleted_at IS NULL').get(Number(videoGenId));
  if (!row) return;
  let tempImage = null;
  try {
    const storageRoot = options.storageRoot || getStorageRoot();
    const imageUrl = row.image_url || row.first_frame_url || firstReference(row.reference_image_urls);
    if (!imageUrl) throw new Error('Phân cảnh chưa có ảnh, hãy tạo hoặc tải ảnh lên trước');
    let imagePath = resolveImagePath(imageUrl, storageRoot);
    if (!imagePath) imagePath = tempImage = await downloadImage(imageUrl);

    const sb = row.storyboard_id
      ? db.prepare('SELECT duration FROM storyboards WHERE id = ?').get(row.storyboard_id)
      : null;
    const { w, h } = frameSize(row.aspect_ratio, row.resolution);
    const subdir = row.drama_id ? storageLayout.getProjectStorageSubdir(db, row.drama_id) : '';
    const relDir = subdir ? `${subdir}/videos` : 'videos';
    fs.mkdirSync(path.join(storageRoot, relDir), { recursive: true });
    const localPath = `${relDir}/vg_img_${row.id}_${randomUUID().slice(0, 8)}.mp4`.replace(/\\/g, '/');
    await renderImageMotion({
      imagePath,
      outPath: path.join(storageRoot, localPath),
      width: w,
      height: h,
      durationSec: Number(sb?.duration) || Number(row.duration) || 5,
    });

    const now = new Date().toISOString();
    const videoUrl = `/static/${localPath}`;
    db.prepare('UPDATE video_generations SET status = ?, video_url = ?, local_path = ?, completed_at = ?, updated_at = ? WHERE id = ?')
      .run('completed', videoUrl, localPath, now, now, row.id);
    if (row.storyboard_id) {
      db.prepare('UPDATE storyboards SET video_url = ?, local_path = ?, updated_at = ? WHERE id = ?')
        .run(videoUrl, localPath, now, row.storyboard_id);
    }
    try {
      require('./freeCanvas/complete').noteFreeCanvasResult(db, { generation_id: row.id, kind: 'video', url: videoUrl, local_path: localPath });
    } catch (_) {}
    if (row.task_id) {
      taskService.updateTaskResult(db, row.task_id, { video_generation_id: row.id, video_url: videoUrl, status: 'completed' });
    }
    log.info('Video từ ảnh đã dựng xong', { id: row.id, local_path: localPath });
  } catch (err) {
    log.error('Video từ ảnh thất bại', { id: row.id, error: err.message });
    db.prepare('UPDATE video_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?')
      .run('failed', err.message, new Date().toISOString(), row.id);
    if (row.task_id) taskService.updateTaskError(db, row.task_id, err.message);
  } finally {
    if (tempImage) fs.rmSync(tempImage, { force: true });
  }
}

module.exports = { frameSize, resolveImagePath, renderImageMotion, runImageMotion };
