const test = require('node:test');
const assert = require('node:assert');
const Database = require('better-sqlite3');
const { applyFilmStyleLine, buildFallbackUniversalMultiBeatText } = require('../src/services/universalOmniMultiBeatFormat');
const { filmStyleForLine } = require('../src/utils/dramaStyleMerge');
const promptI18n = require('../src/services/promptI18n');
const { buildUniversalSegmentUserPromptBundle } = require('../src/services/universalSegmentPromptBundle');
const { deriveStoryboardFieldsFromAi } = require('../src/services/episodeStoryboardService');
const { clearStoryboardPromptsIfStyleChanged } = require('../src/services/dramaService');

const LABEL = 'Phong cách và thể loại hình ảnh:';
const HARD_CODED = /người thật tả thực/;
const film2d = { style: '2d animation', metadata: '{}' };
const filmReal = { style: 'realistic', metadata: '{}' };
const body = 'Tạo một video gồm 1 phân cảnh sau.\nDòng ba\nPhân cảnh 1: 5 giây: Dế Mèn bước ra.';

test('phong cách phim lấy từ mô tả tiếng Việt, bỏ chữ "Phong cách" bị lặp', () => {
  assert.match(filmStyleForLine(film2d), /^hoạt hình 2D, /);
  assert.strictEqual(filmStyleForLine({ style: 'custom', metadata: { style_prompt_zh: 'tranh sáp màu\ntrẻ em.' } }), 'tranh sáp màu trẻ em');
  assert.strictEqual(filmStyleForLine({ style: 'custom', metadata: '{}' }), '');
});

test('phim hoạt hình: gỡ thẻ người thật, đưa phong cách phim lên đầu, giữ thể loại và tông màu', () => {
  const style = filmStyleForLine(film2d);
  const src = `${LABEL} người thật tả thực, phong cách điện ảnh, chất lượng HD, côn trùng nhân cách hoá, tông xanh lam\n${body}`;
  const out = applyFilmStyleLine(src, style);
  assert.strictEqual(out, `${LABEL} ${style}, côn trùng nhân cách hoá, tông xanh lam\n${body}`);
  assert.strictEqual(applyFilmStyleLine(out, style), out, 'chạy lại không được lặp');
});

test('văn bản đã gộp một dòng vẫn sửa đúng, không nuốt phần sau', () => {
  const flat = `${LABEL} người thật tả thực, chất lượng HD ${body.replace(/\n/g, ' ')}`;
  assert.strictEqual(applyFilmStyleLine(flat, 'tranh sáp'), `${LABEL} tranh sáp ${body.replace(/\n/g, ' ')}`);
});

test('thiếu dòng phong cách thì thêm, không phải khối nhiều phân cảnh con thì để nguyên', () => {
  assert.strictEqual(applyFilmStyleLine(body, 'tranh sáp'), `${LABEL} tranh sáp\n${body}`);
  assert.strictEqual(applyFilmStyleLine('Chủ thể: @nhân_vật1', 'tranh sáp'), 'Chủ thể: @nhân_vật1');
  assert.strictEqual(applyFilmStyleLine(`${LABEL} x\n${body}`, ''), `${LABEL} x\n${body}`);
});

test('phim tả thực vẫn giữ phong cách tả thực đã chọn', () => {
  const style = filmStyleForLine(filmReal);
  const out = applyFilmStyleLine(`${LABEL} người thật tả thực, chính kịch\n${body}`, style);
  assert.match(out, /nhiếp ảnh siêu thực/);
  assert.match(out, /, chính kịch\n/);
});

test('bản dự phòng và mọi lời dặn AI không còn ghi cứng người thật', () => {
  assert.doesNotMatch(buildFallbackUniversalMultiBeatText({}, { durationSec: 5 }, 'hoạt hình 2D'), HARD_CODED);
  for (const language of ['zh', 'en']) {
    const suffix = promptI18n.getStoryboardUniversalOmniModeSuffix({ app: { language } }, 'hoạt hình 2D, nét đậm');
    assert.doesNotMatch(suffix, HARD_CODED);
    assert.ok(suffix.includes(`${LABEL} hoạt hình 2D, nét đậm`));
  }
  assert.doesNotMatch(promptI18n.getUniversalOmniSegmentPrompt(), HARD_CODED);
  assert.doesNotMatch(promptI18n.getUniversalOmniPolishPrompt(), HARD_CODED);
});

test('tạo/trau chuốt từng cảnh: gửi đúng phong cách phim và trả về để ép lại sau khi AI viết', () => {
  const rows = [
    [/FROM storyboards\b/i, { id: 1, episode_id: 1, action: 'Dế Mèn đi', duration: 5 }],
    [/SELECT drama_id FROM episodes/i, { drama_id: 8 }],
    [/FROM dramas\b/i, { title: 'Dế Mèn', ...film2d }],
  ];
  const db = { prepare: (sql) => ({ get: () => rows.find(([re]) => re.test(sql))?.[1], all: () => [] }) };
  const built = buildUniversalSegmentUserPromptBundle(db, 1, { force_without_reference_images: true }, {});
  assert.strictEqual(built.filmStyle, filmStyleForLine(film2d));
  assert.ok(built.userPrompt.includes(`STYLE_LINE_REQUIRED: ${LABEL} ${built.filmStyle}`));
});

test('tạo phân cảnh hàng loạt: AI viết người thật cũng bị thay bằng phong cách phim', () => {
  const d = deriveStoryboardFieldsFromAi(
    { shot_number: 1, duration: 5, universal_segment_text: `${LABEL} người thật tả thực, đồng quê\n${body}` },
    'anime', '16:9', { universalOmni: true, filmStyle: 'hoạt hình 2D' }
  );
  assert.ok(d.universalSegmentText.startsWith(`${LABEL} hoạt hình 2D, đồng quê`), d.universalSegmentText);
});

test('đổi phong cách phim thì dòng phong cách của cảnh toàn năng đổi theo, phim khác giữ nguyên', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE episodes (id INTEGER PRIMARY KEY, drama_id INTEGER);
    CREATE TABLE storyboards (id INTEGER PRIMARY KEY, episode_id INTEGER, polished_prompt TEXT, universal_segment_text TEXT);
    INSERT INTO episodes VALUES (1, 7), (2, 8);`);
  const old = `${LABEL} ${filmStyleForLine(film2d)}, đồng quê\n${body}`;
  const ins = db.prepare('INSERT INTO storyboards VALUES (?, ?, NULL, ?)');
  ins.run(1, 1, old);
  ins.run(2, 2, old);
  ins.run(3, 1, null);
  clearStoryboardPromptsIfStyleChanged(db, 7, film2d, { style: 'cartoon', metadata: '{}' });
  const get = (id) => db.prepare('SELECT universal_segment_text t FROM storyboards WHERE id = ?').get(id).t;
  assert.strictEqual(get(1), `${LABEL} ${filmStyleForLine({ style: 'cartoon' })}, đồng quê\n${body}`);
  assert.strictEqual(get(2), old);
  assert.strictEqual(get(3), null);
});
