const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { createFixture, makeClip, makeTone, log } = require('./helpers/videoEditFixture');
const { createProductExportService, buildDocument, warningOf } = require('../src/services/productExportService');
const { probeMedia } = require('../src/services/videoEditMedia');
const { getFfmpegPath } = require('../src/utils/ffmpegPath');

const SHOTS = [{ duration: 1, voice: 'Câu một', text: 'Chữ một' }, { duration: 1, voice: '', text: '' }, { duration: 1, voice: 'Câu ba', text: '' }];

function level(file, hz, from, sec) {
  const r = spawnSync(getFfmpegPath(), ['-hide_banner', '-ss', String(from), '-t', String(sec), '-i', file, '-af', `bandpass=f=${hz}:w=40,bandpass=f=${hz}:w=40,volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1] ?? -91);
}

function setup(t, { render } = {}) {
  const fx = createFixture();
  t.after(fx.cleanup);
  makeClip(path.join(fx.root, '[_MUA 1]/v.mp4'), { sec: 3, size: '180x320' });
  makeTone(path.join(fx.root, 'giong.mp3'), { sec: 0.6 });
  const items = [1, 2].map((id) => ({ script: { id }, shots: structuredClone(SHOTS), video: { status: 'done', path: '[_MUA 1]/v.mp4' } }));
  const spoken = [];
  const state = { voiceError: '' };
  const make = () => createProductExportService({
    db: fx.db, log, storageRoot: fx.root,
    media: { forScript: (id) => items.find((x) => x.script.id === Number(id)) },
    checkVoice: () => { if (state.voiceError) throw new Error(state.voiceError); },
    speak: async ({ text, voice }) => { spoken.push([voice, text]); return fs.readFileSync(path.join(fx.root, 'giong.mp3')); },
    render: render || (async ({ out }) => fs.writeFileSync(out, 'phim')),
  });
  const service = make();
  return { ...fx, items, spoken, state, service, make, board: () => service.attach({ scripts: items }) };
}

test('xuất thật: 1080×1920, 30 hình/giây, lời đúng cảnh, nhạc nhỏ xuống khi có lời', async (t) => {
  const { renderFilm } = require('../src/services/videoEditExport');
  const { root, service, board } = setup(t, { render: renderFilm });
  makeTone(path.join(root, 'nhac.mp3'), { sec: 1, hz: 300 }); // ngắn hơn video nên phải lặp
  await service.setMusic(fs.readFileSync(path.join(root, 'nhac.mp3')), 'Nhạc nền.mp3');
  service.saveSettings({ voice: 'Ngọc Huyền', captions: true, music_volume: 0.5 });
  service.start({ script_ids: [1] });
  await service.idle();
  const done = board().scripts[0].export;
  assert.equal(done.status, 'done', done.error_msg);
  assert.equal(done.warning, '');
  const file = path.join(root, done.path);
  const info = await probeMedia(file);
  assert.deepEqual([info.width, info.height], [1080, 1920]);
  assert.ok(Math.abs(info.duration - 3) < 0.1, `dài ${info.duration}`);
  assert.ok(level(file, 1000, 0.1, 0.4) > level(file, 1000, 1.2, 0.5) + 25, 'lời lạc sang cảnh không có lời');
  assert.ok(level(file, 1000, 2.1, 0.4) > level(file, 1000, 1.2, 0.5) + 25, 'cảnh 3 thiếu lời');
  assert.ok(level(file, 300, 1.2, 0.5) > level(file, 300, 0.2, 0.35) + 6, 'nhạc không nhỏ xuống khi có lời');
});

test('mặc định giữ tiếng nói của video, không gọi VieNeu, nhạc nhỏ xuống khi video có tiếng', async (t) => {
  const { renderFilm } = require('../src/services/videoEditExport');
  const { root, spoken, service, board } = setup(t, { render: renderFilm });
  makeClip(path.join(root, '[_MUA 1]/v.mp4'), { sec: 3, size: '180x320', speech: [[0, 1.5]] });
  makeTone(path.join(root, 'nhac.mp3'), { sec: 1, hz: 600 });
  await service.setMusic(fs.readFileSync(path.join(root, 'nhac.mp3')), 'a.mp3');
  service.start({ script_ids: [1] });
  await service.idle();
  const done = board().scripts[0].export;
  assert.equal(done.status, 'done', done.error_msg);
  assert.deepEqual(spoken, []);
  const file = path.join(root, done.path);
  assert.ok(level(file, 223, 0.3, 0.8) > -30, 'mất tiếng nói của video');
  assert.ok(level(file, 600, 2, 0.4) > level(file, 600, 0.5, 0.8) + 6, 'nhạc không nhỏ xuống');
});

test('không có lời vẫn trộn được nhạc', async (t) => {
  const { renderFilm } = require('../src/services/videoEditExport');
  const { root, items, service, board } = setup(t, { render: renderFilm });
  items[0].shots.forEach((x) => { x.voice = ''; });
  makeTone(path.join(root, 'nhac.mp3'), { sec: 1, hz: 300 });
  await service.setMusic(fs.readFileSync(path.join(root, 'nhac.mp3')), 'a.mp3');
  service.start({ script_ids: [1] });
  await service.idle();
  const done = board().scripts[0].export;
  assert.equal(done.status, 'done', done.error_msg);
  assert.ok(level(path.join(root, done.path), 300, 1, 0.5) > -40);
});

test('chỉ đọc lại câu đã đổi; đổi lời, giọng hay nhạc thì bản xuất thành bản cũ', async (t) => {
  const { root, items, spoken, service, board } = setup(t);
  service.saveSettings({ voice: 'Ngọc Huyền' });
  assert.equal(board().export.todo, 2);
  service.start({ script_ids: [1, 2] });
  assert.equal(board().export.busy, 2);
  await service.idle();
  assert.deepEqual(spoken, [['Ngọc Huyền', 'Câu một'], ['Ngọc Huyền', 'Câu ba']]);
  assert.equal(board().export.todo, 0);
  const first = board().scripts[0].export.path;

  items[0].shots[0].voice = 'Câu mới';
  assert.equal(board().scripts[0].export.stale, true);
  assert.equal(board().export.todo, 1);
  service.start({ script_ids: [1] });
  await service.idle();
  assert.equal(spoken.length, 3);
  assert.equal(fs.existsSync(path.join(root, first)), false);
  assert.equal(board().scripts[0].export.stale, false);

  // Chữ đang tắt thì sửa chữ không làm cũ bản xuất
  items[0].shots[0].text = 'Khác';
  assert.equal(board().scripts[0].export.stale, false);
  service.saveSettings({ voice: 'Hải Đăng' });
  assert.equal(board().export.todo, 2);
});

test('xuất hỏng thì giữ bản cũ và chạy tiếp video sau', async (t) => {
  let fail = false;
  const { root, service, board } = setup(t, { render: async ({ out }) => { if (fail) { fail = false; throw new Error('hỏng'); } fs.writeFileSync(out, 'x'); } });
  service.start({ script_ids: [1] });
  await service.idle();
  fail = true;
  service.start({ script_ids: [1, 2] });
  await service.idle();
  const [a, b] = board().scripts.map((x) => x.export);
  assert.deepEqual([a.status, a.error_msg, b.status], ['error', 'hỏng', 'done']);
  assert.ok(fs.existsSync(path.join(root, a.path)));
});

test('chưa có video, đang tạo lại video hoặc thiếu VieNeu thì không xuất', (t) => {
  const { items, state, service, board } = setup(t);
  items[0].video = null;
  items[1].video.status = 'running';
  assert.equal(board().export.todo, 0);
  assert.throws(() => service.start({ script_ids: [1, 2] }), /sẵn sàng/);
  items[1].video.status = 'done';
  state.voiceError = 'Chưa cài VieNeu';
  assert.equal(board().export.voice_error, '');
  service.saveSettings({ voice: 'Hải Đăng' });
  assert.throws(() => service.start({ script_ids: [2] }), /Chưa cài VieNeu/);
  assert.equal(board().export.voice_error, 'Chưa cài VieNeu');
});

test('dừng hàng chờ và mở lại app', async (t) => {
  const { db, service, make, board } = setup(t);
  service.start({ script_ids: [1, 2] });
  assert.deepEqual(service.stop({ script_ids: [1] }), { stopped: 0 });
  assert.deepEqual(service.stop({ script_ids: [2] }), { stopped: 1 });
  await service.idle();
  assert.deepEqual(board().scripts.map((x) => x.export?.status), ['done', undefined]);
  db.prepare("UPDATE product_exports SET status = 'running'").run();
  const again = make();
  again.resume();
  await again.idle();
  assert.equal(board().scripts[0].export.status, 'done');
});

test('từ chối tệp không phải nhạc và âm lượng sai', async (t) => {
  const { service } = setup(t);
  await assert.rejects(service.setMusic(Buffer.from('không phải nhạc'), 'a.mp3'), /không phải nhạc/);
  await assert.rejects(service.setMusic(Buffer.from('x'), 'a.exe'), /phải là/);
  assert.throws(() => service.saveSettings({ music_volume: 3 }), /Âm lượng/);
  assert.equal(service.settings().music, null);
});

test('báo khi lời quá dài so với cảnh', () => {
  const settings = { voice: 'Hải Đăng', captions: false, music: null };
  const doc = (sec) => buildDocument({ video: 'v.mp4', duration: 3, shots: SHOTS, voices: [null, null, { path: 'a.wav', sec }], settings });
  assert.equal(warningOf(doc(1.5)), '');
  assert.match(warningOf(doc(2)), /cảnh 3/);
});
