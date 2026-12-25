/**
 * Hàm thuần của studio dựng phim. Mọi hàm trả bản dựng mới, không sửa bản cũ.
 * `layout` phải cho cùng kết quả với backend-node/src/services/videoEditTimeline.js (hai bên dùng chung dữ liệu test).
 */
export const FPS = 30
export const PEAKS_PER_SEC = 20
const MAX_TEMPO = 1.6
const MIN_CLIP = 0.1
const DEFAULT_JOIN = { type: 'cut', sec: 0.3 }

const speedOf = (doc) => Number(doc.cut?.speed) || 1
const newId = (prefix) => prefix + Math.random().toString(36).slice(2, 10)
const clamp = (v, min, max) => Math.min(max, Math.max(min, v))

/** Pixel trên một giây khi phóng to hết cỡ: mỗi khung hình rộng hơn 10px, đủ để cắt đúng khung */
export const MAX_ZOOM = 400

/** Độ phóng sau một lần lăn chuột; `fit` là độ phóng vừa khung, lăn xuống không thu nhỏ quá mức đó */
export function wheelZoom(zoom, { deltaY, deltaMode, ctrlKey }, fit) {
  // Trình duyệt báo chụm hai ngón trên bàn di là lăn kèm Ctrl, với số rất nhỏ
  const px = deltaY * (deltaMode === 1 ? 33 : 1) * (ctrlKey ? 5 : 1)
  return clamp(zoom * Math.exp(-px * 0.002), Math.min(zoom, fit), MAX_ZOOM)
}

/** Mốc hết câu: cảnh bị chia giữa câu thì câu hiện tiếp ở các khúc liền sau của cùng video */
function cueEnd(clips, home, cue, speed) {
  const until = cue.at + cue.len
  let last = home
  for (let i = clips.indexOf(home) + 1; i < clips.length; i++) {
    const { clip } = clips[i]
    if (clip.src !== home.clip.src || clip.in < last.clip.out - 0.001 || clip.in >= until) break
    last = clips[i]
  }
  return Math.min(last.start + last.dur, last.start + (until - last.clip.in) / speed)
}

/** Hai khúc liền nhau của cùng một video: phim chạy thẳng qua, không phải chỗ nối */
export function follows(a, b) {
  return a.src === b.src && Math.abs(b.in - a.out) < 0.02
}

/** Kiểu nối của một cảnh với cảnh sau: chỉnh riêng, không có thì theo kiểu chung. Bản dựng cũ chỉ có "mờ qua đen" */
const joinOf = (doc, clip) => {
  const old = Number(doc.cut?.transition) || 0
  return clip.join || doc.cut?.join || (old > 0 ? { type: 'black', sec: old } : DEFAULT_JOIN)
}

/**
 * Chỗ nối giữa hai cảnh liền nhau; cắt thẳng thì null. Phim không ngắn đi: cảnh sau vẫn bắt đầu đúng mốc,
 * phần gối lên nó là khúc video cảnh trước chưa dùng tới, dài tối đa `tail` giây.
 */
function joinBetween(doc, a, b) {
  if (follows(a.clip, b.clip)) return null
  const { type, sec } = joinOf(doc, a.clip)
  if (type === 'cut') return null
  if (type === 'black') return { type, sec: Math.min(sec, a.dur, b.dur), tail: 0 }
  const len = Math.min(sec, b.dur)
  return { type, sec: len, tail: Math.max(0, Math.min(len, (a.clip.duration - a.clip.out) / speedOf(doc))) }
}

export function layout(doc) {
  const speed = speedOf(doc)
  let frame = 0
  const clips = (doc.clips || []).map((clip) => {
    const frames = Math.max(1, Math.round(((clip.out - clip.in) / speed) * FPS))
    const row = { clip, start: frame / FPS, dur: frames / FPS, frames }
    frame += frames
    return row
  })
  clips.forEach((c, i) => { c.join = i + 1 < clips.length ? joinBetween(doc, c, clips[i + 1]) : null })
  const total = frame / FPS
  const byId = new Map(clips.map((c) => [c.clip.id, c]))
  const cues = []
  for (const cue of doc.cues || []) {
    const c = byId.get(cue.clip_id)
    if (!c || cue.at + cue.len <= c.clip.in || cue.at >= c.clip.out) continue
    const start = c.start + (cue.at - c.clip.in) / speed
    cues.push({ cue, start: Math.max(c.start, start), end: cueEnd(clips, c, cue, speed) })
  }
  cues.sort((a, b) => a.start - b.start)
  let next = null
  for (let i = cues.length - 1; i >= 0; i--) {
    const c = cues[i]
    c.slot = (next ? next.start : total) - c.start
    const sec = c.cue.dub ? Number(c.cue.audio_sec) || 0 : 0
    c.tempo = sec > c.slot ? Math.min(MAX_TEMPO, sec / Math.max(c.slot, 0.05)) : 1
    c.overflow = sec > c.slot + 0.05
    if (c.cue.dub) next = c
  }
  return { clips, cues, total }
}

/** Cảnh tại mốc t của phim, kèm thời điểm tương ứng trong video gốc */
export function locate(doc, t, rows = layout(doc)) {
  const i = rows.clips.findIndex((c) => t < c.start + c.dur)
  const index = i < 0 ? rows.clips.length - 1 : i
  const row = rows.clips[index]
  if (!row) return null
  return { row, index, source: clamp(row.clip.in + (t - row.start) * speedOf(doc), row.clip.in, row.clip.out) }
}

/** Thay mỗi cảnh bằng các khúc [từ, đến] theo thời gian video gốc; câu đi theo khúc chứa nó */
function recut(doc, piecesOf) {
  const moved = new Map()
  const before = new Map(doc.clips.map((c) => [c.id, c]))
  const clips = layout(doc).clips.flatMap((row) => {
    const pieces = piecesOf(row)
    if (!pieces) return [row.clip]
    const parts = pieces.filter(([a, b]) => b - a >= 1 / FPS)
      .map(([a, b], i, all) => ({ ...row.clip, id: i ? newId('c') : row.clip.id, in: a, out: b, join: i === all.length - 1 ? row.clip.join : null }))
    if (parts.length > 1) moved.set(row.clip.id, parts)
    return parts
  })
  if (!clips.length) return null
  const alive = new Set(clips.map((c) => c.id))
  const cues = doc.cues.flatMap((q) => {
    if (!alive.has(q.clip_id)) {
      // Nửa đầu của cảnh đã chia bị bỏ: phần câu còn lại theo nửa sau
      const src = before.get(q.clip_id)?.src
      const rest = clips.find((c) => c.src === src && q.at < c.out && q.at + q.len > c.in)
      return rest ? [{ ...q, clip_id: rest.id }] : []
    }
    const parts = moved.get(q.clip_id)
    if (!parts) return q
    const home = parts.find((p) => q.at >= p.in && q.at < p.out)
      || parts.find((p) => q.at < p.out && q.at + q.len > p.in)
      || parts.findLast((p) => q.at >= p.out) || parts[0]
    return { ...q, clip_id: home.id }
  })
  return { ...doc, clips, cues }
}

/** Chia cảnh tại mốc t; null khi mốc sát mép cảnh */
export function splitAt(doc, t) {
  const at = locate(doc, t)
  if (!at || at.source - at.row.clip.in < MIN_CLIP || at.row.clip.out - at.source < MIN_CLIP) return null
  const { id } = at.row.clip
  return recut(doc, ({ clip }) => (clip.id === id ? [[clip.in, at.source], [at.source, clip.out]] : null))
}

const sourceTime = (row, t, speed) => (t >= row.start + row.dur ? row.clip.out : row.clip.in + Math.max(0, t - row.start) * speed)

/** Xoá đoạn from–to của phim; null khi không còn gì */
export function removeRange(doc, from, to) {
  const speed = speedOf(doc)
  return recut(doc, (row) => {
    if (to <= row.start || from >= row.start + row.dur) return null
    return [[row.clip.in, sourceTime(row, from, speed)], [sourceTime(row, to, speed), row.clip.out]]
  })
}

export function keepRange(doc, from, to) {
  const speed = speedOf(doc)
  return recut(doc, (row) => {
    if (to <= row.start || from >= row.start + row.dur) return []
    return [[sourceTime(row, from, speed), sourceTime(row, to, speed)]]
  })
}

export function moveClip(doc, id, index) {
  const clip = doc.clips.find((c) => c.id === id)
  if (!clip) return doc
  const clips = doc.clips.filter((c) => c.id !== id)
  clips.splice(clamp(index, 0, clips.length), 0, clip)
  return { ...doc, clips }
}

export function patchClip(doc, id, patch) {
  return { ...doc, clips: doc.clips.map((c) => (c.id === id ? { ...c, ...patch } : c)) }
}

export function joinSetting(doc, id) {
  return joinOf(doc, doc.clips.find((c) => c.id === id) || {})
}

const sameJoin = (a, b) => a.type === b.type && a.sec === b.sec

/** Chỉnh riêng chỗ nối của cảnh `id` với cảnh sau nó */
export function setJoin(doc, id, join) {
  return sameJoin(joinSetting(doc, id), join) ? doc : patchClip(doc, id, { join })
}

/** Kiểu nối chung, cho mọi chỗ chưa chỉnh riêng */
export function setDefaultJoin(doc, join) {
  return sameJoin(joinOf(doc, {}), join) ? doc : { ...doc, cut: { ...doc.cut, join } }
}

/** Một kiểu cho mọi chỗ nối, bỏ các chỗ đã chỉnh riêng */
export function setAllJoins(doc, join) {
  const next = setDefaultJoin(doc, join)
  return next.clips.some((c) => c.join) ? { ...next, clips: next.clips.map((c) => ({ ...c, join: null })) } : next
}

export function trimClip(doc, id, edge) {
  const clip = doc.clips.find((c) => c.id === id)
  if (!clip) return doc
  const patch = {}
  if (edge.in != null) patch.in = clamp(edge.in, 0, clip.out - MIN_CLIP)
  if (edge.out != null) patch.out = clamp(edge.out, clip.in + MIN_CLIP, clip.duration)
  return patchClip(doc, id, patch)
}

export function removeClip(doc, id) {
  return recut(doc, ({ clip }) => (clip.id === id ? [] : null)) || { ...doc, clips: [], cues: [] }
}

/** Bỏ chỗ không có tiếng gốc lẫn giọng đọc. Cảnh câm không có câu nào thì để nguyên. */
export function cutSilences(doc, peaksBySrc, { threshold = 0.03, minGap = 0.6, pad = 0.15, only = null } = {}) {
  const speed = speedOf(doc)
  return recut(doc, ({ clip }) => {
    if (only && !only.has(clip.id)) return null
    const busy = []
    if (clip.has_audio && !clip.muted) {
      const peaks = peaksBySrc[clip.src] || []
      if (!peaks.length) return null
      peaks.forEach((p, i) => { if (p > threshold) busy.push([i / PEAKS_PER_SEC, (i + 1) / PEAKS_PER_SEC]) })
    }
    const sounds = [...busy]
    for (const q of doc.cues) {
      const end = q.at + q.len
      if (q.clip_id !== clip.id || q.at >= clip.out || end <= clip.in) continue
      if (q.dub && q.audio_path && q.audio_sec) busy.push([q.at, q.at + q.audio_sec * speed])
      // Phụ đề của lời có sẵn trong cảnh thì theo tiếng; câu không có tiếng nào bên dưới thì giữ cả câu
      else if (q.dub || !sounds.some(([x, y]) => x < end && y > q.at)) busy.push([q.at, end])
    }
    if (!busy.length) return null
    const spans = []
    for (const [a, b] of busy.sort((x, y) => x[0] - y[0])) {
      const last = spans.at(-1)
      if (last && a - last[1] < minGap) last[1] = Math.max(last[1], b)
      else spans.push([a, b])
    }
    const kept = spans.filter(([a, b]) => b > clip.in && a < clip.out)
    if (!kept.length) return null
    const pieces = kept.map(([a, b]) => [Math.max(clip.in, a - pad), Math.min(clip.out, b + pad)])
    // Khoảng lặng ngắn ở hai đầu cảnh thì giữ
    if (kept[0][0] - clip.in < minGap) pieces[0][0] = clip.in
    if (clip.out - kept.at(-1)[1] < minGap) pieces.at(-1)[1] = clip.out
    return pieces
  })
}

export function patchCue(doc, id, patch) {
  return {
    ...doc,
    cues: doc.cues.map((q) => {
      if (q.id !== id) return q
      const next = { ...q, ...patch }
      const stale = next.text !== q.text || voiceOf(doc, next) !== voiceOf(doc, q)
      return stale && !('audio_path' in patch) ? { ...next, audio_path: '', audio_sec: 0 } : next
    }),
  }
}

export function addCue(doc, t, id = newId('q')) {
  const at = locate(doc, t)
  if (!at) return doc
  const { clip } = at.row
  const start = Math.min(at.source, Math.max(clip.in, clip.out - 0.5))
  const cue = { id, clip_id: clip.id, at: start, len: Math.max(0.5, Math.min(2, clip.out - start)), text: 'Câu mới', speaker: '', voice: '', dub: false, audio_path: '', audio_sec: 0 }
  return { ...doc, cues: [...doc.cues, cue] }
}

export function removeCue(doc, id) {
  return { ...doc, cues: doc.cues.filter((q) => q.id !== id) }
}

/** Tách câu làm đôi ở khoảng trắng gần giữa, thời lượng chia theo số chữ */
export function splitCue(doc, id) {
  const q = doc.cues.find((x) => x.id === id)
  const words = String(q?.text || '').trim().split(/\s+/)
  if (words.length < 2) return null
  const half = Math.ceil(words.length / 2)
  const len = (q.len * half) / words.length
  const base = { ...q, audio_path: '', audio_sec: 0 }
  const parts = [
    { ...base, text: words.slice(0, half).join(' '), len },
    { ...base, id: newId('q'), text: words.slice(half).join(' '), at: q.at + len, len: q.len - len },
  ]
  return { ...doc, cues: doc.cues.flatMap((x) => (x.id === id ? parts : [x])) }
}

/** Gộp với câu kế tiếp trong cùng cảnh; null khi không có */
export function mergeCue(doc, id) {
  const q = doc.cues.find((x) => x.id === id)
  if (!q) return null
  const clip = doc.clips.find((c) => c.id === q.clip_id)
  const next = doc.cues.filter((x) => x.clip_id === q.clip_id && x.id !== id && x.at >= q.at && x.at < clip.out).sort((a, b) => a.at - b.at)[0]
  if (!next) return null
  const merged = { ...q, text: `${q.text} ${next.text}`.trim(), len: Math.max(q.at + q.len, next.at + next.len) - q.at, dub: q.dub || next.dub, audio_path: '', audio_sec: 0 }
  return { ...doc, cues: doc.cues.filter((x) => x.id !== next.id).map((x) => (x.id === id ? merged : x)) }
}

/** Dời câu tới mốc t của phim, có thể sang cảnh khác */
export function placeCue(doc, id, t) {
  const at = locate(doc, Math.max(0, t))
  if (!at) return doc
  const { clip } = at.row
  return patchCue(doc, id, { clip_id: clip.id, at: Math.max(clip.in, Math.min(at.source, clip.out - MIN_CLIP)) })
}

export function voiceOf(doc, cue) {
  return cue.voice || doc.voice?.by_speaker?.[cue.speaker] || doc.voice?.default || ''
}

const isNarration = (cue) => !cue.speaker
const ofKind = (cue, kind) => isNarration(cue) === (kind === 'narration')

/** Bật hoặc tắt lồng giọng cho mọi lời dẫn ('narration') hoặc mọi lời thoại ('dialogue') */
export function setDub(doc, kind, on) {
  return { ...doc, cues: doc.cues.map((q) => (ofKind(q, kind) ? { ...q, dub: on } : q)) }
}

export function dubCount(doc, kind) {
  const cues = doc.cues.filter((q) => ofKind(q, kind))
  return { on: cues.filter((q) => q.dub).length, total: cues.length }
}

/** [3, 4, 5, 9] → "3–5, 9" */
export function numberRanges(numbers) {
  const runs = []
  for (const n of numbers) {
    const run = runs[runs.length - 1]
    if (run && n === run[1] + 1) run[1] = n
    else runs.push([n, n])
  }
  return runs.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ')
}

/** Gắn giọng vừa tạo; câu đã đổi lời hoặc giọng trong lúc chờ thì bỏ qua */
export function applyVoices(doc, voices) {
  const byId = new Map(voices.map((v) => [v.id, v]))
  return {
    ...doc,
    cues: doc.cues.map((q) => {
      const v = byId.get(q.id)
      if (!v || v.text.trim() !== q.text.trim() || (v.voice || '') !== voiceOf(doc, q)) return q
      return { ...q, dub: true, audio_path: v.audio_path, audio_sec: v.audio_sec, audio_voice: v.voice || '', audio_speed: v.speed || 1 }
    }),
  }
}

/** Giọng đang có được đọc bằng giọng hoặc tốc độ khác thiết lập hiện tại */
function isOldVoice(doc, q) {
  if (!q.audio_path || q.audio_voice == null) return false
  return q.audio_voice !== voiceOf(doc, q) || q.audio_speed !== (doc.voice?.speed || 1)
}

/** Các câu có lồng giọng mà chưa có giọng, hoặc giọng đã cũ */
export function needVoice(doc) {
  return layout(doc).cues.map((c) => c.cue).filter((q) => q.dub && q.text.trim() && (!q.audio_path || isOldVoice(doc, q)))
}

/** Điền giọng của lượt tạo đã xong lúc không mở studio; null khi không câu nào cần */
export function fillVoices(doc, voices) {
  const waiting = new Set(doc.cues.filter((q) => q.dub && !q.audio_path).map((q) => q.id))
  const next = applyVoices(doc, voices.filter((v) => waiting.has(v.id)))
  return next.cues.some((q, i) => q !== doc.cues[i]) ? next : null
}

export function findIssues(doc, { missing = [] } = {}) {
  const issues = []
  let previous = null
  for (const c of layout(doc).cues) {
    const add = (kind, message) => issues.push({ kind, message, cue_id: c.cue.id, time: c.start })
    if (!c.cue.text.trim()) add('empty', 'Câu chưa có lời')
    if (previous && c.start < previous.end - 0.05) add('overlap', 'Phụ đề chồng lên câu trước')
    if (c.overflow) add('overflow', `Giọng đọc dài hơn khoảng trống ${(c.cue.audio_sec - c.slot).toFixed(1)} giây`)
    if (c.cue.dub && !c.cue.audio_path && c.cue.text.trim()) add('no-voice', 'Chưa tạo giọng đọc')
    if (c.cue.dub && isOldVoice(doc, c.cue)) add('old-voice', 'Đã đổi giọng hoặc tốc độ đọc, cần tạo lại giọng')
    if (!previous || c.end > previous.end) previous = c
  }
  if (missing.length === 1) issues.push({ kind: 'no-video', message: `Phân cảnh ${missing[0]} chưa có video` })
  if (missing.length > 1) issues.push({ kind: 'no-video', message: `${missing.length} phân cảnh chưa có video: ${numberRanges(missing)}` })
  return issues
}

/** Lịch sử hoàn tác. Các thay đổi cùng `key` sát nhau (kéo thanh trượt, gõ chữ) chỉ tính một bước. */
export function createHistory({ limit = 20, mergeMs = 800, now = () => Date.now() } = {}) {
  let past = []
  let current
  let future = []
  let lastKey = null
  let lastAt = 0
  return {
    reset(doc) { past = []; future = []; current = doc; lastKey = null },
    push(doc, key = null) {
      if (!(key && key === lastKey && now() - lastAt < mergeMs)) past = [...past, current].slice(-limit)
      current = doc
      future = []
      lastKey = key
      lastAt = now()
    },
    undo() {
      if (!past.length) return current
      future.push(current)
      current = past.at(-1)
      past = past.slice(0, -1)
      lastKey = null
      return current
    },
    redo() {
      if (!future.length) return current
      past = [...past, current]
      current = future.pop()
      lastKey = null
      return current
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  }
}

export function formatTime(t) {
  const s = Math.max(0, t || 0)
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(Math.floor((s % 60) * 10) / 10).toFixed(1).padStart(4, '0')}`
}

function srtTime(t) {
  const ms = Math.max(0, Math.round(t * 1000))
  const pad = (n, size = 2) => String(Math.floor(n)).padStart(size, '0')
  return `${pad(ms / 3600000)}:${pad((ms / 60000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`
}

/** Phụ đề riêng của lời dẫn, theo mốc của phim */
export function narrationSrt(doc) {
  return layout(doc).cues
    .filter((c) => isNarration(c.cue) && c.cue.text.trim() && c.end > c.start)
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.cue.text.trim()}\n`)
    .join('\n')
}
