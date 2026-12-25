const test = require('node:test');
const assert = require('node:assert');
const { buildUniversalSegmentUserPromptBundle } = require('../src/services/universalSegmentPromptBundle');

const db = {
  prepare: (sql) => ({
    get: () => (/FROM storyboards\b/i.test(sql) ? { id: 1, episode_id: 1, action: 'Cô gắp thức ăn', duration: 5 } : undefined),
    all: () => [],
  }),
};

test('không có ảnh tham chiếu: dòng 3 phải là câu mô tả, không phải lời dặn AI', () => {
  const built = buildUniversalSegmentUserPromptBundle(db, 1, { force_without_reference_images: true }, {});
  assert.strictEqual(built.ok, true, built.message);
  const lines = built.userPrompt.split('\n');
  const line3 = lines[lines.findIndex((l) => l.startsWith('LINE3_REQUIRED')) + 1];
  assert.doesNotMatch(line3, /hãy|@ảnh|không bịa/i);
  assert.match(line3, /nhất quán/);
});
