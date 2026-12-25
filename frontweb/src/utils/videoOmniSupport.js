/**
 * Xác định khả năng dùng nhiều ảnh tham chiếu khi tạo video cho phân cảnh toàn năng (phía frontend, khớp videoClient.shouldUseVolcOmniMultiReference ở backend).
 * Tách từ views/FilmCreate.vue để node --test kiểm thử trực tiếp.
 */

export function videoModelNameFromAiConfig(cfg) {
  if (!cfg) return ''
  const dm = (cfg.default_model || '').toString().trim()
  if (dm) return dm
  const m = cfg.model
  if (Array.isArray(m) && m.length) return String(m[0]).trim()
  return String(m || '').trim()
}

/**
 * Xác định tên model họ Seedance 2.x (khớp videoClient.isSeedance2FamilyModel ở backend).
 * Gồm doubao-seedance-2-0-* / doubao-seedance-2.5-260628 / jimeng-video-seedance-2.0 chính thức,
 * cùng bí danh trung chuyển mingiz-sd2, *-sd2…
 */
export function isSeedance2VideoModel(modelName) {
  const m = String(modelName || '').toLowerCase().trim()
  if (!m) return false
  if (/seedance[-_]?2|seedance2/.test(m)) return true
  if (/2[-_]0[-_]/.test(m)) return true
  // Bí danh cổng: mingiz-sd2, foo_sd2, sd2-bar
  if (/(^|[-_./])sd2($|[-_./])/.test(m)) return true
  return false
}

export function parseAiConfigSettings(cfg) {
  if (!cfg?.settings) return {}
  if (typeof cfg.settings === 'object') return cfg.settings
  try {
    const parsed = JSON.parse(cfg.settings)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (_) {
    return {}
  }
}

/** Mô hình video của Frontie nhận nhiều ảnh tham chiếu (khớp VIDEO_MODELS trong backend services/frontie.js) */
const FRONTIE_OMNI_MODELS = new Set([
  'meta/muse-video-2-economy', 'meta/muse-video-2',
  'google/gemini-omni-1.2-flash-standard', 'google/gemini-omni-1.2-flash', 'google/veo-3.1-lite',
  'x-ai/grok-imagine-video-1.5-standard', 'x-ai/grok-imagine-video-1.5',
  'alibaba/happywan', 'alibaba/wan-3.0', 'bytedance/seedance-2.0', 'bytedance/seedance-2.5',
  'klingai/kling-4.0', 'minimax/hailuo-3',
])

/**
 * Phân cảnh toàn năng + cấu hình video hiện tại có dùng được nhiều ảnh tham chiếu không
 * (Kling Omni, Volcengine Seedance 2.x / toàn năng, Agnes, Seedance2 giá rẻ, tích chọn thủ công…).
 */
export function canUseUniversalOmniVideoApi(cfg) {
  if (!cfg) return false
  const proto = String(cfg.api_protocol || '').toLowerCase()
  const provider = String(cfg.provider || '').toLowerCase()
  const model = videoModelNameFromAiConfig(cfg).toLowerCase()
  if (proto === 'kling_omni') return true
  if ((proto === 'frontie' || provider === 'frontie') && FRONTIE_OMNI_MODELS.has(model)) return true
  // Đã chọn volcengine_omni nghĩa là dùng nhiều ảnh tham chiếu; tên model có thể là bí danh cổng như 996 (ví dụ mingiz-sd2), đừng chặn theo chữ seedance nữa
  if (proto === 'volcengine_omni') return true
  if (proto === 'agnes' || provider === 'agnes' || /agnes-video/.test(model)) {
    return true
  }
  // Seedance2 giá rẻ (ohmybb): mọi preset của nhà cung cấp đều hỗ trợ đa ảnh toàn năng (2.5 tối đa 30 ảnh, còn lại tối đa 9)
  if (provider === 'cheap_seedance2' || /^wb-seedance-2/.test(model) || /^yk-seedance/.test(model) || /^mb-minimax[-_]?h3/.test(model) || model === 'doubao-seedance-2-0-mini-480p' || model === 'seedance2.5-full-480p' || model === 'mb-seedance2.5-480p') return true
  // Họ Seedance 2.x (gồm bản mới như doubao-seedance-2.5-260628) vốn hỗ trợ đa ảnh tham chiếu,
  // cấu hình thường đi theo giao thức “Volcengine” chuẩn, không được đánh giá nhầm là không hỗ trợ rồi hạ cấp (issue #49)
  if (isSeedance2VideoModel(model)) return true
  // Tích rõ “Xác nhận hỗ trợ chế độ toàn năng” trong Cấu hình AI
  const s = parseAiConfigSettings(cfg)
  if (s.supports_universal_omni === true || s.supports_universal_omni === 1 || s.supports_universal_omni === 'true') {
    return true
  }
  return false
}
