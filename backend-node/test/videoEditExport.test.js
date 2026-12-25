const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { spawnSync } = require('child_process');
const { createFixture, makeClip, makeTone, log } = require('./helpers/videoEditFixture');
const { createVideoEditService } = require('../src/services/videoEditService');
const { createVideoEditExporter } = require('../src/services/videoEditExport');
const { probeMedia } = require('../src/services/videoEditMedia');
const { getFfmpegPath } = require('../src/utils/ffmpegPath');
const taskService = require('../src/services/taskService');

/** Độ lớn (dB) của một tần số trong khoảng [from, from+sec] */
function level(file, hz, from, sec) {
  const r = spawnSync(getFfmpegPath(), ['-hide_banner', '-ss', String(from), '-t', String(sec), '-i', file, '-af', `bandpass=f=${hz}:w=40,bandpass=f=${hz}:w=40,volumedetect`, '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(/mean_volume: (-?[\d.]+) dB/.exec(r.stderr)?.[1] ?? -91);
}

/** Màu RGB trung bình của một vùng (tỉ lệ 0..1) tại giây t */
function pixel(file, t, x, y) {
  const r = spawnSync(getFfmpegPath(), ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=8:8:iw*${x}:ih*${y},scale=1:1`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [...r.stdout];
}

async function withExport(fn) {
  const fx = createFixture();
  try {
    const service = createVideoEditService({ db: fx.db, log, storageRoot: fx.root });
    const exporter = createVideoEditExporter({ db: fx.db, log, storageRoot: fx.root, service });
    const edit = await service.get(5);
    const exportDoc = async (doc, options) => {
      const saved = service.save(5, (await service.get(5)).revision, doc);
      const started = exporter.start(5, saved.revision, options);
      await started.done;
      const task = taskService.getTask(fx.db, started.task_id);
      const result = task.result ? JSON.parse(task.result) : null;
      return { task, result, file: result && path.join(fx.root, result.video_url) };
    };
    await fn({ ...fx, service, exporter, doc: edit.document, exportDoc });
  } finally {
    fx.cleanup();
  }
}

test('xuất đủ cảnh, đúng thời lượng, giữ tiếng gốc, trộn giọng đọc, cập nhật tập', () => withExport(async ({ db, doc, exportDoc }) => {
  doc.subtitle.enabled = false;
  const { task, file, result } = await exportDoc(doc);
  assert.equal(task.status, 'completed', task.error);
  const info = await probeMedia(file);
  assert.ok(Math.abs(info.duration - 5) < 0.15, `dài ${info.duration}`);
  assert.deepEqual([info.width, info.height], [320, 180]);
  assert.ok(level(file, 440, 0.3, 1.2) > -30, 'cảnh 1 mất tiếng gốc');
  assert.ok(level(file, 1000, 2.2, 0.6) > -30, 'cảnh 2 thiếu giọng đọc');
  assert.ok(level(file, 1000, 0.3, 1.2) < -45, 'giọng đọc lạc sang cảnh 1');
  assert.ok(pixel(file, 1, 0.5, 0.5)[0] > 150);
  assert.ok(pixel(file, 3, 0.5, 0.5)[2] > 150);
  assert.equal(db.prepare('SELECT video_url FROM episodes WHERE id = 5').get().video_url, result.video_url);
  const merge = db.prepare('SELECT * FROM video_merges WHERE episode_id = 5').get();
  assert.deepEqual([merge.status, merge.merged_url, merge.provider], ['completed', result.video_url, 'studio']);
}));

test('đổi thứ tự, cắt, tốc độ, khung dọc, lật gương đều có trong tệp', () => withExport(async ({ doc, exportDoc }) => {
  doc.clips.reverse();
  doc.clips[0].in = 1;
  doc.cut.speed = 2;
  doc.picture = { aspect: '9:16', fit: 'contain', watermark: '' };
  doc.subtitle.enabled = false;
  const { file } = await exportDoc(doc);
  const info = await probeMedia(file);
  assert.ok(Math.abs(info.duration - 2) < 0.15, `dài ${info.duration}`);
  assert.deepEqual([info.width, info.height], [1080, 1920]);
  assert.ok(pixel(file, 0.5, 0.5, 0.5)[2] > 150, 'cảnh xanh phải lên trước');
  assert.ok(pixel(file, 0.5, 0.5, 0.05).every((v) => v < 30), 'khung dọc phải có viền đen');
  assert.ok(level(file, 440, 1.2, 0.6) > -30, 'tăng tốc vẫn giữ cao độ');
}));

test('âm lượng, tắt tiếng cảnh và tự hạ tiếng gốc có tác dụng', () => withExport(async ({ root, doc, exportDoc }) => {
  doc.subtitle.enabled = false;
  makeTone(path.join(root, 'audio/v.mp3'), { sec: 1, hz: 1000 });
  doc.clips = [doc.clips[0]];
  Object.assign(doc.cues[0], { at: 1, len: 1, dub: true, audio_path: 'audio/v.mp3', audio_sec: 1 });
  doc.cues = [doc.cues[0]];
  const ducked = (await exportDoc(doc)).file;
  assert.ok(level(ducked, 440, 0.2, 0.6) - level(ducked, 440, 1.3, 0.5) > 6, 'tiếng gốc chưa hạ khi có giọng');
  doc.audio.duck = false;
  doc.audio.original = 0.25;
  const quiet = (await exportDoc(doc)).file;
  assert.ok(level(ducked, 440, 0.2, 0.6) - level(quiet, 440, 0.2, 0.6) > 9, 'âm lượng gốc không đổi');
  doc.clips[0].muted = true;
  assert.ok(level((await exportDoc(doc)).file, 440, 0.2, 0.6) < -60, 'tắt tiếng cảnh không có tác dụng');
}));

test('phụ đề, watermark và chuyển cảnh hiện trên hình', () => withExport(async ({ doc, exportDoc }) => {
  doc.clips = [doc.clips[1]];
  doc.cues = [{ ...doc.cues[2], at: 0, len: 3, text: 'MMMMMMMM' }];
  doc.picture = { aspect: '16:9' };
  const whiteIn = (file, y0) => {
    const r = spawnSync(getFfmpegPath(), ['-v', 'error', '-ss', '1.5', '-i', file, '-frames:v', '1', '-vf', `crop=iw:ih/5:0:ih*${y0}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1e8 });
    return r.stdout.filter((v) => v > 200).length;
  };
  const withText = (await exportDoc(doc)).file;
  assert.ok(whiteIn(withText, 0.78) > 500, 'không thấy phụ đề');
  assert.equal(whiteIn(withText, 0), 0);
  doc.subtitle.enabled = false;
  doc.picture = { aspect: '16:9', watermark: 'KENH TOI', watermark_pos: 'tr' };
  doc.cut.join = { type: 'black', sec: 1 };
  const marked = (await exportDoc(doc)).file;
  assert.equal(whiteIn(marked, 0.78), 0);
  assert.ok(whiteIn(marked, 0) > 50, 'không thấy watermark');
}));

test('xuất riêng một đoạn không thay phim của tập', () => withExport(async ({ db, doc, exportDoc }) => {
  const { file, result } = await exportDoc(doc, { from: 1, to: 3 });
  assert.ok(Math.abs((await probeMedia(file)).duration - 2) < 0.15);
  assert.equal(result.partial, true);
  assert.equal(db.prepare('SELECT video_url FROM episodes WHERE id = 5').get().video_url, 'cu.mp4');
}));

test('lỗi hoặc huỷ thì giữ phim cũ, nói rõ cảnh hỏng', () => withExport(async ({ db, root, service, exporter, doc, exportDoc }) => {
  const fs = require('fs');
  const { revision } = await service.get(5);
  const running = exporter.start(5, revision);
  assert.throws(() => exporter.start(5, revision), /đang xuất/);
  taskService.cancelTask(db, log, running.task_id);
  await running.done;
  assert.equal(taskService.getTask(db, running.task_id).status, 'failed');
  fs.writeFileSync(path.join(root, 'b.mp4'), 'hỏng');
  const { task } = await exportDoc(doc);
  assert.equal(task.status, 'failed');
  assert.match(task.error, /[Cc]ảnh 2/);
  assert.equal(db.prepare('SELECT video_url FROM episodes WHERE id = 5').get().video_url, 'cu.mp4');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM video_merges').get().n, 0);
}));

test('chỗ nối: hoà, chỉ nối tiếng, qua đen, cắt thẳng; phim không ngắn đi', () => withExport(async ({ root, doc, exportDoc }) => {
  makeClip(path.join(root, 'b.mp4'), { sec: 3, color: 'blue', toneHz: 1500 });
  Object.assign(doc.clips[0], { out: 1 });
  Object.assign(doc.clips[1], { out: 2, has_audio: true });
  doc.cues = [];
  doc.subtitle.enabled = false;
  const run = async (join, patch = {}) => {
    doc.cut.join = join;
    const { task, file } = await exportDoc({ ...doc, clips: [{ ...doc.clips[0], ...patch }, doc.clips[1]] });
    assert.equal(task.status, 'completed', task.error);
    const { duration } = await probeMedia(file);
    assert.ok(Math.abs(duration - 3) < 0.05, `${join.type} dài ${duration}`);
    return file;
  };
  const mid = (file) => { const [r, , b] = pixel(file, 1.3, 0.5, 0.5); return [r, b]; };

  const mix = await run({ type: 'mix', sec: 0.6 });
  assert.ok(mid(mix).every((v) => v > 60 && v < 200), `giữa chỗ nối phải lẫn hai cảnh: ${mid(mix)}`);
  assert.ok(pixel(mix, 0.9, 0.5, 0.5)[0] > 230 && pixel(mix, 1.75, 0.5, 0.5)[2] > 230);
  assert.ok(level(mix, 440, 1.05, 0.2) > -35, 'tiếng cảnh trước chưa kéo qua chỗ nối');
  assert.ok(level(mix, 440, 1.05, 0.15) - level(mix, 440, 1.4, 0.15) > 4, 'tiếng cảnh trước chưa nhỏ dần');
  assert.ok(level(mix, 440, 1.75, 0.5) < -50, 'tiếng cảnh trước còn sau chỗ nối');
  assert.ok(level(mix, 1500, 1.15, 0.3) > -30, 'cảnh sau mất tiếng ở chỗ nối');

  const sound = await run({ type: 'sound', sec: 0.6 });
  assert.ok(pixel(sound, 1.05, 0.5, 0.5)[2] > 230, 'chỉ nối tiếng thì hình cắt thẳng');
  assert.ok(level(sound, 440, 1.05, 0.2) > -35);

  const black = await run({ type: 'black', sec: 0.6 });
  assert.ok(pixel(black, 1, 0.5, 0.5).every((v) => v < 40), 'giữa chỗ nối phải đen');

  const cut = await run({ type: 'cut', sec: 0.6 });
  assert.ok(pixel(cut, 1.05, 0.5, 0.5)[2] > 230);
  assert.ok(level(cut, 440, 1.05, 0.2) < -45);

  // Cảnh trước đã chạy hết video: giữ hình cuối, không có tiếng để gối
  const held = await run({ type: 'mix', sec: 0.6 }, { in: 1, out: 2 });
  assert.ok(mid(held).every((v) => v > 60 && v < 200), `phải giữ hình cuối: ${mid(held)}`);
  doc.picture.fit = 'blur';
  doc.picture.mirror = true;
  const both = await run({ type: 'mix', sec: 0.6 }, { muted: true });
  assert.ok(mid(both).every((v) => v > 60 && v < 200));
  assert.ok(level(both, 440, 1.05, 0.2) < -45, 'cảnh trước đã tắt tiếng');
}));
