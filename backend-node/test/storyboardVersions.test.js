const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrationsAndEnsure } = require('../src/db/migrate');
const { listStoryboardVersions, restoreStoryboardVersion } = require('../src/services/storyboardVersions');

const T1 = '2026-01-01T00:00:00.000Z';
const T2 = '2026-01-02T00:00:00.000Z';
let db;

function add(ep, n, deletedAt = null) {
  return db.prepare(
    'INSERT INTO storyboards (episode_id, storyboard_number, title, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(ep, n, `ep${ep}-${n}-${deletedAt || 'nay'}`, T1, T1, deletedAt).lastInsertRowid;
}
const current = () => db.prepare('SELECT title FROM storyboards WHERE episode_id = 1 AND deleted_at IS NULL ORDER BY storyboard_number').all().map((r) => r.title);

beforeEach(() => {
  db = new Database(':memory:');
  runMigrationsAndEnsure(db);
  for (const id of [1, 2]) {
    db.prepare("INSERT INTO dramas (id, title, created_at, updated_at) VALUES (?, 'P', ?, ?)").run(id, T1, T1);
    db.prepare("INSERT INTO episodes (id, drama_id, episode_number, title, status, created_at, updated_at) VALUES (?, 1, ?, 'T', 'draft', ?, ?)").run(id, id, T1, T1);
  }
});

describe('bản phân cảnh trước', () => {
  it('gom theo lần tạo lại, mới nhất trước, bỏ qua cảnh xoá lẻ, đếm cả ảnh', () => {
    const a = add(1, 1, T1); add(1, 2, T1); add(1, 3, T1);
    add(1, 1, T2); add(1, 2, T2);
    add(1, 9, '2026-01-03T00:00:00.000Z');
    add(2, 1, T1); add(2, 2, T1);
    db.prepare("INSERT INTO image_generations (storyboard_id, drama_id, provider, prompt, status, created_at, updated_at) VALUES (?, 1, 'x', 'x', 'completed', ?, ?)").run(a, T1, T1);
    assert.deepEqual(listStoryboardVersions(db, 1), [
      { deleted_at: T2, scene_count: 2, image_count: 0, video_count: 0 },
      { deleted_at: T1, scene_count: 3, image_count: 1, video_count: 0 },
    ]);
  });

  it('khôi phục đổi chỗ với bản đang dùng, làm lại được', () => {
    add(1, 1, T1); add(1, 2, T1);
    add(1, 1); add(1, 2);
    assert.deepEqual(restoreStoryboardVersion(db, 1, T1), { restored: 2, replaced: 2 });
    assert.deepEqual(current(), [`ep1-1-${T1}`, `ep1-2-${T1}`]);
    const [v] = listStoryboardVersions(db, 1);
    restoreStoryboardVersion(db, 1, v.deleted_at);
    assert.deepEqual(current(), ['ep1-1-nay', 'ep1-2-nay']);
  });

  it('bản không có thật thì báo lỗi và giữ nguyên bản đang dùng', () => {
    add(1, 1); add(1, 2);
    assert.throws(() => restoreStoryboardVersion(db, 1, T2), /Không tìm thấy/);
    assert.equal(current().length, 2);
  });

  it('không khôi phục khi đang tạo phân cảnh', () => {
    add(1, 1, T1); add(1, 2, T1);
    require('../src/services/taskService').createTask(db, { info() {} }, 'storyboard_generation', '1');
    assert.throws(() => restoreStoryboardVersion(db, 1, T1), /đang tạo phân cảnh/);
  });
});
