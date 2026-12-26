/** URL media thống nhất: ưu tiên local_path, sau đó image_url / video_url */
/** local_path của phân cảnh bị ghi đè bằng đường dẫn video sau khi tạo video: khi đó không phải ảnh */
export function imageLocalPath(item) {
  const lp = String(item?.local_path || '').trim()
  return /\.(mp4|webm|mov)$/i.test(lp) ? '' : lp
}

/** Backend ghi địa chỉ localhost cho file của chính nó; mở qua tên miền thì phải lấy theo trang đang mở */
export function ownStaticUrl(url) {
  return String(url || '').replace(/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(?=\/static\/)/i, '')
}

export function assetImageUrl(item) {
  if (!item) return ''
  const lp = imageLocalPath(item)
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return ownStaticUrl(item.image_url)
}

export function storyboardImageUrl(sb) {
  if (!sb) return ''
  return assetImageUrl(sb)
}

export function storyboardVideoUrl(sb) {
  if (!sb) return ''
  const lp = sb.video_local_path && String(sb.video_local_path).trim()
  if (lp) return '/static/' + lp.replace(/^\//, '')
  return ownStaticUrl(sb.video_url)
}

export function audioUrl(localPath) {
  if (!localPath) return ''
  const p = String(localPath).trim()
  if (!p) return ''
  return '/static/' + p.replace(/^\//, '')
}
