import { applyVoices, cutSilences, needVoice, numberRanges, voiceOf } from './videoEditTimeline.js'

/**
 * Xuất phim của luồng một chạm bằng đúng bản dựng trong studio: nạp cảnh mới, tạo giọng còn thiếu, lưu, xuất.
 * Chỉnh sửa có sẵn trong studio được giữ. Viết lời hoặc tạo giọng lỗi thì báo qua onNote và vẫn xuất.
 */
export async function exportEpisode({ episodeId, api, waitTask, includeNarration, writeNarration, onNote }) {
  if (includeNarration) {
    try {
      await writeNarration(episodeId)
    } catch (e) {
      if (e.pipelineAborted) throw e
      onNote('Viết lời thuyết minh', e.message || String(e))
    }
  }
  let edit = await api.get(episodeId)
  if (edit.changed?.length) edit = await api.sync(episodeId, edit.revision, false)
  if (edit.missing?.length) onNote('Ghép phim', `Cảnh ${numberRanges(edit.missing)} chưa có video nên không có trong phim`)

  const voiced = await withVoices(edit.document, { episodeId, api, waitTask, onNote })
  if (voiced !== edit.document) edit = await api.save(episodeId, edit.revision, voiced)

  const { task_id } = await api.export(episodeId, edit.revision, {})
  return waitTask(task_id)
}

async function withVoices(doc, { episodeId, api, waitTask, onNote }) {
  const items = needVoice(doc).map((q) => ({ id: q.id, text: q.text, voice: voiceOf(doc, q) }))
  if (!items.length) return doc
  const fail = (message) => onNote('Tạo giọng đọc', message)
  try {
    const { task_id } = await api.voices(episodeId, items, doc.voice?.speed || 1)
    const done = await waitTask(task_id)
    if (done.status !== 'completed') {
      fail(done.error || 'Chưa tạo được giọng')
      return doc
    }
    const { voices = [], failed = [] } = done.result || {}
    if (failed.length) fail(`${failed.length} câu chưa có giọng: ${failed[0].error}`)
    if (!voices.length) return doc
    return trimStills(applyVoices(doc, voices), new Set(voices.map((v) => v.id)))
  } catch (e) {
    if (e.pipelineAborted) throw e
    fail(e.message || String(e))
    return doc
  }
}

/** Cảnh câm vừa có giọng thì bỏ đoạn lặng để phim liền mạch; cảnh đã cắt tay thì để nguyên */
function trimStills(doc, voicedIds) {
  const clipIds = new Set(doc.cues.filter((q) => voicedIds.has(q.id)).map((q) => q.clip_id))
  const only = new Set(doc.clips.filter((c) => clipIds.has(c.id) && !c.has_audio && c.in === 0 && c.out === c.duration).map((c) => c.id))
  return cutSilences(doc, {}, { only }) || doc
}
