import { ElMessage } from 'element-plus'
import { uploadAPI } from '@/api/upload'

const MAX_SIDE = 1024
const fail = (message) => { ElMessage.error(message); throw new Error(message) }

/** Thu nhỏ ảnh rồi đổi sang data URL, để gửi đi không vượt giới hạn dung lượng */
async function toDataUrl(src) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = src
  try { await img.decode() } catch (_) { fail('Không đọc được ảnh nhân vật') }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  const ctx = canvas.getContext('2d')
  // JPEG không có nền trong suốt
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

/** AI viết mô tả ngoại hình theo ảnh, tối đa 500 ký tự. Lỗi đã được báo sẵn, nơi gọi chỉ cần giữ mô tả cũ */
export async function describePerson(src) {
  const { description } = await uploadAPI.extractDescriptionFromImage('presenter', await toDataUrl(src))
  const text = String(description || '').replace(/\s+/g, ' ').trim()
  if (!text) fail('AI không trả về mô tả')
  return text.slice(0, 500)
}
