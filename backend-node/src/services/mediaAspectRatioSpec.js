/**
 * Tham số chính thức "khung hình/tỉ lệ" khi tạo media và cách chuẩn hoá (ảnh + video)
 *
 * ┌──────────────────────────────────────────────────────────────────────────┐
 * │ Google Gemini ảnh generateContent (generationConfig)                     │
 * │   Trường chính thức: aspectRatio (camelCase, enum chuỗi)                             │
 * │   Enum: GEMINI_IMAGE_ASPECT_RATIOS                                         │
 * │   Tài liệu: https://ai.google.dev/gemini-api/docs/image-generation             │
 * ├──────────────────────────────────────────────────────────────────────────┤
 * │ Google Gemini video Veo predictLongRunning (parameters)                    │
 * │   Trường chính thức: aspectRatio (camelCase)                                        │
 * │   Tài liệu: theo mô tả của phiên bản model Veo đang dùng                                          │
 * ├──────────────────────────────────────────────────────────────────────────┤
 * │ Vidu POST /ent/v2/text2video | img2video                                   │
 * │   Trường chính thức: aspect_ratio (snake, vd "16:9")                                │
 * │            resolution ("540p"|"720p"|"1080p", tuỳ model/thời lượng)                  │
 * │   Tài liệu: https://platform.vidu.com/docs/text-to-video                       │
 * ├──────────────────────────────────────────────────────────────────────────┤
 * │ OpenAI Images POST /v1/images/generations                                  │
 * │   Trường chính thức: size (vd DALL·E 3: "1024x1024","1792x1024","1024x1792")        │
 * │   Không có aspect_ratio chuẩn ở cấp trên cùng; một số proxy tương thích OpenAI có nhận thêm aspect_ratio       │
 * ├──────────────────────────────────────────────────────────────────────────┤
 * │ Video kiểu Volcengine/OpenAI của dự án (contents + ratio)                              │
 * │   Đang dùng: ratio; một số gateway nhận cả aspect_ratio                             │
 * └──────────────────────────────────────────────────────────────────────────┘
 */

/** Enum chính thức của Gemini ảnh (các aspectRatio theo tài liệu Google) */
const GEMINI_IMAGE_ASPECT_RATIOS = new Set([
  '1:1', '2:3', '3:2', '3:4', '4:3', '4:5', '5:4', '9:16', '16:9', '21:9',
]);

/** aspect_ratio liệt kê trong tài liệu Vidu text-to-video (21:9 theo giao diện dự án, chuẩn theo phản hồi API) */
const VIDU_ASPECT_RATIOS = new Set(['16:9', '9:16', '3:4', '4:3', '1:1', '21:9']);

/**
 * Giới hạn nhãn tỉ lệ bất kỳ vào enum chính thức của Gemini ảnh (không rõ thì 16:9)
 */
function clampToGeminiImageAspectRatio(ratio) {
  const r = String(ratio || '').trim();
  if (GEMINI_IMAGE_ASPECT_RATIOS.has(r)) return r;
  return '16:9';
}

/**
 * Giới hạn tỉ lệ vào các enum thường gặp của Vidu (không rõ thì 16:9)
 */
function clampToViduAspectRatio(ratio) {
  const r = String(ratio || '').trim();
  if (VIDU_ASPECT_RATIOS.has(r)) return r;
  return '16:9';
}

/**
 * Suy nhãn tỉ lệ từ "2560x1440" / "1440*2560" (cùng nhóm với imageClient.geminiAspectRatio, để lớp tương thích OpenAI kèm aspect_ratio)
 */
function aspectRatioLabelFromPixelSize(size) {
  if (!size || typeof size !== 'string') return '16:9';
  const s = String(size).trim().toLowerCase().replace(/\s/g, '');
  const ratioSet = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9']);
  if (ratioSet.has(s)) return s;
  const match = s.match(/^(\d+)[x*](\d+)$/);
  if (!match) return '16:9';
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return '16:9';
  const r = w / h;
  if (r > 2) return '21:9';
  if (r >= 1.6) return '16:9';
  if (r >= 1.2) return '4:3';
  if (r >= 0.9) return '1:1';
  if (r >= 0.7) return '3:4';
  if (r >= 0.55) return '4:5';
  return '9:16';
}

/**
 * Chuẩn hoá resolution của Vidu; img2video + model dòng q2 thường chỉ có 720p/1080p (540p dễ lỗi nên nâng lên 720p)
 */
function pickViduResolutionParam(resolution, modelName, hasImage) {
  let r = String(resolution || '').trim().toLowerCase();
  if (r === '480p') r = '540p';
  const allowed = new Set(['540p', '720p', '1080p']);
  if (!allowed.has(r)) r = '720p';
  const m = String(modelName || '').toLowerCase();
  const q2FamilyImg = hasImage && /viduq2|vidu2\.0|viduq1/i.test(m);
  if (q2FamilyImg && r === '540p') r = '720p';
  return r;
}

function isGeminiOfficialHost(baseUrl) {
  return /generativelanguage\.googleapis\.com/i.test(String(baseUrl || ''));
}

module.exports = {
  GEMINI_IMAGE_ASPECT_RATIOS,
  VIDU_ASPECT_RATIOS,
  clampToGeminiImageAspectRatio,
  clampToViduAspectRatio,
  aspectRatioLabelFromPixelSize,
  pickViduResolutionParam,
  isGeminiOfficialHost,
};
