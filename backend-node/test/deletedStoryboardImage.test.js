const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { create } = require('../src/services/imageService');

test('không tạo ảnh cho phân cảnh đã bị xoá', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE storyboards (id INTEGER PRIMARY KEY, deleted_at TEXT);
    INSERT INTO storyboards VALUES (1, '2026-01-01');`);
  const log = { info() {}, warn() {}, error() {} };
  assert.throws(() => create(db, log, { storyboard_id: 1, drama_id: 1, prompt: 'x' }), /Phân cảnh không tồn tại/);
  assert.throws(() => create(db, log, { storyboard_id: 99, drama_id: 1, prompt: 'x' }), /Phân cảnh không tồn tại/);
});
