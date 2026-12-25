const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()

/** Lọc danh sách cấu hình AI theo loại dịch vụ và từ khoá (tên hoặc nhà cung cấp) */
export function filterAiConfigs(rows, { type = '', keyword = '' } = {}) {
  const needle = plain(keyword)
  return rows.filter((row) => (!type || row.service_type === type)
    && (!needle || plain(row.name).includes(needle) || plain(row.provider).includes(needle)))
}
