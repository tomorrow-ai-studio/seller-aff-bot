const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const svc = require('../src/services/episodeStoryboardService');

const noopLog = { info() {}, warn() {}, error() {} };

function createDb(row) {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE dramas (id INTEGER PRIMARY KEY, title TEXT, style TEXT, metadata TEXT, deleted_at TEXT);
    CREATE TABLE episodes (id INTEGER PRIMARY KEY, drama_id INTEGER, deleted_at TEXT);
    CREATE TABLE storyboards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER, scene_id INTEGER, storyboard_number INTEGER,
      title TEXT, description TEXT, layout_description TEXT, location TEXT, time TEXT, duration INTEGER,
      dialogue TEXT, narration TEXT, action TEXT, result TEXT, atmosphere TEXT,
      image_prompt TEXT, video_prompt TEXT, video_url TEXT, audio_local_path TEXT,
      narration_audio_local_path TEXT, characters TEXT,
      shot_type TEXT, angle TEXT, angle_h TEXT, angle_v TEXT, angle_s TEXT,
      movement TEXT, lighting_style TEXT, depth_of_field TEXT,
      segment_index INTEGER, segment_title TEXT, creation_mode TEXT,
      universal_segment_text TEXT, status TEXT, created_at TEXT, updated_at TEXT, deleted_at TEXT
    );
    CREATE TABLE characters (id INTEGER PRIMARY KEY, name TEXT, appearance TEXT, deleted_at TEXT);
    CREATE TABLE storyboard_characters (storyboard_id INTEGER, character_id INTEGER, created_at TEXT);
    CREATE TABLE storyboard_props (storyboard_id INTEGER, prop_id INTEGER);
    INSERT INTO dramas (id, title) VALUES (1, 'Phim thử');
    INSERT INTO episodes (id, drama_id) VALUES (1, 1);
  `);
  db.prepare(
    `INSERT INTO storyboards (id, episode_id, storyboard_number, title, dialogue, narration, action)
     VALUES (1, 1, 1, 'Mở đầu', ?, ?, ?)`
  ).run(row.dialogue ?? null, row.narration ?? null, row.action ?? null);
  db.prepare("INSERT INTO storyboards (id, episode_id, storyboard_number, title) VALUES (2, 1, 2, 'Cảnh sau')").run();
  return db;
}

const split = (row) => {
  const db = createDb(row);
  const result = svc.splitStoryboardByAudio(db, noopLog, 1);
  const rows = db.prepare('SELECT * FROM storyboards ORDER BY storyboard_number').all();
  return { result, rows };
};

describe('Tách cảnh theo thoại', () => {
  it('tách mỗi câu thoại một cảnh, lời dẫn một cảnh riêng, đẩy số cảnh phía sau', () => {
    const { result, rows } = split({
      dialogue: 'Tiểu Nhã: "Anh đi đâu vậy?" Lâm Vi (khẽ): Về nhà thôi.',
      narration: 'Đêm đó không ai ngủ.',
      action: 'Lâm Vi đứng ở cửa, Tiểu Nhã bước theo',
    });
    assert.equal(result.created_count, 2);
    assert.deepEqual(rows.map((r) => r.storyboard_number), [1, 2, 3, 4]);
    assert.deepEqual(rows.map((r) => r.dialogue), [
      'Tiểu Nhã: Anh đi đâu vậy?', 'Lâm Vi: Về nhà thôi.', null, null,
    ]);
    assert.equal(rows[2].narration, 'Đêm đó không ai ngủ.');
    assert.match(rows[2].action, /^Lâm Vi đứng yên/);
    assert.equal(rows[3].title, 'Cảnh sau');
    assert.ok(rows.slice(0, 3).every((r) => r.duration >= 5 && r.duration <= 12 && r.video_prompt));
  });

  it('đọc được thoại chữ Trung cũ, xuống dòng và dấu hai chấm toàn khổ', () => {
    const { rows } = split({ dialogue: 'Lâm Vy: Anh về rồi.\nTrần Mặc: Ừ, anh về rồi.' });
    assert.deepEqual(rows.slice(0, 2).map((r) => r.dialogue), ['Lâm Vy: Anh về rồi.', 'Trần Mặc: Ừ, anh về rồi.']);
  });

  it('dấu hai chấm giữa câu không bị coi là người nói mới', () => {
    assert.throws(
      () => split({ dialogue: 'An: Tôi chỉ cần một thứ: sự thật.' }),
      /không cần tách cảnh/
    );
  });
});
