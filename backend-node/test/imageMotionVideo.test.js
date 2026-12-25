const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');
const { getFfmpegPath, getFfprobePath } = require('../src/utils/ffmpegPath');
const motion = require('../src/services/imageMotionVideo');

const log = { info() {}, warn() {}, error() {}, debug() {} };
let root;

function probe(file) {
  const r = spawnSync(getFfprobePath(), ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file], { encoding: 'utf8' });
  const j = JSON.parse(r.stdout);
  const v = j.streams.find((s) => s.codec_type === 'video');
  return { w: v.width, h: v.height, audio: j.streams.some((s) => s.codec_type === 'audio'), duration: Number(j.format.duration) };
}

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'image-motion-'));
  fs.mkdirSync(path.join(root, 'images', 'phim thử'), { recursive: true });
  spawnSync(getFfmpegPath(), ['-f', 'lavfi', '-i', 'testsrc=size=640x640', '-frames:v', '1', '-y', path.join(root, 'images', 'phim thử', 'a.png')]);
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

describe('frameSize', () => {
  it('lấy cạnh ngắn theo độ phân giải, mặc định 720p', () => {
    assert.deepEqual(motion.frameSize('16:9'), { w: 1280, h: 720 });
    assert.deepEqual(motion.frameSize('9:16', '1080p'), { w: 1080, h: 1920 });
    assert.deepEqual(motion.frameSize('1:1', '480p'), { w: 480, h: 480 });
  });
});

describe('resolveImagePath', () => {
  it('đổi địa chỉ /static/ (kể cả tên có dấu đã mã hoá) ra file trong storage', () => {
    const url = 'http://localhost:3013/static/images/' + encodeURIComponent('phim thử') + '/a.png';
    assert.equal(motion.resolveImagePath(url, root), path.join(root, 'images', 'phim thử', 'a.png'));
  });
  it('chặn đường dẫn ra ngoài storage', () => {
    assert.throws(() => motion.resolveImagePath('/static/..%2F..%2Fetc%2Fpasswd', root), /ngoài thư mục/);
    assert.throws(() => motion.resolveImagePath('../../etc/passwd', root), /ngoài thư mục/);
  });
});

describe('renderImageMotion', () => {
  // Ảnh xám của một khung tại thời điểm cho trước
  function frame(file, at) {
    return spawnSync(getFfmpegPath(), ['-v', 'error', '-ss', String(at), '-i', file, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']).stdout;
  }

  it('ảnh đứng yên suốt video, đúng khung, đúng thời lượng, có rãnh tiếng', async () => {
    const out = path.join(root, 'still.mp4');
    await motion.renderImageMotion({ imagePath: path.join(root, 'images', 'phim thử', 'a.png'), outPath: out, width: 640, height: 360, durationSec: 1 });
    const p = probe(out);
    assert.equal(p.w, 640);
    assert.equal(p.h, 360);
    assert.equal(p.audio, true);
    assert.ok(Math.abs(p.duration - 1) < 0.1, `duration ${p.duration}`);
    const first = frame(out, 0);
    const last = frame(out, 0.9);
    assert.equal(last.length, 640 * 360);
    const diff = first.reduce((sum, v, i) => sum + Math.abs(v - last[i]), 0) / first.length;
    assert.ok(diff < 2, `khung đầu và cuối lệch ${diff}`);
  });
});

describe('runImageMotion', () => {
  function makeDb(imageUrl) {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE storyboards (id INTEGER PRIMARY KEY, storyboard_number INTEGER, duration REAL, video_url TEXT, local_path TEXT, updated_at TEXT, deleted_at TEXT);
      CREATE TABLE video_generations (id INTEGER PRIMARY KEY, drama_id INTEGER, storyboard_id INTEGER, image_url TEXT, first_frame_url TEXT, reference_image_urls TEXT, duration REAL, aspect_ratio TEXT, resolution TEXT, status TEXT, video_url TEXT, local_path TEXT, error_msg TEXT, task_id TEXT, completed_at TEXT, updated_at TEXT, deleted_at TEXT);
      CREATE TABLE async_tasks (id TEXT PRIMARY KEY, type TEXT, status TEXT, progress INTEGER, message TEXT, error TEXT, result TEXT, resource_id TEXT, created_at TEXT, updated_at TEXT, completed_at TEXT, deleted_at TEXT);
      INSERT INTO async_tasks (id, status) VALUES ('t', 'pending');
      INSERT INTO storyboards (id, storyboard_number, duration) VALUES (7, 1, 1);`);
    db.prepare(`INSERT INTO video_generations (id, drama_id, storyboard_id, image_url, aspect_ratio, resolution, status, task_id) VALUES (1, 0, 7, ?, '16:9', '480p', 'processing', 't')`).run(imageUrl);
    return db;
  }

  it('ghi video vào phân cảnh và báo task xong', async () => {
    const db = makeDb('/static/images/' + encodeURIComponent('phim thử') + '/a.png');
    await motion.runImageMotion(db, log, 1, { storageRoot: root });
    const vg = db.prepare('SELECT * FROM video_generations WHERE id = 1').get();
    assert.equal(vg.status, 'completed', vg.error_msg);
    assert.match(path.basename(vg.local_path), /^vg_img_1_/);
    assert.ok(fs.existsSync(path.join(root, vg.local_path)));
    assert.equal(db.prepare('SELECT local_path FROM storyboards WHERE id = 7').get().local_path, vg.local_path);
    assert.equal(db.prepare('SELECT status FROM async_tasks').get().status, 'completed');
  });

  it('báo lỗi rõ khi cảnh không có ảnh', async () => {
    const db = makeDb(null);
    await motion.runImageMotion(db, log, 1, { storageRoot: root });
    const vg = db.prepare('SELECT status, error_msg FROM video_generations WHERE id = 1').get();
    assert.equal(vg.status, 'failed');
    assert.match(vg.error_msg, /chưa có ảnh/);
    assert.equal(db.prepare('SELECT status FROM async_tasks').get().status, 'failed');
  });
});

describe('nối vào luồng tạo video', () => {
  it('bản ghi local_image không đòi cấu hình mô hình video', async () => {
    const { processVideoGeneration } = require('../src/services/videoService');
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE video_generations (id INTEGER PRIMARY KEY, provider TEXT, storyboard_id INTEGER, image_url TEXT, first_frame_url TEXT, reference_image_urls TEXT, status TEXT, error_msg TEXT, task_id TEXT, updated_at TEXT, deleted_at TEXT);
      INSERT INTO video_generations (id, provider) VALUES (1, 'local_image');`);
    await processVideoGeneration(db, log, 1);
    assert.match(db.prepare('SELECT error_msg FROM video_generations').get().error_msg, /chưa có ảnh/);
  });

  it('kiểm tra kết nối chỉ cần giá trị "local" như giao diện điền sẵn', async () => {
    const { testConnection } = require('../src/services/aiConfigService');
    await testConnection({ provider: 'local_image', service_type: 'video', model: 'image-motion', base_url: 'local', api_key: 'local' });
  });
});
