// CRUD cấu hình AI, đồng bộ với Go application/services/ai_service.go
const fs = require('fs');
const path = require('path');
const { normalizeMaterialHubToken } = require('./jimengMaterialHubService');

function normalizeApiKeyForService(serviceType, apiKey) {
  if (serviceType === 'jimeng2_character_auth' && apiKey != null) {
    return normalizeMaterialHubToken(apiKey);
  }
  return apiKey;
}
const { applyDeepSeekConnectivityOptions } = require('./deepseekConfig');
const { getOpenRouterAttributionHeaders, isOpenRouterConfig } = require('./openrouterHeaders');
const cloudflareImage = require('./cloudflareImage');
const { isWanyouConfig, catalogUrlFromBase, filterWanyouCatalogModels } = require('./wanyouConfig');
const { flattenModelIds, pickModelId, remapArkModelId, remapArkModelList, isOfficialArkBase } = require('./modelId');
function modelToDb(model) {
  if (model == null) return null;
  const ids = flattenModelIds(model);
  return JSON.stringify(ids);
}

function modelFromDb(val) {
  return flattenModelIds(val);
}

function storedModelValue(baseUrl, model) {
  if (model == null) return null;
  return modelToDb(remapArkModelList(baseUrl, model));
}

function storedDefaultModel(baseUrl, defaultModel) {
  if (defaultModel == null) return null;
  const id = remapArkModelId(baseUrl, pickModelId(defaultModel));
  return id || null;
}

/** Mỗi loại dịch vụ chỉ giữ một mặc định: nếu có nhiều is_default=1, chỉ giữ bản ghi có độ ưu tiên cao nhất (bằng nhau thì id nhỏ nhất) */
function ensureSingleDefaultPerType(db) {
  const types = ['text', 'image', 'storyboard_image', 'video', 'tts', 'jimeng2_character_auth', 'model_ark_asset'];
  for (const st of types) {
    const rows = db.prepare(
      'SELECT id, priority FROM ai_service_configs WHERE deleted_at IS NULL AND service_type = ? AND is_default = 1 ORDER BY priority DESC, id ASC'
    ).all(st);
    if (rows.length <= 1) continue;
    const keepId = rows[0].id;
    db.prepare(
      'UPDATE ai_service_configs SET is_default = 0 WHERE deleted_at IS NULL AND service_type = ? AND id != ?'
    ).run(st, keepId);
  }
}

function listConfigs(db, serviceType) {
  ensureSingleDefaultPerType(db);
  const order = 'ORDER BY is_default DESC, priority DESC, created_at DESC';
  let sql = 'SELECT * FROM ai_service_configs WHERE deleted_at IS NULL ' + order;
  const params = [];
  if (serviceType) {
    sql = 'SELECT * FROM ai_service_configs WHERE deleted_at IS NULL AND service_type = ? ' + order;
    params.push(serviceType);
  }
  const rows = params.length ? db.prepare(sql).all(...params) : db.prepare(sql).all();
  return rows.map(rowToConfig);
}

function clearOtherDefault(db, serviceType, exceptId) {
  const stmt = db.prepare(
    'UPDATE ai_service_configs SET is_default = 0 WHERE deleted_at IS NULL AND service_type = ? AND id != ?'
  );
  stmt.run(serviceType, exceptId);
}

function getConfig(db, id) {
  const row = db.prepare('SELECT * FROM ai_service_configs WHERE id = ? AND deleted_at IS NULL').get(id);
  return row ? rowToConfig(row) : null;
}

function createConfig(db, log, req) {
  const now = new Date().toISOString();
  const model = storedModelValue(req.base_url, req.model);
  let endpoint = req.endpoint || '';
  let queryEndpoint = req.query_endpoint || '';
  if (!endpoint && req.provider) {
    const p = req.provider.toLowerCase();
    const st = (req.service_type || 'text').toLowerCase();
    if (p === 'openai') {
      if (st === 'text') endpoint = '/chat/completions';
      else if (st === 'image') endpoint = '/images/generations';
      else if (st === 'video') {
        endpoint = '/videos';
        queryEndpoint = '/videos/{taskId}';
      }
    } else if (p === 'gemini' || p === 'google') {
      endpoint = '/v1beta/models/{model}:generateContent';
    } else if (p === 'dashscope' || p === 'qwen_image') {
      if (st === 'image' || st === 'storyboard_image') endpoint = '/api/v1/services/aigc/multimodal-generation/generation';
      else if (st === 'video' && p === 'dashscope') {
        endpoint = '/api/v1/services/aigc/image2video/video-synthesis';
        queryEndpoint = '/api/v1/tasks/{taskId}';
      }
    } else if (p === 'volces' || p === 'volcengine' || p === 'volc') {
      if (st === 'video') {
        endpoint = '/contents/generations/tasks';
        queryEndpoint = '/contents/generations/tasks/{taskId}';
      } else if (st === 'image' || st === 'storyboard_image') {
        endpoint = '/images/generations';
      }
    } else if (p === 'nano_banana') {
      if (st === 'image' || st === 'storyboard_image') {
        endpoint = '/api/v1/nanobanana/generate-2';
        queryEndpoint = '/api/v1/nanobanana/record-info';
      }
    } else if (p === 'agnes') {
      if (st === 'text') endpoint = '/chat/completions';
      else if (st === 'image' || st === 'storyboard_image') endpoint = '/images/generations';
      else if (st === 'video') {
        endpoint = '/videos';
        queryEndpoint = '/videos/{taskId}';
      }
    } else if (p === 'cheap_seedance2' && st === 'video') {
      endpoint = '/v1/videos';
      queryEndpoint = '/v1/videos/{taskId}';
    } else if (p === 'pixelrouter') {
      endpoint = '/generations';
      queryEndpoint = '/generations/{taskId}';
    } else if (p === 'museai') {
      if (st === 'text') endpoint = '/chat/completions';
      else if (st === 'image' || st === 'storyboard_image') endpoint = '/images/generations';
      else if (st === 'video') {
        endpoint = '/api/v2/jobs';
        queryEndpoint = '/jobs/{taskId}';
      } else if (st === 'tts') endpoint = '/audio/speech';
    } else if (p === 'cloudflare') {
      if (st === 'image' || st === 'storyboard_image') endpoint = '/run';
    } else if (p === 'openrouter') {
      if (st === 'text') endpoint = '/chat/completions';
      else if (st === 'image' || st === 'storyboard_image') endpoint = '/images';
      else if (st === 'video') {
        endpoint = '/videos';
        queryEndpoint = '/videos/{taskId}';
      } else if (st === 'tts') endpoint = '/audio/speech';
    } else if (p === 'wanyou' || p === 'frontie') {
      if (st === 'text') endpoint = '/chat/completions';
      else if (st === 'image' || st === 'storyboard_image') endpoint = '/images/generations';
      else if (st === 'video') {
        endpoint = '/videos';
        queryEndpoint = '/videos/{taskId}';
      }
    }
  }
  const defaultModel = storedDefaultModel(req.base_url, req.default_model);
  const info = db.prepare(
    `INSERT INTO ai_service_configs (service_type, provider, api_protocol, name, base_url, api_key, model, default_model, endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
  ).run(
    req.service_type || 'text',
    req.provider || '',
    req.api_protocol || '',
    req.name || '',
    req.base_url || '',
    normalizeApiKeyForService(req.service_type, req.api_key || ''),
    model,
    defaultModel,
    endpoint,
    queryEndpoint,
    req.priority ?? 0,
    req.is_default ? 1 : 0,
    req.settings || null,
    now,
    now
  );
  log.info('AI config created', { config_id: info.lastInsertRowid, provider: req.provider });
  const newId = info.lastInsertRowid;
  if (req.is_default) clearOtherDefault(db, req.service_type || 'text', newId);
  return getConfig(db, newId);
}

function updateConfig(db, log, id, req) {
  const existing = getConfig(db, id);
  if (!existing) return null;
  const updates = [];
  const params = [];
  if (req.name != null) {
    updates.push('name = ?');
    params.push(req.name);
  }
  if (req.provider != null) {
    updates.push('provider = ?');
    params.push(req.provider);
  }
  if (req.api_protocol != null) {
    updates.push('api_protocol = ?');
    params.push(req.api_protocol);
  }
  if (req.base_url != null) {
    updates.push('base_url = ?');
    params.push(req.base_url);
  }
  if (req.api_key != null) {
    updates.push('api_key = ?');
    const st = req.service_type != null ? req.service_type : existing.service_type;
    params.push(normalizeApiKeyForService(st, req.api_key));
  }
  if (req.model != null) {
    updates.push('model = ?');
    const base = req.base_url != null ? req.base_url : existing.base_url;
    params.push(storedModelValue(base, req.model));
  }
  if (req.default_model !== undefined) {
    updates.push('default_model = ?');
    const base = req.base_url != null ? req.base_url : existing.base_url;
    params.push(storedDefaultModel(base, req.default_model));
  }
  if (req.priority != null) {
    updates.push('priority = ?');
    params.push(req.priority);
  }
  if (req.endpoint !== undefined) {
    updates.push('endpoint = ?');
    params.push(req.endpoint || '');
  }
  if (req.query_endpoint !== undefined) {
    updates.push('query_endpoint = ?');
    params.push(req.query_endpoint || '');
  }
  if (req.settings != null) {
    updates.push('settings = ?');
    params.push(req.settings);
  }
  if (typeof req.is_default === 'boolean') {
    updates.push('is_default = ?');
    params.push(req.is_default ? 1 : 0);
  }
  if (typeof req.is_active === 'boolean') {
    updates.push('is_active = ?');
    params.push(req.is_active ? 1 : 0);
  }
  if (updates.length === 0) return existing;
  params.push(new Date().toISOString(), id);
  db.prepare('UPDATE ai_service_configs SET ' + updates.join(', ') + ', updated_at = ? WHERE id = ?').run(...params);
  if (req.is_default === true) clearOtherDefault(db, existing.service_type, id);
  log.info('AI config updated', { config_id: id });
  return getConfig(db, id);
}

function deleteConfig(db, log, id) {
  const now = new Date().toISOString();
  const result = db.prepare('UPDATE ai_service_configs SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL').run(now, id);
  if (result.changes === 0) return false;
  log.info('AI config deleted', { config_id: id });
  return true;
}

function rowToConfig(r) {
  const cfg = {
    id: r.id,
    service_type: r.service_type,
    provider: r.provider,
    api_protocol: r.api_protocol || '',
    name: r.name,
    base_url: r.base_url,
    api_key: r.api_key,
    model: remapArkModelList(r.base_url, modelFromDb(r.model)),
    default_model: r.default_model ? storedDefaultModel(r.base_url, r.default_model) : null,
    endpoint: r.endpoint,
    query_endpoint: r.query_endpoint,
    priority: r.priority ?? 0,
    is_default: !!r.is_default,
    is_active: r.is_active == null ? true : !!r.is_active,
    settings: r.settings,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
  // Cấu hình TTS: bung voice_id / group_id từ JSON settings để ttsService đọc trực tiếp
  if (r.service_type === 'tts' && r.settings) {
    try {
      const s = JSON.parse(r.settings);
      if (s.voice_id) cfg.voice_id = s.voice_id;
      if (s.group_id) cfg.group_id = s.group_id;
    } catch (_) {}
  }
  return cfg;
}

/**
 * Kiểm tra kết nối: đồng bộ với Go AIService.TestConnection, gửi yêu cầu tối thiểu theo provider để xác minh base_url + api_key
 * @param opts { base_url, api_key, model (string|string[]), provider?, endpoint?, settings? }
 * @returns Promise<void> thành công thì resolve, thất bại thì reject(error)
 */
async function testConnection(opts) {
  const base = (opts.base_url || '').replace(/\/$/, '');
  if (!base) throw new Error('base_url bắt buộc');
  if (!opts.api_key) throw new Error('api_key bắt buộc');
  const models = flattenModelIds(opts.model);
  const model = remapArkModelId(opts.base_url, models[0] || '');
  if (!model && (opts.provider === 'gemini' || opts.provider === 'google')) throw new Error('model bắt buộc');
  const provider = (opts.provider || 'openai').toLowerCase();
  const serviceType = (opts.service_type || '').toLowerCase();
  let endpoint = opts.endpoint || '';

  // --- Video từ ảnh chạy trên máy: chỉ cần ffmpeg ---
  if (provider === 'local_image') {
    if (!require('../utils/ffmpegPath').hasLocalFfmpeg()) {
      throw new Error('Chưa có ffmpeg trên máy (đặt vào backend-node/tools/ffmpeg hoặc PATH)');
    }
    return;
  }

  // --- VieNeu chạy trên máy: chỉ kiểm tra bộ cài ---
  if (provider === 'vieneu') {
    require('./vieneuTts').runtime(opts.base_url);
    return;
  }

  // --- MuseAI: kiểm tra khoá không tốn phí (GET /v1/models) ---
  if (provider === 'museai') {
    await require('./museai').testConnection(opts);
    return;
  }

  // --- Frontie: kiểm tra khoá không tốn phí (GET /v1/models) ---
  if (provider === 'frontie') {
    await require('./frontie').testConnection(opts);
    return;
  }

  // --- Cloudflare Workers AI: kiểm tra Token + Account ID không tốn phí ---
  if (cloudflareImage.isCloudflareConfig(opts)) {
    await cloudflareImage.testConnection(opts);
    return;
  }

  // --- OpenRouter: kiểm tra Key không tốn phí (GET /api/v1/key) ---
  if (isOpenRouterConfig(opts)) {
    const keyUrl = base.replace(/\/(chat\/completions|images|videos|audio\/speech)$/, '') + '/key';
    const res = await fetch(keyUrl, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + (opts.api_key || ''),
        ...getOpenRouterAttributionHeaders(opts),
      },
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.error?.message || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Yêu cầu thất bại: ${res.status} ${text.slice(0, 200)}`);
    }
    return;
  }

  // --- WanYou API (lxmone.xyz): kiểm tra Key không tốn phí (GET /v1/models) ---
  if (isWanyouConfig(opts)) {
    const modelsUrl = base.replace(/\/(chat\/completions|images\/generations|images\/edits|videos)$/, '') + '/models';
    const res = await fetch(modelsUrl, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + (opts.api_key || ''),
        Accept: 'application/json',
      },
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.error?.message || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Yêu cầu thất bại: ${res.status} ${text.slice(0, 200)}`);
    }
    return;
  }

  // --- NanoBanana ---
  if (provider === 'nano_banana') {
    // Dùng record-info tra một taskId không tồn tại: 401/403 = key không hợp lệ, 404 = key hợp lệ và đã kết nối
    const url = base + '/api/v1/nanobanana/record-info?taskId=test-connectivity';
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + (opts.api_key || '') },
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.msg || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    return;
  }

  // --- Gemini ---
  if (provider === 'gemini' || provider === 'google') {
    endpoint = endpoint || '/v1beta/models/{model}:generateContent';
    const path = endpoint.replace(/{model}/g, model || 'gemini-pro');
    const url = base + (path.startsWith('/') ? path : '/' + path) + '?key=' + encodeURIComponent(opts.api_key || '');
    const body = { contents: [{ parts: [{ text: 'Hello' }] }] };
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Yêu cầu thất bại: ${res.status} ${text.slice(0, 200)}`);
    }
    const data = await res.json().catch(() => ({}));
    if (data.candidates == null && data.error != null) {
      throw new Error(data.error.message || data.error || 'Gemini trả về lỗi');
    }
    return;
  }

  // --- Tổng hợp giọng nói TTS ---
  if (serviceType === 'tts') {
    // MiniMax T2A: dùng /v1/models hoặc thăm dò nhẹ trực tiếp vào endpoint chat
    const ttsBase = base.includes('minimaxi.com') || base.includes('minimax') ? base : base;
    // Thử gọi một yêu cầu MiniMax T2A tối giản (1 ký tự, xác minh key hợp lệ)
    // Để tránh bị trừ phí thật, dùng API list-voices hoặc models không tính phí
    const probeUrl = ttsBase + '/text_to_speech';
    const probeBody = JSON.stringify({ model: model || 'speech-02-hd', text: 'hi', stream: false });
    const res = await fetch(probeUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (opts.api_key || '') },
      body: probeBody,
    });
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.base_resp?.status_msg || j.error?.message || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    // Các trạng thái khác (400 thiếu tham số, 404 sai endpoint...) nghĩa là mạng thông, key có vẻ hợp lệ
    return;
  }

  // service_type là tín hiệu phán đoán chính
  const isImageService = serviceType === 'image' || serviceType === 'storyboard_image';
  const isVideoService = serviceType === 'video';
  const hasImageEndpoint = !!(endpoint && endpoint.includes('/images/'));

  const isDashscope = provider === 'dashscope' || provider === 'qwen_image';
  const isVolcengine = provider === 'volces' || provider === 'volcengine' || provider === 'volc';
  const modelLower = model.toLowerCase();

  // Dự phòng nhận diện model ảnh/video (dùng khi không truyền service_type)
  const looksLikeImageModel = /seedream|image2video|text2image|img2img|wanx|wan\d|flux|stable.?diff|dall.?e|imagen|agnes-image|-image$/i.test(modelLower)
    || (isVolcengine && /seedream|vision|image/i.test(modelLower));
  const looksLikeVideoModel = /seedance|video.?gen|video2video|kf2v|cogvideo|sora|kling|agnes-video/i.test(modelLower);
  // Đặc điểm endpoint riêng cho ảnh/video của DashScope
  const isDashscopeNonChatEndpoint = isDashscope && !!(endpoint && (endpoint.includes('aigc') || endpoint.includes('multimodal') || endpoint.includes('video')));

  // Phán đoán tổng hợp xem có phải dịch vụ ảnh không
  const treatAsImage = isImageService || hasImageEndpoint || isDashscopeNonChatEndpoint
    || looksLikeImageModel
    || (isVolcengine && !serviceType && !endpoint);

  // --- DashScope ảnh / video / phân cảnh ---
  // Dòng Tongyi Wanxiang / WAN: chỉ cần xác minh API key qua API chat compatible-mode (cùng key dùng chung)
  if (isDashscope && (isImageService || isVideoService || looksLikeImageModel || looksLikeVideoModel || isDashscopeNonChatEndpoint)) {
    const chatUrl = base.replace(/\/(api\/v1|compatible-mode)\/.*$/, '') + '/compatible-mode/v1/chat/completions';
    const body = { model: 'qwen-turbo', messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 };
    console.log('[testConnection] Dịch vụ DashScope không phải văn bản, xác minh key bằng compatible chat', { chatUrl, serviceType, model });
    const res = await fetch(chatUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + opts.api_key },
      body: JSON.stringify(body),
    });
    // 401/403 = key không hợp lệ, còn lại đều coi là đã kết nối
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.error?.message || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    return;
  }

  // --- Dịch vụ tạo video (không phải DashScope): xác minh key qua chat/completions ---
  // Gọi API tạo video rất tốn kém nên không test trực tiếp; chỉ cần xác minh key qua API chat cùng tài khoản
  if (isVideoService || looksLikeVideoModel) {
    const chatPath = '/chat/completions';
    const url = base + chatPath;
    const body = { model: model || '', messages: [{ role: 'user', content: 'hi' }], max_tokens: 1 };
    console.log('[testConnection] Dịch vụ video, xác minh key bằng chat/completions', { url, serviceType, model });
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (opts.api_key || '') },
      body: JSON.stringify(body),
    });
    // 401/403 = key không hợp lệ; còn lại (400 model không tồn tại...) coi là đã kết nối
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try { const j = JSON.parse(text); errMsg = j.error?.message || j.message || errMsg; } catch {}
      throw new Error(errMsg);
    }
    return;
  }

  // --- Tạo ảnh tương thích OpenAI (volcengine, OpenAI DALL·E, khác) ---
  if (treatAsImage) {
    endpoint = endpoint || '/images/generations';
    const path = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
    const url = base + path;
    const body = { model: model || '', prompt: 'test connectivity', n: 1 };
    console.log('[testConnection] Dịch vụ ảnh', { url, serviceType, model, body });
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + (opts.api_key || ''),
      },
      body: JSON.stringify(body),
    });
    // 401/403 = key không hợp lệ; trạng thái khác (gồm 400 sai tham số, 429 giới hạn tần suất...) nghĩa là đã kết nối
    if (res.status === 401 || res.status === 403) {
      const text = await res.text();
      let errMsg = `API Key không hợp lệ (${res.status})`;
      try {
        const j = JSON.parse(text);
        errMsg = j.error?.message || j.message || errMsg;
      } catch {}
      throw new Error(errMsg);
    }
    if (!res.ok) {
      // 4xx/5xx khác: chỉ từ chối khi phân giải được lỗi auth rõ ràng, nếu không coi là đã kết nối
      const text = await res.text();
      let parsed = null;
      try { parsed = JSON.parse(text); } catch {}
      const msg = parsed?.error?.message || parsed?.message || '';
      const lmsg = msg.toLowerCase();
      const isAuthErr = lmsg.includes('unauthorized') || lmsg.includes('invalid api key')
        || lmsg.includes('authentication') || lmsg.includes('forbidden');
      if (isAuthErr) throw new Error(`API Key không hợp lệ: ${msg || res.status}`);
      // Lỗi khác (vd. model không hỗ trợ một tham số API) nghĩa là mạng thông, key hợp lệ
      return;
    }
    return;
  }

  // --- OpenAI / mặc định: chat completions ---
  endpoint = endpoint || '/chat/completions';
  const path = endpoint.startsWith('/') ? endpoint : '/' + endpoint;
  const url = base + path;
  let body = {
    model: model || 'gpt-3.5-turbo',
    messages: [{ role: 'user', content: 'Hello' }],
    max_tokens: 5,
  };
  if (isOfficialArkBase(base) && (/^deepseek-v4/i.test(body.model) || /^doubao-seed-2/i.test(body.model))) {
    body.thinking = { type: 'disabled' };
  }
  body = applyDeepSeekConnectivityOptions(
    { provider, base_url: base, settings: opts.settings },
    body
  );
  console.log('[testConnection] Dịch vụ văn bản/chat', { url, serviceType, model });
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + (opts.api_key || ''),
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    let errMsg = `Yêu cầu thất bại: ${res.status}`;
    try {
      const j = JSON.parse(text);
      errMsg += ' - ' + (j.error?.message || j.message || j.error || text.slice(0, 150));
    } catch {
      if (text) errMsg += ' - ' + text.slice(0, 150);
    }
    throw new Error(errMsg);
  }
  const data = await res.json().catch(() => ({}));
  if (data.choices == null && data.error != null) {
    throw new Error(data.error.message || data.error || 'API trả về lỗi');
  }
}

/**
 * Trả về trạng thái vendor_lock
 */
function getVendorLockStatus(cfg) {
  const lock = cfg?.vendor_lock;
  return {
    enabled: !!(lock?.enabled),
    config_file: lock?.config_file || '',
  };
}

/**
 * Khi khởi động, đồng bộ tệp cấu hình do vendor_lock chỉ định vào cơ sở dữ liệu.
 * - Xoá mềm mọi cấu hình hiện có rồi nhập lại theo tệp
 * - Nếu DB đã có bản ghi cùng service_type + provider thì giữ api_key người dùng đã sửa
 */
function applyVendorLock(db, log, cfg) {
  const status = getVendorLockStatus(cfg);
  if (!status.enabled) return;

  const configFile = status.config_file;
  if (!configFile) {
    log.warn && log.warn('vendor_lock enabled but config_file is empty');
    return;
  }

  const candidates = [
    path.join(process.cwd(), 'configs', configFile),
    path.join(__dirname, '..', '..', 'configs', configFile),
  ];
  let raw = null;
  for (const p of candidates) {
    if (fs.existsSync(p)) { raw = fs.readFileSync(p, 'utf8'); break; }
  }
  if (!raw) {
    console.warn('[vendor_lock] config file not found:', configFile);
    return;
  }

  let configs;
  try {
    configs = JSON.parse(raw);
    if (!Array.isArray(configs)) throw new Error('config file must be a JSON array');
  } catch (e) {
    console.error('[vendor_lock] failed to parse config file:', e.message);
    return;
  }

  // Lưu api_key hiện có (key: "service_type:provider")
  const existing = db.prepare('SELECT service_type, provider, api_key FROM ai_service_configs WHERE deleted_at IS NULL').all();
  const savedKeys = new Map();
  for (const row of existing) {
    savedKeys.set(`${row.service_type}:${row.provider}`, row.api_key);
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE ai_service_configs SET deleted_at = ? WHERE deleted_at IS NULL').run(now);

  for (const item of configs) {
    const mapKey = `${item.service_type}:${item.provider}`;
    const apiKey = savedKeys.get(mapKey) ?? item.api_key ?? '';
    const model = Array.isArray(item.model)
      ? JSON.stringify(item.model)
      : item.model ? JSON.stringify([item.model]) : '[]';
    db.prepare(
      `INSERT INTO ai_service_configs
        (service_type, provider, api_protocol, name, base_url, api_key, model, default_model, endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
    ).run(
      item.service_type || 'text',
      item.provider || '',
      item.api_protocol || '',
      item.name || '',
      item.base_url || '',
      apiKey,
      model,
      item.default_model || null,
      item.endpoint || '',
      item.query_endpoint || '',
      item.priority ?? 0,
      item.is_default ? 1 : 0,
      item.settings || null,
      now,
      now
    );
  }
  for (const item of configs) {
    console.log(`[vendor_lock] loaded: service_type=${item.service_type} provider=${item.provider} api_protocol=${item.api_protocol || '(auto)'} endpoint=${item.endpoint || '(auto)'}`);
  }
  console.log(`[vendor_lock] synced ${configs.length} configs from ${configFile}`);
}

/**
 * Thay hàng loạt api_key của mọi cấu hình (chỉ dùng ở chế độ khoá)
 */
function bulkUpdateApiKey(db, log, newKey) {
  const now = new Date().toISOString();
  const info = db.prepare(
    'UPDATE ai_service_configs SET api_key = ?, updated_at = ? WHERE deleted_at IS NULL'
  ).run(newKey, now);
  log.info('Bulk update api_key', { updated: info.changes });
  return info.changes;
}

/**
 * Lấy danh sách mô hình trực tuyến từ xa:
 * - WanYou API (lxmone.xyz): lấy danh mục thời gian thực không cần khoá GET /api/v1/docs/model-catalog, lọc chính xác theo available===true và service_type;
 * - Nhà cung cấp tương thích OpenAI khác: lấy GET {base_url}/models, tương thích việc đồng bộ động model lên/xuống kệ của các trạm trung chuyển phổ biến.
 */
async function fetchRemoteModels(opts = {}) {
  const base = String(opts.base_url || '').trim().replace(/\/+$/, '');
  const serviceType = String(opts.service_type || '').trim().toLowerCase();
  if (isWanyouConfig(opts)) {
    const catalogUrl = catalogUrlFromBase(base);
    const res = await fetch(catalogUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Lấy danh mục mô hình trực tuyến thất bại (${res.status}): ${text.slice(0, 200)}`);
    }
    const body = await res.json();
    const payload = body && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : body;
    const rawModels = Array.isArray(payload?.models) ? payload.models : [];
    const models = filterWanyouCatalogModels(rawModels, serviceType);
    return { source: 'wanyou_catalog', models };
  }

  if (!base) {
    throw new Error('Vui lòng điền Base URL trước');
  }
  const cleanBase = base.replace(/\/(chat\/completions|images\/generations|images\/edits|images|videos|audio\/speech)$/, '');
  const modelsUrl = cleanBase.endsWith('/models') ? cleanBase : `${cleanBase}/models`;
  const headers = { Accept: 'application/json' };
  if (opts.api_key) {
    headers.Authorization = 'Bearer ' + String(opts.api_key).trim();
  }
  if (isOpenRouterConfig(opts)) {
    Object.assign(headers, getOpenRouterAttributionHeaders(opts));
  }
  const res = await fetch(modelsUrl, { method: 'GET', headers });
  if (res.status === 401 || res.status === 403) {
    const text = await res.text().catch(() => '');
    let errMsg = `API Key không hợp lệ hoặc không có quyền truy cập danh sách mô hình (${res.status})`;
    try { const j = JSON.parse(text); errMsg = j.error?.message || j.message || errMsg; } catch {}
    throw new Error(errMsg);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Lấy danh sách mô hình thất bại (${res.status}): ${text.slice(0, 200)}`);
  }
  const body = await res.json();
  const rawList = Array.isArray(body?.data) ? body.data : (Array.isArray(body?.models) ? body.models : []);
  const seen = new Set();
  const models = [];
  for (const item of rawList) {
    const id = typeof item === 'string' ? item.trim() : String(item?.id || item?.name || '').trim();
    if (id && !seen.has(id)) {
      seen.add(id);
      models.push(id);
    }
  }
  return { source: 'openai_models', models };
}

module.exports = {
  listConfigs,
  getConfig,
  createConfig,
  updateConfig,
  deleteConfig,
  testConnection,
  fetchRemoteModels,
  getVendorLockStatus,
  applyVendorLock,
  bulkUpdateApiKey,
};
