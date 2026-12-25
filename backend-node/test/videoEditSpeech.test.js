const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createFixture, makeClip, log } = require('./helpers/videoEditFixture');
const { createVideoEditService } = require('../src/services/videoEditService');
const { speechSpans, placeLines } = require('../src/services/videoEditSpeech');

// Lời và các đoạn có tiếng đo được ở hai video thật
const THOAI = 'Sao chú mày ăn ở cẩu thả quá như thế! Nhà cửa đâu mà tuềnh toàng.';
const DAN = 'Dế Mèn vốn tự đắc, vừa thấy căn hang của người hàng xóm đã buông ngay lời chê trách.';
const DAN_TRUOC = [[0.3, 1.45], [1.74, 4.35], [4.82, 7.2], [7.68, 9.25]];
const MO_DAU = 'Bên bờ đầm, hai chú dế sống cạnh nhau. Một chú cường tráng ngạo nghễ, một chú ốm yếu sống trong căn hang xiêu vẹo.';
const MO_DAU_TIENG = [[0, 0.85], [1.2, 2.5], [3, 4.27], [4.64, 6.78]];

const near = (got, want, message) => assert.ok(Math.abs(got - want) <= 0.15, `${message}: ${got} thay vì ${want}`);
function span(cue, from, to) {
  near(cue.at, from, 'bắt đầu');
  near(cue.at + cue.len, to, 'kết thúc');
}

async function withScene(scene, fn) {
  const fx = createFixture();
  try {
    makeClip(path.join(fx.root, 'a.mp4'), { sec: 10, speech: scene.speech });
    fx.db.prepare('UPDATE storyboards SET dialogue = ?, narration = ? WHERE id = 11').run(scene.dialogue || null, scene.narration || null);
    await fn({ ...fx, service: createVideoEditService({ db: fx.db, log, storageRoot: fx.root }) });
  } finally {
    fx.cleanup();
  }
}

test('nhận ra các đoạn có tiếng trên nền ồn; tiếng liền mạch là một đoạn', () => {
  const step = 0.02;
  const levels = Array.from({ length: 250 }, (_, i) => ((i >= 50 && i < 100) || (i >= 125 && i < 200) ? -20 : -45));
  levels[70] = -45; // phụ âm tắc, không phải chỗ nghỉ
  levels[230] = -20; // tiếng tách
  const spans = speechSpans(levels, step);
  assert.equal(spans.length, 2);
  span({ at: spans[0][0], len: spans[0][1] - spans[0][0] }, 1, 2);
  span({ at: spans[1][0], len: spans[1][1] - spans[1][0] }, 2.5, 4);
  assert.deepEqual(speechSpans(Array(100).fill(-20), step), [[0, 2]]);
  assert.deepEqual(speechSpans([], step), []);
});

test('tiếng nền sau câu nói không kéo dài câu; người nói nhỏ hơn vẫn được nhận', () => {
  const level = (t) => {
    if (t < 1) return -14; // người thứ nhất
    if (t < 1.8) return -32; // tiếng nền dâng lên ngay sau câu
    if (t < 2.2) return -50;
    if (t < 3.2) return -24; // người thứ hai nói nhỏ hơn
    if (t > 4 && t < 4.2) return -33; // tiếng động rời
    return -50;
  };
  const spans = speechSpans(Array.from({ length: 250 }, (_, i) => level(i * 0.02 + 0.01)), 0.02);
  assert.equal(spans.length, 2);
  near(spans[0][1], 1, 'hết câu một');
  near(spans[1][0], 2.2, 'vào câu hai');
  near(spans[1][1], 3.2, 'hết câu hai');
});

test('xếp lời theo thứ tự nói thật, dù lời dẫn nằm trước hay sau thoại', () => {
  const lines = [{ line: 'd0', text: THOAI }, { line: 'n', text: DAN }];
  const [thoai, dan] = placeLines(lines, DAN_TRUOC);
  span(dan, 0.3, 4.35);
  span(thoai, 4.82, 9.25);
  const [thoaiTruoc, danSau] = placeLines(lines, [[0.3, 2.7], [3.2, 4.75], [5.3, 6.4], [6.7, 9.3]]);
  span(thoaiTruoc, 0.3, 4.75);
  span(danSau, 5.3, 9.3);
});

test('thoại nhiều câu giữ thứ tự; tiếng liền mạch thì chia theo số chữ', () => {
  const lines = [{ line: 'd0', text: 'Chào bạn.' }, { line: 'd1', text: 'Chào An, dạo này thế nào?' }];
  const [a, b] = placeLines(lines, [[1, 1.6], [2.4, 4]]);
  span(a, 1, 1.6);
  span(b, 2.4, 4);
  const [c, d] = placeLines(lines, [[0, 4]]);
  span(c, 0, 1);
  span(d, 1, 4);
});

test('bản dựng mới: câu bắt đầu và kết thúc đúng lúc có tiếng', async () => {
  await withScene({ narration: MO_DAU, speech: MO_DAU_TIENG }, async ({ service }) => {
    const { document } = await service.get(5);
    span(document.cues[0], 0, 6.78);
  });
  await withScene({ dialogue: `Dế Mèn: "${THOAI}"`, narration: DAN, speech: DAN_TRUOC }, async ({ service }) => {
    const { cues } = (await service.get(5)).document;
    span(cues.find((q) => q.line === 'n'), 0.3, 4.35);
    span(cues.find((q) => q.line === 'd0'), 4.82, 9.25);
  });
});

test('khớp lại mốc của bản dựng cũ: giữ lời đã sửa, câu tự thêm và câu lồng giọng', () => withScene(
  { dialogue: `Dế Mèn: "${THOAI}"`, narration: DAN, speech: DAN_TRUOC },
  async ({ service }) => {
    const { revision, document } = await service.get(5);
    const [thoai, dan] = ['d0', 'n'].map((l) => document.cues.find((q) => q.line === l));
    Object.assign(thoai, { at: 0, len: 4 });
    Object.assign(dan, { at: 4, len: 6, text: DAN.replace('ngay', 'luôn') });
    const added = { id: 'them', clip_id: document.clips[0].id, at: 9.4, len: 0.5, text: 'Câu mới' };
    const long = document.cues.find((q) => q.clip_id === document.clips[1].id);
    // Cảnh đã chia đôi ở giây 4,6: câu thoại phải về nửa sau
    const half = { ...document.clips[0], id: 'nua', in: 4.6 };
    document.clips[0].out = 4.6;
    document.clips.splice(1, 0, half);
    const saved = service.save(5, revision, { ...document, cues: [...document.cues, added] });
    const after = await service.retime(5, saved.revision);
    const find = (id) => after.document.cues.find((q) => q.id === id);
    span(find(dan.id), 0.3, 4.35);
    span(find(thoai.id), 4.82, 9.25);
    assert.equal(find(thoai.id).clip_id, 'nua');
    assert.match(find(dan.id).text, /buông luôn/);
    assert.deepEqual([find('them').at, find('them').len], [9.4, 0.5]);
    assert.deepEqual([find(long.id).at, find(long.id).len], [long.at, long.len]);
    await assert.rejects(service.retime(5, saved.revision), (e) => e.code === 'CONFLICT');
  },
));

test('câu đã tách đôi khớp lại theo đúng nửa của nó', () => withScene({ narration: MO_DAU, speech: MO_DAU_TIENG }, async ({ service }) => {
  const { revision, document } = await service.get(5);
  const q = document.cues[0];
  const [first, second] = MO_DAU.split(/(?<=nhau\.) /);
  const halves = [{ ...q, text: first, at: 0, len: 5 }, { ...q, id: 'sau', text: second, at: 5, len: 5 }];
  const saved = service.save(5, revision, { ...document, cues: [...halves, ...document.cues.slice(1)] });
  const { cues } = (await service.retime(5, saved.revision)).document;
  span(cues.find((x) => x.id === q.id), 0, 2.5);
  span(cues.find((x) => x.id === 'sau'), 3, 6.78);
}));

test('video tạo lại: câu theo tiếng của video mới', () => withScene({ narration: MO_DAU, speech: MO_DAU_TIENG }, async ({ db, root, service }) => {
  const { revision } = await service.get(5);
  makeClip(path.join(root, 'a2.mp4'), { sec: 10, speech: MO_DAU_TIENG.map(([a, b]) => [a + 2, b + 2]) });
  db.prepare("UPDATE storyboards SET local_path = 'a2.mp4', video_url = 'a2.mp4' WHERE id = 11").run();
  span((await service.sync(5, revision)).document.cues[0], 2, 8.78);
}));

test('câu bị kéo sang cảnh bên cạnh trở về đúng cảnh của nó', () => withScene({ narration: MO_DAU, speech: MO_DAU_TIENG }, async ({ db, root, service }) => {
  makeClip(path.join(root, 'b.mp4'), { sec: 10, speech: DAN_TRUOC });
  db.prepare("UPDATE storyboards SET dialogue = ?, narration = ?, local_path = 'b.mp4', video_url = 'b.mp4' WHERE id = 12").run(`Dế Mèn: "${THOAI}"`, DAN);
  const { revision, document } = await service.get(5);
  const [first, second] = document.clips;
  const dan = document.cues.find((q) => q.clip_id === second.id && q.line === 'n');
  Object.assign(dan, { clip_id: first.id, at: 9, len: 14, text: DAN.replace('ngay', 'luôn') });
  const saved = service.save(5, revision, document);
  const { cues } = (await service.retime(5, saved.revision)).document;
  const after = cues.find((q) => q.id === dan.id);
  assert.equal(after.clip_id, second.id);
  span(after, 0.3, 4.35);
  span(cues.find((q) => q.clip_id === first.id && q.line === 'n'), 0, 6.78);
}));
