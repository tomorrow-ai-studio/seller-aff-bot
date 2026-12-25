const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { createFixture, makeClip, log } = require('./helpers/videoEditFixture');
const { createVideoEditService, normalizeDocument } = require('../src/services/videoEditService');

async function withService(fn) {
  const fx = createFixture();
  try {
    await fn({ ...fx, service: createVideoEditService({ db: fx.db, log, storageRoot: fx.root }) });
  } finally {
    fx.cleanup();
  }
}

test('tạo bản dựng từ phân cảnh: cảnh có tiếng chỉ phụ đề, cảnh câm dùng giọng đã có', () => withService(async ({ service }) => {
  const edit = await service.get(5);
  const { clips, cues } = edit.document;
  assert.deepEqual(clips.map((c) => [c.storyboard_id, c.src, c.has_audio]), [[11, 'a.mp4', true], [12, 'b.mp4', false]]);
  assert.ok(Math.abs(clips[1].out - 3) < 0.1);
  assert.deepEqual(cues.map((c) => [c.speaker, c.text, c.dub]), [
    ['An', 'Chào bạn.', false],
    ['Bình', 'Chào An, dạo này thế nào?', false],
    ['', 'Trời đã về chiều.', true],
  ]);
  assert.ok(cues[1].at >= cues[0].at + cues[0].len - 1e-6);
  assert.equal(cues[2].audio_path, 'audio/n2.mp3');
  assert.ok(Math.abs(cues[2].audio_sec - 1) < 0.1);
  assert.deepEqual(edit.missing, [3]);
  assert.equal((await service.get(5)).revision, edit.revision);
}));

test('lưu sai phiên bản thì báo xung đột, không ghi đè', () => withService(async ({ service }) => {
  const edit = await service.get(5);
  edit.document.cues[0].text = 'Sửa';
  assert.equal(service.save(5, edit.revision, edit.document).revision, edit.revision + 1);
  edit.document.cues[0].text = 'Bản cũ hơn';
  assert.throws(() => service.save(5, edit.revision, edit.document), (e) => e.code === 'CONFLICT');
  assert.equal((await service.get(5)).document.cues[0].text, 'Sửa');
}));

test('nạp lại: thêm cảnh mới đúng chỗ, thay video đã tạo lại, giữ chỉnh sửa và cảnh đã xoá', () => withService(async ({ db, root, service }) => {
  const edit = await service.get(5);
  const doc = edit.document;
  doc.clips[1].in = 1;
  doc.cues[2].text = 'Đã sửa tay';
  const saved = service.save(5, edit.revision, { ...doc, clips: [doc.clips[1]] });
  makeClip(path.join(root, 'c.mp4'), { sec: 1 });
  makeClip(path.join(root, 'b2.mp4'), { sec: 2 });
  db.prepare("UPDATE storyboards SET local_path = 'c.mp4', video_url = 'c.mp4' WHERE id = 13").run();
  db.prepare("UPDATE storyboards SET local_path = 'b2.mp4', video_url = 'b2.mp4' WHERE id = 12").run();
  assert.deepEqual((await service.get(5)).changed, [2, 3]);
  const synced = await service.sync(5, saved.revision);
  assert.deepEqual(synced.document.clips.map((c) => c.src), ['b2.mp4', 'c.mp4']);
  assert.equal(synced.document.clips[0].in, 1);
  assert.ok(synced.document.clips[0].out <= 2.1);
  assert.equal(synced.document.cues[0].text, 'Đã sửa tay');
  assert.deepEqual(synced.changed, []);
  const reset = await service.sync(5, synced.revision, { reset: true });
  assert.equal(reset.document.clips.length, 3);
}));

test('kiểm tra dữ liệu: chặn đường dẫn ra ngoài, kẹp số, bỏ câu mồ côi', () => {
  const clip = { id: 'c', storyboard_id: 1, number: 1, src: 'a.mp4', duration: 4, in: -3, out: 99 };
  for (const src of ['../x.mp4', '/etc/passwd', 'a/../../x.mp4', '', 'C:\\x.mp4']) {
    assert.throws(() => normalizeDocument({ clips: [{ ...clip, src }] }), /đường dẫn/i, src);
  }
  const doc = normalizeDocument({
    clips: [clip],
    cues: [{ id: 'q', clip_id: 'c', at: 1, len: 1, text: 'ok' }, { id: 'r', clip_id: 'khác', at: 0, len: 1, text: 'x' }],
    cut: { speed: 100 },
    subtitle: { preset: 'lạ', color: 'red;' },
  });
  assert.deepEqual([doc.clips[0].in, doc.clips[0].out], [0, 4]);
  assert.equal(doc.cues.length, 1);
  assert.equal(doc.cut.speed, 2);
  assert.equal(doc.subtitle.preset, 'classic');
  assert.equal(doc.subtitle.color, '#ffffff');
  assert.throws(() => normalizeDocument({ clips: [clip, clip] }), /trùng/);
});

test('giọng đọc: cùng câu cùng giọng chỉ gọi dịch vụ một lần, huỷ thì dừng', () => withService(async ({ db, root, service }) => {
  const fs = require('fs');
  const taskService = require('../src/services/taskService');
  let calls = 0;
  const synthesize = async () => {
    calls += 1;
    fs.copyFileSync(path.join(root, 'audio/n2.mp3'), path.join(root, `audio/tts_${calls}.mp3`));
    return { local_path: `audio/tts_${calls}.mp3` };
  };
  const items = [{ id: 'q1', text: 'Một', voice: 'A' }, { id: 'q2', text: 'Một', voice: 'A' }, { id: 'q3', text: 'Một', voice: 'B' }];
  const run = async () => {
    const task = taskService.createTask(db, log, 'video_edit_voice', '5');
    await service.runVoices(5, task.id, items, 1, { synthesize });
    return taskService.getTask(db, task.id);
  };
  const first = await run();
  assert.equal(first.status, 'completed', first.error);
  assert.equal(calls, 2);
  await run();
  assert.equal(calls, 2);
  const result = typeof first.result === 'string' ? JSON.parse(first.result) : first.result;
  assert.deepEqual(result.voices.map((v) => v.id), ['q1', 'q2', 'q3']);
  assert.ok(result.voices[0].audio_sec > 0.9);
}));

test('sửa lời ở phân cảnh rồi nạp lại: câu chưa đụng tới đổi theo, câu đã sửa tay giữ nguyên, câu mới được thêm', () => withService(async ({ db, service }) => {
  const edit = await service.get(5);
  const doc = edit.document;
  doc.cues[1].text = 'Bình đã sửa tay';
  const saved = service.save(5, edit.revision, doc);
  assert.deepEqual(saved.changed, []);
  db.prepare(`UPDATE storyboards SET dialogue = 'An: "Chào cậu." Bình: "Lời khác."', narration = 'Nắng lên.' WHERE id = 11`).run();
  db.prepare("UPDATE storyboards SET narration = 'Đêm xuống.', narration_audio_local_path = NULL WHERE id = 12").run();
  assert.deepEqual((await service.get(5)).changed, [1, 2]);
  const { document, changed, revision } = await service.sync(5, saved.revision);
  assert.deepEqual(changed, []);
  const [a, b] = document.clips;
  const of = (clip) => document.cues.filter((q) => q.clip_id === clip.id);
  assert.deepEqual(of(a).map((q) => q.text), ['Chào cậu.', 'Bình đã sửa tay', 'Nắng lên.']);
  assert.deepEqual(of(b).map((q) => [q.text, q.audio_path]), [['Đêm xuống.', '']]);
  const cues = of(a).sort((x, y) => x.at - y.at);
  cues.forEach((q, i) => {
    assert.ok(q.at + q.len <= a.out + 0.01);
    if (i) assert.ok(q.at >= cues[i - 1].at + cues[i - 1].len - 0.01);
  });
  // Bỏ lời dẫn ở phân cảnh thì câu tương ứng cũng mất
  db.prepare('UPDATE storyboards SET narration = NULL WHERE id = 12').run();
  const next = await service.sync(5, revision);
  assert.equal(next.document.cues.some((q) => q.text === 'Đêm xuống.'), false);
}));

test('bản dựng lưu từ trước chưa ghi lời gốc thì không báo thay đổi giả', () => withService(async ({ service, db }) => {
  const edit = await service.get(5);
  const { source, ...old } = edit.document;
  const saved = service.save(5, edit.revision, old);
  assert.deepEqual(saved.changed, []);
  const synced = await service.sync(5, saved.revision);
  assert.equal(synced.document.cues.length, edit.document.cues.length);
  db.prepare("UPDATE storyboards SET narration = 'Đêm xuống.' WHERE id = 12").run();
  assert.deepEqual((await service.get(5)).changed, [2]);
}));

test('thay video khác thời lượng, từ câm sang có tiếng: câu co giãn theo và thôi lồng giọng', () => withService(async ({ db, root, service }) => {
  const edit = await service.get(5);
  makeClip(path.join(root, 'b3.mp4'), { sec: 6, toneHz: 440 });
  db.prepare("UPDATE storyboards SET local_path = 'b3.mp4', video_url = 'b3.mp4' WHERE id = 12").run();
  const { document } = await service.sync(5, edit.revision);
  const cue = document.cues.find((q) => q.text === 'Trời đã về chiều.');
  assert.ok(Math.abs(cue.len - 6) < 0.2);
  assert.equal(cue.dub, false);
}));

test('dựng lại từ đầu khi không còn video nào thì báo rõ', () => withService(async ({ db, service }) => {
  const edit = await service.get(5);
  db.prepare("UPDATE storyboards SET local_path = NULL, video_url = NULL WHERE episode_id = 5").run();
  await assert.rejects(service.sync(5, edit.revision, { reset: true }), /chưa có video phân cảnh/);
}));

test('giữ lại giọng và tốc độ đã dùng để đọc từng câu', () => {
  const doc = normalizeDocument({
    clips: [{ id: 'a', src: 'a.mp4', duration: 2 }],
    cues: [{ id: 'q', clip_id: 'a', text: 'x', audio_path: 'x.mp3', audio_sec: 1, audio_voice: 'Adam', audio_speed: 1.2 }, { id: 'p', clip_id: 'a', text: 'y', audio_path: 'y.mp3', audio_sec: 1 }],
  });
  assert.deepEqual(doc.cues.map((q) => [q.audio_voice, q.audio_speed]), [['Adam', 1.2], [null, null]]);
});

test('lưu kiểu nối chung và kiểu riêng từng chỗ; bản cũ mờ qua đen được chuyển sang', () => {
  const clip = { id: 'c', storyboard_id: 1, number: 1, src: 'a.mp4', duration: 4, in: 0, out: 4 };
  const doc = normalizeDocument({ clips: [{ ...clip, join: { type: 'sound', sec: 9 } }, { ...clip, id: 'd' }], cut: { speed: 1, join: { type: 'lạ', sec: 'x' } } });
  assert.deepEqual(doc.clips[0].join, { type: 'sound', sec: 1.5 });
  assert.equal(doc.clips[1].join, null);
  assert.deepEqual(doc.cut, { speed: 1, join: { type: 'cut', sec: 0.3 } });
  assert.deepEqual(normalizeDocument({ clips: [clip], cut: { transition: 0.8 } }).cut.join, { type: 'black', sec: 0.8 });
});
