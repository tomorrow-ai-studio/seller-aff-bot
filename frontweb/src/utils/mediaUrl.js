/** URL media thống nhất: ưu tiên local_path, sau đó image_url / video_url */
/** local_path của phân cảnh bị ghi đè bằng đường dẫn video sau khi tạo video: khi đó không phải ảnh */
export function imageLocalPath(item) {
  const lp = String(item?.local_path || '').trim()
  return /\.(mp4|webm|mov)$/i.test(lp) ? '' : lp
}

export function assetImageUrl(item) {
  if (!item) return ''
  const lp = imageLocalPath(item)
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return item.image_url || ''
}

export function storyboardImageUrl(sb) {
  if (!sb) return ''
  return assetImageUrl(sb)
}

export function storyboardVideoUrl(sb) {
  if (!sb) return ''
  const lp = sb.video_local_path && String(sb.video_local_path).trim()
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return sb.video_url || ''
}

export function audioUrl(localPath) {
  if (!localPath) return ''
  const p = String(localPath).trim()
  if (!p) return ''
  return '/static/' + p.replace(/^\//, '')
}
