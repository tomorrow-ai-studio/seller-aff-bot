const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const sharp = require('sharp');

const storyboardRoutes = require('../src/routes/storyboards');
const configModule = require('../src/config');

const noopLog = { info() {}, warn() {}, error() {}, debug() {} };

let storageRoot;
let realLoadConfig;

function makeRes() {
  return {
    statusCode: null,
    payload: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.payload = body;
      return this;
    },
  };
}

function createDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE storyboards (
      id INTEGER PRIMARY KEY,
      image_url TEXT,
      local_path TEXT,
      updated_at TEXT,
      deleted_at TEXT
    );
    CREATE TABLE image_generations (
      id INTEGER PRIMARY KEY,
      storyboard_id INTEGER,
      status TEXT,
      local_path TEXT,
      deleted_at TEXT
    );
  `);
  return db;
}

/** Ghi một ảnh phân cảnh jpg thật (đường dẫn tương đối trong storage images/ig_main.jpg) */
async function writeRealImage(relPath, w, h) {
  const abs = path.join(storageRoot, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  await sharp({ create: { width: w, height: h, channels: 3, background: '#204060' } })
    .jpeg()
    .toFile(abs);
  return abs;
}

function seedVideoThenImageState(db) {
  // Luồng video (videoService) tạo video xong sẽ ghi storyboards.local_path = đường dẫn tương đối của video
  const videoAbs = path.join(storageRoot, 'videos', 'v_1.mp4');
  fs.mkdirSync(path.dirname(videoAbs), { recursive: true });
  fs.writeFileSync(videoAbs, Buffer.from('not-a-real-video'));
  db.prepare(
    `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
     VALUES (1, '/static/images/ig_main.jpg', 'videos/v_1.mp4', '2026-01-01T00:00:00.000Z', NULL)`
  ).run();
  // Ảnh phân cảnh thật vẫn nằm trong image_generations (completed, chưa xoá)
  db.prepare(
    `INSERT INTO image_generations (id, storyboard_id, status, local_path, deleted_at)
     VALUES (11, 1, 'completed', 'images/ig_main.jpg', NULL)`
  ).run();
}

async function callUpscale(db, storyboardId) {
  const routes = storyboardRoutes(db, noopLog);
  const res = makeRes();
  await routes.upscale({ params: { id: String(storyboardId) } }, res);
  return res;
}

describe('POST /storyboards/:id/upscale vẫn tăng độ phân giải được sau khi video ghi đè local_path (nhiễm ngữ nghĩa trường)', () => {
  before(async () => {
    storageRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'lmd-upscale-'));
    realLoadConfig = configModule.loadConfig;
    // Dùng lại cách stub của P-LMD-011: handler require lười bên trong('../config'), thay loadConfig trong tiến trình test
    configModule.loadConfig = () => ({ storage: { local_path: storageRoot, base_url: '' } });
  });

  after(() => {
    configModule.loadConfig = realLoadConfig;
    try {
      fs.rmSync(storageRoot, { recursive: true, force: true });
    } catch (_) {}
  });

  it('sau khi tạo video local_path trỏ tới tệp video, vẫn lùi về image_generations tìm được ảnh và tăng độ phân giải 2x', async () => {
    const db = createDb();
    await writeRealImage('images/ig_main.jpg', 4, 4);
    seedVideoThenImageState(db);

    const res = await callUpscale(db, 1);

    assert.equal(res.statusCode, 200, `mong đợi nâng độ phân giải thành công, thực tế ${res.statusCode}: ${JSON.stringify(res.payload)}`);
    assert.equal(res.payload.data.local_path, 'images/ig_main_2x.jpg');
    const upscaledAbs = path.join(storageRoot, 'images/ig_main_2x.jpg');
    assert.ok(fs.existsSync(upscaledAbs), 'tệp đầu ra nâng độ phân giải phải được ghi ra đĩa');
    const meta = await sharp(upscaledAbs).metadata();
    assert.equal(meta.width, 8);
    assert.equal(meta.height, 8);
    // trường ảnh chính trong DB phải được cập nhật thành kết quả tăng độ phân giải
    const row = db.prepare('SELECT local_path FROM storyboards WHERE id = 1').get();
    assert.equal(row.local_path, 'images/ig_main_2x.jpg');
  });

  it('hành vi không đổi khi local_path là ảnh (tăng độ phân giải 2x bình thường)', async () => {
    const db = createDb();
    await writeRealImage('images/ig_main2.jpg', 4, 4);
    db.prepare(
      `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
       VALUES (2, '/static/images/ig_main2.jpg', 'images/ig_main2.jpg', '2026-01-01T00:00:00.000Z', NULL)`
    ).run();

    const res = await callUpscale(db, 2);

    assert.equal(res.statusCode, 200, `mong đợi nâng độ phân giải thành công, thực tế ${res.statusCode}: ${JSON.stringify(res.payload)}`);
    assert.equal(res.payload.data.local_path, 'images/ig_main2_2x.jpg');
    assert.ok(fs.existsSync(path.join(storageRoot, 'images/ig_main2_2x.jpg')));
  });

  it('khi bị video ghi đè và không có bản ghi ảnh nào thì trả lỗi nghiệp vụ rõ ràng (không phải lỗi nội bộ của sharp)', async () => {
    const db = createDb();
    const videoAbs = path.join(storageRoot, 'videos', 'v_2.mp4');
    fs.mkdirSync(path.dirname(videoAbs), { recursive: true });
    fs.writeFileSync(videoAbs, Buffer.from('not-a-real-video'));
    db.prepare(
      `INSERT INTO storyboards (id, image_url, local_path, updated_at, deleted_at)
       VALUES (3, NULL, 'videos/v_2.mp4', '2026-01-01T00:00:00.000Z', NULL)`
    ).run();

    const res = await callUpscale(db, 3);

    assert.equal(res.statusCode, 400);
    assert.equal(res.payload.error.message, 'Phân cảnh chưa có ảnh cục bộ, không thể tăng độ phân giải');
  });
});
