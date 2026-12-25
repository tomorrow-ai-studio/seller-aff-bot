const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { fillEpisodeNarration } = require('../src/services/narrationService');

const log = { info() {}, warn() {}, error() {}, debug() {} };
let db;
const narr = (id) => db.prepare('SELECT narration FROM storyboards WHERE id = ?').get(id).narration;

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, storyboard_number INTEGER,
    title TEXT, description TEXT, action TEXT, result TEXT, dialogue TEXT, narration TEXT, duration INTEGER,
    image_url TEXT, video_url TEXT, updated_at TEXT, deleted_at TEXT)`);
  const add = db.prepare('INSERT INTO storyboards (id, episode_id, storyboard_number, action, dialogue, narration, duration, video_url, deleted_at) VALUES (?,?,?,?,?,?,?,?,?)');
  add.run(1, 9, 1, 'Kinh đô đông vui', null, null, 10, '/static/a.mp4', null);
  add.run(2, 9, 2, 'Mỵ Nương đi dạo', 'Mỵ Nương: Đẹp quá', '', 5, null, null);
  add.run(3, 9, 3, 'Đã có lời', null, 'Lời tôi tự sửa', 5, null, null);
  add.run(4, 9, 4, 'Đã xoá', null, null, 5, null, '2026-01-01');
  add.run(5, 8, 1, 'Tập khác', null, null, 5, null, null);
});

describe('fillEpisodeNarration', () => {
  it('chỉ viết cho cảnh chưa có lời, gửi kèm lời thoại và giới hạn độ dài theo thời lượng', async () => {
    let sent;
    const generate = async (userPrompt) => {
      sent = userPrompt;
      return '```json\n[{"so":1,"loi":"Kinh đô rộn ràng."},{"so":2,"loi":"Nàng khen cảnh đẹp."},{"so":3,"loi":"Không được ghi đè"}]\n```';
    };
    const r = await fillEpisodeNarration(db, log, 9, { generate });
    assert.deepEqual(r, { total: 3, written: 2, missing: 0 });
    assert.equal(narr(1), 'Kinh đô rộn ràng.');
    assert.equal(narr(2), 'Nàng khen cảnh đẹp.');
    assert.equal(narr(3), 'Lời tôi tự sửa');
    assert.equal(narr(4), null);
    assert.equal(narr(5), null);
    assert.match(sent, /Mỵ Nương: Đẹp quá/);
    assert.match(sent, /tối đa 30 tiếng/);
    assert.match(sent, /tối đa 15 tiếng/);
    assert.equal(db.prepare('SELECT video_url FROM storyboards WHERE id = 1').get().video_url, '/static/a.mp4');
  });

  it('báo số cảnh AI bỏ sót', async () => {
    const r = await fillEpisodeNarration(db, log, 9, { generate: async () => '[{"so":1,"loi":"Một."}]' });
    assert.deepEqual(r, { total: 3, written: 1, missing: 1 });
  });

  it('không gọi AI khi mọi cảnh đã có lời', async () => {
    db.prepare("UPDATE storyboards SET narration = 'x'").run();
    const r = await fillEpisodeNarration(db, log, 9, { generate: async () => assert.fail('không được gọi') });
    assert.deepEqual(r, { total: 3, written: 0, missing: 0 });
  });

  it('AI trả nội dung không đọc được thì báo lỗi', async () => {
    await assert.rejects(fillEpisodeNarration(db, log, 9, { generate: async () => 'xin lỗi' }), /không trả về lời thuyết minh/);
  });

  it('tập không có phân cảnh thì báo lỗi', async () => {
    await assert.rejects(fillEpisodeNarration(db, log, 77, { generate: async () => '[]' }), /chưa có phân cảnh/);
  });
});

describe('fillNarrationAfterGeneration', () => {
  const { fillNarrationAfterGeneration } = require('../src/services/narrationService');

  it('viết tiếp cho tới khi đủ lời', async () => {
    const answers = ['[{"so":1,"loi":"Một."}]', '[{"so":2,"loi":"Hai."}]'];
    await fillNarrationAfterGeneration(db, log, 9, true, { generate: async () => answers.shift() });
    assert.equal(narr(1), 'Một.');
    assert.equal(narr(2), 'Hai.');
  });

  it('không bật ô lời dẫn thì không gọi AI', async () => {
    await fillNarrationAfterGeneration(db, log, 9, false, { generate: async () => assert.fail('không được gọi') });
    assert.equal(narr(1), null);
  });

  it('AI lỗi cũng không làm hỏng việc tạo phân cảnh', async () => {
    await assert.doesNotReject(
      fillNarrationAfterGeneration(db, log, 9, 'true', { generate: async () => { throw new Error('hết hạn mức'); } })
    );
  });
});
