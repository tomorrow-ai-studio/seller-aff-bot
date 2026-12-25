/** Ba việc app cần AI */
export const AI_SLOTS = [
  { type: 'text', title: 'Văn bản', use: 'Đọc thông tin sản phẩm và viết kịch bản' },
  { type: 'image', title: 'Ảnh', use: 'Tạo ảnh nhân vật dẫn video' },
  { type: 'video', title: 'Video', use: 'Tạo video có tiếng từ kịch bản và ảnh sản phẩm' },
]

/**
 * Mỗi việc một cấu hình đang dùng, chọn giống máy chủ: bản mặc định, không có thì bản đang bật đầu tiên.
 * textSource: nguồn văn bản đã chọn; chọn gói đăng nhập mà gói đó chưa kết nối thì không nhận vơ bản khác.
 */
export function aiSlots(rows, textSource = '') {
  return AI_SLOTS.map((slot) => {
    const options = rows.filter((r) => r.service_type === slot.type && r.is_active !== false)
    const plan = slot.type === 'text' && ['claude', 'chatgpt'].includes(textSource) ? textSource : ''
    const current = plan
      ? options.find((r) => r.planSource === plan)
      : options.find((r) => r.is_default) || options.find((r) => !r.planSource)
    return { ...slot, options, current: current || null }
  })
}


/** Gói người dùng vừa kết nối trong hộp thiết lập: dùng luôn nếu chưa có nguồn viết nào, còn lại giữ nguyên lựa chọn cũ. */
export function planToActivate(rows, textSource, planSource) {
  if (!planSource || aiSlots(rows, textSource)[0].current) return null
  return rows.find((r) => r.planSource === planSource && r.connected) || null
}
