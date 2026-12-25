import { isMaking } from './productReview.js'

export const isChecking = (c) => ['queued', 'running'].includes(c?.status)

/** Chỉ kiểm tra được khi đã có video và video không đang tạo lại */
export const canCheck = (s) => !!s.check && !!s.video?.path && !isMaking(s.video)

export const checkButton = (c) => (c?.issues || c?.stale ? 'Kiểm tra lại' : 'Kiểm tra với ảnh sản phẩm')

/** Các câu báo kết quả. Không thấy lỗi chưa chắc là đạt, nên luôn nhắc tự xem lại */
export function checkMessages(c) {
  if (c?.status === 'queued') return [{ kind: 'hint', text: 'Đang chờ kiểm tra' }]
  if (c?.status === 'running') return [{ kind: 'hint', text: 'Đang so video với ảnh sản phẩm' }]
  const out = []
  if (c?.status === 'error') out.push({ kind: 'problem', text: `Chưa kiểm tra được. ${c.error_msg || 'Hãy thử lại.'}` })
  if (c?.stale) out.push({ kind: 'problem', text: 'Kết quả trước là của video cũ. Hãy kiểm tra lại video này.' })
  else if (c?.issues?.length) out.push({ kind: 'problem', text: `AI thấy ${c.issues.length} chỗ cần xem lại:` })
  else if (c?.issues) out.push({ kind: 'hint', text: 'AI không thấy sai lệch. AI có thể bỏ sót, bạn vẫn nên tự xem lại trước khi đăng.' })
  return out
}

/** Danh sách lỗi của đúng video đang hiện; đang kiểm tra lại thì ẩn đi */
export const checkIssues = (c) => (isChecking(c) || c?.stale ? [] : c?.issues || [])

export const issueText = (x) => (x.shot ? `Cảnh ${x.shot}: ${x.text}` : x.text)

export const similarLink = (x) => `/san-pham/${x.product_id}/kich-ban?kb=${x.id}`

/** Câu báo có nhân vật TikTok cấm. Rỗng nếu ổn */
export const blockedText = (s) => s.blocked || ''
