/** Trạng thái từng phần của một phân cảnh, để hiện trên dòng thu gọn. */
export function storyboardStatus({
  hasImage, imageBusy, imageError, needsImage = true,
  hasVideo, videoBusy, videoError,
  needsNarration, narration,
}) {
  const state = (done, busy, error) => (busy ? 'busy' : done ? 'done' : error ? 'error' : 'missing')
  const hasNarration = !!String(narration || '').trim()
  const items = []
  if (needsImage || hasImage) items.push({ key: 'image', label: 'Ảnh', state: state(hasImage, imageBusy, imageError) })
  items.push({ key: 'video', label: 'Video', state: state(hasVideo, videoBusy, videoError) })
  if (needsNarration || hasNarration) items.push({ key: 'narration', label: 'Lời dẫn', state: state(hasNarration) })
  return items
}

/** Trạng thái một bước ảnh trên thanh điều hướng; count = số mục còn thiếu ảnh */
export function imageStepProgress(list, isReady, busy = false) {
  const count = list.filter((x) => !isReady(x)).length
  const status = busy ? 'generating' : !list.length ? 'pending' : count ? 'partial' : 'done'
  return { status, count }
}
