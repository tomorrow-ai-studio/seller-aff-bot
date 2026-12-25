'use strict';

/**
 * Cloudflare Workers AI — tạo ảnh (FLUX). base_url: https://api.cloudflare.com/client/v4/accounts/<ACCOUNT_ID>/ai
 * FLUX.2 nhận multipart (chọn được kích thước, tối đa 4 ảnh tham chiếu < 512x512); FLUX.1 schnell nhận JSON, luôn ra ảnh vuông.
 */
const sharp = require('sharp');

const DEFAULT_MODEL = '@cf/black-forest-labs/flux-2-klein-4b';
const TIMEOUT_MS = 300000;

function baseUrl(config) {
  const base = String(config.base_url || '').trim().replace(/\/+$/, '').replace(/\/run$/, '');
  if (!base || /ACCOUNT_ID/.test(base)) {
    throw new Error('Chưa điền Account ID: hãy thay ACCOUNT_ID trong Base URL bằng Account ID Cloudflare của bạn');
  }
  return base;
}

/** "2560x1440" hoặc "16:9" → kích thước trong khoảng 256–1920, giữ nguyên tỷ lệ */
function fitSize(size) {
  const m = /^\s*(\d+)\s*([x*:])\s*(\d+)\s*$/i.exec(String(size || ''));
  let w = m ? Number(m[1]) : 1024;
  let h = m ? Number(m[3]) : 1024;
  const longSide = Math.max(w, h);
  const target = m && m[2] === ':' ? 1280 : Math.min(longSide, 1920);
  const scale = target / longSide;
  const clamp = (n) => Math.min(1920, Math.max(256, Math.round(n * scale)));
  return { width: clamp(w), height: clamp(h) };
}

function errorText(status, data, raw) {
  const msg = (data?.errors || []).map((e) => e?.message).filter(Boolean).join('; ');
  return `${status} - ${msg || String(raw || '').slice(0, 200)}`;
}

/**
 * API Key có thể là một token (dùng Account ID trong Base URL) hoặc nhiều dòng "ACCOUNT_ID:TOKEN" để luân phiên.
 * Dòng chưa dán token được bỏ qua.
 */
function accountsOf(config) {
  const lines = String(config.api_key || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const multi = lines.map((l) => /^([0-9a-f]{32})\s*:\s*(\S+)$/i.exec(l)).filter(Boolean);
  if (!multi.length) return [{ base: baseUrl(config), token: config.api_key || '', label: '' }];
  const root = String(config.base_url || '').trim().replace(/\/accounts\/.*$/, '')
    || 'https://api.cloudflare.com/client/v4';
  const accounts = multi
    .filter((m) => !/^DAN_/i.test(m[2]))
    .map((m) => ({ base: `${root}/accounts/${m[1]}/ai`, token: m[2], label: m[1].slice(0, 6) }));
  if (!accounts.length) throw new Error('Chưa dán token cho tài khoản Cloudflare nào');
  return accounts;
}

/** Lỗi do riêng tài khoản (token sai, hết hạn mức) thì đổi tài khoản khác được */
const SWITCH_STATUSES = new Set([401, 403, 429]);
let turn = 0;

async function request(url, opts) {
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const raw = await res.text();
  let data = null;
  try { data = JSON.parse(raw); } catch (_) {}
  if (!res.ok || data?.success === false) {
    throw Object.assign(new Error(errorText(res.status, data, raw)), { status: res.status });
  }
  return data;
}

/** references: mảng Buffer ảnh tham chiếu */
async function generate(config, log, { prompt, model, size, references = [], image_gen_id }) {
  const activeModel = String(model || DEFAULT_MODEL).trim();
  const accounts = accountsOf(config);
  const headers = {};
  let body;
  if (/flux-2/i.test(activeModel)) {
    const { width, height } = fitSize(size);
    body = new FormData();
    body.append('prompt', prompt || '');
    body.append('width', String(width));
    body.append('height', String(height));
    for (let i = 0; i < Math.min(references.length, 4); i += 1) {
      const small = await sharp(references[i])
        .resize({ width: 511, height: 511, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
      body.append(`input_image_${i}`, new Blob([small], { type: 'image/png' }), `ref_${i}.png`);
    }
  } else {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify({ prompt: String(prompt || '').slice(0, 2048), steps: 4 });
  }

  log.info('[Cloudflare] Image API request', { model: activeModel, image_gen_id, ref_count: references.length });
  const start = turn++ % accounts.length;
  let data;
  for (let i = 0; i < accounts.length; i += 1) {
    const account = accounts[(start + i) % accounts.length];
    try {
      data = await request(`${account.base}/run/${activeModel}`, {
        method: 'POST',
        headers: { ...headers, Authorization: 'Bearer ' + account.token },
        body,
      });
      break;
    } catch (error) {
      if (!SWITCH_STATUSES.has(error.status) || i === accounts.length - 1) throw error;
      log.warn('[Cloudflare] Chuyển sang tài khoản khác', { account: account.label, status: error.status, image_gen_id });
    }
  }
  const b64 = data?.result?.image || data?.image;
  if (!b64) throw new Error('Không trả về ảnh');
  const mime = b64.startsWith('iVBOR') ? 'image/png' : 'image/jpeg';
  return { image_url: `data:${mime};base64,${b64}` };
}

/** Kiểm tra Token và Account ID, không tốn Neurons */
async function testConnection(config) {
  const failed = [];
  for (const account of accountsOf(config)) {
    try {
      await request(`${account.base}/models/search?per_page=1`, {
        headers: { Authorization: 'Bearer ' + account.token },
      });
    } catch (error) {
      failed.push(account.label ? `tài khoản ${account.label}…: ${error.message}` : error.message);
    }
  }
  if (failed.length) throw new Error(failed.join(' | '));
}

function isCloudflareConfig(config) {
  return String(config?.provider || '').toLowerCase() === 'cloudflare'
    || String(config?.api_protocol || '').toLowerCase() === 'cloudflare'
    || /^https:\/\/api\.cloudflare\.com\//i.test(String(config?.base_url || ''));
}

module.exports = { generate, testConnection, isCloudflareConfig, fitSize };
