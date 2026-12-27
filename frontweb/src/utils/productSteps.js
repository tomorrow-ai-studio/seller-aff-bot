import { chosenScript, isMaking, isWriting } from './productReview.js'
import { isExporting } from './productExport.js'

/** Ảnh hoặc video AI tạo: đang làm, xong, cần xem lại hay chưa có */
const mediaStatus = (m) => (isMaking(m) ? 'generating' : !m?.path ? (m?.status === 'error' ? 'partial' : 'pending') : m.stale ? 'partial' : 'done')

function exportStatus(s) {
  const e = s?.export
  if (isExporting(e)) return 'generating'
  if (!e) return 'pending'
  return e.status === 'done' && !e.stale && !s.video?.stale ? 'done' : 'partial'
}

/** Đã ghi link của đúng video đang có thì xong; đã xuất mà còn điều kiện chưa đạt thì nhắc xem lại */
function postStatus(s) {
  if (!s?.post) return 'pending'
  if (s.post.status === 'running') return 'generating'
  if (s.post.posts.some((x) => x.current)) return 'done'
  return exportStatus(s) === 'done' && s.post.blocks.length ? 'partial' : 'pending'
}

/** Các bước làm video của một sản phẩm; key cũng là id của phần đó trên trang */
export function productSteps({ product, board, script }) {
  const choices = board?.choices || []
  const chosen = chosenScript(choices, script)
  const current = choices.find((x) => x.id === chosen)
  const made = board?.scripts.find((x) => x.script.id === chosen)
  return [
    { key: 'thong-tin', label: 'Thông tin sản phẩm', status: product?.ai_status === 'running' ? 'generating' : product?.status === 'approved' ? 'done' : 'pending' },
    { key: 'kich-ban', label: 'Kịch bản', status: !current ? 'pending' : isWriting(current) ? 'generating' : current.status === 'approved' ? 'done' : 'partial' },
    { key: 'nhan-vat', label: 'Nhân vật', status: mediaStatus(board?.presenter?.item) },
    { key: 'dao-cu', label: 'Đạo cụ', status: product?.images.some((x) => x.use) ? 'done' : 'pending' },
    { key: 'video', label: 'Làm video', status: mediaStatus(made?.video) },
    { key: 'xuat', label: 'Chữ, nhạc và xuất', status: exportStatus(made) },
    { key: 'dang', label: 'Đăng', status: postStatus(made) },
  ]
}
