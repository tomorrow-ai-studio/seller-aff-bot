/** Ảnh phân cảnh lưu vào kho: dramaId có giá trị là kho phim, để trống là kho tư liệu */
export function storyboardLibraryPayload(kind, sb, image, dramaId) {
  const name = String(sb.title || '').trim() || `Phân cảnh ${sb.storyboard_number}`
  return {
    ...(kind === 'scene' ? { location: name } : { name }),
    description: image.prompt || '',
    image_url: image.image_url || '',
    local_path: image.local_path || null,
    source_type: 'storyboard',
    ...(dramaId ? { drama_id: dramaId } : {}),
  }
}
