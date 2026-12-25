// Đồng bộ với Go pkg/image + ImageGenerationService: gọi API tạo ảnh, cập nhật image_generations và ảnh đại diện nhân vật
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const aiConfigService = require('./aiConfigService');
const uploadService = require('./uploadService');
const storageLayout = require('./storageLayout');
const taskService = require('./taskService');
const { loadConfig } = require('../config');
const { postJSONWithTimeout } = require('./aiClient');
const { getOpenRouterAttributionHeaders, isOpenRouterConfig } = require('./openrouterHeaders');
const cloudflareImage = require('./cloudflareImage');
const { isWanyouConfig, DEFAULT_WANYOU_BASE_URL } = require('./wanyouConfig');
const { flattenModelIds, pickModelId } = require('./modelId');
const seedance2AssetGuards = require('../utils/seedance2AssetGuards');

/** POST tạo ảnh từ ảnh dùng Node http(s), mặc định 10 phút, tránh undici fetch lỗi mơ hồ với gói lớn/đường truyền chậm */
const IMAGE_HTTP_TIMEOUT_MS = 600000;

// Khi có nhiều ảnh tham chiếu thì chèn vào mọi model hỗ trợ negative_prompt, tránh tạo bố cục chia khung/ghép; đồng thời thêm từ an toàn để giảm bị chặn nhạy cảm
const ANTI_SPLIT_NEGATIVE_PROMPT = 'nsfw, nudity, naked, violence, blood, gore, sensitive content, split panels, side-by-side layout, collage, diptych, triptych, grid layout, multiple panels, comparison view, composite image, two images in one frame';

function mergeNegativePromptFragments(auto, user) {
  const a = (auto || '').trim();
  const u = (user || '').trim();
  if (a && u) return `${a}, ${u}`;
  return a || u || '';
}

/** Tạo ảnh tài sản nhân vật/bối cảnh/đạo cụ: khi yêu cầu truyền rõ model và tài sản có lưu từ phủ định thì gộp với đoạn phủ định tự động rồi gửi cho API ảnh */
function resolveAssetUserNegativeForApi(explicitModelName, storedNegative) {
  const hasModel = explicitModelName != null && String(explicitModelName).trim().length > 0;
  const neg = storedNegative != null ? String(storedNegative).trim() : '';
  return hasModel && neg ? neg : '';
}

// Nạp sharp lười (để nén ảnh tham chiếu, sharp đã khai báo trong package.json)
let _sharp = null;
function getSharp() {
  if (!_sharp) {
    try { _sharp = require('sharp'); } catch (_) {}
  }
  return _sharp;
}

/**
 * Nén buffer một ảnh tham chiếu, mục tiêu ≤ targetKB (mặc định 2048KB=2MB)
 * Nén JPEG với chất lượng giảm dần đến khi đạt hoặc chạm ngưỡng thấp nhất.
 * Nếu không có sharp hoặc nén xong lớn hơn thì trả buffer gốc.
 */
async function compressImageBuffer(buffer, mimeType, targetKB = 2048, log = null) {
  const sharp = getSharp();
  if (!sharp) return { buffer, mimeType };
  const targetBytes = targetKB * 1024;
  if (buffer.length <= targetBytes) return { buffer, mimeType };
  try {
    let quality = 80;
    let compressed = await sharp(buffer).jpeg({ quality }).toBuffer();
    while (compressed.length > targetBytes && quality > 30) {
      quality -= 15;
      compressed = await sharp(buffer).jpeg({ quality }).toBuffer();
    }
    if (compressed.length < buffer.length) {
      if (log) log.info('[Nén ảnh tham chiếu] Nén xong', {
        original_kb: Math.round(buffer.length / 1024),
        compressed_kb: Math.round(compressed.length / 1024),
        quality,
      });
      return { buffer: compressed, mimeType: 'image/jpeg' };
    }
  } catch (e) {
    if (log) log.warn('[Nén ảnh tham chiếu] sharp nén thất bại, dùng ảnh gốc', { error: e.message });
  }
  return { buffer, mimeType };
}

// Nạp cấu hình lười, tránh phụ thuộc vòng và vấn đề thứ tự khởi động
let _appConfig = null;
function getAppConfig() {
  if (!_appConfig) {
    try { _appConfig = loadConfig(); } catch (_) { _appConfig = {}; }
  }
  return _appConfig;
}

/** Đọc thời hạn URL kho ảnh (giờ) từ cấu hình, mặc định 23h để chừa dư */
function getProxyExpireHours() {
  return Number(getAppConfig()?.image_proxy?.expire_hours ?? 23);
}

/**
 * Suy đoán chuẩn API theo tên provider (dự phòng khi chưa đặt api_protocol)
 * Cấu hình đã đặt rõ api_protocol sẽ không đi qua hàm này.
 */
function inferProtocol(provider, model) {
  const p = String(provider || '').toLowerCase();
  if (p === 'pixelrouter') return 'pixelrouter';
  if (p === 'museai') return 'museai';
  if (p === 'frontie') return 'frontie';
  if (p === 'openrouter') return 'openrouter';
  if (p === 'cloudflare') return 'cloudflare';
  if (p === 'wanyou') return 'wanyou';
  if (p === 'dashscope' || p === 'qwen_image') return 'dashscope';
  if (p === 'nano_banana') return 'nano_banana';
  if (p === 'gemini' || p === 'google') return 'gemini';
  if (p === 'volces' || p === 'volcengine' || p === 'volc') return 'volcengine';
  if (/seedream|doubao/i.test(model || '')) return 'volcengine';
  if (p === 'kling' || p === 'klingai') return 'kling';
  if (/^kling-/i.test(model || '')) return 'kling';
  if (p === 'agnes' || /agnes-image|apihub\.agnes-ai\.com/i.test(String(model || ''))) return 'agnes';
  return 'openai';
}

const OPENROUTER_STANDARD_RATIOS = [
  ['1:1', 1],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['4:3', 4 / 3],
  ['3:4', 3 / 4],
  ['3:2', 3 / 2],
  ['2:3', 2 / 3],
  ['21:9', 21 / 9],
];

/** Ánh xạ kích thước pixel (vd. 1024x1792) hoặc chuỗi tỷ lệ sang aspect_ratio OpenRouter hỗ trợ */
function mapOpenRouterImageAspectRatio(size) {
  const raw = String(size || '').trim();
  if (!raw) return undefined;
  if (/^\d+(?:\.\d+)?:\d+$/.test(raw)) return raw;
  const m = /^(\d+)\s*[x*×]\s*(\d+)$/i.exec(raw);
  if (!m) return undefined;
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!(w > 0 && h > 0)) return undefined;
  const target = w / h;
  let best = OPENROUTER_STANDARD_RATIOS[0][0];
  let bestDiff = Infinity;
  for (const [label, ratio] of OPENROUTER_STANDARD_RATIOS) {
    const diff = Math.abs(ratio - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = label;
    }
  }
  return best;
}

function buildOpenRouterImageBody({ model, prompt, size, referenceUrls = [] }) {
  const aspectRatio = mapOpenRouterImageAspectRatio(size);
  const refs = (referenceUrls || []).filter(Boolean).map((url) => ({
    type: 'image_url',
    image_url: { url },
  }));
  return {
    model: model || 'black-forest-labs/flux.2-klein-4b',
    prompt: prompt || '',
    n: 1,
    output_format: 'png',
    ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
    ...(refs.length > 0 ? { input_references: refs } : {}),
  };
}

async function callOpenRouterImageApi(config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path } = opts;
  const base = (config.base_url || 'https://openrouter.ai/api/v1').replace(/\/$/, '');
  let ep = config.endpoint || '/images';
  if (!ep.startsWith('/')) ep = '/' + ep;
  const url = base + ep;

  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const resolvedRefs = rawRefs
    .map((r) => (String(r).trim().startsWith('data:') ? String(r).trim() : resolveImageRef(r, files_base_url, storage_local_path)))
    .filter(Boolean);

  const body = buildOpenRouterImageBody({
    model,
    prompt,
    size,
    referenceUrls: resolvedRefs,
  });
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + (config.api_key || ''),
    ...getOpenRouterAttributionHeaders(config),
  };

  log.info('[OpenRouter] Image API request', {
    url: url.slice(0, 60),
    model: body.model,
    image_gen_id,
    aspect_ratio: body.aspect_ratio,
    ref_count: resolvedRefs.length,
  });

  let raw;
  let httpStatus;
  try {
    const out = await postJSONWithTimeout(url, headers, body, IMAGE_HTTP_TIMEOUT_MS);
    httpStatus = out.statusCode;
    raw = out.raw;
  } catch (e) {
    log.error('[OpenRouter] Image API network error', { image_gen_id, error: e.message, url: url.slice(0, 80) });
    return {
      error: e.message && e.message.includes('timeout')
        ? e.message
        : ('Yêu cầu mạng tạo ảnh thất bại: ' + e.message),
    };
  }
  if (httpStatus < 200 || httpStatus >= 300) {
    log.error('[OpenRouter] Image API failed', { status: httpStatus, body: raw.slice(0, 300) });
    let errMsg = 'Yêu cầu tạo ảnh thất bại: ' + httpStatus;
    try {
      const errJson = JSON.parse(raw);
      const msg = errJson.error?.message || errJson.message || errJson.error;
      if (msg) errMsg += ' - ' + (typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200));
    } catch (_) {
      if (raw && raw.length) errMsg += ' - ' + raw.slice(0, 200);
    }
    return { error: errMsg };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    return { error: 'Kết quả tạo ảnh sai định dạng' };
  }
  const item = data.data && data.data[0];
  let imageUrl = item && (item.url || item.image_url);
  if (!imageUrl && item?.b64_json) {
    const mime = item.media_type || 'image/png';
    imageUrl = `data:${mime};base64,${String(item.b64_json).replace(/\s/g, '')}`;
  }
  if (!imageUrl) {
    return { error: 'Không trả về địa chỉ ảnh' };
  }
  return { image_url: imageUrl };
}

async function callCloudflareImageApi(config, log, opts) {
  const { reference_image_urls, files_base_url, storage_local_path, image_gen_id } = opts;
  const references = [];
  for (const ref of (Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [])) {
    if (references.length >= 4) break;
    try {
      let part = await resolveWanyouEditImagePart(ref, references.length, storage_local_path);
      if (!part && files_base_url) {
        const full = resolveImageRef(ref, files_base_url, storage_local_path);
        if (full && full !== ref) part = await resolveWanyouEditImagePart(full, references.length, storage_local_path);
      }
      if (part) references.push(part.buffer);
    } catch (e) {
      log.warn('[Cloudflare] Bỏ qua ảnh tham chiếu khi đọc', { image_gen_id, error: e.message });
    }
  }
  try {
    return await cloudflareImage.generate(config, log, { ...opts, references });
  } catch (e) {
    log.error('[Cloudflare] Image API failed', { image_gen_id, error: e.message });
    return { error: 'Yêu cầu tạo ảnh thất bại: ' + e.message };
  }
}

/**
 * Đọc ảnh tham chiếu (data URL / đường dẫn tệp cục bộ / HTTP URL) thành { buffer, mime, filename },
 * dùng cho nhiều ảnh tham chiếu phân cảnh của WanYou API (lxmone.xyz) multipart /v1/images/edits.
 */
async function resolveWanyouEditImagePart(ref, index, storageLocalPath) {
  const raw = String(ref || '').trim();
  if (!raw) return null;
  if (raw.startsWith('data:')) {
    const m = /^data:([^;,]+);base64,(.*)$/s.exec(raw);
    if (!m) return null;
    const mime = (m[1] || 'image/png').trim();
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : (mime.includes('webp') ? 'webp' : 'png');
    return {
      buffer: Buffer.from(m[2].replace(/\s/g, ''), 'base64'),
      mime,
      filename: `source_${index + 1}.${ext}`,
    };
  }
  if (/^https?:\/\//i.test(raw)) {
    const res = await fetch(raw);
    if (!res.ok) return null;
    const mime = (res.headers.get('content-type') || 'image/png').split(';')[0].trim();
    const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : (mime.includes('webp') ? 'webp' : 'png');
    return {
      buffer: Buffer.from(await res.arrayBuffer()),
      mime,
      filename: `source_${index + 1}.${ext}`,
    };
  }
  const candidates = [];
  if (path.isAbsolute(raw)) candidates.push(raw);
  if (storageLocalPath) {
    candidates.push(path.join(storageLocalPath, raw.replace(/^\/+/, '')));
    candidates.push(path.join(storageLocalPath, raw.replace(/^\/?static\//, '')));
  }
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) {
        const ext = (path.extname(p).slice(1) || 'png').toLowerCase();
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : (ext === 'webp' ? 'image/webp' : 'image/png');
        return {
          buffer: fs.readFileSync(p),
          mime,
          filename: `source_${index + 1}.${ext}`,
        };
      }
    } catch (_) {}
  }
  return null;
}

async function callWanyouImageApi(config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path } = opts;
  const base = (config.base_url || DEFAULT_WANYOU_BASE_URL).replace(/\/$/, '').replace(/\/images\/(generations|edits)$/, '');
  const activeModel = String(model || 'gpt-image-2').trim();
  const activeSize = String(size || '1024x1024').trim();
  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean).slice(0, 3) : [];

  const resolvedParts = [];
  for (let i = 0; i < rawRefs.length; i += 1) {
    const r = String(rawRefs[i]).trim();
    let part = null;
    try {
      part = await resolveWanyouEditImagePart(r, i, storage_local_path);
      if (!part && files_base_url) {
        const fullRef = resolveImageRef(r, files_base_url, storage_local_path);
        if (fullRef && fullRef !== r) {
          part = await resolveWanyouEditImagePart(fullRef, i, storage_local_path);
        }
      }
    } catch (e) {
      log?.warn?.('[WanYou] Bỏ qua ảnh tham chiếu khi đọc', { image_gen_id, index: i, error: e.message });
    }
    if (part) resolvedParts.push(part);
  }

  let resStatus = 0;
  let raw = '';
  try {
    if (resolvedParts.length > 0) {
      const editUrl = `${base}/images/edits`;
      const fieldName = activeModel.toLowerCase() === 'gpt-image-2a' && resolvedParts.length === 1 ? 'image' : 'image[]';
      const form = new FormData();
      form.append('model', activeModel);
      form.append('prompt', prompt || '');
      form.append('size', activeSize);
      form.append('n', '1');
      for (const part of resolvedParts) {
        form.append(fieldName, new Blob([part.buffer], { type: part.mime }), part.filename);
      }
      log?.info?.('[WanYou] Multipart Image Edit POST', {
        url: editUrl,
        model: activeModel,
        size: activeSize,
        image_gen_id,
        ref_count: resolvedParts.length,
      });
      const res = await fetch(editUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + (config.api_key || '') },
        body: form,
      });
      resStatus = res.status;
      raw = await res.text();
    } else {
      const genUrl = `${base}/images/generations`;
      const body = {
        model: activeModel,
        prompt: prompt || '',
        size: activeSize,
        n: 1,
        response_format: 'url',
      };
      log?.info?.('[WanYou] Image Generation POST', {
        url: genUrl,
        model: activeModel,
        size: activeSize,
        image_gen_id,
      });
      const out = await postJSONWithTimeout(
        genUrl,
        {
          'Content-Type': 'application/json',
          Authorization: 'Bearer ' + (config.api_key || ''),
        },
        body,
        IMAGE_HTTP_TIMEOUT_MS
      );
      resStatus = out.statusCode;
      raw = out.raw;
    }
  } catch (e) {
    log?.error?.('[WanYou] Image API network error', { image_gen_id, error: e.message });
    return { error: 'Yêu cầu mạng tạo ảnh thất bại: ' + e.message };
  }

  if (resStatus < 200 || resStatus >= 300) {
    let errMsg = 'Yêu cầu tạo ảnh thất bại: ' + resStatus;
    try {
      const errJson = JSON.parse(raw);
      const msg = errJson.error?.message || errJson.message || errJson.error;
      if (msg) errMsg += ' - ' + (typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200));
    } catch (_) {
      if (raw) errMsg += ' - ' + raw.slice(0, 200);
    }
    return { error: errMsg };
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (_) {
    return { error: 'Kết quả tạo ảnh sai định dạng' };
  }
  const item = data.data && data.data[0];
  let imageUrl = item && (item.url || item.image_url);
  if (!imageUrl && item?.b64_json) {
    imageUrl = `data:image/png;base64,${String(item.b64_json).replace(/\s/g, '')}`;
  }
  if (!imageUrl) {
    return { error: 'Không trả về địa chỉ ảnh' };
  }
  return { image_url: imageUrl };
}

/**
 * Lấy cấu hình ảnh mặc định: ưu tiên cấu hình được tick "mặc định" ở frontend (is_default), cùng loại thì theo độ ưu tiên (priority);
 * tuỳ chọn lọc thêm theo preferredProvider / preferredModel.
 * @param {object} db
 * @param {string} [preferredModel] - khi chỉ định tên model, chọn cấu hình khớp có chứa model đó
 * @param {string} [preferredProvider] - chỉ định nhà cung cấp (vd. openai / dashscope), chỉ chọn trong cấu hình của provider đó
 * @param {string} [imageServiceType] - 'image' tạo ảnh từ văn bản (nhân vật/bối cảnh/đạo cụ),'storyboard_image' tạo ảnh phân cảnh (hỗ trợ ảnh tham chiếu); mặc định là 'image'
 */
function getDefaultImageConfig(db, preferredModel, preferredProvider, imageServiceType) {
  const serviceType = imageServiceType || 'image';
  let configs = aiConfigService.listConfigs(db, serviceType);
  if (configs.length === 0 && serviceType === 'storyboard_image') {
    configs = aiConfigService.listConfigs(db, 'image');
  }
  let active = configs.filter((c) => c.is_active);
  if (preferredModel === 'codex-imagegen' || preferredProvider === 'codex_imagegen') {
    active = active.filter((c) => c.provider === 'codex_imagegen');
  }
  if (active.length === 0) return null;
  if (preferredProvider && String(preferredProvider).trim()) {
    const want = String(preferredProvider).trim().toLowerCase();
    const byProvider = active.filter((c) => (c.provider || '').toLowerCase() === want);
    if (byProvider.length > 0) active = byProvider;
  }
  if (preferredModel) {
    for (const c of active) {
      const models = Array.isArray(c.model) ? c.model : (c.model != null ? [c.model] : []);
      if (models.includes(preferredModel)) return c;
    }
  }
  // Dùng rõ ràng "mặc định" đặt ở frontend: ưu tiên is_default, rồi priority giảm dần (listConfigs đã sắp theo is_default DESC, priority DESC, lấy phần tử đầu là được)
  const defaultOne = active.find((c) => c.is_default);
  if (defaultOne) return defaultOne;
  return active[0];
}

// Đồng bộ với Go image_generation_service: openai/chatfire dùng "/images/generations", base_url thường đã có /v1
function buildImageUrl(config) {
  const base = (config.base_url || '').replace(/\/$/, '');
  let ep = config.endpoint || '/images/generations';
  if (!ep.startsWith('/')) ep = '/' + ep;
  return base + ep;
}

const RETIRED_QWEN_IMAGE_MODELS = {
  'qwen-image-max': 'qwen-image-3.0',
  'qwen-image-plus': 'qwen-image-3.0',
  'qwen-image': 'qwen-image-3.0',
};

function isDashScopeImageConfig(config) {
  return String(config?.base_url || '').toLowerCase().includes('dashscope.aliyuncs.com');
}

/** qwen-image / qwen-image-plus / qwen-image-max đã ngừng từ 2026-10-10. Chỉ thay trên địa chỉ Bailian chính thức. */
function resolveDashScopeImageModel(config, model) {
  const id = pickModelId(model);
  if (!id || !isDashScopeImageConfig(config)) return id || model;
  return RETIRED_QWEN_IMAGE_MODELS[id.toLowerCase()] || id;
}

function getModelFromConfig(config, preferredModel) {
  const models = flattenModelIds(config?.model);
  const preferred = pickModelId(preferredModel);
  const fallback = pickModelId(config?.default_model);
  let picked = models[0] || 'dall-e-3';
  if (preferred && models.includes(preferred)) picked = preferred;
  else if (fallback && models.includes(fallback)) picked = fallback;
  return resolveDashScopeImageModel(config, picked);
}

// size của Tongyi Wanxiang: định dạng "rộng*cao", tổng pixel phải trong khoảng 589824(768*768)~1638400(1280*1280)
const DASHSCOPE_MIN_PIXELS = 589824;
const DASHSCOPE_MAX_PIXELS = 1638400;

// Doubao-Seedream-4.5 của Volcengine yêu cầu tối thiểu 3,686,400 pixel (1920*1920)
// cần tự phóng to yêu cầu độ phân giải thấp lên mức này, giữ tỷ lệ
const SEEDREAM_MIN_PIXELS = 3686400;

function fixSeedreamSize(size) {
  if (!size || typeof size !== 'string') return '1920x1920'; // mặc định dùng mức tối thiểu 1920x1920
  // hỗ trợ dạng 1024x1024 hoặc 1024*1024, phân giải thống nhất
  const s = size.trim().toLowerCase().replace(/\*/g, 'x');
  const match = s.match(/^(\d+)\s*x\s*(\d+)$/);
  if (!match) return '1920x1920';
  
  let w = parseInt(match[1], 10);
  let h = parseInt(match[2], 10);
  if (!w || !h) return '1920x1920';
  
  const pixels = w * h;
  if (pixels >= SEEDREAM_MIN_PIXELS) return `${w}x${h}`; // đã đạt chuẩn, dùng luôn
  
  // cần phóng to
  const scale = Math.sqrt(SEEDREAM_MIN_PIXELS / pixels);
  // Làm tròn lên bội số của 64 (model AI thường ưa căn 64/32/16, chọn 64 cho chắc)
  w = Math.ceil((w * scale) / 64) * 64;
  h = Math.ceil((h * scale) / 64) * 64;
  
  // Kiểm tra lại xem làm tròn có khiến hơi nhỏ hơn chuẩn không (ceil thì không nên, nhưng cho chắc)
  if (w * h < SEEDREAM_MIN_PIXELS) {
    w += 64;
    h += 64;
  }
  
  return `${w}x${h}`;
}

/** Agnes Image 2.1/2.5: chính thức khuyến nghị bậc size + ratio, đừng truyền thẳng độ phân giải hiển thị như 1920x1080 */
const AGNES_IMAGE_RATIO_VALUES = [
  ['1:1', 1],
  ['3:4', 3 / 4],
  ['4:3', 4 / 3],
  ['16:9', 16 / 9],
  ['9:16', 9 / 16],
  ['2:3', 2 / 3],
  ['3:2', 3 / 2],
  ['21:9', 21 / 9],
];

function isAgnesImageConfig(config, model) {
  const p = String(config?.provider || '').toLowerCase();
  const m = String(model || '').toLowerCase();
  const base = String(config?.base_url || '').toLowerCase();
  return p === 'agnes' || /agnes-image/.test(m) || /apihub\.agnes-ai\.com/.test(base);
}

function closestAgnesImageRatio(w, h) {
  if (!w || !h) return '1:1';
  const r = w / h;
  let best = '1:1';
  let bestD = Infinity;
  for (const [label, tr] of AGNES_IMAGE_RATIO_VALUES) {
    const d = Math.abs(Math.log(r) - Math.log(tr));
    if (d < bestD) {
      bestD = d;
      best = label;
    }
  }
  return best;
}

function agnesImageTierFromMaxDim(maxDim) {
  if (maxDim >= 3500) return '3K';
  if (maxDim >= 1600) return '2K';
  return '1K';
}

/** Ánh xạ kích thước pixel của dự án sang bậc size Agnes + ratio (quy chuẩn chính thức 2.1/2.5) */
function mapAgnesImageSizeSpec(size) {
  if (!size || typeof size !== 'string') return { size: '2K', ratio: '1:1' };
  const raw = size.trim();
  const tierMatch = raw.match(/^([1-4])[Kk]$/);
  if (tierMatch) return { size: `${tierMatch[1]}K`, ratio: '1:1' };
  const s = raw.toLowerCase().replace(/\*/g, 'x');
  const match = s.match(/^(\d+)\s*x\s*(\d+)$/);
  if (!match) return { size: '2K', ratio: '1:1' };
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return { size: '2K', ratio: '1:1' };
  return {
    size: agnesImageTierFromMaxDim(Math.max(w, h)),
    ratio: closestAgnesImageRatio(w, h),
  };
}

/** @deprecated tương thích test/lời gọi cũ; yêu cầu mới hãy dùng mapAgnesImageSizeSpec */
function fixAgnesImageSize(size) {
  return mapAgnesImageSizeSpec(size).size;
}

function dashScopeSize(size) {
  if (!size || typeof size !== 'string') return '1280*1280';
  const s = String(size).trim().toLowerCase().replace(/x/g, '*');
  const match = s.match(/^(\d+)\s*\*\s*(\d+)$/);
  if (!match) return '1280*1280';
  let w = parseInt(match[1], 10);
  let h = parseInt(match[2], 10);
  if (!w || !h) return '1280*1280';
  let pixels = w * h;
  if (pixels <= DASHSCOPE_MAX_PIXELS && pixels >= DASHSCOPE_MIN_PIXELS) return `${w}*${h}`;
  if (pixels > DASHSCOPE_MAX_PIXELS) {
    const scale = Math.sqrt(DASHSCOPE_MAX_PIXELS / pixels);
    w = Math.max(16, Math.round((w * scale) / 16) * 16);
    h = Math.max(16, Math.round((h * scale) / 16) * 16);
    if (w * h > DASHSCOPE_MAX_PIXELS) {
      w = Math.min(w, 1280);
      h = Math.min(h, Math.floor(DASHSCOPE_MAX_PIXELS / w));
      h = Math.floor(h / 16) * 16;
    }
    return `${w}*${h}`;
  }
  const scale = Math.sqrt(DASHSCOPE_MIN_PIXELS / pixels);
  w = Math.max(384, Math.round((w * scale) / 16) * 16);
  h = Math.max(384, Math.round((h * scale) / 16) * 16);
  return `${w}*${h}`;
}

// Lấy URL ảnh đầu tiên trong output.choices do DashScope trả về (tương thích type là "image" hoặc chỉ có trường image)
function parseDashScopeImageUrl(data) {
  const choices = data?.output?.choices;
  if (!Array.isArray(choices)) return null;
  for (const c of choices) {
    const content = c?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const part of content) {
      if (!part) continue;
      if (part.image && (part.type === 'image' || !part.type)) return part.image;
    }
  }
  return null;
}

// Nhãn tỷ lệ khung Gemini hỗ trợ → giá trị w/h (khớp API)
const GEMINI_ASPECT_NUMERIC = [
  ['21:9', 21 / 9],
  ['16:9', 16 / 9],
  ['3:2', 3 / 2],
  ['4:3', 4 / 3],
  ['5:4', 5 / 4],
  ['1:1', 1],
  ['4:5', 4 / 5],
  ['3:4', 3 / 4],
  ['2:3', 2 / 3],
  ['9:16', 9 / 16],
];

/** Chọn aspectRatio Gemini gần nhất theo kích thước pixel (khoảng cách log, tránh 1440×2560 bị nhận nhầm là 4:5) */
function closestGeminiAspectRatioFromPixels(w, h) {
  if (!w || !h) return '1:1';
  const r = w / h;
  let best = '1:1';
  let bestD = Infinity;
  for (const [label, tr] of GEMINI_ASPECT_NUMERIC) {
    const d = Math.abs(Math.log(r) - Math.log(tr));
    if (d < bestD) {
      bestD = d;
      best = label;
    }
  }
  return best;
}

// Tỷ lệ Gemini tạo ảnh hỗ trợ: 1:1 / 16:9 / 9:16 / 4:3 / 3:4 / 3:2 / 2:3 / 5:4 / 4:5 / 21:9
function geminiAspectRatio(size) {
  if (!size || typeof size !== 'string') return '16:9';
  const s = String(size).trim().toLowerCase().replace(/\s/g, '');
  const ratioSet = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9']);
  if (ratioSet.has(s)) return s;
  const match = s.match(/^(\d+)[x*](\d+)$/);
  if (!match) return '1:1';
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  return closestGeminiAspectRatioFromPixels(w, h);
}

function parseSizeWxHForGemini(size) {
  const match = String(size || '').trim().toLowerCase().replace(/\s/g, '').match(/^(\d+)[x*](\d+)$/);
  if (!match) return null;
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return null;
  return { w, h };
}

/**
 * REST chính thức của Google: tỷ lệ khung nằm ở generationConfig.imageConfig.aspectRatio (không phải aspectRatio cấp cao nhất).
 * Trường cấp cao nhất bị bỏ qua → hành vi thành "khớp kích thước ảnh tham chiếu" hoặc gần 1:1; ảnh tham chiếu thường là bốn góc nhìn nằm ngang nên ảnh ra dễ nằm ngang,
 * rồi contain cục bộ về 9:16 sẽ có viền đen trên dưới.
 * imageSize (1K/2K/4K) xem tài liệu chính thức, chỉ model gemini-3.x hỗ trợ; 2.5 không truyền.
 */
function buildGeminiImageConfig(aspectRatio, modelName, size) {
  const imageConfig = { aspectRatio };
  const m = String(modelName || '').toLowerCase();
  const supportsImageSize =
    m.includes('gemini-3') || m.includes('3.1-flash-image') || m.includes('3-pro-image');
  if (supportsImageSize) {
    const px = parseSizeWxHForGemini(size);
    const longEdge = px ? Math.max(px.w, px.h) : 0;
    // Dùng 2K để khớp mức 1440/2560 hay gặp trong dự án; kích thước nhỏ mới dùng 1K (tránh mặc định 4K làm token tăng vọt)
    imageConfig.imageSize = longEdge >= 1200 ? '2K' : '1K';
  }
  return imageConfig;
}

// size của nano-banana đổi sang aspectRatio (1:1 / 16:9 / 9:16 / 4:3 / 3:4 / 3:2 / 2:3 / 5:4 / 4:5 / 21:9 / auto)
function nanoBananaAspectRatio(size) {
  if (!size || typeof size !== 'string') return 'auto';
  const s = String(size).trim().toLowerCase().replace(/\s/g, '');
  const ratioSet = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '5:4', '4:5', '21:9']);
  if (ratioSet.has(s)) return s;
  const match = s.match(/^(\d+)[x*](\d+)$/);
  if (!match) return 'auto';
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return 'auto';
  return closestGeminiAspectRatioFromPixels(w, h);
}

// aspect_ratio của Kling: 16:9 / 9:16 / 1:1 / 4:3 / 3:4 / 3:2 / 2:3
function klingImageAspectRatio(size) {
  if (!size) return '16:9';
  const s = String(size).trim().toLowerCase().replace(/\s/g, '');
  const ratioSet = new Set(['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3']);
  if (ratioSet.has(s)) return s;
  const match = s.match(/^(\d+)[x*](\d+)$/);
  if (!match) return '1:1';
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return '1:1';
  const r = w / h;
  if (r >= 1.6) return '16:9';
  if (r >= 1.2) return '4:3';
  if (r >= 0.9) return '1:1';
  if (r >= 0.7) return '3:4';
  return '9:16';
}

/**
 * Gọi API tạo ảnh Kling AI (tác vụ bất đồng bộ, thăm dò định kỳ)
 * Model hỗ trợ: kling-image / kling-omni-image (và các model kling-* khác)
 * Chuẩn API: POST /v1/images/generations → thăm dò GET /v1/images/generations/{taskId}
 * Xác thực: Authorization: Bearer {api_key}
 */
async function callKlingImageApi(config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path } = opts;
  const base = (config.base_url || 'https://api.klingai.com').replace(/\/$/, '');
  const apiKey = config.api_key || '';
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + apiKey,
  };

  let ep = config.endpoint || '/v1/images/generations';
  if (!ep.startsWith('/')) ep = '/' + ep;
  const submitUrl = base + ep;

  const aspectRatio = klingImageAspectRatio(size);
  const m = model || 'kling-image';

  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const resolvedRefs = rawRefs.map((r) => resolveImageRef(r, files_base_url, storage_local_path)).filter(Boolean);

  const body = {
    model: m,
    prompt: prompt || '',
    aspect_ratio: aspectRatio,
    n: 1,
    callback_url: '',
  };

  if (resolvedRefs.length > 0) {
    // image_reference của Kling hỗ trợ loại subject (người/chủ thể) và face (khuôn mặt)
    body.image_reference = resolvedRefs.slice(0, 1).map((url) => ({ type: 'subject', url }));
    body.image_fidelity = 0.5;
  }

  const bodyForLog = { ...body };
  if (Array.isArray(bodyForLog.image_reference)) {
    bodyForLog.image_reference = bodyForLog.image_reference.map((r) =>
      r.url && r.url.startsWith('data:') ? { ...r, url: '(base64)' } : r
    );
  }
  log.info('[Kling tạo ảnh] Gửi yêu cầu', {
    url: submitUrl, model: m, image_gen_id,
    has_ref: resolvedRefs.length > 0,
    aspect_ratio: aspectRatio,
    body_preview: JSON.stringify(bodyForLog).slice(0, 300),
  });

  let submitRaw;
  let submitStatus;
  try {
    const out = await postJSONWithTimeout(submitUrl, headers, body, IMAGE_HTTP_TIMEOUT_MS);
    submitStatus = out.statusCode;
    submitRaw = out.raw;
  } catch (e) {
    log.error('[Kling tạo ảnh] Lỗi mạng', { image_gen_id, error: e.message });
    return { error: 'Yêu cầu mạng tạo ảnh Kling thất bại: ' + e.message };
  }

  if (submitStatus < 200 || submitStatus >= 300) {
    let errMsg = 'Yêu cầu tạo ảnh Kling thất bại: ' + submitStatus;
    try {
      const errJson = JSON.parse(submitRaw);
      const msg = errJson.message || errJson.msg || (errJson.error && (errJson.error.message || errJson.error));
      if (msg) errMsg += ' - ' + String(msg).slice(0, 200);
    } catch (_) {
      if (submitRaw) errMsg += ' - ' + submitRaw.slice(0, 200);
    }
    log.error('[Kling tạo ảnh] Yêu cầu thất bại', { status: submitStatus, body: submitRaw.slice(0, 500), image_gen_id });
    return { error: errMsg };
  }

  let submitData;
  try {
    submitData = JSON.parse(submitRaw);
  } catch (e) {
    return { error: 'Kling trả về sai định dạng: ' + submitRaw.slice(0, 200) };
  }

  if (submitData.code !== undefined && submitData.code !== 0) {
    return { error: `Lỗi Kling(${submitData.code}): ${submitData.message || 'Lỗi không xác định'}` };
  }

  // Một số trường hợp có thể trả ảnh đồng bộ (dự phòng)
  const directUrl = submitData?.data?.task_result?.images?.[0]?.url;
  if (directUrl) {
    log.info('[Kling tạo ảnh] Trả ảnh đồng bộ', { image_gen_id });
    return { image_url: directUrl };
  }

  const taskId = submitData?.data?.task_id;
  if (!taskId) {
    log.warn('[Kling tạo ảnh] Không trả về task_id', { image_gen_id, raw_preview: submitRaw.slice(0, 300) });
    return { error: 'Kling không trả về task_id: ' + submitRaw.slice(0, 200) };
  }

  // Dựng URL thăm dò
  const cfgQEp = config.query_endpoint
    ? (config.query_endpoint.startsWith('/') ? config.query_endpoint : '/' + config.query_endpoint)
    : '';
  function buildKlingQueryUrl(tid) {
    if (cfgQEp) return base + cfgQEp.replace(/\{taskId\}/gi, encodeURIComponent(tid)).replace(/\{task_id\}/gi, encodeURIComponent(tid)).replace(/\{id\}/gi, encodeURIComponent(tid));
    return base + ep + '/' + encodeURIComponent(tid);
  }

  log.info('[Kling tạo ảnh] Đã gửi tác vụ, bắt đầu thăm dò', { image_gen_id, task_id: taskId });
  const maxAttempts = 60;
  const intervalMs = 4000;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    try {
      const queryRes = await fetch(buildKlingQueryUrl(taskId), { method: 'GET', headers });
      if (!queryRes.ok) continue;
      const queryData = JSON.parse(await queryRes.text());
      const status = queryData?.data?.task_status;
      log.info('[Kling tạo ảnh] Trạng thái thăm dò', { image_gen_id, task_id: taskId, attempt, status });
      if (status === 'succeed') {
        const imgUrl = queryData?.data?.task_result?.images?.[0]?.url;
        if (imgUrl) {
          log.info('[Kling tạo ảnh] Tạo xong', { image_gen_id, task_id: taskId });
          return { image_url: imgUrl };
        }
        return { error: 'Kling không trả về địa chỉ ảnh' };
      }
      if (status === 'failed') {
        const errMsg = queryData?.data?.task_status_msg || 'Tác vụ thất bại';
        log.warn('[Kling tạo ảnh] Tác vụ thất bại', { image_gen_id, task_id: taskId, error: errMsg });
        return { error: 'Kling tạo thất bại: ' + errMsg };
      }
    } catch (e) {
      log.warn('[Kling tạo ảnh] Yêu cầu kiểm tra trạng thái thất bại', { attempt, error: e.message, image_gen_id });
    }
  }
  return { error: 'Kling tạo ảnh quá thời gian chờ' };
}

/**
 * Gọi API tạo ảnh NanoBanana (tác vụ bất đồng bộ, thăm dò định kỳ)
 * Model → endpoint:
 *   nano-banana-2   → POST /api/v1/nanobanana/generate-2
 *   nano-banana-pro → POST /api/v1/nanobanana/generate-pro
 *   nano-banana     → POST /api/v1/nanobanana/generate (cần callBackUrl, dùng giá trị giữ chỗ)
 * Thăm dò kết quả: GET /api/v1/nanobanana/record-info?taskId=xxx
 */
async function callNanoBananaImageApi(config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path } = opts;
  const base = (config.base_url || 'https://api.nanobananaapi.ai').replace(/\/$/, '');
  const apiKey = config.api_key || '';
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + apiKey,
  };
  // Đọc ảnh tham chiếu: đường dẫn cục bộ / URL localhost → base64, bảo đảm API bên ngoài truy cập được
  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const refs = rawRefs.map((r) => resolveImageRef(r, files_base_url, storage_local_path)).filter(Boolean);
  const aspectRatio = nanoBananaAspectRatio(size);
  const m = (model || 'nano-banana-2').toLowerCase();

  // Endpoint gốc chuẩn của nano-banana; nếu config.endpoint khác các endpoint này thì coi là chế độ proxy, dùng thẳng endpoint cấu hình
  const NATIVE_ENDPOINTS = new Set([
    '/api/v1/nanobanana/generate-2',
    '/api/v1/nanobanana/generate-pro',
    '/api/v1/nanobanana/generate',
  ]);
  const cfgEp = config.endpoint ? (config.endpoint.startsWith('/') ? config.endpoint : '/' + config.endpoint) : '';
  const isProxyMode = cfgEp && !NATIVE_ENDPOINTS.has(cfgEp);

  let submitUrl;
  let body;
  if (isProxyMode) {
    submitUrl = base + cfgEp;
    const isNativeBananaModel = m.startsWith('nano-banana');
    if (isNativeBananaModel) {
      // Proxy FAL...: chuyển tiếp model nano-banana, dùng trường camelCase
      body = {
        prompt: prompt || '',
        imageUrls: refs,
        aspectRatio: aspectRatio === 'auto' ? '16:9' : aspectRatio,
        resolution: '1K',
      };
    } else {
      // Proxy chung (vd. dmiapi): truyền thẳng tên model, dùng trường snake_case
      body = {
        model: model || '',
        prompt: prompt || '',
        aspect_ratio: aspectRatio === 'auto' ? '16:9' : (aspectRatio || ''),
        image_size: '1K',
        ...(refs.length > 0 ? { imageUrls: refs } : {}),
      };
    }
  } else if (m === 'nano-banana-2') {
    submitUrl = base + '/api/v1/nanobanana/generate-2';
    body = {
      prompt: prompt || '',
      imageUrls: refs,
      aspectRatio,
      resolution: '1K',
      outputFormat: 'jpg',
    };
  } else if (m === 'nano-banana-pro') {
    submitUrl = base + '/api/v1/nanobanana/generate-pro';
    body = {
      prompt: prompt || '',
      imageUrls: refs,
      aspectRatio: aspectRatio === 'auto' ? '16:9' : aspectRatio,
      resolution: '2K',
    };
  } else {
    // Model nano-banana cơ bản: callBackUrl bắt buộc, đưa URL giữ chỗ (máy chủ tự thăm dò kết quả)
    submitUrl = base + '/api/v1/nanobanana/generate';
    body = {
      prompt: prompt || '',
      type: refs.length > 0 ? 'IMAGETOIAMGE' : 'TEXTTOIAMGE',
      imageUrls: refs,
      image_size: (aspectRatio === 'auto' ? '16:9' : aspectRatio),
      numImages: 1,
      callBackUrl: 'https://placeholder.no-op/callback',
    };
  }

  const bodyForLog = { ...body };
  if (Array.isArray(bodyForLog.imageUrls)) {
    bodyForLog.imageUrls = bodyForLog.imageUrls.map((u) => (u && u.startsWith('data:') ? '(base64)' : u));
  }
  log.info('NanoBanana Image API request', {
    url: submitUrl,
    model: m,
    image_gen_id,
    proxy_mode: isProxyMode,
    auth_header_prefix: (headers.Authorization || '').slice(0, 20) + '…',
    body_keys: Object.keys(body),
    body_preview: JSON.stringify(bodyForLog).slice(0, 300),
  });
  let submitRaw;
  let submitStatus;
  try {
    const out = await postJSONWithTimeout(submitUrl, headers, body, IMAGE_HTTP_TIMEOUT_MS);
    submitStatus = out.statusCode;
    submitRaw = out.raw;
  } catch (e) {
    log.error('NanoBanana submit network error', { image_gen_id, error: e.message });
    return { error: 'Yêu cầu mạng tạo ảnh NanoBanana thất bại: ' + e.message };
  }
  if (submitStatus < 200 || submitStatus >= 300) {
    let errMsg = 'Yêu cầu tạo ảnh NanoBanana thất bại: ' + submitStatus;
    try {
      const errJson = JSON.parse(submitRaw);
      const msg = errJson.msg || errJson.message || (errJson.error && (errJson.error.message || errJson.error));
      if (msg) errMsg += ' - ' + String(msg).slice(0, 200);
    } catch (_) {
      if (submitRaw) errMsg += ' - ' + submitRaw.slice(0, 200);
    }
    log.error('NanoBanana submit failed', {
      status: submitStatus,
      body: submitRaw.slice(0, 500),
      image_gen_id,
      submit_url: submitUrl,
      auth_header_prefix: (headers.Authorization || '').slice(0, 20) + '…',
    });
    return { error: errMsg };
  }
  let submitData;
  try {
    submitData = JSON.parse(submitRaw);
  } catch (e) {
    return { error: 'NanoBanana trả về sai định dạng' };
  }

  // Tương thích phản hồi proxy đồng bộ: một số proxy trả thẳng URL ảnh, không cần thăm dò
  // Cũng tương thích phản hồi gửi xong là hoàn tất (state=succeeded + data.data.images[0].url)
  const sdTopImages = submitData?.images;
  const sd0 = Array.isArray(sdTopImages) ? sdTopImages[0] : null;
  const sdTopFirst = typeof sd0 === 'string' && sd0 && !/^https?:\/\//i.test(sd0) && !sdTopImages[0]?.url
    ? (sd0.startsWith('data:') ? sd0 : `data:image/png;base64,${sd0.replace(/\s/g, '')}`)
    : null;
  const directImageUrl = submitData?.images?.[0]?.url
    || sdTopFirst
    || submitData?.image?.url
    || submitData?.image_url
    || submitData?.data?.url
    || submitData?.url
    || (submitData?.data?.state === 'succeeded' ? submitData?.data?.data?.images?.[0]?.url : null);
  if (directImageUrl) {
    log.info('NanoBanana image (synchronous proxy response)', { image_gen_id });
    return { image_url: directImageUrl };
  }

  // task_id tương thích cả dạng camelCase (taskId) và gạch dưới (task_id)
  const taskId = submitData?.data?.taskId || submitData?.data?.task_id || submitData?.request_id || submitData?.taskId;
  if (!taskId) {
    const msg = submitData?.msg || submitData?.message || 'Không trả về ID tác vụ';
    log.warn('NanoBanana no taskId in response', { image_gen_id, raw_preview: submitRaw.slice(0, 300) });
    return { error: 'NanoBanana gửi tác vụ thất bại: ' + String(msg).slice(0, 200) };
  }

  // Dựng URL thăm dò: ưu tiên query_endpoint cấu hình, nếu không dùng mặc định
  // Hỗ trợ placeholder {taskId} / {taskid} / {task_id} / {id}(không phân biệt hoa thường)
  const DEFAULT_QUERY_EP = '/api/v1/nanobanana/record-info';
  const cfgQEp = config.query_endpoint
    ? (config.query_endpoint.startsWith('/') ? config.query_endpoint : '/' + config.query_endpoint)
    : '';
  const useQueryEp = cfgQEp && cfgQEp !== DEFAULT_QUERY_EP ? cfgQEp : DEFAULT_QUERY_EP;
  function buildQueryUrl(tid) {
    // Thay mọi placeholder phổ biến không phân biệt hoa thường:{taskId} / {taskid} / {task_id} / {id}
    if (/\{(taskId|taskid|task_id|id)\}/i.test(useQueryEp)) {
      return base + useQueryEp
        .replace(/\{taskId\}/gi, encodeURIComponent(tid))
        .replace(/\{task_id\}/gi, encodeURIComponent(tid))
        .replace(/\{id\}/gi, encodeURIComponent(tid));
    }
    return base + useQueryEp + '?taskId=' + encodeURIComponent(tid);
  }

  const firstQueryUrl = buildQueryUrl(taskId);
  log.info('NanoBanana task submitted, polling…', {
    image_gen_id, task_id: taskId,
    query_ep: useQueryEp,
    first_query_url: firstQueryUrl,
    config_query_endpoint: config.query_endpoint || '(not set)',
  });
  const maxAttempts = 60;
  const intervalMs = 3000;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await new Promise((r) => setTimeout(r, intervalMs));
    const pollUrl = buildQueryUrl(taskId);
    try {
      const queryRes = await fetch(pollUrl, {
        method: 'GET',
        headers,
      });
      const queryRaw = await queryRes.text();
      if (!queryRes.ok) {
        log.warn('NanoBanana poll HTTP error', {
          image_gen_id, task_id: taskId, attempt,
          poll_url: pollUrl,
          status: queryRes.status,
          body_preview: queryRaw.slice(0, 300),
        });
        continue;
      }
      let queryData;
      try {
        queryData = JSON.parse(queryRaw);
      } catch (parseErr) {
        log.warn('NanoBanana poll JSON parse error', {
          image_gen_id, task_id: taskId, attempt,
          poll_url: pollUrl,
          raw_preview: queryRaw.slice(0, 300),
        });
        continue;
      }
      const successFlag = queryData?.data?.successFlag;
      const state = queryData?.data?.state;
      const status = queryData?.data?.status;
      log.info('NanoBanana poll status', {
        image_gen_id, task_id: taskId, attempt,
        code: queryData?.code, successFlag, state, status,
      });
      if (successFlag === 1 || state === 'succeeded' || status === '3') {
        const respImgs = queryData?.data?.response?.images;
        const fromSdWrapped = Array.isArray(respImgs) && typeof respImgs[0] === 'string' && respImgs[0].length > 0
          ? (respImgs[0].startsWith('data:') ? respImgs[0] : `data:image/png;base64,${respImgs[0].replace(/\s/g, '')}`)
          : null;
        const imageUrl = queryData?.data?.response?.resultImageUrl
          || queryData?.data?.response?.originImageUrl
          || queryData?.data?.data?.images?.[0]?.url
          || fromSdWrapped;
        if (imageUrl) {
          log.info('NanoBanana image completed', { image_gen_id, task_id: taskId, image_url: imageUrl.slice(0, 120) });
          return { image_url: imageUrl };
        }
        log.warn('NanoBanana succeeded but no image URL found', {
          image_gen_id, task_id: taskId,
          data_keys: queryData?.data ? Object.keys(queryData.data) : [],
          nested_data_keys: queryData?.data?.data ? Object.keys(queryData.data.data) : [],
          response_keys: queryData?.data?.response ? Object.keys(queryData.data.response) : [],
          raw_preview: queryRaw.slice(0, 500),
        });
        return { error: 'Không trả về địa chỉ ảnh' };
      }
      if (successFlag === 2 || successFlag === 3 || state === 'failed') {
        const errMsg = queryData?.data?.errorMessage || queryData?.data?.msg || 'Tác vụ thất bại';
        log.warn('NanoBanana task failed', { image_gen_id, task_id: taskId, successFlag, state, error_message: errMsg });
        return { error: 'NanoBanana tạo thất bại: ' + errMsg };
      }
    } catch (e) {
      log.warn('NanoBanana poll request failed', { attempt, error: e.message, image_gen_id, poll_url: pollUrl });
    }
  }
  return { error: 'NanoBanana tạo ảnh quá thời gian chờ' };
}

// API đồng bộ qwen-image của Tongyi Qianwen: chỉ một đoạn text, không hỗ trợ ảnh tham chiếu; parameters chỉ có size/negative_prompt/prompt_extend/watermark
function isQwenImageProvider(config, model) {
  const p = (config.provider || '').toLowerCase();
  const m = (model || '').toLowerCase();
  return p === 'qwen_image' || /^qwen-image/.test(m);
}

/**
 * Model dòng Wan của Tongyi Wanxiang: có hỗ trợ tổ hợp "streaming không ảnh tham chiếu + enable_interleave" không.
 *
 * Khác biệt hành vi gateway DashScope (#40): wan2.6 nhận đồng thời stream=true + X-DashScope-Sse: enable + enable_interleave=true;
 * gateway của wan2.7+ (và model chưa nhận diện) xử lý theo stream=false nhưng vẫn mang header X-DashScope-Sse,
 * trả về 400 "x-dashscope-sse and stream parameter mismatch".
 *
 * Chiến lược thận trọng: chỉ wan2.6 đã kiểm chứng rõ mới đi streaming+interleave, còn lại đều không streaming.
 * Nếu sau này wan2.8/3.x hỗ trợ lại tổ hợp này thì thêm tiền tố tương ứng vào danh sách trắng.
 */
function supportsDashScopeWanInterleaveStream(model) {
  const m = String(model || '').trim();
  if (!m) return false;
  return /^wan2\.6/i.test(m);
}

// qwen-image chỉ hỗ trợ các size sau: 1664*928(16:9), 1472*1104(4:3), 1328*1328(1:1), 1104*1472(3:4), 928*1664(9:16)
function qwenImageSize(size) {
  const allowed = ['1664*928', '1472*1104', '1328*1328', '1104*1472', '928*1664'];
  if (!size || typeof size !== 'string') return '1664*928';
  const s = String(size).trim().toLowerCase().replace(/x/g, '*');
  const match = s.match(/^(\d+)\s*\*\s*(\d+)$/);
  if (!match) return '1664*928';
  const w = parseInt(match[1], 10);
  const h = parseInt(match[2], 10);
  if (!w || !h) return '1664*928';
  const ratio = w / h;
  if (ratio >= 1.7) return '1664*928';   // 16:9
  if (ratio >= 1.2) return '1472*1104';   // 4:3
  if (ratio >= 0.85) return '1328*1328';  // 1:1
  if (ratio >= 0.65) return '1104*1472';  // 3:4
  return '928*1664';                      // 9:16
}

/**
 * Phân giải giá trị ảnh tham chiếu thành dạng phù hợp để gửi API bên ngoài:
 * - đường dẫn tương đối cục bộ (vd. "characters/ig_xxx.jpg") → đọc tệp đổi sang base64 data URL
 * - URL localhost → đọc tệp từ storageLocalPath đổi sang base64 data URL
 * - URL công khai (không phải localhost) → trả nguyên
 *
 * Phía gọi nên ưu tiên truyền local_path thay vì image_url,
 * để tránh liên kết lưu trữ ngoài hết hạn hoặc API bên thứ ba không truy cập được.
 */
function resolveImageRef(value, filesBaseUrl, storageLocalPath) {
  if (!value || !String(value).trim()) return null;
  const s = String(value).trim();
  const baseUrl = (filesBaseUrl || '').replace(/\/$/, '');
  // isLocalhost: chỉ cần URL hoặc base_url cấu hình có localhost/127 thì coi là cục bộ
  const isLocalhostUrl = /localhost|127\.0\.0\.1/i.test(s);
  const isLocalhostBase = baseUrl && /localhost|127\.0\.0\.1/i.test(baseUrl);
  const isLocalhost = isLocalhostUrl || isLocalhostBase;

  function toPublicUrl(v) {
    if (!v || !String(v).trim()) return null;
    const sv = String(v).trim();
    if (sv.startsWith('http://') || sv.startsWith('https://')) return sv;
    if (baseUrl) return baseUrl + '/' + sv.replace(/^\//, '');
    return sv;
  }

  let relPath = null;
  if (s.startsWith('http://') || s.startsWith('https://')) {
    if (!isLocalhost || !storageLocalPath) return s;
    // Trích đường dẫn tương đối sau /static/ từ URL; hoặc bỏ tiền tố baseUrl
    const afterStatic = s.split('/static/')[1]
      || (baseUrl ? s.replace(baseUrl + '/', '').replace(baseUrl, '') : null)
      || s.replace(/^https?:\/\/[^/]+\//, '');
    if (afterStatic) relPath = afterStatic.replace(/^\//, '');
    else return s;
  } else if (storageLocalPath) {
    relPath = s.replace(/^\//, '');
  }
  if (!relPath) return toPublicUrl(s);
  const filePath = path.join(storageLocalPath, relPath);
  try {
    if (!fs.existsSync(filePath)) return toPublicUrl(s);
    const buf = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const mime = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.bmp': 'image/bmp' }[ext] || 'image/png';
    return 'data:' + mime + ';base64,' + buf.toString('base64');
  } catch (e) {
    return toPublicUrl(s);
  }
}

// Tongyi Wanxiang: hỗ trợ ảnh tham chiếu (nhân vật/bối cảnh), content là [text, image, image, ...]; khi debug cục bộ ảnh tham chiếu có thể đổi base64
// qwen-image của Tongyi Qianwen: content chỉ một text, dùng API đồng bộ, parameters không có stream/enable_interleave
async function callDashScopeImageApi(config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path, negative_prompt } = opts;
  const base = (config.base_url || '').replace(/\/$/, '');
  const url = base + (config.endpoint || '/api/v1/services/aigc/multimodal-generation/generation');
  if (!url.includes('dashscope')) {
    return { error: 'base_url của Tongyi Wanxiang phải là https://dashscope.aliyuncs.com' };
  }
  const isQwenImage = isQwenImageProvider(config, model);

  if (isQwenImage) {
    // Qianwen tạo ảnh từ văn bản: chỉ một đoạn text, dài không quá 800 ký tự; API đồng bộ, không có stream/enable_interleave
    const text = (prompt || '').toString().trim().slice(0, 800);
    const body = {
      model: resolveDashScopeImageModel(config, model) || 'qwen-image-3.0',
      input: {
        messages: [{ role: 'user', content: [{ text }] }],
      },
      parameters: {
        prompt_extend: true,
        watermark: false,
        size: qwenImageSize(size),
      },
    };
    if (negative_prompt && String(negative_prompt).trim()) {
      body.parameters.negative_prompt = String(negative_prompt).trim().slice(0, 500);
    }
    log.info('Image API request (Qwen-Image sync)', { url: url.slice(0, 70), model: body.model, image_gen_id });
    const qwenHeaders = {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (config.api_key || ''),
    };
    let raw;
    let httpStatus;
    try {
      const out = await postJSONWithTimeout(url, qwenHeaders, body, IMAGE_HTTP_TIMEOUT_MS);
      httpStatus = out.statusCode;
      raw = out.raw;
    } catch (e) {
      log.error('Qwen-Image network error', { image_gen_id, error: e.message });
      return { error: 'Yêu cầu mạng tạo ảnh thất bại: ' + e.message };
    }
    if (httpStatus < 200 || httpStatus >= 300) {
      let errMsg = 'Yêu cầu tạo ảnh thất bại: ' + httpStatus;
      try {
        const errJson = JSON.parse(raw);
        if (errJson.message) errMsg += ' - ' + errJson.message;
        else if (errJson.code) errMsg += ' - ' + errJson.code;
      } catch (_) {
        if (raw && raw.length) errMsg += ' - ' + raw.slice(0, 200);
      }
      log.error('Qwen-Image create failed', { status: httpStatus, body: raw.slice(0, 300), image_gen_id });
      return { error: errMsg };
    }
    try {
      const data = JSON.parse(raw);
      if (data.code) {
        log.warn('Qwen-Image response error', { code: data.code, message: data.message, image_gen_id });
        return { error: data.message || data.code || 'Lỗi API Tongyi Qianwen' };
      }
      const imageUrl = parseDashScopeImageUrl(data);
      if (imageUrl) {
        log.info('Qwen-Image image (sync)', { image_gen_id, has_image_url: true });
        return { image_url: imageUrl };
      }
      return { error: 'Không trả về địa chỉ ảnh' };
    } catch (e) {
      log.warn('Qwen-Image parse error', { image_gen_id, error: e.message, raw_preview: raw.slice(0, 300) });
      return { error: 'Tongyi Qianwen trả về sai định dạng' };
    }
  }

  const refs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const content = [{ text: prompt || '' }];
  const resolvedRefs = [];
  for (const ref of refs.slice(0, 10)) {
    const img = resolveImageRef(ref, files_base_url, storage_local_path);
    if (img) {
      content.push({ image: img });
      resolvedRefs.push(img.startsWith('data:') ? '(base64)' : img);
    }
  }
  log.info('Đường dẫn đầy đủ reference_image_urls (tham số vào imageClient và sau khi phân giải)', {
    image_gen_id,
    raw_reference_image_urls: reference_image_urls || [],
    resolved_for_api: resolvedRefs,
  });

  const hasRefs = content.length > 1;
  // Chỉ wan2.6 hỗ trợ "streaming không ảnh tham chiếu + enable_interleave"; model khác (wan2.7+...) đều đi không streaming
  // nếu không gateway DashScope trả 400: x-dashscope-sse and stream parameter mismatch (#40)
  const supportsInterleaveStream = supportsDashScopeWanInterleaveStream(model);
  const stream = !hasRefs && supportsInterleaveStream;
  const body = {
    model: model || 'wan2.6-image',
    input: {
      messages: [{ role: 'user', content }],
    },
    parameters: {
      prompt_extend: true,
      watermark: false,
      n: 1,
      enable_interleave: !hasRefs && supportsInterleaveStream,
      size: dashScopeSize(size),
      stream,
      // Khi có nhiều ảnh tham chiếu thì chèn negative_prompt, tránh tạo bố cục chia khung/ghép
      ...(hasRefs ? { negative_prompt: negative_prompt || ANTI_SPLIT_NEGATIVE_PROMPT } : (negative_prompt ? { negative_prompt } : {})),
    },
  };
  const contentSummary = content.map((p) => (p.text != null ? 'text' : p.image && p.image.startsWith('data:') ? 'image(base64)' : 'image(url)'));
  log.info('Image API request (DashScope)', {
    url: url.slice(0, 70),
    model: body.model,
    image_gen_id,
    reference_count: refs.length,
    enable_interleave: body.parameters.enable_interleave,
    stream: body.parameters.stream,
    content_parts: contentSummary,
  });
  const headers = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + (config.api_key || ''),
  };
  if (stream) headers['X-DashScope-Sse'] = 'enable';
  let raw;
  let httpStatus;
  try {
    const out = await postJSONWithTimeout(url, headers, body, IMAGE_HTTP_TIMEOUT_MS);
    httpStatus = out.statusCode;
    raw = out.raw;
  } catch (e) {
    log.error('DashScope network error', { image_gen_id, error: e.message });
    return { error: 'Yêu cầu mạng tạo ảnh thất bại: ' + e.message };
  }
  if (httpStatus < 200 || httpStatus >= 300) {
    let errMsg = 'Yêu cầu tạo ảnh thất bại: ' + httpStatus;
    try {
      const errJson = JSON.parse(raw);
      if (errJson.message) errMsg += ' - ' + errJson.message;
      else if (errJson.code) errMsg += ' - ' + errJson.code;
    } catch (_) {
      if (raw && raw.length) errMsg += ' - ' + raw.slice(0, 200);
    }
    log.error('DashScope create failed', { status: httpStatus, body: raw.slice(0, 300), image_gen_id });
    return { error: errMsg };
  }

  if (!stream) {
    // Không streaming: một phản hồi JSON
    try {
      const data = JSON.parse(raw);
      if (data.code) {
        log.warn('DashScope response error', { code: data.code, message: data.message, image_gen_id });
        return { error: data.message || data.code || 'Lỗi API Tongyi Wanxiang' };
      }
      const imageUrl = parseDashScopeImageUrl(data);
      if (imageUrl) {
        log.info('DashScope image (sync)', { image_gen_id, has_image_url: true });
        return { image_url: imageUrl };
      }
      log.warn('DashScope sync no image in response', {
        image_gen_id,
        output_keys: data.output ? Object.keys(data.output) : [],
        raw_preview: raw.slice(0, 500),
      });
      return { error: 'Không trả về địa chỉ ảnh' };
    } catch (e) {
      log.warn('DashScope sync parse error', { image_gen_id, error: e.message, raw_preview: raw.slice(0, 300) });
      return { error: 'Tongyi Wanxiang trả về sai định dạng' };
    }
  }

  // Phản hồi streaming: có thể là dòng JSON thuần hoặc dạng SSE "data: {...}\n"
  let lastImageUrl = null;
  const lines = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  let firstChunkKeys = null;
  for (const line of lines) {
    let jsonStr = line;
    if (line.startsWith('data:')) {
      jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
    }
    try {
      const data = JSON.parse(jsonStr);
      if (data.code) {
        log.warn('DashScope stream chunk error', { code: data.code, message: data.message, image_gen_id });
        return { error: data.message || data.code || 'Lỗi API Tongyi Wanxiang' };
      }
      if (firstChunkKeys == null && data.output) {
        const oc = data.output.choices?.[0];
        firstChunkKeys = {
          output_keys: Object.keys(data.output),
          choice_message_keys: oc?.message ? Object.keys(oc.message) : [],
          content_types: Array.isArray(oc?.message?.content) ? oc.message.content.map((p) => p && p.type) : [],
        };
      }
      const urlFromChunk = parseDashScopeImageUrl(data);
      if (urlFromChunk) lastImageUrl = urlFromChunk;
    } catch (_) {
      // Bỏ qua dòng không phải JSON
    }
  }
  if (lastImageUrl) {
    log.info('DashScope image (stream)', { image_gen_id, has_image_url: true });
    return { image_url: lastImageUrl };
  }
  if (lines.length > 0) {
    try {
      const firstLine = lines[0].startsWith('data:') ? lines[0].slice(5).trim() : lines[0];
      const first = JSON.parse(firstLine);
      if (first.code) return { error: first.message || first.code || 'Lỗi API Tongyi Wanxiang' };
    } catch (_) {}
  }
  log.warn('DashScope stream no image in response', {
    image_gen_id,
    line_count: lines.length,
    first_chunk: firstChunkKeys,
    raw_preview: raw.slice(0, 400),
  });
  return { error: 'Không trả về địa chỉ ảnh' };
}

// Tải lên kho ảnh: dùng lại phần cài đặt chung của uploadService
const { uploadToImageProxy } = require('./uploadService');

/**
 * Tra URL kho ảnh đã cache trong bảng image_proxy_cache.
 * Quy tắc cache_key: đường dẫn tương đối cục bộ hoặc 16 ký tự đầu sha256 của data URL.
 * Nếu cache hết hạn (quá config.image_proxy.expire_hours) thì tự xoá và trả null để tải lên lại.
 */
function getProxyCache(db, cacheKey) {
  try {
    const row = db.prepare('SELECT proxy_url, created_at FROM image_proxy_cache WHERE cache_key = ?').get(cacheKey);
    if (!row?.proxy_url) return null;

    const expireMs = getProxyExpireHours() * 3600 * 1000;
    const createdAt = new Date(row.created_at).getTime();
    if (isNaN(createdAt) || Date.now() - createdAt > expireMs) {
      // Hết hạn hoặc thời gian không hợp lệ: xoá bản ghi cũ, trả null để tải lên lại
      deleteProxyCache(db, cacheKey);
      return null;
    }

    return row.proxy_url;
  } catch (_) { return null; }
}

function deleteProxyCache(db, cacheKey) {
  try { db.prepare('DELETE FROM image_proxy_cache WHERE cache_key = ?').run(cacheKey); } catch (_) {}
}

/** Thăm dò xem URL kho ảnh còn truy cập được không (tải từ xa thất bại coi là hỏng) */
async function isProxyUrlAlive(url, timeoutMs = 8000) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  const opts = { method: 'HEAD', signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' };
  try {
    let res = await fetch(url, opts);
    if (res.ok) return true;
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'follow',
      });
    }
    return res.ok || res.status === 206;
  } catch (_) {
    return false;
  }
}

/**
 * Đọc cache kho ảnh và kiểm tra URL còn hợp lệ trước khi dùng; 404/timeout... thì xoá cache, trả null để tải lên lại.
 */
async function getProxyCacheValidated(db, cacheKey, log, tag) {
  const url = getProxyCache(db, cacheKey);
  if (!url) return null;
  if (await isProxyUrlAlive(url)) return url;
  deleteProxyCache(db, cacheKey);
  log?.warn?.('[Cache kho ảnh] URL đã hết hiệu lực, sẽ tải lên lại', { tag, cache_key: cacheKey, url_head: url.slice(0, 80) });
  return null;
}

/** Ghi bản ghi cache image_proxy_cache */
function setProxyCache(db, cacheKey, proxyUrl) {
  try {
    db.prepare(
      'INSERT OR REPLACE INTO image_proxy_cache (cache_key, proxy_url, created_at) VALUES (?, ?, ?)'
    ).run(cacheKey, proxyUrl, new Date().toISOString());
  } catch (_) {}
}

/** Tính cache key theo chuỗi ref: đường dẫn cục bộ dùng thẳng; data URL lấy hex 16 byte đầu sha256 của buffer */
function buildCacheKey(ref, imageBuffer) {
  if (!ref.startsWith('data:')) return ref;
  return 'sha256:' + crypto.createHash('sha256').update(imageBuffer).digest('hex').slice(0, 32);
}

/**
 * Gọi API tạo ảnh Google Gemini (generateContent, trả về inlineData base64)
 * Model hỗ trợ: gemini-2.5-flash-image / gemini-2.5-flash-image-preview /
 *          gemini-3.1-flash-image-preview / gemini-3-pro-image-preview, v.v.
 * Ảnh tham chiếu tra bảng cache cục bộ trước, không trúng thì tải lên kho ảnh trung chuyển và cache, rồi gửi cho Gemini qua fileData.fileUri.
 * Tránh payload inlineData base64 lớn gây 503 memory overload.
 */
async function callGeminiImageApi(db, config, log, opts) {
  const { prompt, model, size, image_gen_id, reference_image_urls, files_base_url, storage_local_path, system_prompt } = opts;
  const apiKey = config.api_key || '';
  const base = (config.base_url || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  const modelName = model || 'gemini-2.5-flash-image';
  const aspectRatio = geminiAspectRatio(size);
  const geminiImageConfig = buildGeminiImageConfig(aspectRatio, modelName, size);
  const tStart = Date.now();
  const elapsed = () => `${Date.now() - tStart}ms`;

  log.info('[Gemini tạo ảnh] ▶ Bắt đầu', {
    image_gen_id,
    model: modelName,
    imageConfig: geminiImageConfig,
    base_url: base.slice(0, 60),
    prompt_len: (prompt || '').length,
    raw_ref_count: Array.isArray(reference_image_urls) ? reference_image_urls.length : 0,
  });

  // Đọc cấu hình toàn cục để quyết định cách truyền ảnh tham chiếu
  // image_proxy.use_for_gemini = false (mặc định) → inlineData base64 trực tiếp
  // image_proxy.use_for_gemini = true          → tải lên kho ảnh rồi dùng fileData.fileUri
  const globalCfg = (() => { try { return require('../config').loadConfig(); } catch (_) { return {}; } })();
  const useImageProxy = !!(globalCfg?.image_proxy?.use_for_gemini);
  log.info('[Gemini tạo ảnh] Cách truyền ảnh tham chiếu', { image_gen_id, use_image_proxy: useImageProxy });

  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const MAX_GEMINI_REF_IMAGES = 4; // bối cảnh + nhân vật/đạo cụ... tổng tối đa 4 ảnh (thứ tự do imageService ghép quyết định)

  // Phân giải nhãn từng ảnh tham chiếu trong system_prompt (dạng: "Image N: description...")
  // Cấu trúc đầu vào đa phương thức đúng của Gemini: [mô tả chữ] → [ảnh] → [mô tả chữ] → [ảnh] → [lệnh tạo]
  // tức: mỗi ảnh tham chiếu đi liền chữ mô tả của nó, cuối cùng mới là tác vụ tạo
  const refLabelMap = {}; // index(0-based) → label text
  if (system_prompt) {
    system_prompt.split('\n').forEach(line => {
      const m = line.match(/^Image\s+(\d+):\s*(.+)/i);
      if (m) refLabelMap[parseInt(m[1], 10) - 1] = m[2].trim(); // đổi sang chỉ số bắt đầu từ 0
    });
  }

  // Đọc mọi ảnh tham chiếu (buffer + mimeType)
  const refImageParts = []; // { label, imagePart }
  const TOTAL_REF_LIMIT_BYTES = 10 * 1024 * 1024; // giới hạn tổng ở chế độ inlineData 10MB
  let totalRefSizeBytes = 0;
  for (let i = 0; i < rawRefs.slice(0, MAX_GEMINI_REF_IMAGES).length; i++) {
    const ref = rawRefs[i];
    log.info('[Gemini tạo ảnh] Đang đọc ảnh tham chiếu', { image_gen_id, ref_index: i, ref: String(ref).slice(0, 80), elapsed: elapsed() });
    const tRead = Date.now();

    const resolved = resolveImageRef(ref, files_base_url, storage_local_path);
    if (!resolved) {
      log.warn('[Gemini tạo ảnh] Không phân giải được ảnh tham chiếu, bỏ qua', { image_gen_id, ref_index: i, ref: String(ref).slice(0, 80) });
      continue;
    }

    let imageBuffer, mimeType;
    if (resolved.startsWith('data:')) {
      const m = resolved.match(/^data:([\w/]+);base64,(.+)$/);
      if (!m) { log.warn('[Gemini tạo ảnh] data URL ảnh tham chiếu sai định dạng, bỏ qua', { image_gen_id, ref_index: i }); continue; }
      mimeType = m[1];
      imageBuffer = Buffer.from(m[2], 'base64');
    } else {
      try {
        const imgRes = await fetch(resolved, { method: 'GET' });
        if (!imgRes.ok) {
          log.warn('[Gemini tạo ảnh] Đọc ảnh tham chiếu qua HTTP thất bại, bỏ qua', { image_gen_id, ref_index: i, status: imgRes.status, url: resolved.slice(0, 80) });
          continue;
        }
        imageBuffer = Buffer.from(await imgRes.arrayBuffer());
        mimeType = (imgRes.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      } catch (fetchErr) {
        log.warn('[Gemini tạo ảnh] Đọc ảnh tham chiếu bị lỗi, bỏ qua', { image_gen_id, ref_index: i, err: fetchErr.message });
        continue;
      }
    }

    log.info('[Gemini tạo ảnh] Đọc ảnh tham chiếu xong', {
      image_gen_id, ref_index: i, mime: mimeType,
      size_kb: Math.round(imageBuffer.length / 1024),
      read_ms: Date.now() - tRead, elapsed: elapsed(),
    });

    // Quá 10MB thì bỏ qua (giới hạn cứng của Gemini)
    if (imageBuffer.length > 10 * 1024 * 1024) {
      log.warn('[Gemini tạo ảnh] Ảnh tham chiếu quá 10MB, bỏ qua', { image_gen_id, ref_index: i, size_mb: (imageBuffer.length / 1024 / 1024).toFixed(1) });
      continue;
    }

    // ① Một ảnh quá 2MB thì dùng sharp nén xuống dưới 2MB
    if (imageBuffer.length > 2 * 1024 * 1024) {
      const compressed = await compressImageBuffer(imageBuffer, mimeType, 2048, log);
      imageBuffer = compressed.buffer;
      mimeType = compressed.mimeType;
    }

    // ② Kiểm soát ngân sách tổng (chế độ inlineData): tổng mọi ảnh tham chiếu không quá 10MB
    if (!useImageProxy) {
      const remaining = TOTAL_REF_LIMIT_BYTES - totalRefSizeBytes;
      if (imageBuffer.length > remaining) {
        const targetKB = Math.max(200, Math.floor(remaining / 1024));
        log.info('[Gemini tạo ảnh] Ảnh tham chiếu vượt ngân sách tổng, nén thêm', {
          image_gen_id, ref_index: i,
          current_kb: Math.round(imageBuffer.length / 1024),
          budget_kb: Math.round(remaining / 1024),
          target_kb: targetKB,
        });
        const compressed2 = await compressImageBuffer(imageBuffer, mimeType, targetKB, log);
        imageBuffer = compressed2.buffer;
        mimeType = compressed2.mimeType;
        if (imageBuffer.length > remaining) {
          log.warn('[Gemini tạo ảnh] Nén thêm vẫn vượt ngân sách tổng, bỏ qua ảnh tham chiếu', { image_gen_id, ref_index: i });
          continue;
        }
      }
      totalRefSizeBytes += imageBuffer.length;
    }

    let imagePart;
    if (useImageProxy) {
      const cacheKey = buildCacheKey(ref, imageBuffer);
      let fileUri = await getProxyCacheValidated(db, cacheKey, log, `gemini_ig${image_gen_id}_ref${i}`);
      if (fileUri) {
        log.info('[Gemini tạo ảnh] Trúng cache ảnh tham chiếu (kho ảnh)', { image_gen_id, ref_index: i });
      } else {
        log.info('[Gemini tạo ảnh] Không trúng cache ảnh tham chiếu, tải lên kho ảnh →', { image_gen_id, ref_index: i, elapsed: elapsed() });
        fileUri = await uploadToImageProxy(imageBuffer, mimeType, log, image_gen_id);
        if (fileUri) {
          setProxyCache(db, cacheKey, fileUri);
        } else {
          log.warn('[Gemini tạo ảnh] Tải ảnh tham chiếu lên kho thất bại, sẽ bỏ qua ảnh này', { image_gen_id, ref_index: i, elapsed: elapsed() });
          continue;
        }
      }
      imagePart = { fileData: { fileUri, mimeType } };
    } else {
      imagePart = { inlineData: { mimeType, data: imageBuffer.toString('base64') } };
    }

    refImageParts.push({ label: refLabelMap[i] || null, imagePart });
    log.info('[Gemini tạo ảnh] Đã xử lý ảnh tham chiếu', { image_gen_id, ref_index: i, has_label: !!refLabelMap[i] });
  }

  // Dựng parts: đúng thứ tự đầu vào đa phương thức của Gemini
  // [Mô tả tham chiếu] → [Ảnh tham chiếu 1] → [Ảnh tham chiếu 2] → ... → [Lệnh tạo + prompt chính]
  // Đúng nguyên tắc của Gemini "mô tả chữ đi liền nội dung tương ứng" , tránh model nhầm lẫn
  const parts = [];
  if (refImageParts.length > 0) {
    parts.push({ text: 'The following are visual reference images. Use them ONLY to maintain character appearance and scene environment consistency. Do NOT reproduce their layout or format.' });
    for (let i = 0; i < refImageParts.length; i++) {
      const { label, imagePart } = refImageParts[i];
      parts.push({ text: label ? `Reference ${i + 1}: ${label}` : `Reference ${i + 1}:` });
      parts.push(imagePart);
    }
    // Đặt lệnh tạo sau mọi ảnh tham chiếu, phân tách rõ ràng
    parts.push({ text: `Generate ONE single cinematic storyboard frame (do NOT create a grid or multi-panel layout):\n\n${prompt || ''}` });
  } else {
    // Không có ảnh tham chiếu: dùng thẳng prompt
    parts.push({ text: prompt || '' });
  }

  log.info('[Gemini tạo ảnh] Xử lý ảnh tham chiếu xong, chuẩn bị gọi Gemini API', {
    image_gen_id, parts_count: parts.length, ref_parts: refImageParts.length, elapsed: elapsed(),
  });

  // Tỷ lệ khung phải nằm trong imageConfig (khớp REST chính thức của Google); aspectRatio cấp cao nhất bị bỏ qua.
  // Đừng nhầm với imageGenerationConfig của Imagen.
  const body = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseModalities: ['IMAGE', 'TEXT'],
      numberOfImages: 1,
      imageConfig: geminiImageConfig,
    },
  };

  const url = `${base}/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  log.info('[Gemini tạo ảnh] → Gửi yêu cầu', { image_gen_id, model: modelName, url: url.replace(/key=[^&]+/, 'key=***').slice(0, 120), elapsed: elapsed() });

  const tReq = Date.now();
  let geminiStatus;
  let raw;
  try {
    const out = await postJSONWithTimeout(
      url,
      { 'Content-Type': 'application/json' },
      body,
      IMAGE_HTTP_TIMEOUT_MS,
    );
    geminiStatus = out.statusCode;
    raw = out.raw;
  } catch (e) {
    log.error('[Gemini tạo ảnh] ✗ Lỗi mạng', { image_gen_id, error: e.message, total_elapsed: elapsed() });
    return { error: 'Yêu cầu mạng tạo ảnh Gemini thất bại: ' + e.message };
  }
  log.info('[Gemini tạo ảnh] ← Nhận phản hồi', { image_gen_id, status: geminiStatus, req_ms: Date.now() - tReq, elapsed: elapsed() });

  if (geminiStatus < 200 || geminiStatus >= 300) {
    let errMsg = 'Yêu cầu tạo ảnh Gemini thất bại: ' + geminiStatus;
    try {
      const errJson = JSON.parse(raw);
      const msg = errJson.error?.message || errJson.message;
      if (msg) errMsg += ' - ' + String(msg).slice(0, 200);
    } catch (_) {
      if (raw) errMsg += ' - ' + raw.slice(0, 200);
    }
    log.error('[Gemini tạo ảnh] ✗ Lỗi API', { image_gen_id, status: geminiStatus, body: raw.slice(0, 400), total_elapsed: elapsed() });
    return { error: errMsg };
  }

  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    log.error('[Gemini tạo ảnh] ✗ Phân giải JSON phản hồi thất bại', { image_gen_id, raw_preview: raw.slice(0, 300), total_elapsed: elapsed() });
    return { error: 'Kết quả tạo ảnh Gemini sai định dạng' };
  }

  // Tìm inlineData (ảnh) trong candidates → content → parts
  const candidates = data?.candidates || [];
  for (const candidate of candidates) {
    for (const part of candidate?.content?.parts || []) {
      if (part.inlineData?.data) {
        const mimeType = part.inlineData.mimeType || 'image/png';
        const dataUrl = `data:${mimeType};base64,${part.inlineData.data}`;
        log.info('[Gemini tạo ảnh] ✓ Thành công', { image_gen_id, model: modelName, mime: mimeType, total_elapsed: elapsed() });
        return { image_url: dataUrl };
      }
    }
  }

  log.warn('[Gemini tạo ảnh] ✗ Phản hồi không có nội dung ảnh', { image_gen_id, candidates_count: candidates.length, raw_preview: raw.slice(0, 500), total_elapsed: elapsed() });
  return { error: 'Gemini không trả về nội dung ảnh, hãy kiểm tra tên mô hình hoặc quyền của API Key' };
}

/**
 * Gọi API tạo ảnh của nhà cung cấp (kiểu OpenAI /images/generations hoặc multimodal-generation của Tongyi Wanxiang)
 * @param {object} db - database
 * @param {object} log - logger
 * @param {object} opts - { prompt, model?, size?, quality?, drama_id, preferred_provider?, character_id?, image_type?, image_gen_id, user_negative_prompt? }
 * @returns {Promise<{ image_url?: string, error?: string }>}
 */
// Chữ xuất hiện trong ảnh phải là tiếng Việt, áp dụng cho mọi nhà cung cấp
const VIETNAMESE_TEXT_RULE = 'QUY TẮC CHỮ TRONG ẢNH (bắt buộc): mọi chữ, tiêu đề, nhãn, chú thích nhìn thấy trong ảnh phải bằng tiếng Việt có dấu, đúng chính tả; tuyệt đối không dùng chữ Hán hay tiếng Anh. Không chắc viết đúng thì bỏ chữ đó, không vẽ ký tự giả.';

function withVietnameseTextRule(prompt) {
  const text = String(prompt || '');
  return text.includes(VIETNAMESE_TEXT_RULE) || text.includes('NO TEXT AT ALL') ? text : `${VIETNAMESE_TEXT_RULE}\n\n${text}`;
}

async function callImageApi(db, log, opts) {
  const {
    prompt,
    model: preferredModel,
    size,
    quality,
    drama_id,
    preferred_provider,
    character_id,
    image_type,
    image_gen_id,
    imageServiceType,
    reference_image_urls,
    files_base_url,
    storage_local_path,
    system_prompt,
    user_negative_prompt,
  } = opts;
  const preferredProvider = preferred_provider ?? opts.preferredProvider;
  const config = getDefaultImageConfig(db, preferredModel, preferredProvider, imageServiceType);
  if (!config) {
    throw new Error('Bạn chưa cấu hình mô hình ảnh, hãy thêm cấu hình loại image đã bật trong "Cấu hình AI"');
  }
  const model = getModelFromConfig(config, preferredModel);
  const provider = (config.provider || '').toLowerCase();
  // api_protocol chỉ định rõ chuẩn API, ưu tiên hơn suy đoán theo provider; chưa đặt thì tự xét theo provider
  const protocol = (config.api_protocol || '').toLowerCase()
    || (isOpenRouterConfig(config) && !config.api_protocol
      ? 'openrouter'
      : (isWanyouConfig(config) && !config.api_protocol ? 'wanyou' : inferProtocol(provider, model)));

  // ── Chèn nhãn ảnh tham chiếu: với mọi model không phải Gemini thì chèn nhãn vào văn bản prompt ─────────────────────────────
  // Gemini xử lý qua cấu trúc parts (interleaved text+image), không cần chèn chữ.
  // Các model khác (Doubao/DashScope/NanoBanana/OpenAI-compat...) được báo công dụng từng ảnh tham chiếu bằng chữ,
  // tránh model bắt chước bố cục lưới/bốn góc nhìn của ảnh tham chiếu, đồng thời hạn chế tạo khung bị chia.
  let effectivePrompt = prompt || '';
  if (
    protocol !== 'gemini' &&
    Array.isArray(reference_image_urls) && reference_image_urls.length > 0 &&
    system_prompt
  ) {
    const refLines = String(system_prompt).split('\n').filter(l => /^Image\s+\d+:/i.test(l));
    if (refLines.length > 0) {
      const refHeader = refLines
        .map(l => `[${l} — FOR REFERENCE ONLY, DO NOT copy its layout or framing]`)
        .join('\n');
      effectivePrompt = `${refHeader}\n\n[GENERATE THIS SCENE — single continuous image, no grid, no split panels]:\n${effectivePrompt}`;
    }
  }

  effectivePrompt = withVietnameseTextRule(effectivePrompt);

  log.info('[Tạo ảnh] Định tuyến callImageApi', {
    image_gen_id,
    protocol,
    api_protocol_raw: config.api_protocol || '(empty→auto)',
    provider,
    model,
    size,
    imageServiceType,
    ref_count: Array.isArray(opts.reference_image_urls) ? opts.reference_image_urls.length : 0,
    ref_label_injected: effectivePrompt.startsWith('[Image '),
    effectivePrompt
  });

  // Khi có nhiều ảnh tham chiếu thì tạo negative_prompt thống nhất (cho các hàm con dùng)
  const refCountForNeg = Array.isArray(opts.reference_image_urls) ? opts.reference_image_urls.filter(Boolean).length : 0;
  // Model Seedream/Volcengine bắt buộc bật từ phủ định an toàn, model khác chỉ bật khi có nhiều ảnh tham chiếu
  const isVolcOrSeedream = (protocol === 'volcengine' || /seedream|doubao/i.test(model));
  const autoNegativePrompt = (refCountForNeg > 1 || isVolcOrSeedream) ? ANTI_SPLIT_NEGATIVE_PROMPT : '';
  const userNegFragment = (user_negative_prompt && String(user_negative_prompt).trim()) || '';
  const mergedNegativePrompt = mergeNegativePromptFragments(autoNegativePrompt, userNegFragment);

  if (protocol === 'pixelrouter') {
    return require('./pixelRouter').generate(config, 'image', model, effectivePrompt, {
      ...opts, aspect_ratio: mapOpenRouterImageAspectRatio(size)
    });
  }

  if (protocol === 'museai' || protocol === 'frontie') {
    return require('./' + protocol).generate(config, 'image', model, effectivePrompt, {
      ...opts, aspect_ratio: mapOpenRouterImageAspectRatio(size)
    });
  }

  const codexImage = require('./codexImageProvider');
  if (provider === codexImage.provider) {
    return codexImage.generate({ ...opts, prompt: effectivePrompt, negativePrompt: mergedNegativePrompt });
  }

  if (protocol === 'openrouter') {
    return callOpenRouterImageApi(config, log, {
      prompt: effectivePrompt,
      model,
      size,
      image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
    });
  }

  if (protocol === 'cloudflare') {
    return callCloudflareImageApi(config, log, {
      prompt: effectivePrompt,
      model,
      size,
      image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
    });
  }

  if (protocol === 'wanyou') {
    return callWanyouImageApi(config, log, {
      prompt: effectivePrompt,
      model,
      size,
      image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
    });
  }

  if (protocol === 'dashscope') {
    return callDashScopeImageApi(config, log, {
      prompt: effectivePrompt, model, size, image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
      negative_prompt: mergedNegativePrompt,
    });
  }

  if (protocol === 'nano_banana') {
    return callNanoBananaImageApi(config, log, {
      prompt: effectivePrompt, model, size, image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
    });
  }

  if (protocol === 'kling') {
    return callKlingImageApi(config, log, {
      prompt: effectivePrompt, model, size, image_gen_id,
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
    });
  }

  if (protocol === 'gemini') {
    return callGeminiImageApi(db, config, log, {
      prompt, model, size, image_gen_id,          // Gemini dùng prompt gốc, không chèn nhãn chữ
      reference_image_urls: opts.reference_image_urls,
      files_base_url: opts.files_base_url,
      storage_local_path: opts.storage_local_path,
      system_prompt: opts.system_prompt,
    });
  }

  const url = buildImageUrl(config);
  const isVolc = protocol === 'volcengine';
  const isAgnes = isAgnesImageConfig(config, model);
  // Model dòng doubao-seedream (gồm cả dùng qua proxy tuỳ chỉnh): dùng chuẩn API ảnh của volcengine
  const isSeedream = isVolc || /seedream|doubao/i.test(model);
  // Đọc ảnh tham chiếu: đường dẫn cục bộ/URL localhost → base64, URL công khai → truyền thẳng
  const rawRefs = Array.isArray(reference_image_urls) ? reference_image_urls.filter(Boolean) : [];
  const resolvedRefs = rawRefs.map((r) => resolveImageRef(r, files_base_url, storage_local_path)).filter(Boolean);
  if (resolvedRefs.length > 0) {
    log.info('Image API request with reference images', {
      url: url.slice(0, 60), model, image_gen_id,
      ref_count: resolvedRefs.length,
      ref_types: resolvedRefs.map((r) => (r.startsWith('data:') ? 'base64' : 'url')),
    });
  }

  // doubao-seedream-4-5+ yêu cầu tối thiểu 3686400 pixel, thiếu thì phóng to đồng tỷ lệ; Agnes dùng bậc size chính thức + ratio
  let effectiveSize = size;
  let agnesSizeSpec = null;
  if (isSeedream && size) effectiveSize = fixSeedreamSize(size);
  else if (isAgnes) {
    agnesSizeSpec = mapAgnesImageSizeSpec(size);
    effectiveSize = agnesSizeSpec.size;
  }

  const body = {
    model,
    prompt: effectivePrompt,
    // doubao-seedream / Agnes đều không dùng n
    ...(!isSeedream && !isAgnes ? { n: 1 } : {}),
    ...(effectiveSize ? { size: effectiveSize } : {}),
    ...(isAgnes && agnesSizeSpec ? { ratio: agnesSizeSpec.ratio } : {}),
    ...(!isAgnes && quality ? { quality } : {}),
    // volcengine gốc hay model doubao-seedream đều phải tắt watermark (mặc định là true)
    ...((isVolc || isSeedream) ? { watermark: false } : {}),
    // Khi có nhiều ảnh tham chiếu thì thêm negative_prompt, tránh model ghép ảnh tham chiếu thành ảnh chia trái phải
    // Doubao/Seedream hỗ trợ sẵn; API OpenAI-compat chung đa số cũng nhận trường này (không hỗ trợ thì bỏ qua)
    ...(mergedNegativePrompt ? { negative_prompt: mergedNegativePrompt } : {}),
    // Trường ảnh tham chiếu: chuẩn API doubao-seedream của volcengine dùng image (mảng), xem tài liệu chính thức
    ...(resolvedRefs.length > 0 && !isAgnes ? { image: resolvedRefs } : {}),
    // Agnes Image 2.x: response_format phải đặt trong extra_body; ảnh tham chiếu đi qua extra_body.image
    ...(isAgnes ? {
      extra_body: {
        response_format: 'url',
        ...(resolvedRefs.length > 0 ? { image: resolvedRefs } : {}),
      },
    } : {}),
  };
  log.info('Image API request', {
    url: url.slice(0, 60),
    model,
    image_gen_id,
    has_ref_images: resolvedRefs.length > 0,
    size: effectiveSize,
    ratio: isAgnes && agnesSizeSpec ? agnesSizeSpec.ratio : undefined,
    original_size: size !== effectiveSize ? size : undefined,
    is_agnes: isAgnes,
  });
  const openaiCompatHeaders = {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + (config.api_key || ''),
    ...getOpenRouterAttributionHeaders(config),
  };
  let raw;
  let httpStatus;
  try {
    const out = await postJSONWithTimeout(url, openaiCompatHeaders, body, IMAGE_HTTP_TIMEOUT_MS);
    httpStatus = out.statusCode;
    raw = out.raw;
  } catch (e) {
    log.error('Image API network error', { image_gen_id, error: e.message, url: url.slice(0, 80) });
    return { error: e.message && e.message.includes('timeout')
      ? e.message
      : ('Yêu cầu mạng tạo ảnh thất bại: ' + e.message) };
  }
  if (httpStatus < 200 || httpStatus >= 300) {
    log.error('Image API failed', { status: httpStatus, body: raw.slice(0, 300) });
    let errMsg = 'Yêu cầu tạo ảnh thất bại: ' + httpStatus;
    try {
      const errJson = JSON.parse(raw);
      const msg = errJson.error?.message || errJson.message || errJson.error;
      if (msg) errMsg += ' - ' + (typeof msg === 'string' ? msg : JSON.stringify(msg).slice(0, 200));
    } catch (_) {
      if (raw && raw.length) errMsg += ' - ' + raw.slice(0, 200);
    }
    return { error: errMsg };
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    log.warn('Image API response parse error', { image_gen_id, raw_preview: raw.slice(0, 200) });
    return { error: 'Kết quả tạo ảnh sai định dạng' };
  }
  // Tương thích nhiều dạng trả về: kiểu OpenAI data[].url / b64_json, một số hãng data[].image_url hoặc data.output...
  // Stable Diffusion WebUI (/sdapi/v1/txt2img|img2img): images cấp cao nhất là mảng chuỗi PNG base64, không có mảng data
  const item = data.data && data.data[0];
  let imageUrl = item && (item.url || item.image_url);
  if (!imageUrl && item?.b64_json) {
    imageUrl = `data:image/png;base64,${String(item.b64_json).replace(/\s/g, '')}`;
  }
  if (!imageUrl && Array.isArray(data.images) && data.images.length > 0) {
    const first = data.images[0];
    if (typeof first === 'string' && first.length > 0) {
      imageUrl = first.startsWith('data:') ? first : `data:image/png;base64,${first.replace(/\s/g, '')}`;
    }
  }
  if (!imageUrl) {
    log.warn('Image API no image URL in response', {
      image_gen_id,
      model,
      response_keys: data ? Object.keys(data) : [],
      data_preview: data ? JSON.stringify(data).slice(0, 500) : '',
      has_data_array: !!(data.data && Array.isArray(data.data)),
      first_item_keys: (data.data && data.data[0]) ? Object.keys(data.data[0]) : [],
    });
    return { error: 'Không trả về địa chỉ ảnh' };
  }
  return { image_url: imageUrl };
}

/**
 * Tạo bản ghi image_generation và gọi API bất đồng bộ, xong thì cập nhật bản ghi và image_url của nhân vật.
 * Giống ảnh bối cảnh: tạo task và ghi task_id, để frontend thăm dò /tasks/:task_id biết hoàn tất hay lỗi.
 */
function createAndGenerateImage(db, log, opts) {
  const {
    drama_id,
    character_id,
    scene_id,
    image_type,
    prompt,
    model,
    size,
    quality,
    provider,
    user_negative_prompt,
  } = opts;
  const negRow = (user_negative_prompt && String(user_negative_prompt).trim()) || null;
  const now = new Date().toISOString();
  const dramaIdNum = Number(drama_id) || 0;
  const charIdNum = character_id != null ? Number(character_id) : null;
  const sceneIdNum = scene_id != null ? Number(scene_id) : null;

  let resourceId;
  if (charIdNum != null) resourceId = `character_${charIdNum}`;
  else if (sceneIdNum != null) resourceId = `scene_${sceneIdNum}`;
  else resourceId = String(dramaIdNum);
  const task = taskService.createTask(db, log, 'image_generation', resourceId);
  const taskId = task.id;

  let imageGenId;
  try {
    const info = db.prepare(
      `INSERT INTO image_generations (drama_id, character_id, scene_id, provider, prompt, negative_prompt, model, size, quality, status, task_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
    ).run(
      dramaIdNum,
      charIdNum,
      sceneIdNum,
      provider || 'openai',
      prompt || '',
      negRow,
      model || null,
      size || null,
      quality || null,
      taskId,
      now,
      now
    );
    imageGenId = info.lastInsertRowid;
  } catch (e) {
    if ((e.message || '').includes('scene_id') || (e.message || '').includes('character_id')) {
      const info = db.prepare(
        `INSERT INTO image_generations (drama_id, provider, prompt, model, size, quality, status, task_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      ).run(dramaIdNum, provider || 'openai', prompt || '', model || null, size || null, quality || null, taskId, now, now);
      imageGenId = info.lastInsertRowid;
    } else {
      throw e;
    }
  }

  setImmediate(async () => {
    try {
      db.prepare('UPDATE image_generations SET status = ? WHERE id = ?').run('processing', imageGenId);
      const result = await callImageApi(db, log, {
        prompt,
        model,
        size,
        quality,
        drama_id: drama_id,
        character_id: character_id,
        image_type,
        image_gen_id: imageGenId,
        user_negative_prompt: user_negative_prompt || undefined,
      });
      const now2 = new Date().toISOString();
      if (result.error) {
        db.prepare(
          'UPDATE image_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?'
        ).run('failed', result.error, now2, imageGenId);
        taskService.updateTaskError(db, taskId, result.error);
        if (charIdNum != null) {
          try {
            db.prepare('UPDATE characters SET error_msg = ?, updated_at = ? WHERE id = ?').run(result.error, now2, charIdNum);
          } catch (_) {}
        }
        if (sceneIdNum != null) {
          try {
            db.prepare('UPDATE scenes SET error_msg = ?, updated_at = ? WHERE id = ?').run(result.error, now2, sceneIdNum);
          } catch (_) {}
        }
        log.error('Image generation failed', { image_gen_id: imageGenId, error: result.error });
        return;
      }
      let localPath = null;
      try {
        const loadConfig = require('../config').loadConfig;
        const cfg = loadConfig();
        const storagePath = path.isAbsolute(cfg.storage?.local_path)
          ? cfg.storage.local_path
          : path.join(process.cwd(), cfg.storage?.local_path || './data/storage');
        const category = sceneIdNum != null ? 'scenes' : (charIdNum != null ? 'characters' : 'images');
        const projectSubdir = storageLayout.getProjectStorageSubdir(db, dramaIdNum);
        localPath = await uploadService.downloadImageToLocal(
          storagePath,
          result.image_url,
          category,
          log,
          'ig',
          projectSubdir
        );
      } catch (_) {}
      // Tương thích DB cũ không có completed_at: thử UPDATE đầy đủ trước, thất bại thì chỉ cập nhật cột bắt buộc
      try {
        db.prepare(
          'UPDATE image_generations SET status = ?, image_url = ?, local_path = ?, completed_at = ?, updated_at = ? WHERE id = ?'
        ).run('completed', result.image_url, localPath, now2, now2, imageGenId);
      } catch (e) {
        if ((e.message || '').includes('completed_at')) {
          db.prepare(
            'UPDATE image_generations SET status = ?, image_url = ?, local_path = ?, updated_at = ? WHERE id = ?'
          ).run('completed', result.image_url, localPath, now2, imageGenId);
        } else {
          throw e;
        }
      }
      taskService.updateTaskResult(db, taskId, { image_generation_id: imageGenId, image_url: result.image_url, local_path: localPath, status: 'completed' });
      if (charIdNum != null) {
        try {
          // Ảnh cũ nối vào extra_images, giống logic tải lên
          const oldChar = db
            .prepare('SELECT local_path, image_url, extra_images, seedance2_asset FROM characters WHERE id = ?')
            .get(charIdNum);
          const oldPath = oldChar?.local_path || oldChar?.image_url || '';
          let extras = [];
          try { extras = oldChar?.extra_images ? JSON.parse(oldChar.extra_images) : []; } catch (_) {}
          if (!Array.isArray(extras)) extras = [];
          if (oldPath && !extras.includes(oldPath)) extras.push(oldPath);
          const extraJson = extras.length ? JSON.stringify(extras) : null;
          seedance2AssetGuards.markStaleOnCharacterMainImageDrift(db, log, { ...oldChar, id: charIdNum }, {
            image_url: result.image_url,
            local_path: localPath,
          });
          db.prepare('UPDATE characters SET image_url = ?, local_path = ?, extra_images = ?, updated_at = ? WHERE id = ?').run(
            result.image_url,
            localPath,
            extraJson,
            now2,
            charIdNum
          );
        } catch (e) {
          if ((e.message || '').includes('local_path') || (e.message || '').includes('extra_images')) {
            db.prepare('UPDATE characters SET image_url = ?, updated_at = ? WHERE id = ?').run(result.image_url, now2, charIdNum);
          } else {
            throw e;
          }
        }
        log.info('Character image updated', { character_id: charIdNum, image_url: result.image_url, local_path: localPath });
      }
      if (sceneIdNum != null) {
        try {
          // Ảnh cũ nối vào extra_images, giống logic tải lên
          const oldScene = db.prepare('SELECT local_path, image_url, extra_images FROM scenes WHERE id = ?').get(sceneIdNum);
          const oldPath = oldScene?.local_path || oldScene?.image_url || '';
          let extras = [];
          try { extras = oldScene?.extra_images ? JSON.parse(oldScene.extra_images) : []; } catch (_) {}
          if (!Array.isArray(extras)) extras = [];
          if (oldPath && !extras.includes(oldPath)) extras.push(oldPath);
          const extraJson = extras.length ? JSON.stringify(extras) : null;
          db.prepare('UPDATE scenes SET image_url = ?, local_path = ?, extra_images = ?, updated_at = ? WHERE id = ?').run(
            result.image_url,
            localPath,
            extraJson,
            now2,
            sceneIdNum
          );
        } catch (e) {
          if ((e.message || '').includes('local_path') || (e.message || '').includes('extra_images')) {
            db.prepare('UPDATE scenes SET image_url = ?, updated_at = ? WHERE id = ?').run(result.image_url, now2, sceneIdNum);
          } else {
            throw e;
          }
        }
        log.info('Scene image updated', { scene_id: sceneIdNum, image_url: result.image_url, local_path: localPath });
      }
      log.info('Image generation completed', { image_gen_id: imageGenId, local_path: localPath });
    } catch (err) {
      const now2 = new Date().toISOString();
      const errMsg = (err && err.message) ? String(err.message).slice(0, 500) : 'Unknown error';
      try {
        db.prepare(
          'UPDATE image_generations SET status = ?, error_msg = ?, updated_at = ? WHERE id = ?'
        ).run('failed', errMsg, now2, imageGenId);
      } catch (e) {
        log.error('Image generation: failed to update image_generations', { image_gen_id: imageGenId, error: e.message });
      }
      try {
        taskService.updateTaskError(db, taskId, errMsg);
      } catch (e) {
        log.error('Image generation: failed to update task status', { task_id: taskId, error: e.message });
      }
      if (charIdNum != null) {
        try {
          db.prepare('UPDATE characters SET error_msg = ?, updated_at = ? WHERE id = ?').run(errMsg, now2, charIdNum);
        } catch (_) {}
      }
      if (sceneIdNum != null) {
        try {
          db.prepare('UPDATE scenes SET error_msg = ?, updated_at = ? WHERE id = ?').run(errMsg, now2, sceneIdNum);
        } catch (_) {}
      }
      log.error('Image generation error', { image_gen_id: imageGenId, task_id: taskId, error: err.message });
    }
  });

  const row = db.prepare('SELECT * FROM image_generations WHERE id = ?').get(imageGenId);
  return row ? rowToItem(row) : { id: imageGenId, task_id: taskId, status: 'pending', drama_id: dramaIdNum, character_id: charIdNum, scene_id: sceneIdNum, prompt, model, size, quality, created_at: now, updated_at: now };
}

function rowToItem(r) {
  return {
    id: r.id,
    storyboard_id: r.storyboard_id,
    drama_id: r.drama_id,
    character_id: r.character_id,
    provider: r.provider,
    prompt: r.prompt,
    model: r.model,
    size: r.size,
    quality: r.quality,
    image_url: r.image_url,
    local_path: r.local_path,
    status: r.status,
    task_id: r.task_id,
    error_msg: r.error_msg,
    created_at: r.created_at,
    updated_at: r.updated_at,
    completed_at: r.completed_at,
  };
}

/** Giới hạn ảnh tham chiếu phân cảnh (khớp MAX_GEMINI_REF_IMAGES của callGeminiImageApi, ảnh tham chiếu đơn của Kling...) */
function getStoryboardReferenceLimits(config, modelName) {
  const provider = (config?.provider || '').toLowerCase();
  const protocol = (config?.api_protocol || '').toLowerCase() || inferProtocol(provider, modelName || config?.model);
  if (protocol === 'kling') {
    return { total: 1, maxCharacters: 1, maxObjects: 1 };
  }
  return { total: 4, maxCharacters: 3, maxObjects: 4 };
}

function countStoryboardRefsFromLabels(refLabels) {
  let characters = 0;
  let objects = 0;
  for (const lbl of refLabels || []) {
    if (/character appearance/i.test(lbl)) characters += 1;
    else if (/scene background|prop\/object/i.test(lbl)) objects += 1;
  }
  return { characters, objects };
}

function canAddStoryboardCharacterRef(refLabels, limits) {
  const { characters } = countStoryboardRefsFromLabels(refLabels);
  return refLabels.length < limits.total && characters < limits.maxCharacters;
}

function canAddStoryboardObjectRef(refLabels, limits) {
  const { objects } = countStoryboardRefsFromLabels(refLabels);
  return refLabels.length < limits.total && objects < limits.maxObjects;
}

/** Khử trùng: cùng đường dẫn cục bộ hoặc URL (bỏ query) không thêm lại vào danh sách ảnh tham chiếu */
function canonicalRefKey(ref) {
  if (ref == null || ref === '') return '';
  let s = String(ref).trim().replace(/\\/g, '/');
  if (s.startsWith('data:')) return s.slice(0, 120);
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return `${u.origin}${u.pathname}`.toLowerCase();
    } catch (_) {
      return s.split('?')[0].toLowerCase();
    }
  }
  try {
    return path.normalize(s).toLowerCase();
  } catch (_) {
    return s.toLowerCase();
  }
}

function refListHasCanonical(list, ref) {
  const key = canonicalRefKey(ref);
  if (!key) return false;
  return (list || []).some((item) => canonicalRefKey(item) === key);
}

module.exports = {
  withVietnameseTextRule,
  getDefaultImageConfig,
  callImageApi,
  createAndGenerateImage,
  resolveAssetUserNegativeForApi,
  getStoryboardReferenceLimits,
  canAddStoryboardCharacterRef,
  canAddStoryboardObjectRef,
  refListHasCanonical,
  fixAgnesImageSize,
  mapAgnesImageSizeSpec,
  isAgnesImageConfig,
  resolveDashScopeImageModel,
  /** Dòng Wan của Tongyi Wanxiang có hỗ trợ tổ hợp "streaming không ảnh tham chiếu + enable_interleave" không (#40) */
  supportsDashScopeWanInterleaveStream,
  /** Cache URL kho ảnh (image_proxy_cache), dùng lại cho xác thực SD2... */
  getProxyCache,
  getProxyCacheValidated,
  deleteProxyCache,
  isProxyUrlAlive,
  setProxyCache,
  mapOpenRouterImageAspectRatio,
  buildOpenRouterImageBody,
  callOpenRouterImageApi,
  callCloudflareImageApi,
  callWanyouImageApi,
};
