const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { planStoryEpisodes } = require('../src/services/storyGenerationService');

const existing = [
  { episode_number: 1, title: 'Một', script_content: 'nội dung 1' },
  { episode_number: 2, title: 'Hai', script_content: 'nội dung 2' },
  { episode_number: 3, title: 'Tập 3', script_content: '' },
];
const one = [{ episode: 1, title: 'Mới', content: 'truyện mới' }];
const summary = (r) => r.episodes.map((e) => [e.episode_number, e.script_content]);

describe('AI tạo kịch bản không làm mất tập cũ', () => {
  it('mặc định thêm sau tập cuối có nội dung, lấp vào tập đang trống', () => {
    const r = planStoryEpisodes(existing, one);
    assert.deepEqual(summary(r), [[1, 'nội dung 1'], [2, 'nội dung 2'], [3, 'truyện mới']]);
    assert.equal(r.firstNumber, 3);
  });
  it('dự án chưa có nội dung thì bắt đầu từ tập 1', () => {
    const r = planStoryEpisodes([], one);
    assert.deepEqual(summary(r), [[1, 'truyện mới']]);
    assert.equal(r.firstNumber, 1);
  });
  it('chỉ thay toàn bộ khi được yêu cầu', () => {
    assert.deepEqual(summary(planStoryEpisodes(existing, one, 'replace')), [[1, 'truyện mới']]);
  });
});
