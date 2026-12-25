import { MEDIA_STATUS, isMaking } from './productReview.js'

/** Đường dẫn tệp trong kho: mã hoá từng đoạn vì tên có thể chứa [ ], # hoặc chữ tiếng Việt */
export const staticUrl = (path) => '/static/' + String(path).replace(/^\/+/, '').split('/').map(encodeURIComponent).join('/')

export const isExporting = (e) => ['queued', 'running'].includes(e?.status)

export function exportLabel(e) {
  if (!e) return 'Chưa xuất'
  if (e.status === 'queued') return 'Đang chờ xuất'
  if (e.status === 'running') return `Đang xuất ${exportPercent(e)}%`
  if (e.status === 'error') return 'Chưa xuất được'
  return e.stale ? 'Bản cũ' : 'Đã xong'
}

export const exportPercent = (e) => Math.min(100, Math.max(0, Math.round(Number(e?.percent) || 0)))

/** Video cuối của một kịch bản: bản đã xuất; chưa có hoặc xuất hỏng thì tạm dùng video vừa tạo */
export function finalPath(s) {
  const e = s.export
  return (e?.status !== 'error' && e?.path) || s.video?.path || e?.path || ''
}

/** Một trạng thái cho cả tạo và xuất */
export function finalStatus(s) {
  const v = s.video
  if (isMaking(v)) return { kind: v.status, label: MEDIA_STATUS[v.status] }
  if (!v?.path) return v?.status === 'error' ? { kind: 'error', label: MEDIA_STATUS.error } : { kind: '', label: 'Chưa có' }
  const e = s.export
  if (v.stale && !isExporting(e)) return { kind: 'stale', label: 'Bản cũ' }
  return { kind: e?.status === 'done' && e.stale ? 'stale' : e?.status || '', label: exportLabel(e) }
}

/** Kịch bản đã có video gốc mà chưa có bản hoàn chỉnh đúng với nội dung hiện tại */
export const needsExport = (s) => !!s.video?.path && !isExporting(s.export) && (s.export?.status !== 'done' || !!s.export.stale)

/** Tên tệp tải về theo tiêu đề, bỏ các ký tự mà Windows và macOS không nhận */
export function downloadName(title, path = '') {
  const clean = String(title || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ')
  const name = [...clean].slice(0, 80).join('').replace(/^[. ]+|[. ]+$/g, '')
  return `${name || 'Video'}${/\.[a-z0-9]+$/i.exec(path)?.[0] || '.mp4'}`
}
