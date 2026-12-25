import test from 'node:test'
import assert from 'node:assert/strict'
import { exportEpisode } from '../src/utils/studioExport.js'

const clip = (id, extra = {}) => ({ id, storyboard_id: 1, number: 1, src: `${id}.mp4`, duration: 5, in: 0, out: 5, has_audio: false, muted: false, volume: 1, ...extra })
const cue = (id, clip_id, extra = {}) => ({ id, clip_id, at: 0, len: 5, text: `Câu ${id}`, speaker: '', voice: '', dub: true, audio_path: '', audio_sec: 0, ...extra })
const makeDoc = (clips, cues) => ({ clips, cues, voice: { default: 'mai', by_speaker: {}, speed: 1 }, speed: 1 })

function setup(doc, { missing = [], changed = [], voiceTask, writeError } = {}) {
  const calls = []
  const saved = []
  const notes = []
  const reply = (revision, document) => ({ revision, document, missing, changed: [] })
  const api = {
    get: async () => { calls.push('get'); return { ...reply(1, doc), changed } },
    sync: async (id, rev, reset) => { calls.push(`sync:${rev}:${reset}`); return reply(rev + 1, doc) },
    voices: async (id, items) => { calls.push(`voices:${items.map((x) => `${x.id}/${x.voice}`)}`); return { task_id: 'v' } },
    save: async (id, rev, document) => { calls.push(`save:${rev}`); saved.push(document); return reply(rev + 1, document) },
    export: async (id, rev) => { calls.push(`export:${rev}`); return { task_id: 'x' } },
  }
  const waitTask = async (id) => {
    calls.push(`wait:${id}`)
    if (id === 'v') return voiceTask || { status: 'completed', result: { voices: doc.cues.map((q) => ({ id: q.id, text: q.text, voice: 'mai', speed: 1, audio_path: `${q.id}.mp3`, audio_sec: 2 })), failed: [] } }
    return { status: 'completed', result: {} }
  }
  const run = (extra = {}) => exportEpisode({
    episodeId: 21,
    api,
    waitTask,
    includeNarration: false,
    writeNarration: async () => { calls.push('write'); if (writeError) throw new Error(writeError) },
    onNote: (label, message) => notes.push(`${label}: ${message}`),
    ...extra,
  })
  return { calls, saved, notes, run }
}

test('Tạo giọng còn thiếu, lưu rồi mới xuất phim', async () => {
  const s = setup(makeDoc([clip('a')], [cue('q1', 'a')]))
  await s.run()
  assert.deepEqual(s.calls, ['get', 'voices:q1/mai', 'wait:v', 'save:1', 'export:2', 'wait:x'])
  assert.equal(s.saved[0].cues[0].audio_path, 'q1.mp3')
  assert.deepEqual(s.notes, [])
})

test('Cảnh tĩnh vừa có giọng thì bỏ đoạn lặng ở đuôi; cảnh người dùng đã cắt thì giữ', async () => {
  const s = setup(makeDoc([clip('a'), clip('b', { out: 4.5 })], [cue('q1', 'a'), cue('q2', 'b', { len: 4.5 })]))
  await s.run()
  const [a, b] = s.saved[0].clips
  assert.ok(a.out < 2.5, `cảnh a còn dài ${a.out}`)
  assert.equal(b.out, 4.5)
})

test('Đủ giọng rồi thì không tạo lại, không lưu lại', async () => {
  const s = setup(makeDoc([clip('a')], [cue('q1', 'a', { audio_path: 'co.mp3', audio_sec: 2 })]))
  await s.run()
  assert.deepEqual(s.calls, ['get', 'export:1', 'wait:x'])
})

test('Có cảnh mới thì nạp vào bản dựng và giữ chỉnh sửa', async () => {
  const s = setup(makeDoc([clip('a', { has_audio: true })], []), { changed: [1] })
  await s.run()
  assert.deepEqual(s.calls, ['get', 'sync:1:false', 'export:2', 'wait:x'])
})

test('Ô tạo lời dẫn có tick thì viết lời trước; viết lỗi vẫn xuất và báo lại', async () => {
  const s = setup(makeDoc([clip('a', { has_audio: true })], []), { writeError: 'hết lượt' })
  await s.run({ includeNarration: true })
  assert.deepEqual(s.calls, ['write', 'get', 'export:1', 'wait:x'])
  assert.deepEqual(s.notes, ['Viết lời thuyết minh: hết lượt'])
})

test('Tạo giọng lỗi thì vẫn xuất phim, báo rõ câu thiếu giọng và cảnh thiếu video', async () => {
  const doc = makeDoc([clip('a')], [cue('q1', 'a')])
  const s = setup(doc, { missing: [3, 4], voiceTask: { status: 'failed', error: 'chưa có cấu hình giọng' } })
  await s.run()
  assert.ok(s.calls.includes('wait:x'))
  assert.ok(!s.calls.some((c) => c.startsWith('save')))
  assert.deepEqual(s.notes, [
    'Ghép phim: Cảnh 3–4 chưa có video nên không có trong phim',
    'Tạo giọng đọc: chưa có cấu hình giọng',
  ])
})

test('Một vài câu lỗi giọng thì báo số câu', async () => {
  const doc = makeDoc([clip('a'), clip('b')], [cue('q1', 'a'), cue('q2', 'b')])
  const s = setup(doc, { voiceTask: { status: 'completed', result: { voices: [{ id: 'q1', text: 'Câu q1', voice: 'mai', speed: 1, audio_path: 'q1.mp3', audio_sec: 2 }], failed: [{ id: 'q2', error: 'quá dài' }] } } })
  await s.run()
  assert.deepEqual(s.notes, ['Tạo giọng đọc: 1 câu chưa có giọng: quá dài'])
  assert.equal(s.saved[0].clips.at(-1).out, 5)
})
