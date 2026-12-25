const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()

/** Ảnh cho hộp chọn: ảnh đang dùng trong phim (lọc theo từ khoá) rồi tới ảnh trong kho, mỗi ảnh một lần */
export function mergePickerImages(ownItems, libraryItems, keyword = '', current = null) {
  const skip = current?.local_path || current?.image_url
  const needle = plain(keyword)
  const matched = ownItems.filter((i) => !needle || [i.name, i.location, i.description].some((v) => plain(v).includes(needle)))
  const seen = new Map()
  for (const item of [...matched, ...libraryItems]) {
    const key = item.local_path || item.image_url
    if (key && key !== skip && !seen.has(key)) seen.set(key, { ...item, key })
  }
  return [...seen.values()]
}
