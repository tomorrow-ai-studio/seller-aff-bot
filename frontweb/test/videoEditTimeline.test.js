import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as tl from '../src/utils/videoEditTimeline.js'

const fixture = JSON.parse(readFileSync(new URL('../../backend-node/test/fixtures/videoEditLayout.json', import.meta.url)))
const joinCases = JSON.parse(readFileSync(new URL('../../backend-node/test/fixtures/videoEditJoins.json', import.meta.url)))
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.002, `${a} khác ${b}`)
const clip = (id, extra = {}) => ({ id, storyboard_id: 1, number: 1, src: `${id}.mp4`, duration: 10, in: 0, out: 10, volume: 1, muted: false, has_audio: true, ...extra })
const cue = (id, clip_id, at, len, extra = {}) => ({ id, clip_id, at, len, text: `Lời ${id}`, speaker: '', voice: '', dub: false, audio_path: '', audio_sec: 0, ...extra })
const doc = (extra = {}) => ({
  clips: [clip('a'), clip('b')],
  cues: [cue('q1', 'a', 1, 2), cue('q2', 'a', 6, 2), cue('q3', 'b', 1, 2)],
  cut: { speed: 1, transition: 0 },
  voice: { default: 'Hải Đăng', speed: 1, by_speaker: { Mèn: 'Adam' } },
  ...extra,
})

test('mốc thời gian khớp bản xuất ở backend', () => {
  const { clips, cues, total } = tl.layout(fixture.doc)
  near(total, fixture.expected.total)
  assert.deepEqual(clips.map((c) => [c.clip.id, c.start, c.dur]), fixture.expected.clips)
  assert.deepEqual(cues.map((c) => c.cue.id), fixture.expected.cues.map((c) => c.id))
  fixture.expected.cues.forEach((want, i) => {
    for (const k of ['start', 'end', 'slot', 'tempo']) near(cues[i][k], want[k])
    assert.equal(cues[i].overflow, want.overflow)
  })
})

test('chia cảnh: câu thoại đi theo nửa chứa nó, tổng thời lượng không đổi', () => {
  const d = tl.splitAt(doc(), 5)
  assert.equal(d.clips.length, 3)
  assert.deepEqual(d.clips.map((c) => [c.in, c.out]), [[0, 5], [5, 10], [0, 10]])
  assert.equal(d.cues.find((q) => q.id === 'q2').clip_id, d.clips[1].id)
  near(tl.layout(d).total, 20)
  assert.equal(tl.splitAt(doc(), 10), null)
})

test('đổi thứ tự cảnh thì câu thoại đi theo', () => {
  const d = tl.moveClip(doc(), 'b', 0)
  assert.deepEqual(d.clips.map((c) => c.id), ['b', 'a'])
  assert.deepEqual(tl.layout(d).cues.map((c) => [c.cue.id, c.start]), [['q3', 1], ['q1', 11], ['q2', 16]])
})

test('xoá đoạn và chỉ giữ đoạn, kể cả khi đổi tốc độ', () => {
  const cut = tl.removeRange(doc(), 4, 12)
  near(tl.layout(cut).total, 12)
  assert.deepEqual(tl.layout(cut).cues.map((c) => c.cue.id), ['q1', 'q3'])
  const middle = tl.removeRange(doc(), 3.5, 5)
  assert.deepEqual(tl.layout(middle).cues.map((c) => [c.cue.id, c.start]), [['q1', 1], ['q2', 4.5], ['q3', 9.5]])
  const kept = tl.keepRange(doc({ cut: { speed: 2, transition: 0 } }), 2.5, 7.5)
  assert.deepEqual(kept.clips.map((c) => [c.in, c.out]), [[5, 10], [0, 5]])
  assert.equal(tl.removeRange(doc(), 0, 20), null)
})

test('cắt đầu đuôi giữ trong phạm vi video gốc', () => {
  assert.deepEqual(tl.trimClip(doc(), 'a', { in: -3 }).clips[0].in, 0)
  assert.deepEqual(tl.trimClip(doc(), 'a', { out: 99 }).clips[0].out, 10)
  assert.ok(tl.trimClip(doc(), 'a', { in: 9.99 }).clips[0].in < 9.95)
})

test('cắt khoảng lặng giữ chỗ có tiếng và chỗ có câu, bỏ qua cảnh câm', () => {
  const peaks = Array(200).fill(0).map((_, i) => (i >= 20 && i < 60 ? 0.5 : 0))
  const d = doc({ clips: [clip('a'), clip('b', { has_audio: false })], cues: [cue('q2', 'a', 6, 2)] })
  const out = tl.cutSilences(d, { 'a.mp4': peaks }, { minGap: 0.6, pad: 0.1 })
  assert.deepEqual(out.clips.map((c) => [+c.in.toFixed(2), +c.out.toFixed(2)]), [[0.9, 3.1], [5.9, 8.1], [0, 10]])
  near(tl.layout(out).cues[0].start, 2.3)
})

test('sửa câu: thêm, tách, gộp, dời', () => {
  const added = tl.addCue(doc(), 12)
  assert.equal(added.cues.at(-1).clip_id, 'b')
  near(added.cues.at(-1).at, 2)
  const d = doc({ cues: [cue('q1', 'a', 1, 4, { text: 'một hai ba bốn', audio_path: 'x.mp3', audio_sec: 3 }), cue('q2', 'a', 6, 2)] })
  const split = tl.splitCue(d, 'q1')
  assert.deepEqual(split.cues.map((q) => [q.text, q.at, q.audio_path]), [['một hai', 1, ''], ['ba bốn', 3, ''], ['Lời q2', 6, '']])
  const merged = tl.mergeCue(split, 'q1')
  assert.deepEqual([merged.cues.length, merged.cues[0].text, merged.cues[0].len], [2, 'một hai ba bốn', 4])
  assert.equal(tl.mergeCue(doc(), 'q2'), null, 'không gộp câu của hai cảnh khác nhau')
  const moved = tl.placeCue(doc(), 'q1', 13)
  assert.deepEqual([moved.cues[0].clip_id, moved.cues[0].at], ['b', 3])
})

test('đổi lời hoặc giọng thì bỏ giọng đọc cũ; đổi khác thì giữ', () => {
  const d = doc({ cues: [cue('q1', 'a', 1, 2, { dub: true, audio_path: 'x.mp3', audio_sec: 1 })] })
  assert.equal(tl.patchCue(d, 'q1', { text: 'mới' }).cues[0].audio_path, '')
  assert.equal(tl.patchCue(d, 'q1', { voice: 'Adam' }).cues[0].audio_path, '')
  assert.equal(tl.patchCue(d, 'q1', { len: 3 }).cues[0].audio_path, 'x.mp3')
})

test('chọn giọng theo câu, nhân vật, rồi giọng chung; kết quả cũ không đè câu đã sửa', () => {
  const d = doc({ cues: [cue('q1', 'a', 1, 2, { voice: 'Riêng' }), cue('q2', 'a', 4, 1, { speaker: 'Mèn' }), cue('q3', 'b', 1, 1)] })
  assert.deepEqual(d.cues.map((q) => tl.voiceOf(d, q)), ['Riêng', 'Adam', 'Hải Đăng'])
  const done = tl.applyVoices(d, [
    { id: 'q1', text: 'Lời q1', voice: 'Riêng', audio_path: '1.mp3', audio_sec: 1 },
    { id: 'q2', text: 'lời trước khi sửa', voice: 'Adam', audio_path: '2.mp3', audio_sec: 1 },
  ])
  assert.deepEqual(done.cues.map((q) => q.audio_path), ['1.mp3', '', ''])
  assert.equal(done.cues[0].dub, true)
})

test('kiểm tra: câu tràn, chồng nhau, thiếu giọng, cảnh thiếu video', () => {
  const d = doc({
    cues: [
      cue('q1', 'a', 1, 3, { dub: true, audio_path: 'x.mp3', audio_sec: 9 }),
      cue('q2', 'a', 2, 2, { dub: true }),
      cue('q3', 'b', 1, 1, { text: ' ' }),
    ],
  })
  const kinds = tl.findIssues(d, { missing: [7] }).map((i) => [i.kind, i.cue_id || i.message])
  assert.deepEqual(kinds, [['overflow', 'q1'], ['overlap', 'q2'], ['no-voice', 'q2'], ['empty', 'q3'], ['no-video', 'Phân cảnh 7 chưa có video']])
})

test('kiểm tra: nhiều cảnh thiếu video gộp thành một dòng', () => {
  const found = tl.findIssues(doc({ cues: [] }), { missing: [3, 4, 5, 9, 11, 12] })
  assert.deepEqual(found.map((i) => i.message), ['6 phân cảnh chưa có video: 3–5, 9, 11–12'])
})

test('hoàn tác giữ tối đa 20 bước gần nhất', () => {
  const h = tl.createHistory()
  h.reset(0)
  for (let i = 1; i <= 25; i++) h.push(i)
  let steps = 0
  let last
  while (h.canUndo()) { last = h.undo(); steps++ }
  assert.equal(steps, 20)
  assert.equal(last, 5)
})

test('hoàn tác, làm lại; kéo thanh trượt chỉ tính một bước', () => {
  let t = 0
  const h = tl.createHistory({ now: () => t })
  h.reset('a')
  h.push('b')
  h.push('c', 'size'); t += 100
  h.push('d', 'size'); t += 5000
  h.push('e', 'size')
  assert.equal(h.undo(), 'd')
  assert.equal(h.undo(), 'b')
  assert.equal(h.undo(), 'a')
  assert.equal(h.canUndo(), false)
  assert.equal(h.redo(), 'b')
  h.push('x')
  assert.equal(h.canRedo(), false)
})

test('chia cảnh giữa câu thì phụ đề vẫn hiện hết câu', () => {
  const long = doc({ cues: [cue('q1', 'a', 1, 8)] })
  const split = tl.splitAt(long, 5)
  assert.deepEqual(tl.layout(split).cues.map((c) => [c.start, c.end]), [[1, 9]])
  assert.deepEqual(tl.layout(tl.removeRange(long, 4, 6)).cues.map((c) => [c.start, c.end]), [[1, 7]], 'bỏ khúc giữa thì câu ngắn theo')
  const apart = tl.moveClip(split, split.clips[1].id, 2)
  assert.deepEqual(tl.layout(apart).cues.map((c) => [c.start, c.end]), [[1, 5]], 'tách rời hai nửa thì câu ở lại nửa đầu')
})

test('bỏ nửa đầu của cảnh đã chia thì câu còn dở chuyển sang nửa sau', () => {
  const split = tl.splitAt(doc({ cues: [cue('q1', 'a', 1, 8)] }), 5)
  for (const d of [tl.keepRange(split, 5, 20), tl.removeRange(split, 0, 5)]) {
    assert.deepEqual(tl.layout(d).cues.map((c) => [c.start, c.end]), [[0, 4]])
  }
})

test('cắt khoảng lặng nằm dưới phụ đề, câu vẫn còn đủ', () => {
  const peaks = Array(200).fill(0).map((_, i) => ((i >= 10 && i < 60) || (i >= 120 && i < 160) ? 0.5 : 0))
  const d = doc({ clips: [clip('a')], cues: [cue('q1', 'a', 0, 5), cue('q2', 'a', 5, 5)] })
  const out = tl.cutSilences(d, { 'a.mp4': peaks }, { minGap: 0.6, pad: 0 })
  assert.deepEqual(out.clips.map((c) => [c.in, c.out]), [[0, 3], [6, 8]])
  assert.deepEqual(tl.layout(out).cues.map((c) => [c.cue.id, c.start, c.end]), [['q1', 0, 3], ['q2', 3, 5]])
})

test('câu có giọng đọc chỉ giữ đúng độ dài giọng, kể cả khi cảnh câm', () => {
  const q = cue('q1', 'a', 0, 10, { dub: true, audio_path: 'x.mp3', audio_sec: 6 })
  const still = [clip('a', { has_audio: false })]
  assert.deepEqual(tl.cutSilences(doc({ clips: still, cues: [q] }), {}, { pad: 0 }).clips.map((c) => [c.in, c.out]), [[0, 6]])
  const waiting = doc({ clips: still, cues: [{ ...q, audio_path: '', audio_sec: 0 }] })
  assert.deepEqual(tl.cutSilences(waiting, {}, { pad: 0 }).clips.map((c) => c.out), [10], 'chưa tạo giọng thì giữ cả câu')
})

/** Sóng âm giả: có tiếng trong các khoảng [từ, đến] (giây) */
const wave = (sec, loud) => Array.from({ length: sec * tl.PEAKS_PER_SEC }, (_, i) => (loud.some(([a, b]) => i / tl.PEAKS_PER_SEC >= a && i / tl.PEAKS_PER_SEC < b) ? 0.5 : 0))

test('khoảng lặng ở đầu và cuối cảnh đủ dài thì cắt, ngắn hơn mức đã chọn thì giữ', () => {
  const d = doc({ clips: [clip('a')], cues: [] })
  const cut = (loud) => tl.cutSilences(d, { 'a.mp4': wave(10, loud) }, { minGap: 0.6 }).clips.map((c) => [c.in, c.out])
  const [[from, to]] = cut([[0.7, 9.3]])
  near(from, 0.55)
  near(to, 9.45)
  assert.deepEqual(cut([[0.5, 9.5]]), [[0, 10]])
})

test('cắt khoảng lặng của cảnh đã cắt đuôi: tiếng nằm ngoài phần giữ lại không tính', () => {
  const d = doc({ clips: [clip('a', { out: 5 })], cues: [] })
  const [c] = tl.cutSilences(d, { 'a.mp4': wave(10, [[0, 3], [5.05, 8]]) }, { minGap: 0.6 }).clips
  near(c.out, 3.15)
})

test('kéo câu tới sát hết phim thì câu vẫn còn trên timeline', () => {
  const d = tl.placeCue(doc(), 'q1', 999)
  assert.ok(tl.layout(d).cues.some((c) => c.cue.id === 'q1'))
})

test('xoá nửa đầu của cảnh đã chia thì câu còn dở chuyển sang nửa sau', () => {
  const split = tl.splitAt(doc(), 7)
  const d = tl.removeClip(split, 'a')
  assert.deepEqual(tl.layout(d).cues.map((c) => c.cue.id), ['q2', 'q3'])
  assert.deepEqual(tl.removeClip(doc({ clips: [clip('a')] }), 'a').clips, [])
})

test('gộp câu bỏ qua câu nằm trong phần đã cắt', () => {
  assert.equal(tl.mergeCue(doc({ clips: [clip('a', { out: 5 }), clip('b')] }), 'q1'), null)
})

test('đổi nhân vật mà giọng đọc vẫn như cũ thì giữ tệp giọng', () => {
  const d = doc({ cues: [cue('q1', 'a', 1, 2, { dub: true, audio_path: 'x.mp3', audio_sec: 1 })] })
  assert.equal(tl.patchCue(d, 'q1', { speaker: 'Dế Trũi' }).cues[0].audio_path, 'x.mp3')
  assert.equal(tl.patchCue(d, 'q1', { voice: 'Hải Đăng' }).cues[0].audio_path, 'x.mp3')
  assert.equal(tl.patchCue(d, 'q1', { speaker: 'Mèn' }).cues[0].audio_path, '')
})

test('bật tắt lồng giọng cho mọi lời dẫn hoặc mọi lời thoại', () => {
  const d = doc({ cues: [cue('n', 'a', 0, 1), cue('t', 'a', 2, 1, { speaker: 'Mèn' })] })
  assert.deepEqual(tl.setDub(d, 'narration', true).cues.map((q) => q.dub), [true, false])
  assert.deepEqual(tl.setDub(d, 'dialogue', true).cues.map((q) => q.dub), [false, true])
  assert.deepEqual(tl.dubCount(tl.setDub(d, 'dialogue', true), 'dialogue'), { on: 1, total: 1 })
})

test('đổi giọng chung hoặc tốc độ đọc thì báo câu cần tạo lại giọng', () => {
  const made = tl.applyVoices(doc({ cues: [cue('q1', 'a', 1, 2, { dub: true })] }), [{ id: 'q1', text: 'Lời q1', voice: 'Hải Đăng', speed: 1, audio_path: 'x.mp3', audio_sec: 1 }])
  assert.deepEqual(tl.needVoice(made), [])
  const other = { ...made, voice: { ...made.voice, default: 'Adam' } }
  assert.deepEqual(tl.needVoice(other).map((q) => q.id), ['q1'])
  assert.deepEqual(tl.findIssues(other).map((i) => i.kind), ['old-voice'])
  assert.equal(tl.needVoice({ ...made, voice: { ...made.voice, speed: 1.2 } }).length, 1)
  // Bản dựng lưu trước khi có thông tin này: không đoán
  assert.deepEqual(tl.needVoice(doc({ cues: [cue('q1', 'a', 1, 2, { dub: true, audio_path: 'x.mp3', audio_sec: 1 })] })), [])
})

test('giọng làm xong lúc đã rời trang: chỉ điền vào câu còn thiếu, không bật lồng giọng câu khác', () => {
  const d = doc({ cues: [cue('q1', 'a', 1, 2, { dub: true }), cue('q2', 'a', 4, 2)] })
  const voices = ['q1', 'q2'].map((id) => ({ id, text: `Lời ${id}`, voice: 'Hải Đăng', speed: 1, audio_path: `${id}.mp3`, audio_sec: 1 }))
  const next = tl.fillVoices(d, voices)
  assert.deepEqual(next.cues.map((q) => [q.dub, q.audio_path]), [[true, 'q1.mp3'], [false, '']])
  assert.equal(tl.fillVoices(next, voices), null)
})

test('SRT lời dẫn chỉ lấy lời dẫn, bỏ câu trống, theo mốc của phim', () => {
  const d = doc({ clips: [clip('a'), clip('b')], cues: [cue('n', 'a', 1, 2), cue('t', 'a', 4, 2, { speaker: 'Dế Mèn' }), cue('o', 'b', 0, 1, { text: ' ' }), cue('m', 'b', 1.5, 2)] })
  const speed = d.speed || 1
  assert.equal(speed, 1)
  assert.equal(tl.narrationSrt(d), '1\n00:00:01,000 --> 00:00:03,000\nLời n\n\n2\n00:00:11,500 --> 00:00:13,500\nLời m\n')
})

test('chỗ nối giữa các cảnh khớp bản xuất ở backend', () => {
  for (const { name, doc: d, joins } of joinCases) {
    const got = tl.layout(d).clips.map((c) => c.join)
    assert.equal(got.length, joins.length, name)
    got.forEach((j, i) => {
      assert.equal(j?.type, joins[i]?.type, name)
      if (j) for (const k of ['sec', 'tail']) near(j[k], joins[i][k])
    })
  }
})

test('chỉnh riêng một chỗ nối, rồi áp dụng cho mọi chỗ nối', () => {
  const black = { type: 'black', sec: 0.5 }
  const one = tl.setJoin(doc(), 'a', black)
  assert.deepEqual(one.clips.map((c) => c.join), [black, undefined])
  const all = tl.setAllJoins(one, { type: 'sound', sec: 0.2 })
  assert.deepEqual(all.clips.map((c) => c.join), [null, null])
  assert.deepEqual(tl.joinSetting(all, 'b'), { type: 'sound', sec: 0.2 })
  assert.equal(tl.setJoin(one, 'a', { ...black }), one)
  assert.equal(tl.setAllJoins(all, { type: 'sound', sec: 0.2 }), all)
})

test('cắt giữa cảnh thì kiểu nối riêng vẫn nằm ở cuối cảnh', () => {
  const black = { type: 'black', sec: 0.5 }
  const d = tl.removeRange(tl.setJoin(doc(), 'a', black), 3, 5)
  assert.deepEqual(d.clips.map((c) => c.join ?? null), [null, black, null])
  assert.equal(tl.layout(d).clips[0].join, null)
  assert.equal(tl.layout(d).clips[1].join.type, 'black')
})

test('lăn chuột: lên thì phóng to, xuống đúng bằng ấy thì về chỗ cũ, không vượt hai đầu', () => {
  const lan = (zoom, deltaY, more = {}) => tl.wheelZoom(zoom, { deltaY, deltaMode: 0, ...more }, 20)
  const once = lan(25, -100)
  assert.ok(once > 28 && once < 35, `một nấc: ${once}`)
  near(lan(once, 100), 25)
  assert.equal(lan(21, 1000), 20)
  assert.equal(lan(390, -1000), tl.MAX_ZOOM)
  assert.equal(lan(10, 100), 10)
  // Chuột báo theo dòng (Firefox) và chụm hai ngón (số rất nhỏ) vẫn đi được một nấc thấy rõ
  assert.ok(lan(25, -3, { deltaMode: 1 }) > 28)
  assert.ok(lan(25, -10, { ctrlKey: true }) > 27)
})
