const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { syncStoryboardCharacters } = require('../src/services/imageService');

function added(names, action) {
  const db = new Database(':memory:');
  db.exec(`
    CREATE TABLE episodes (id INTEGER PRIMARY KEY, drama_id INTEGER, deleted_at TEXT);
    CREATE TABLE characters (id INTEGER PRIMARY KEY, drama_id INTEGER, name TEXT, deleted_at TEXT);
    CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, characters TEXT, action TEXT, dialogue TEXT, result TEXT, description TEXT, updated_at TEXT, deleted_at TEXT);
    INSERT INTO episodes (id, drama_id) VALUES (1, 1);
  `);
  for (const n of names) db.prepare('INSERT INTO characters (drama_id, name) VALUES (1, ?)').run(n);
  db.prepare("INSERT INTO storyboards (id, episode_id, characters, action) VALUES (1, 1, '[]', ?)").run(action);
  return syncStoryboardCharacters(db, null, 1).added;
}

test('tên một chữ không khớp với một phần của từ khác hay từ thường viết thường', () => {
  assert.deepEqual(added(['Bé', 'Thịnh', 'Lan'], 'Chị béo xù, Mèn nhỏ bé trước cơn thịnh nộ ở hành lang, mắt long lanh.'), []);
});

test('tên một chữ viết hoa đứng riêng vẫn khớp', () => {
  assert.deepEqual(added(['Bé', 'Thịnh', 'Lan'], 'Bé xách nước, gọi "Thịnh!" rồi nhìn Lan.'), ['Bé', 'Thịnh', 'Lan']);
});

test('tên nhiều chữ khớp cả khi viết thường, nhưng phải trọn từ', () => {
  assert.deepEqual(added(['Chị Cốc', 'Ông lão', 'Anh Ba'], 'Mèn trêu chị Cốc, ông lão nhìn anh bay đi.'), ['Chị Cốc', 'Ông lão']);
});

test('khớp cả khi dấu tiếng Việt được gõ ở dạng tổ hợp', () => {
  assert.deepEqual(added(['Bé'], 'Mèn gặp Bé.'.normalize('NFD')), ['Bé']);
});

test('tên có ký tự đặc biệt hoặc số vẫn khớp trọn từ', () => {
  assert.deepEqual(added(['Robot (X1)', 'Lính 1', 'Lính 2'], 'Robot (X1) đi cùng Lính 10 và lính 2.'), ['Robot (X1)', 'Lính 2']);
});
