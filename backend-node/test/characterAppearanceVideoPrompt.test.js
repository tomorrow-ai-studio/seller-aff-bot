const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const svc = require('../src/services/episodeStoryboardService');

const noopLog = { info() {}, warn() {}, error() {} };

function createTestDb() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE dramas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT, style TEXT, metadata TEXT, deleted_at TEXT
    );
    CREATE TABLE episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      drama_id INTEGER, title TEXT, script_content TEXT, description TEXT, deleted_at TEXT
    );
    CREATE TABLE storyboards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER, scene_id INTEGER, storyboard_number INTEGER,
      title TEXT, description TEXT, location TEXT, time TEXT, duration INTEGER,
      dialogue TEXT, narration TEXT, action TEXT, result TEXT, atmosphere TEXT,
      image_prompt TEXT, video_prompt TEXT, characters TEXT,
      shot_type TEXT, angle TEXT, angle_h TEXT, angle_v TEXT, angle_s TEXT,
      movement TEXT, lighting_style TEXT, depth_of_field TEXT,
      segment_index INTEGER, segment_title TEXT, creation_mode TEXT,
      universal_segment_text TEXT, status TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT
    );
    CREATE TABLE characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      drama_id INTEGER, name TEXT, role TEXT, description TEXT, personality TEXT,
      appearance TEXT, image_url TEXT, local_path TEXT, sort_order INTEGER,
      created_at TEXT, updated_at TEXT, deleted_at TEXT
    );
    CREATE TABLE storyboard_characters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      storyboard_id INTEGER, character_id INTEGER
    );
    CREATE TABLE storyboard_props (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      storyboard_id INTEGER, prop_id INTEGER
    );
  `);
  return db;
}

/** Dữ liệu mẫu: 1 phim / 1 tập / 1 nhân vật (Lâm Vy) / 1 phân cảnh */
function seedStoryboard(db, { charactersJson = JSON.stringify([{ id: 1, name: 'Lâm Vy' }]), appearance = 'váy liền màu trơn, tóc búi' } = {}) {
  const now = new Date().toISOString();
  db.prepare('INSERT INTO dramas (id, title, style, metadata) VALUES (1, ?, ?, NULL)').run('Phim thử', 'hoạt hình');
  db.prepare('INSERT INTO episodes (id, drama_id, title, script_content) VALUES (1, 1, ?, ?)').run('Tập 1', 'Lâm Vy trở về nhà cũ.');
  db.prepare('INSERT INTO characters (id, drama_id, name, appearance) VALUES (1, 1, ?, ?)').run('Lâm Vy', appearance);
  db.prepare(
    `INSERT INTO storyboards (id, episode_id, storyboard_number, title, action, characters, created_at, updated_at)
     VALUES (1, 1, 1, 'Mở màn', 'Lâm Vy bước vào phòng', ?, ?, ?)`
  ).run(charactersJson, now, now);
}

describe('#38 Đưa tạo hình nhân vật vào prompt video', () => {
  it('rebuildVideoPromptForStoryboard trả về bình thường và video_prompt có tạo hình nhân vật', () => {
    const db = createTestDb();
    seedStoryboard(db);
    const sb = svc.rebuildVideoPromptForStoryboard(db, noopLog, 1);
    assert.ok(sb, 'phải trả về phân cảnh đã cập nhật');
    assert.match(sb.video_prompt, /Tạo hình nhân vật: /);
    assert.match(sb.video_prompt, /"Lâm Vy" váy liền màu trơn, tóc búi/);
  });

  it('không chèn đoạn tạo hình khi nhân vật không có thông tin tạo hình', () => {
    const db = createTestDb();
    seedStoryboard(db, { appearance: '' });
    const sb = svc.rebuildVideoPromptForStoryboard(db, noopLog, 1);
    assert.ok(sb);
    assert.doesNotMatch(sb.video_prompt, /Tạo hình nhân vật: /);
  });

  it('khi JSON characters rỗng thì lùi về bảng liên kết storyboard_characters', () => {
    const db = createTestDb();
    seedStoryboard(db, { charactersJson: '[]' });
    db.prepare('INSERT INTO storyboard_characters (storyboard_id, character_id) VALUES (1, 1)').run();
    const sb = svc.rebuildVideoPromptForStoryboard(db, noopLog, 1);
    assert.match(sb.video_prompt, /"Lâm Vy" váy liền màu trơn, tóc búi/);
  });

  it('composeStoryboardVideoPrompt xuất đoạn tạo hình nhân vật khi có character_appearances', () => {
    const prompt = svc.composeStoryboardVideoPrompt(
      { title: 'Mở màn', action: 'Lâm Vy bước vào phòng', character_appearances: '"Lâm Vy" váy liền màu trơn, tóc búi' },
      'hoạt hình',
      '16:9'
    );
    assert.match(prompt, /Tạo hình nhân vật: "Lâm Vy" váy liền màu trơn, tóc búi/);
  });

  it('deriveStoryboardFieldsFromAi chèn tạo hình qua ánh xạ characterAppearances', () => {
    const map = { '1': '"Lâm Vy" váy liền màu trơn, tóc búi', 'name:Lâm Vy': '"Lâm Vy" váy liền màu trơn, tóc búi' };
    const d = svc.deriveStoryboardFieldsFromAi(
      { title: 'Mở màn', action: 'Lâm Vy bước vào phòng', characters: [{ id: 1, name: 'Lâm Vy' }] },
      'hoạt hình',
      '16:9',
      { characterAppearances: map }
    );
    assert.match(d.videoPrompt, /Tạo hình nhân vật: "Lâm Vy" váy liền màu trơn, tóc búi/);
  });

  it('deriveStoryboardFieldsFromAi không chèn khi không có ánh xạ (giữ hành vi cũ)', () => {
    const d = svc.deriveStoryboardFieldsFromAi(
      { title: 'Mở màn', action: 'Lâm Vy bước vào phòng', characters: [{ id: 1, name: 'Lâm Vy' }] },
      'hoạt hình',
      '16:9',
      {}
    );
    assert.doesNotMatch(d.videoPrompt, /Tạo hình nhân vật: /);
  });

  it('video_prompt do saveStoryboards lưu qua deriveOpts có tạo hình nhân vật', () => {
    const db = createTestDb();
    seedStoryboard(db, { charactersJson: '[]' });
    svc.saveStoryboards(
      db,
      noopLog,
      1,
      [{ shot_number: 1, title: 'Mở màn', action: 'Lâm Vy bước vào phòng', characters: [{ id: 1, name: 'Lâm Vy' }] }],
      { style: {} },
      'hoạt hình',
      null,
      { characterAppearances: { '1': '"Lâm Vy" váy liền màu trơn, tóc búi', 'name:Lâm Vy': '"Lâm Vy" váy liền màu trơn, tóc búi' } }
    );
    const row = db.prepare('SELECT video_prompt FROM storyboards WHERE episode_id = 1 AND deleted_at IS NULL').get();
    assert.match(row.video_prompt, /Tạo hình nhân vật: "Lâm Vy" váy liền màu trơn, tóc búi/);
  });
});
