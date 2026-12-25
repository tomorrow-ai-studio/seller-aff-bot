const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const sceneService = require('../src/services/sceneService');
const { clearStoryboardPromptsIfStyleChanged } = require('../src/services/dramaService');

test('prompt cảnh đã lưu được dựng lại theo phong cách hiện tại', () => {
  for (const build of [sceneService.buildSceneFourViewImagePrompt, sceneService.buildSceneSingleImagePrompt]) {
    const old = build('Phong cách vẽ xuyên suốt mọi khung: anime\nQuán cà phê buổi sáng', 'anime', '');
    const fresh = sceneService.refreshSavedScenePrompt(old, build, 'webtoon', '');
    assert.strictEqual(fresh, build('Quán cà phê buổi sáng', 'webtoon', ''));
    assert.strictEqual(sceneService.refreshSavedScenePrompt('Tự viết', build, 'webtoon', ''), 'Tự viết');
  }
});

test('đổi phong cách phim thì bỏ prompt phân cảnh đã lưu, không đổi thì giữ', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE episodes (id INTEGER PRIMARY KEY, drama_id INTEGER);
    CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, polished_prompt TEXT, universal_segment_text TEXT);
    INSERT INTO episodes VALUES (1, 7), (2, 8);
    INSERT INTO storyboards (id, episode_id, polished_prompt) VALUES (1, 1, 'cũ'), (2, 2, 'phim khác');`);
  const all = () => db.prepare('SELECT polished_prompt p FROM storyboards ORDER BY id').all().map((r) => r.p);

  clearStoryboardPromptsIfStyleChanged(db, 7, { style: 'anime' }, { style: 'anime' });
  assert.deepStrictEqual(all(), ['cũ', 'phim khác']);
  clearStoryboardPromptsIfStyleChanged(db, 7, { style: 'anime' }, { style: 'realistic' });
  assert.deepStrictEqual(all(), [null, 'phim khác']);
});
