/** Kiểu phụ đề và khung hình, khớp với PRESETS trong backend-node/src/services/videoEditTimeline.js */
export const PRESETS = {
  classic: { label: 'Cổ điển', outline: 0.06, shadow: 0.03 },
  movie: { label: 'Phim', outline: 0.03, shadow: 0.06, italic: true },
  box: { label: 'Nền hộp', outline: 0.22, box: true },
  tiktok: { label: 'TikTok', outline: 0.12, bold: true },
  karaoke: { label: 'Karaoke', outline: 0.08, bold: true },
  pop: { label: 'Pop', outline: 0.1, shadow: 0.04, bold: true },
}

/** Chỉ gồm font có đủ dấu tiếng Việt. Số là chiều cao dòng: ffmpeg tính cỡ chữ theo số này, trình duyệt thì không. */
export const FONTS = {
  Arial: 1.117, Verdana: 1.215, Tahoma: 1.207, 'Times New Roman': 1.107, Georgia: 1.136, 'Courier New': 1.133,
}

export const ASPECTS = [
  { value: 'auto', label: 'Theo cảnh đầu' },
  { value: '16:9', label: '16:9 ngang' },
  { value: '9:16', label: '9:16 dọc' },
  { value: '1:1', label: '1:1 vuông' },
  { value: '4:3', label: '4:3 ngang' },
  { value: '3:4', label: '3:4 dọc' },
]

/** CSS của một câu phụ đề; shortSide là cạnh ngắn của khung đang hiện, tính bằng px */
export function subtitleCss(subtitle, shortSide) {
  const preset = PRESETS[subtitle.preset] || PRESETS.classic
  const lineHeight = FONTS[subtitle.font] || 1.117
  const size = (shortSide * subtitle.size) / 100
  const px = (n) => `${n.toFixed(2)}px`
  return {
    fontFamily: `"${subtitle.font}", Arial, sans-serif`,
    fontSize: px(size / lineHeight),
    lineHeight,
    color: subtitle.color,
    fontWeight: preset.bold ? 700 : 400,
    fontStyle: preset.italic ? 'italic' : 'normal',
    ...(preset.box
      ? { background: 'rgba(0, 0, 0, .62)', padding: px(size * preset.outline) }
      : { WebkitTextStroke: `${px(size * preset.outline * 2)} #000`, paintOrder: 'stroke fill' }),
    ...(preset.shadow ? { textShadow: `${px(size * preset.shadow)} ${px(size * preset.shadow)} 0 rgba(0, 0, 0, .5)` } : {}),
  }
}

export function mediaSrc(path) {
  if (!path) return ''
  return /^(https?:)?\//.test(path) ? path : `/static/${path}`
}
