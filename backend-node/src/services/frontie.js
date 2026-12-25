'use strict';

/**
 * Frontie (frontie.stream). base_url: https://media.frontie.stream/v1
 * Ảnh trả ngay ở /images/generations hoặc /images/edits; video gửi việc ở /videos, hỏi kết quả ở /videos/{id}
 * và tải ở /videos/{id}/content (cần kèm khoá). Văn bản theo chuẩn OpenAI nên đi thẳng qua aiClient.
 */
const { randomUUID } = require('node:crypto');
const sharp = require('sharp');
const { readJson, errorText, isLocalUrl, readLocalReference } = require('./museai');

const DEFAULT_BASE = 'https://media.frontie.stream/v1';
const REQUEST_TIMEOUT_MS = 60000;
const IMAGE_TIMEOUT_MS = 600000;
const IMAGE_TRIES = 3;
// Mỗi tệp tải lên và tổng ảnh gửi kèm đều tối đa 8 MiB
const UPLOAD_BUDGET = 7500000;

const SIX = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const FIVE = ['16:9', '9:16', '1:1', '4:3', '3:4'];
const WIDE = ['16:9', '9:16'];
const EIGHT = [...SIX, '3:2', '2:3'];
const SEVEN = [...FIVE, '3:2', '2:3'];
const HD3 = ['480p', '720p', '1080p'];

/**
 * Giới hạn từng mô hình theo bảng công bố. seconds: [min, max] là khoảng, { only } là các mức cố định.
 * ratios/resolutions/seconds = null: mô hình không có trường đó nên không gửi. refs = 0: không có r2v.
 */
const VIDEO_MODELS = {
  'meta/muse-video-2-economy': { ratios: SIX, resolutions: ['720p'], seconds: [4, 30], refs: 20 },
  'meta/muse-video-2': { ratios: EIGHT, resolutions: ['720p'], seconds: [4, 30], refs: 10 },
  'google/gemini-omni-1.2-flash-standard': { ratios: SIX, resolutions: ['720p', '1080p'], seconds: [3, 15], refs: 10, startend: true },
  'google/gemini-omni-1.2-flash': { ratios: WIDE, resolutions: ['720p'], seconds: [3, 15], refs: 5 },
  'google/veo-3.1-lite': { ratios: WIDE, resolutions: ['1080p'], seconds: { only: [8] }, refs: 3, startend: true },
  'x-ai/grok-imagine-video-1.5-standard': { ratios: SEVEN, resolutions: HD3, seconds: [1, 15], refs: 7, startend: true },
  'x-ai/grok-imagine-video-1.5': { ratios: FIVE, resolutions: HD3, seconds: [1, 15], refs: 14, startend: true },
  'x-ai/grok-imagine-video-1.5-lite': { ratios: FIVE, resolutions: HD3, seconds: [1, 15], refs: 0 },
  'alibaba/happywan': { ratios: SIX, resolutions: ['720p'], seconds: [4, 45], refs: 50 },
  'alibaba/wan-3.0': { ratios: SIX, resolutions: ['720p'], seconds: [2, 30], refs: 10, startend: true },
  'bytedance/seedance-2.0': { ratios: SIX, resolutions: HD3, seconds: [4, 15], refs: 9 },
  'bytedance/seedance-2.5': { ratios: SIX, resolutions: ['720p', '1080p'], seconds: [4, 30], refs: 30 },
  'klingai/kling-4.0': { ratios: SIX, resolutions: ['1080p'], seconds: [8, 30], refs: 10, startend: true },
  'minimax/hailuo-3': { ratios: null, resolutions: null, seconds: { only: [4, 6, 8, 12, 15] }, refs: 9 },
  'minimax/hailuo-3-standard': { ratios: SIX, resolutions: ['1440p'], seconds: [4, 15], refs: 0 },
  'minimax/hailuo-2.3': { ratios: null, resolutions: ['1080p'], seconds: null, refs: 0 },
  'runway/gen-4.5': { ratios: WIDE, resolutions: null, seconds: { only: [5, 8, 10] }, refs: 0 },
};

const IMAGE_MODELS = {
  'openai/gpt-image-2-economy': { ratios: ['1:1', '2:3', '3:2'], refs: 2 },
  'openai/gpt-image-2': { ratios: SEVEN, refs: 10 },
  'openai/gpt-image-2.6-flare': { ratios: ['1:1', '3:2', '2:3', '16:9', '9:16'], refs: 10 },
  'openai/gpt-image-2.6-sunburst': { ratios: ['1:1', '3:2', '2:3', '16:9', '9:16'], refs: 10 },
  'x-ai/grok-imagine-image-2.0': { ratios: SIX, refs: 5 },
  'black-forest-labs/flux.1-schnell': { ratios: FIVE, refs: 0 },
};

const apiBase = (config) => String(config.base_url || DEFAULT_BASE).trim()
  .replace(/\/+$/, '')
  .replace(/\/(chat\/completions|images\/generations|images\/edits|videos|models)$/, '');

function send(config, path, { body, key, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
  const headers = { Authorization: 'Bearer ' + String(config.api_key || '').trim() };
  const isForm = body instanceof FormData;
  if (body && !isForm) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  return fetch(apiBase(config) + path, {
    method: body ? 'POST' : 'GET', headers, body: body && !isForm ? JSON.stringify(body) : body,
    redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
  });
}

const ratioValue = (r) => { const [w, h] = String(r).split(/[:x]/).map(Number); return w / h; };

function pickRatio(wanted, allowed) {
  if (!wanted || allowed === null) return undefined;
  if (!allowed || allowed.includes(wanted)) return wanted;
  const gap = (r) => Math.abs(Math.log(ratioValue(r) / ratioValue(wanted)));
  return allowed.reduce((best, r) => (gap(r) < gap(best) ? r : best));
}

/** Mức cao nhất không vượt quá mức đang chọn; mô hình chỉ có mức cao hơn thì lấy mức thấp nhất của nó */
function pickResolution(wanted, allowed) {
  if (allowed === null) return undefined;
  if (!allowed) return wanted || undefined;
  const target = parseInt(wanted, 10) || 720;
  return allowed.filter((r) => parseInt(r, 10) <= target).pop() || allowed[0];
}

/** Làm tròn lên để video không ngắn hơn cảnh */
function pickSeconds(wanted, allowed) {
  if (allowed === null) return undefined;
  const seconds = Math.ceil(Number(wanted) || 5);
  if (!allowed) return seconds;
  if (allowed.only) return allowed.only.find((s) => s >= seconds) || allowed.only.at(-1);
  return Math.min(allowed[1], Math.max(allowed[0], seconds));
}

const isPublic = (v) => /^https?:\/\//i.test(v) && !isLocalUrl(v);
const cleanRefs = (values, max) => [...new Set((values || []).filter(Boolean).map((v) => String(v).trim()))].slice(0, max);

async function toJpeg(value, index, storagePath, budget = UPLOAD_BUDGET) {
  try {
    let source;
    if (isPublic(value)) {
      const res = await fetch(value, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      source = Buffer.from(await res.arrayBuffer());
    } else source = await readLocalReference(value, storagePath);
    let jpeg;
    for (const [side, quality] of [[2048, 90], [1536, 85], [1024, 80]]) {
      jpeg = await sharp(source).rotate().flatten({ background: '#ffffff' })
        .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).jpeg({ quality }).toBuffer();
      if (jpeg.length <= budget) break;
    }
    return new Blob([jpeg], { type: 'image/jpeg' });
  } catch (e) {
    throw new Error(`Không đọc được ảnh tham chiếu ${index + 1}: ${e.message}`);
  }
}

/** Ảnh trên máy phải tải lên trước (miễn phí), Frontie trả địa chỉ tạm dùng thay liên kết */
async function toVideoUrl(config, model, value, index, storagePath) {
  if (isPublic(value)) return value;
  const form = new FormData();
  form.set('model', model);
  form.set('file', await toJpeg(value, index, storagePath), `tham-chieu-${index + 1}.jpg`);
  let res;
  let data;
  try {
    res = await send(config, '/media/upload', { body: form });
    data = await readJson(res);
  } catch (e) {
    throw new Error(`Frontie: không tải được ảnh tham chiếu ${index + 1} lên (${e.message})`);
  }
  if (!res.ok || !data.uri) throw new Error(`Frontie: không tải được ảnh tham chiếu ${index + 1} lên (${errorText(data, 'HTTP ' + res.status)})`);
  return data.uri;
}

/** Luôn kèm mã HTTP: hàng chờ dựa vào đó để biết có thể đã bị trừ tiền hay chưa */
function httpError(data, status) {
  const code = 'HTTP ' + status;
  const text = errorText(data, code);
  return `Frontie: ${text.includes(code) ? text : `${text} (${code})`}`;
}

async function generateVideo(config, model, prompt, opts) {
  const spec = VIDEO_MODELS[model] || { startend: true };
  // Chế độ truyền thống và cảnh toàn năng đã nối khung cuối gửi khung đầu; còn lại gửi ảnh tham chiếu
  const first = opts.first_frame_url || opts.first_frame_local_path || opts.image_url;
  const last = opts.last_frame_url || opts.last_frame_local_path;
  const refs = cleanRefs(opts.reference_urls, spec.refs || (spec.refs === 0 ? 1 : undefined));
  const upload = (list) => Promise.all(list.map((v, i) => toVideoUrl(config, model, String(v), i, opts.storage_local_path)));

  const body = { model, prompt };
  if (first && last && spec.startend) {
    const [a, b] = await upload([first, last]);
    Object.assign(body, { mode: 'startend', first_frame: a, last_frame: b });
  } else if (first) Object.assign(body, { mode: 'i2v', image_urls: await upload([first]) });
  else if (refs.length) Object.assign(body, { mode: spec.refs === 0 ? 'i2v' : 'r2v', image_urls: await upload(refs) });
  else body.mode = 't2v';

  const shape = {
    aspect_ratio: pickRatio(opts.aspect_ratio, spec.ratios),
    resolution: pickResolution(opts.resolution, spec.resolutions),
    duration: pickSeconds(opts.duration, spec.seconds),
  };
  for (const [k, v] of Object.entries(shape)) if (v !== undefined) body[k] = v;

  // Cùng Idempotency-Key nên gửi lại sau khi mất kết nối không tạo thêm việc
  const key = randomUUID();
  const submit = async () => { const res = await send(config, '/videos', { body, key }); return { res, data: await readJson(res) }; };
  const { res, data } = await submit().catch(submit);
  if (!res.ok) return { error: httpError(data, res.status) };
  if (data.status === 'failed') return { error: `Frontie: ${errorText(data, 'tạo video thất bại')}` };
  if (!data.id) return { error: 'Frontie không trả về mã tác vụ' };
  return { task_id: String(data.id), status: 'pending' };
}

/** Việc tạo ảnh hỏng phía dịch vụ: Frontie đã hoàn tiền và khuyên gửi lại bằng mã mới */
const imageJobFailed = (status, data) => status === 400
  && (data?.error?.code === 'image_generation_failed' || /did not return a usable image/i.test(errorText(data, '')));

/** Số ảnh tham chiếu mô hình ảnh nhận được, gửi dư sẽ bị bỏ bớt */
const maxImageRefs = (model) => (IMAGE_MODELS[model] || { refs: 10 }).refs;

/** Video dài nhất mô hình làm được; không biết hoặc không chọn được số giây thì bỏ trống */
function maxVideoSeconds(model) {
  const seconds = VIDEO_MODELS[model]?.seconds;
  return seconds ? (seconds.only || seconds).at(-1) : undefined;
}

async function generateImage(config, model, prompt, opts) {
  const spec = IMAGE_MODELS[model] || { refs: 10 };
  const fields = { model, prompt };
  const ratio = pickRatio(opts.aspect_ratio, spec.ratios);
  if (ratio) fields.aspect_ratio = ratio;
  const refs = cleanRefs(opts.reference_image_urls, spec.refs);
  let body = fields;
  if (refs.length && refs.every((v) => /^https:/i.test(v) && isPublic(v))) body = { ...fields, image_urls: refs };
  else if (refs.length) {
    const files = await Promise.all(refs.map((v, i) => toJpeg(v, i, opts.storage_local_path, UPLOAD_BUDGET / refs.length)));
    body = new FormData();
    for (const [k, v] of Object.entries(fields)) body.set(k, v);
    files.forEach((f, i) => body.append(files.length > 1 ? 'image[]' : 'image', f, `tham-chieu-${i + 1}.jpg`));
  }
  let res;
  let data;
  for (let i = 1; i <= IMAGE_TRIES; i++) {
    res = await send(config, refs.length ? '/images/edits' : '/images/generations', { body, key: randomUUID(), timeoutMs: IMAGE_TIMEOUT_MS });
    data = await readJson(res);
    if (!imageJobFailed(res.status, data)) break;
  }
  if (imageJobFailed(res.status, data)) {
    return { error: `Frontie đã thử ${IMAGE_TRIES} lần nhưng không tạo được ảnh, tiền các lần lỗi được hoàn. Hãy thử lại sau hoặc chọn mô hình ảnh khác ở trang Cấu hình AI. Chi tiết: ${httpError(data, res.status)}` };
  }
  if (!res.ok) return { error: httpError(data, res.status) };
  const item = data.data?.[0] || {};
  if (item.url) return { image_url: item.url };
  if (item.b64_json) return { image_url: 'data:image/png;base64,' + item.b64_json };
  return { error: `Frontie: ${errorText(data, 'không trả về ảnh')}` };
}

async function generate(config, type, model, prompt, opts = {}) {
  try {
    return await (type === 'video' ? generateVideo : generateImage)(config, model, prompt, opts);
  } catch (e) {
    if (/ảnh tham chiếu/.test(e.message)) return { error: e.message };
    return { error: `Frontie mất kết nối (${e.message}). Hãy xem lịch sử trên frontie.stream trước khi tạo lại để tránh bị trừ tiền hai lần` };
  }
}

async function poll(config, type, id, maxAttempts = 300, intervalMs = 10000) {
  const path = '/videos/' + encodeURIComponent(id);
  for (let i = 0; i < maxAttempts; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, intervalMs));
    let res;
    let job;
    try {
      res = await send(config, path);
      job = await readJson(res);
    } catch { continue; }
    if (res.status === 429 || res.status >= 500) continue;
    if (!res.ok) return { error: `Frontie: ${errorText(job, 'HTTP ' + res.status)}` };
    if (job.status === 'completed') return { [type + '_url']: apiBase(config) + path + '/content' };
    if (job.status === 'failed') return { error: `Frontie: ${errorText(job, 'tạo video thất bại')}` };
  }
  return { error: `Frontie chưa trả kết quả, hãy xem tác vụ ${id} trên frontie.stream trước khi tạo lại` };
}

/** GET /models miễn phí, khoá sai trả 401 */
async function testConnection(config) {
  const res = await send(config, '/models');
  if (!res.ok) throw new Error(errorText(await readJson(res), `Yêu cầu thất bại: ${res.status}`));
}

module.exports = { generate, maxImageRefs, maxVideoSeconds, poll, testConnection };
