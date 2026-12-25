const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()
const sameText = (s) => String(s || '').normalize('NFC').toLowerCase().trim()

// Bối cảnh trùng địa điểm nhưng khác thời gian là hai mục khác nhau
const identity = (kind, i) => (kind === 'scene' ? `${sameText(i.location)}|${sameText(i.time)}` : sameText(i.name))

export function sameItems(kind, items, item) {
  const id = identity(kind, item)
  return (items ?? []).filter((e) => identity(kind, e) === id)
}

export const hasSameItem = (kind, items, item) => sameItems(kind, items, item).length > 0

/** Kho phim: mục đang dùng trong phim, rồi mục chỉ nằm trong thư viện của phim */
export function filmItems(kind, dramaItems, libraryItems) {
  const own = dramaItems ?? []
  return [
    ...own.map((item) => ({ key: `drama-${item.id}`, source: 'drama', item })),
    ...(libraryItems ?? [])
      .filter((item) => !hasSameItem(kind, own, item))
      .map((item) => ({ key: `lib-${item.id}`, source: 'lib', item })),
  ]
}

export function filterResources(rows, keyword) {
  const needle = plain(keyword)
  return rows.filter(({ item }) => !needle || [item.name, item.location, item.description].some((v) => plain(v).includes(needle)))
}

/** Bản sao một mục kho tư liệu để đưa vào kho phim */
export function importPayload(item, dramaId) {
  const keys = ['name', 'location', 'time', 'prompt', 'description', 'category', 'tags', 'image_url', 'local_path']
  const data = Object.fromEntries(keys.filter((k) => item[k]).map((k) => [k, item[k]]))
  return { ...data, drama_id: dramaId, source_type: 'imported' }
}
