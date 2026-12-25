'use strict';

/**
 * MuseAI (museai.vn). base_url: https://museai.vn/v1
 * Ảnh trả ngay ở /v1/images/generations; video gửi việc ở /api/v2/jobs (gốc trang, không nằm dưới /v1)
 * rồi hỏi kết quả ở /v1/jobs/{job_id}. Văn bản theo chuẩn OpenAI nên đi thẳng qua aiClient.
 */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');

const DEFAULT_BASE = 'https://museai.vn/v1';
const IMAGE_TIMEOUT_MS = 290000;
const REQUEST_TIMEOUT_MS = 60000;
// Trang MuseAI từ chối yêu cầu trên 2 MB; chừa chỗ cho prompt
const REFERENCE_BUDGET = 1600000;
const MAX_IMAGE_REFS = 20;
const MAX_VIDEO_REFS = 4;
const MAX_EMPTY_ASSET_POLLS = 3;

const apiBase = (config) => String(config.base_url || DEFAULT_BASE).trim()
  .replace(/\/+$/, '')
  .replace(/\/(chat\/completions|images\/generations|videos\/generations|audio\/speech|models)$/, '');
const siteRoot = (config) => apiBase(config).replace(/\/v1$/, '');

async function send(config, url, body, timeoutMs = REQUEST_TIMEOUT_MS) {
  const headers = { Authorization: 'Bearer ' + String(config.api_key || '').trim() };
  if (body) {
    headers['Content-Type'] = 'application/json';
    headers['Idempotency-Key'] = randomUUID();
  }
  return fetch(url, {
    method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
    redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
  });
}

async function readJson(res) {
  const text = await res.text();
  try { return JSON.parse(text) || {}; } catch { return { message: text.slice(0, 200) }; }
}

function errorText(data, fallback) {
  const e = data?.error;
  return (typeof e === 'string' && e) || e?.message || data?.message || data?.error_code || fallback;
}

function isLocalUrl(value) {
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname); } catch { return false; }
}

async function readLocalReference(value, storagePath) {
  if (value.startsWith('data:')) return Buffer.from(value.slice(value.indexOf(',') + 1), 'base64');
  if (!storagePath) throw new Error('chưa có thư mục lưu trữ');
  const relative = isLocalUrl(value) ? value.split('/static/')[1] : value.replace(/^\/?(static\/)?/, '');
  if (!relative) throw new Error('không phải tệp của dự án');
  const root = path.resolve(storagePath);
  const file = path.resolve(root, decodeURIComponent(relative.split('?')[0]));
  if (!file.startsWith(root + path.sep)) throw new Error('đường dẫn nằm ngoài thư mục lưu trữ');
  return fs.promises.readFile(file);
}

/** URL công khai gửi nguyên liên kết; ảnh trên máy thu nhỏ thành JPEG rồi gửi kèm */
async function buildReferences(values, storagePath, max) {
  const list = (values || []).filter(Boolean).map((v) => String(v).trim()).slice(0, max);
  const isPublic = (v) => /^https?:\/\//i.test(v) && !isLocalUrl(v);
  const budget = REFERENCE_BUDGET / Math.max(1, list.filter((v) => !isPublic(v)).length);
  return Promise.all(list.map(async (value, i) => {
    if (isPublic(value)) return { url: value };
    try {
      const source = await readLocalReference(value, storagePath);
      let encoded = '';
      for (const [side, quality] of [[1280, 85], [1024, 80], [768, 75], [512, 70], [384, 60], [256, 50]]) {
        const jpeg = await sharp(source).rotate().flatten({ background: '#ffffff' })
          .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality }).toBuffer();
        encoded = jpeg.toString('base64');
        if (encoded.length <= budget) break;
      }
      return { filename: `tham-chieu-${i + 1}.jpg`, data_url: 'data:image/jpeg;base64,' + encoded };
    } catch (e) {
      throw new Error(`Không đọc được ảnh tham chiếu ${i + 1}: ${e.message}`);
    }
  }));
}

async function generateImage(config, model, prompt, opts) {
  const body = { model: model || 'muse-image-native', prompt, n: 1, image_quality: '1K' };
  if (opts.aspect_ratio) body.aspect_ratio = opts.aspect_ratio;
  const refs = await buildReferences(opts.reference_image_urls, opts.storage_local_path, MAX_IMAGE_REFS);
  if (refs.length) body.reference_images = refs;
  const res = await send(config, apiBase(config) + '/images/generations', body, IMAGE_TIMEOUT_MS);
  const data = await readJson(res);
  if (!res.ok || data.ok === false) return { error: `MuseAI: ${errorText(data, 'HTTP ' + res.status)}` };
  const item = data.data?.[0] || {};
  if (item.url) return { image_url: new URL(item.url, siteRoot(config)).href };
  if (item.b64_json) return { image_url: 'data:image/png;base64,' + item.b64_json };
  return { error: 'MuseAI không trả về ảnh' };
}

function videoShape(aspectRatio, resolution) {
  // MuseAI chỉ làm video 16:9 hoặc 9:16
  const [w, h] = String(aspectRatio || '16:9').split(/[:x]/).map(Number);
  const portrait = h > w;
  const quality = /1080|2k|4k|1440|2160/i.test(String(resolution || '')) ? '1080p' : '720p';
  const [long, short] = quality === '1080p' ? [1920, 1080] : [1280, 720];
  return {
    aspect_ratio: portrait ? '9:16' : '16:9',
    size: portrait ? `${short}x${long}` : `${long}x${short}`,
    video_quality: quality,
  };
}

async function generateVideo(config, model, prompt, opts) {
  const name = model || 'muse-video-10s';
  const maxSeconds = /^muse-video-2\b/.test(name) ? 30 : 60;
  const seconds = Math.min(maxSeconds, Math.max(5, Math.ceil(Number(opts.duration) || 10)));
  const body = {
    mode: 'video', model: name, prompt, count: 1, duration_sec: seconds,
    ...videoShape(opts.aspect_ratio, opts.resolution), video_reference_mode: 'ingredients',
  };
  const refs = await buildReferences([...new Set([
    opts.first_frame_url || opts.first_frame_local_path || opts.image_url, ...(opts.reference_urls || []),
  ])], opts.storage_local_path, MAX_VIDEO_REFS);
  if (refs.length) body.reference_images = refs;

  const url = siteRoot(config) + '/api/v2/jobs';
  let res = await send(config, url, body);
  let data = await readJson(res);
  // Tài liệu của MuseAI ghi tối thiểu 10 giây, trang của họ lại cho từ 5 giây: bị từ chối vì thời lượng thì gửi lại 10 giây
  if ([400, 422].includes(res.status) && seconds < 10 && /duration|thời lượng|giây/i.test(JSON.stringify(data))) {
    res = await send(config, url, { ...body, duration_sec: 10 });
    data = await readJson(res);
  }
  if (!res.ok || data.ok === false) return { error: `MuseAI: ${errorText(data, 'HTTP ' + res.status)}` };
  if (!data.job_id) return { error: 'MuseAI không trả về mã tác vụ' };
  return { task_id: String(data.job_id), status: 'pending' };
}

async function generate(config, type, model, prompt, opts = {}) {
  try {
    return await (type === 'video' ? generateVideo : generateImage)(config, model, prompt, opts);
  } catch (e) {
    if (/ảnh tham chiếu/.test(e.message)) return { error: e.message };
    // Mất kết nối sau khi gửi: máy chủ có thể đã nhận việc, không tự gửi lại
    return { error: `MuseAI mất kết nối (${e.message}). Hãy xem lịch sử trên museai.vn trước khi tạo lại để tránh bị trừ tiền hai lần` };
  }
}

function assetUrl(config, job) {
  for (const a of job.assets || []) {
    if (a?.media_type && a.media_type !== 'video') continue;
    const url = a?.download_url || a?.r2_url || a?.public_url || a?.url || a?.signed_download_url;
    if (url) return new URL(url, siteRoot(config)).href;
  }
  return null;
}

async function poll(config, type, id, maxAttempts = 300, intervalMs = 10000) {
  let empty = 0;
  for (let i = 0; i < maxAttempts; i++) {
    if (i) await new Promise((resolve) => setTimeout(resolve, intervalMs));
    let res;
    let job;
    try {
      res = await send(config, `${apiBase(config)}/jobs/${encodeURIComponent(id)}`);
      job = await readJson(res);
    } catch { continue; }
    if (res.status === 429 || res.status >= 500) continue;
    if (!res.ok) return { error: `MuseAI: ${errorText(job, 'HTTP ' + res.status)}` };
    if (job.status === 'completed' || job.generation_state === 'succeeded') {
      const url = assetUrl(config, job);
      if (url) return { [type + '_url']: url };
      if (++empty > MAX_EMPTY_ASSET_POLLS) return { error: `MuseAI báo xong nhưng không có tệp (tác vụ ${id})` };
      continue;
    }
    if (['failed', 'cancelled', 'expired'].includes(job.status) || job.generation_state === 'failed' || job.error_code) {
      return { error: `MuseAI: ${errorText(job, 'tạo video thất bại')}` };
    }
  }
  return { error: `MuseAI chưa trả kết quả, hãy xem tác vụ ${id} trên museai.vn trước khi tạo lại` };
}

async function synthesize(config, { text, voice, model, speed }) {
  const body = { model: model || 'muse-tts-1', input: text, response_format: 'mp3' };
  if (voice) body.voice = voice;
  if (speed && Number(speed) !== 1) body.speed = Number(speed);
  const res = await send(config, apiBase(config) + '/audio/speech', body, 120000);
  if (!res.ok) throw new Error(`MuseAI: ${errorText(await readJson(res), 'HTTP ' + res.status)}`);
  if (/json/i.test(res.headers.get('content-type') || '')) {
    throw new Error(`MuseAI: ${errorText(await readJson(res), 'không trả về âm thanh')}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

/** GET /models miễn phí, dùng được với cả khoá theo gói lẫn khoá trả theo lượt */
async function testConnection(config) {
  const res = await send(config, apiBase(config) + '/models');
  if (!res.ok) throw new Error(errorText(await readJson(res), `Yêu cầu thất bại: ${res.status}`));
}

module.exports = { generate, poll, synthesize, testConnection, readJson, errorText, isLocalUrl, readLocalReference };
