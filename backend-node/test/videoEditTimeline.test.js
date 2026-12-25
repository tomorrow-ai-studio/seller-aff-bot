const test = require('node:test');
const assert = require('node:assert/strict');
const { layout, sliceDocument, buildSrt, buildAss } = require('../src/services/videoEditTimeline');
const fixture = require('./fixtures/videoEditLayout.json');

const clone = (x) => JSON.parse(JSON.stringify(x));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} khác ${b}`);

test('mốc thời gian: cắt đầu đuôi, tốc độ, câu bị cắt và câu mồ côi', () => {
  const l = layout(fixture.doc);
  near(l.total, fixture.expected.total);
  l.clips.forEach((c, i) => {
    const [id, start, dur] = fixture.expected.clips[i];
    assert.equal(c.clip.id, id);
    near(c.start, start);
    near(c.dur, dur);
  });
  assert.deepEqual(l.cues.map((c) => c.cue.id), fixture.expected.cues.map((c) => c.id));
  l.cues.forEach((c, i) => {
    const e = fixture.expected.cues[i];
    for (const k of ['start', 'end', 'slot', 'tempo']) near(c[k], e[k]);
    assert.equal(c.overflow, e.overflow);
  });
});

test('đổi thứ tự cảnh thì câu đi theo cảnh', () => {
  const doc = clone(fixture.doc);
  doc.clips.reverse();
  const l = layout(doc);
  near(l.cues.find((c) => c.cue.id === 'q2').start, 0);
  near(l.cues.find((c) => c.cue.id === 'q1').start, 2.5);
});

test('lấy một đoạn của phim', () => {
  const part = sliceDocument(fixture.doc, 1, 3);
  near(layout(part).total, 2);
  near(part.clips[0].in, 3);
  near(part.clips[1].out, 2);
  assert.throws(() => sliceDocument(fixture.doc, 3, 3), /Đoạn/);
});

test('SRT theo mốc phim và bỏ câu trống', () => {
  const doc = clone(fixture.doc);
  doc.cues[3].text = '  ';
  const srt = buildSrt(doc);
  assert.match(srt, /1\n00:00:00,500 --> 00:00:01,500\nCâu một\n/);
  assert.match(srt, /2\n00:00:02,000 --> 00:00:03,000\nCâu hai/);
  assert.doesNotMatch(srt, /\n3\n/);
});

test('ASS mang kiểu, cỡ, màu, vị trí và watermark; ký tự điều khiển bị vô hiệu', () => {
  const doc = clone(fixture.doc);
  doc.cues[0].text = 'Chào {\\b1} bạn\nnhé';
  doc.subtitle = { enabled: true, preset: 'box', font: 'Verdana', size: 6, color: '#ff8800', highlight: '#00ff00', x: 0.5, y: 0.8 };
  doc.picture = { watermark: 'Kênh tôi', watermark_pos: 'tr' };
  const ass = buildAss(doc, { width: 1000, height: 2000 });
  assert.match(ass, /PlayResX: 1000\nPlayResY: 2000/);
  assert.match(ass, /Style: Cue,Verdana,60,&H000088FF/);
  assert.match(ass, /\\pos\(500,1600\)/);
  assert.match(ass, /Kênh tôi/);
  assert.doesNotMatch(ass, /\{\\b1\}/);
  assert.match(ass, /bạn\\Nnhé/);
});

test('karaoke chia thời gian theo từng chữ; tắt phụ đề và không watermark thì không có ASS', () => {
  const doc = clone(fixture.doc);
  doc.subtitle = { enabled: true, preset: 'karaoke' };
  assert.match(buildAss(doc, { width: 100, height: 100 }), /\{\\kf50\}Câu \{\\kf50\}một/);
  doc.subtitle.enabled = false;
  assert.equal(buildAss(doc, { width: 100, height: 100 }), '');
});

test('cảnh đã chia giữa câu: phụ đề hiện hết câu, xuất riêng nửa sau vẫn còn câu', () => {
  const doc = {
    clips: [{ id: 'a', src: 'a.mp4', in: 0, out: 5 }, { id: 'a2', src: 'a.mp4', in: 5, out: 10 }],
    cues: [{ id: 'q1', clip_id: 'a', at: 1, len: 8, text: 'Câu dài' }],
  };
  assert.deepEqual(layout(doc).cues.map((c) => [c.start, c.end]), [[1, 9]]);
  assert.deepEqual(layout(sliceDocument(doc, 6, 10)).cues.map((c) => [c.start, c.end]), [[0, 3]]);
  doc.clips[1].in = 6;
  assert.deepEqual(layout(doc).cues.map((c) => [c.start, c.end]), [[1, 8]]);
});

test('chỗ nối giữa các cảnh khớp với trình xem trước', () => {
  for (const { name, doc, joins } of require('./fixtures/videoEditJoins.json')) {
    const got = layout(doc).clips.map((c) => c.join);
    assert.equal(got.length, joins.length, name);
    got.forEach((j, i) => {
      assert.equal(j?.type, joins[i]?.type, name);
      if (j) for (const k of ['sec', 'tail']) near(j[k], joins[i][k]);
    });
  }
});
