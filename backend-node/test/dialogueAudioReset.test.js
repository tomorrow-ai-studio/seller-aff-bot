const { it } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { runMigrationsAndEnsure } = require('../src/db/migrate');
const storyboardService = require('../src/services/storyboardService');

const log = { info() {}, warn() {}, error() {}, debug() {} };

it('đổi lời thoại thì bỏ tệp tiếng cũ, lưu lại y nguyên thì giữ', () => {
  const db = new Database(':memory:');
  runMigrationsAndEnsure(db);
  const now = new Date().toISOString();
  db.prepare("INSERT INTO dramas (id, title, created_at, updated_at) VALUES (1, 'Phim', ?, ?)").run(now, now);
  db.prepare("INSERT INTO episodes (id, drama_id, episode_number, title, status, created_at, updated_at) VALUES (1, 1, 1, 'Tập 1', 'draft', ?, ?)").run(now, now);
  db.prepare("INSERT INTO storyboards (episode_id, storyboard_number, dialogue, audio_local_path, created_at, updated_at) VALUES (1, 1, 'A: \"Cũ.\"', 'voice.mp3', ?, ?)").run(now, now);
  const audio = () => db.prepare('SELECT audio_local_path a FROM storyboards').get().a;

  storyboardService.updateStoryboard(db, log, 1, { dialogue: 'A: "Cũ."' });
  assert.equal(audio(), 'voice.mp3');
  storyboardService.updateStoryboard(db, log, 1, { dialogue: 'A: "Mới."' });
  assert.equal(audio(), null);
});
