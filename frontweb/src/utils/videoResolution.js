/** Độ phân giải khi dự án chưa chọn: dựng từ ảnh trên máy không tốn tiền nên lấy 1080p, video AI tính tiền nên lấy 480p */
export function defaultVideoResolution(provider) {
  return provider === 'local_image' ? '1080p' : '480p'
}
