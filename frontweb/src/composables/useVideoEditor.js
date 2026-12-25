import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue'
import { ElMessage } from 'element-plus'
import { videoEditAPI } from '@/api/videoEdits'
import { taskAPI } from '@/api/task'
import { aiAPI } from '@/api/ai'
import { applyVoices, createHistory, fillVoices, findIssues, layout, voiceOf } from '@/utils/videoEditTimeline'

const SAVE_DELAY = 800

/** Trạng thái studio của một tập: bản dựng, hoàn tác, tự lưu và các tác vụ chạy nền */
export function useVideoEditor(episodeId) {
  const doc = shallowRef(null)
  const episode = ref({})
  const missing = ref([])
  const changed = ref([])
  const peaks = shallowRef({})
  const ttsProvider = ref('')
  const loadError = ref('')
  /** saved | dirty | saving | error | conflict */
  const saveState = ref('saved')
  const time = ref(0)
  const playing = ref(false)
  const selection = ref(null)
  const range = reactive({ from: null, to: null })
  const zoom = ref(20)
  const tasks = reactive({ export: null, voices: null })

  const history = createHistory()
  const canUndo = ref(false)
  const canRedo = ref(false)
  let revision = 0
  let saveTimer = null
  let saving = null
  let closed = false
  /** Tác vụ đang gửi đi, chưa có mã: chặn bấm hai lần */
  const starting = new Set()

  const rows = computed(() => (doc.value ? layout(doc.value) : { clips: [], cues: [], total: 0 }))
  const issues = computed(() => (doc.value ? findIssues(doc.value, { missing: missing.value }) : []))
  const selectedClip = computed(() => (selection.value?.type === 'clip' ? doc.value?.clips.find((c) => c.id === selection.value.id) : null))
  const selectedCue = computed(() => (selection.value?.type === 'cue' ? doc.value?.cues.find((c) => c.id === selection.value.id) : null))
  const hasRange = computed(() => range.from != null && range.to != null && range.to - range.from > 0.05)

  function refreshHistory() {
    canUndo.value = history.canUndo()
    canRedo.value = history.canRedo()
  }

  function show(next) {
    doc.value = next
    refreshHistory()
    time.value = Math.min(time.value, rows.value.total)
    if (range.to != null && range.to > rows.value.total) clearRange()
    if (saveState.value === 'conflict') return
    saveState.value = 'dirty'
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => { save().catch(() => {}) }, SAVE_DELAY)
  }

  /** next: bản dựng mới hoặc hàm (bản cũ) => bản mới; null nghĩa là không làm được. key: gộp các thay đổi liên tiếp thành một bước hoàn tác */
  function update(next, key) {
    const value = typeof next === 'function' ? next(doc.value) : next
    if (closed || !value || value === doc.value) return false
    history.push(value, key)
    show(value)
    return true
  }

  /** Sửa một nhóm thiết lập, ví dụ patch('audio', { dub: 1.2 }) */
  function patch(group, values) {
    // el-slider phát lại sự kiện khi giá trị đổi từ ngoài (hoàn tác): không tính là thay đổi mới
    if (Object.keys(values).every((k) => doc.value[group][k] === values[k])) return false
    return update((d) => ({ ...d, [group]: { ...d[group], ...values } }), `${group}:${Object.keys(values).join()}`)
  }

  function undo() { if (history.canUndo()) show(history.undo()) }
  function redo() { if (history.canRedo()) show(history.redo()) }

  function describe(res, { replaceDocument = false } = {}) {
    revision = res.revision
    episode.value = res.episode
    missing.value = res.missing
    changed.value = res.changed
    if (replaceDocument) {
      doc.value = res.document
      saveState.value = 'saved'
    }
  }

  /** Lưu mọi thay đổi đang chờ; xong thì bản trên máy chủ đúng bằng bản đang thấy */
  async function save() {
    clearTimeout(saveTimer)
    while (saving) await saving.catch(() => {})
    if (saveState.value === 'saved') return
    if (saveState.value === 'conflict') {
      ElMessage.error('Bản dựng vừa được sửa ở nơi khác. Hãy tải lại trang')
      throw new Error('Bản dựng vừa được sửa ở nơi khác')
    }
    const sent = doc.value
    saveState.value = 'saving'
    saving = videoEditAPI.save(episodeId, revision, sent)
    try {
      describe(await saving)
      saveState.value = doc.value === sent ? 'saved' : 'dirty'
    } catch (e) {
      saveState.value = e.response?.status === 409 ? 'conflict' : 'error'
      throw e
    } finally {
      saving = null
    }
    if (saveState.value === 'dirty') await save()
  }

  async function load() {
    loadError.value = ''
    try {
      const res = await videoEditAPI.get(episodeId)
      describe(res, { replaceDocument: true })
      history.reset(res.document)
      refreshHistory()
      loadPeaks()
      resumeTasks()
      const configs = (await aiAPI.list('tts')).filter((c) => c.is_active)
      ttsProvider.value = (configs.find((c) => c.is_default) || configs[0])?.provider || ''
    } catch (e) {
      if (!doc.value) loadError.value = e.message || 'Không mở được bản dựng'
    }
  }

  async function loadPeaks() {
    try { peaks.value = await videoEditAPI.waveform(episodeId) } catch (_) { /* thiếu sóng âm vẫn dựng được */ }
  }

  async function sync(reset) {
    await save()
    const res = await videoEditAPI.sync(episodeId, revision, reset)
    describe(res, { replaceDocument: true })
    history.push(res.document)
    refreshHistory()
    selection.value = null
    loadPeaks()
  }

  /** Đặt mốc các câu theo tiếng nói trong video; trả false khi mọi câu đã đúng mốc */
  async function retime() {
    await save()
    const marks = (d) => JSON.stringify(d.cues.map((q) => [q.id, q.clip_id, q.at, q.len]))
    const before = marks(doc.value)
    const res = await videoEditAPI.retime(episodeId, revision)
    describe(res, { replaceDocument: true })
    if (marks(res.document) === before) return false
    history.push(res.document)
    refreshHistory()
    return true
  }

  async function resumeTasks() {
    const list = await taskAPI.listByResource(episodeId).catch(() => [])
    for (const [kind, type, done] of [['export', 'video_edit_export', onExported], ['voices', 'video_edit_voices', onVoices]]) {
      const task = (Array.isArray(list) ? list : []).find((t) => t.type === type && ['pending', 'processing'].includes(t.status))
      if (task) follow(kind, task.id, done)
    }
    // Giọng làm xong lúc không mở studio thì chưa vào bản dựng
    const voices = (Array.isArray(list) ? list : []).filter((t) => t.type === 'video_edit_voices' && t.status === 'completed')
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
      .flatMap((t) => (typeof t.result === 'string' ? JSON.parse(t.result) : t.result)?.voices || [])
    if (voices.length) update((d) => fillVoices(d, voices))
  }

  async function follow(kind, taskId, onDone) {
    tasks[kind] = { id: taskId, progress: 0, message: 'Đang chuẩn bị' }
    let failures = 0
    while (!closed) {
      await new Promise((ok) => setTimeout(ok, 1000))
      let task
      try {
        task = await taskAPI.get(taskId)
        failures = 0
      } catch (_) {
        if (++failures < 5) continue
        task = { status: 'failed', error: 'Mất liên lạc với máy chủ' }
      }
      if (closed) return
      if (task.status === 'completed' || task.status === 'failed') {
        const stopped = tasks[kind]?.stopped
        tasks[kind] = null
        if (task.status === 'completed') onDone(typeof task.result === 'string' ? JSON.parse(task.result) : task.result)
        else if (!stopped) ElMessage.error(task.error || 'Tác vụ thất bại')
        return
      }
      if (tasks[kind]) Object.assign(tasks[kind], { progress: task.progress || 0, message: task.message || '' })
    }
  }

  async function cancelTask(kind) {
    const task = tasks[kind]
    if (!task) return
    task.stopped = true
    try {
      await taskAPI.cancel(task.id)
    } catch (_) {
      task.stopped = false // request.js đã báo lỗi, tác vụ vẫn chạy
    }
  }

  const exported = ref(null)
  function onExported(result) {
    exported.value = result
    if (!result.partial) episode.value = { ...episode.value, video_url: result.video_url }
    ElMessage.success(result.partial ? 'Đã xuất đoạn đã chọn' : 'Đã xuất phim')
  }

  async function start(kind, send, onDone) {
    if (tasks[kind] || starting.has(kind)) return
    starting.add(kind)
    try {
      const { task_id } = await send()
      follow(kind, task_id, onDone)
    } finally {
      starting.delete(kind)
    }
  }

  async function exportFilm(segment = {}) {
    await start('export', async () => {
      await save()
      return videoEditAPI.export(episodeId, revision, segment)
    }, onExported)
  }

  function onVoices({ voices, failed }) {
    update((d) => applyVoices(d, voices))
    if (failed.length) ElMessage.warning(`Đã tạo ${voices.length} giọng, ${failed.length} câu lỗi: ${failed[0].error}`)
    else ElMessage.success(`Đã tạo giọng cho ${voices.length} câu`)
  }

  async function makeVoices(cues) {
    if (tasks.voices) return ElMessage.warning('Đang tạo giọng, hãy đợi lượt này xong')
    const items = cues.filter((q) => q.text.trim()).map((q) => ({ id: q.id, text: q.text, voice: voiceOf(doc.value, q) }))
    if (!items.length) return
    await start('voices', () => videoEditAPI.voices(episodeId, items, doc.value.voice.speed), onVoices)
  }

  function seek(t) { time.value = Math.min(rows.value.total, Math.max(0, t)) }

  function select(type, id, { jump = false } = {}) {
    selection.value = type ? { type, id } : null
    if (!jump) return
    const row = type === 'cue' ? rows.value.cues.find((c) => c.cue.id === id) : rows.value.clips.find((c) => c.clip.id === id)
    if (row) seek(row.start + 0.01)
  }

  function clearRange() { range.from = null; range.to = null }

  const warnUnsaved = (e) => { if (saveState.value !== 'saved') e.preventDefault() }
  window.addEventListener('beforeunload', warnUnsaved)
  onBeforeUnmount(() => {
    closed = true
    clearTimeout(saveTimer)
    window.removeEventListener('beforeunload', warnUnsaved)
  })

  return {
    episodeId, doc, episode, missing, changed, peaks, ttsProvider, loadError, saveState, time, playing, selection, range, zoom, tasks, exported,
    canUndo, canRedo, rows, issues, selectedClip, selectedCue, hasRange,
    load, save, update, patch, undo, redo, sync, retime, exportFilm, makeVoices, cancelTask, seek, select, clearRange,
  }
}
