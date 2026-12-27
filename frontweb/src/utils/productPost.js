/** Chữ trên nút chia sẻ. Tải video có thể lâu hơn thời gian trình duyệt cho phép mở bảng chia sẻ, khi đó phải bấm lần nữa */
export const shareLabel = ({ loading, ready }) => (loading ? 'Đang tải video' : ready ? 'Video đã sẵn sàng, bấm để chia sẻ' : 'Chia sẻ sang TikTok')

/** Trình duyệt có gửi được tệp video sang app khác không */
export function canShareVideo(nav = globalThis.navigator) {
  try {
    return !!nav?.canShare?.({ files: [new File([''], 'video.mp4', { type: 'video/mp4' })] })
  } catch (_) { return false }
}

/** Mở bảng chia sẻ: 'done' là đã gửi đi, 'closed' là người dùng đóng lại, 'again' là cần bấm lại */
export async function shareFile(file, nav = globalThis.navigator) {
  try {
    await nav.share({ files: [file] })
    return 'done'
  } catch (e) {
    if (e?.name === 'AbortError') return 'closed'
    if (e?.name === 'NotAllowedError') return 'again'
    throw e
  }
}

const pad = (n) => String(n).padStart(2, '0')
/** Giá trị cho ô chọn ngày giờ của trình duyệt, theo giờ trên máy */
export const localInput = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`

export const postedText = (p) => `${new Date(p.posted_at).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })}, @${p.account}${p.current ? '' : ' (bản video cũ)'}`

/** Link đầy đủ đã có tên tài khoản; link rút gọn từ điện thoại thì phải nhập */
export const accountIn = (url) => /tiktok\.com\/@([^/?#]+)/i.exec(String(url))?.[1] || ''
