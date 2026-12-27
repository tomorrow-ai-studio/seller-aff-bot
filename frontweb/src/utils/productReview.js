export const PRODUCT_STATUS = {
  queued: 'Đang chờ',
  reading: 'Đang lấy dữ liệu',
  review: 'Chờ duyệt',
  approved: 'Đã duyệt',
  error: 'Không đọc được',
}

export const IMAGE_KIND = { sach: 'Ảnh sạch', su_dung: 'Cảnh sử dụng', nhieu_chu: 'Nhiều chữ', khac: 'Khác' }

/** Ba phần của bài: cảnh đầu giữ người xem, cảnh cuối giục mua, còn lại giới thiệu món hàng */
export const shotPart = (i, count) => (i === 0 ? 'Mở đầu (hook)' : i === count - 1 ? 'Chốt đơn' : 'Mô tả')

/** Kịch bản đang chọn ở trang làm video: theo địa chỉ, không có thì bản đã duyệt đầu tiên */
export const chosenScript = (choices, wanted) => (choices.find((s) => s.id === Number(wanted)) || choices.find((s) => s.status === 'approved') || choices[0])?.id ?? null

/** Bấm vào sản phẩm thì đi đâu: đã duyệt vào làm video, chờ duyệt vào duyệt, đang lấy thì chưa mở được */
export function productLink(p) {
  if (p.status === 'approved') return `/anh-video?sp=${p.id}`
  return p.status === 'review' ? `/san-pham/${p.id}` : ''
}

/** Còn việc chạy nền thì trang phải hỏi lại máy chủ */
export const isBusy = (p) => ['queued', 'reading'].includes(p.status) || p.ai_status === 'running' || (p.scripts || []).some((s) => isWriting(s) || s.media?.busy)

export const SCRIPT_STATUS = {
  queued: 'Chờ viết',
  writing: 'Đang viết',
  review: 'Chờ duyệt',
  approved: 'Đã duyệt',
  error: 'Không viết được',
}
export const SHOT_TYPE = { nguoi_dan: 'Người dẫn', can_canh: 'Cận cảnh', su_dung: 'Đang sử dụng' }

/** Thời lượng chọn trước khi viết kịch bản; máy chủ giữ số cảnh và số tiếng của từng mức */
export const SCRIPT_LENGTHS = [
  { value: 15, label: '12–15 giây' },
  { value: 20, label: '18–22 giây' },
  { value: 30, label: '26–30 giây' },
]
export const savedLength = (saved) => (SCRIPT_LENGTHS.find((x) => x.value === Number(saved)) || SCRIPT_LENGTHS[0]).value

export const isWriting = (s) => ['queued', 'writing'].includes(s.status)

/** Sản phẩm đã duyệt mà chưa đủ số kịch bản, hoặc có bản viết hỏng */
export const needsScript = (p, count) => p.status === 'approved' && ((p.scripts || []).length < count || p.scripts.some((s) => s.status === 'error'))

/** Một dòng tình trạng kịch bản cho danh sách sản phẩm */
export function scriptSummary(scripts = []) {
  if (!scripts.length) return ''
  if (scripts.some(isWriting)) return 'Đang viết kịch bản'
  const count = (fn) => scripts.filter(fn).length
  const parts = [
    [count((s) => s.status === 'approved'), 'kịch bản đã duyệt'],
    [count((s) => s.status === 'review' && !s.problem_count), 'kịch bản chờ duyệt'],
    [count((s) => s.status === 'review' && s.problem_count), 'kịch bản cần sửa'],
    [count((s) => s.status === 'error'), 'kịch bản lỗi'],
  ]
  return parts.filter(([n]) => n).map(([n, label]) => `${n} ${label}`).join(', ')
}

export const MEDIA_STATUS = {
  queued: 'Đang chờ',
  running: 'Đang tạo',
  done: 'Đã xong',
  error: 'Chưa tạo được',
}
export const isMaking = (m) => ['queued', 'running'].includes(m?.status)

/** Tình trạng video của sản phẩm; chỉ kịch bản bạn chọn mới có video */
export function mediaSummary(scripts = []) {
  const count = (key) => scripts.filter((s) => s.media?.[key]).length
  return [count('busy') && 'Đang làm video', count('done') && `${count('done')} video`, count('error') && `${count('error')} video lỗi`, scripts.some((s) => s.posted) && `đã đăng ${scripts.reduce((n, s) => n + (s.posted || 0), 0)} lần`].filter(Boolean).join(', ')
}

/** Bật một ý thì các ý trái với nó phải tắt */
export function toggleFact(facts, fact, use) {
  return facts.map((f) => {
    if (f === fact) return { ...f, use }
    return use && fact.group && f.group === fact.group ? { ...f, use: false } : f
  })
}

/** Tên các chỗ mâu thuẫn chưa chọn ý nào */
export function openConflicts(facts) {
  const groups = [...new Set(facts.map((f) => f.group).filter(Boolean))]
  return groups.filter((g) => !facts.some((f) => f.group === g && f.use))
}

/** Luôn có đúng một ảnh chính, nằm trong các ảnh được dùng */
export function pickImage(images, path, { use, main = false }) {
  const next = images.map((x) => (x.path === path ? { ...x, use: main || use } : { ...x }))
  const chosen = (main && next.find((x) => x.path === path)) || next.find((x) => x.main && x.use) || next.find((x) => x.use)
  return next.map((x) => ({ ...x, main: x === chosen }))
}

/** Ảnh gửi kèm mô tả video, theo đúng thứ tự @ảnh1, @ảnh2… */
export function promptSlots(refs = [], presenter = '') {
  let n = 0
  return refs.map((r, i) => {
    const face = r === 'nguoi-dan'
    const path = face ? presenter : r
    return { index: i + 1, kind: face ? 'character' : 'prop', name: face ? 'Người dẫn' : `Ảnh sản phẩm ${++n}`, thumbUrl: path ? `/static/${path}` : '' }
  })
}
