const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { appendCostumeLock } = require('../src/services/imageService');

test('lời nhắc phân cảnh khoá trang phục của nhân vật có ảnh tham chiếu', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE characters (id INTEGER PRIMARY KEY, drama_id INTEGER, name TEXT, appearance TEXT, deleted_at TEXT);
    INSERT INTO characters VALUES (1, 7, 'Hạ', 'Nữ, 25 tuổi. Tóc đen dài. Trang phục giản dị: áo phông màu kem, quần vải tối màu. Dịu dàng.', NULL),
      (2, 7, 'Lâm', 'Nam, cao ráo.', NULL), (3, 8, 'Hạ', 'Trang phục áo đỏ.', NULL);`);
  const note = 'Image 1: scene background reference for "Đường"\nImage 2: character appearance reference for "Hạ" (current character image)';

  const out = appendCostumeLock(db, 7, 'Hạ bước đi', note);
  assert.ok(out.startsWith('Hạ bước đi'));
  assert.match(out, /Hạ \(Image 2\): Trang phục giản dị: áo phông màu kem, quần vải tối màu\./);
  assert.doesNotMatch(out, /Tóc đen|áo đỏ/);
  assert.strictEqual(appendCostumeLock(db, 7, out, note), out);
  assert.strictEqual(appendCostumeLock(db, 7, 'Cảnh trống', null), 'Cảnh trống');
});
