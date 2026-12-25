const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { getDrama } = require('../src/services/dramaService');

const ids = (list) => list.map((x) => x.id).sort((a, b) => a - b);

function setup() {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE dramas (id INTEGER PRIMARY KEY, title TEXT, metadata TEXT, deleted_at TEXT);
    CREATE TABLE episodes (id INTEGER PRIMARY KEY, drama_id INTEGER, episode_number INTEGER, title TEXT, deleted_at TEXT);
    CREATE TABLE scenes (id INTEGER PRIMARY KEY, drama_id INTEGER, episode_id INTEGER, location TEXT, deleted_at TEXT);
    CREATE TABLE characters (id INTEGER PRIMARY KEY, drama_id INTEGER, name TEXT, sort_order INTEGER, deleted_at TEXT);
    CREATE TABLE episode_characters (episode_id INTEGER, character_id INTEGER);
    CREATE TABLE props (id INTEGER PRIMARY KEY, drama_id INTEGER, episode_id INTEGER, name TEXT, deleted_at TEXT);
    CREATE TABLE storyboard_props (storyboard_id INTEGER, prop_id INTEGER);
    CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, storyboard_number INTEGER, scene_id INTEGER, characters TEXT, deleted_at TEXT);
    INSERT INTO dramas (id, title, metadata) VALUES (1, 'Phim', '{}'), (2, 'Phim khác', '{}');
    INSERT INTO episodes (id, drama_id, episode_number, title) VALUES (11, 1, 1, 'Tập 1'), (12, 1, 2, 'Tập 2');
    INSERT INTO scenes (id, drama_id, episode_id, location, deleted_at) VALUES
      (1, 1, 11, 'Hang Dế Choắt', NULL), (2, 1, 11, 'Bờ ruộng', NULL), (3, 1, 12, 'Cửa hang', NULL),
      (4, 1, 11, 'Đã xoá', '2026-01-01'), (5, 2, 99, 'Phim khác', NULL);
    INSERT INTO characters (id, drama_id, name, deleted_at) VALUES
      (1, 1, 'Dế Mèn', NULL), (2, 1, 'Dế Choắt', NULL), (3, 1, 'Bé', NULL), (4, 1, 'Đã xoá', '2026-01-01'), (5, 1, 'Không dùng', NULL);
    INSERT INTO episode_characters (episode_id, character_id) VALUES (12, 1);
    INSERT INTO storyboards (id, episode_id, storyboard_number, scene_id, characters) VALUES
      (1, 12, 1, 3, '[1]'), (2, 12, 2, 1, '[2,{"id":3,"name":"Bé"}]'), (3, 12, 3, 1, '[4]'),
      (4, 12, 4, 4, NULL), (5, 12, 5, 5, '[]');
  `);
  return getDrama(db, 1).episodes;
}

test('tập có cả bối cảnh của tập khác mà phân cảnh đang dùng, không lặp, bỏ bối cảnh đã xoá hoặc của phim khác', () => {
  const [ep1, ep2] = setup();
  assert.deepEqual(ids(ep2.scenes), [1, 3]);
  assert.deepEqual(ids(ep1.scenes), [1, 2]);
});

test('tập có cả nhân vật mà phân cảnh đang dùng dù chưa gắn vào tập', () => {
  const [ep1, ep2] = setup();
  assert.deepEqual(ids(ep2.characters), [1, 2, 3]);
  assert.deepEqual(ids(ep1.characters), []);
});
