const { productIdFromUrl, regionFromUrl, parseApiProduct } = require('./tiktokProduct');

const BASE = 'https://api.reefapi.com';
const MARKETS = ['us', 'gb', 'my', 'sg', 'th', 'ph', 'vn', 'id', 'jp', 'mx'];
const MESSAGES = {
  AUTH_FAILED: 'Khóa ReefAPI không đúng, hãy nhập lại ở Cấu hình AI',
  QUOTA_EXCEEDED: 'ReefAPI đã hết điểm, hãy nạp thêm rồi bấm Thử lại',
  NOT_FOUND: 'Không tìm thấy sản phẩm này trên TikTok Shop, có thể đã bị gỡ',
};
const coded = (code, message) => Object.assign(new Error(message), { code });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Đọc sản phẩm TikTok Shop qua ReefAPI, không mở trình duyệt */
function createProductApi({ getKey, fetchFn = fetch, retryDelay = 3000 }) {
  async function call(path, { key = getKey(), ...options } = {}) {
    if (!key) throw coded('AUTH_FAILED', 'Chưa có khóa ReefAPI, hãy nhập ở Cấu hình AI');
    let res, body;
    try {
      res = await fetchFn(BASE + path, { ...options, redirect: 'error', headers: { 'x-api-key': key, 'content-type': 'application/json' }, signal: AbortSignal.timeout(90000) });
      body = await res.json();
    } catch (_) {
      throw Object.assign(coded('NETWORK', 'Không kết nối được ReefAPI'), { retryable: true });
    }
    if (res.ok && body?.ok !== false) return body.data ?? body;
    const code = body?.error?.code || ({ 401: 'AUTH_FAILED', 402: 'QUOTA_EXCEEDED' })[res.status] || 'API_ERROR';
    const retryable = body?.error?.retryable ?? (res.status === 429 || res.status >= 500);
    throw Object.assign(coded(code, MESSAGES[code] || `ReefAPI báo lỗi ${code} (HTTP ${res.status})`), { retryable });
  }

  /** Link rút gọn chỉ chuyển hướng tới link đầy đủ; không đi ra ngoài tiktok.com */
  async function resolve(url) {
    let current = url;
    for (let hop = 0; hop < 5; hop++) {
      if (productIdFromUrl(current)) return current;
      const { hostname, protocol } = new URL(current);
      if (protocol !== 'https:' || !hostname.endsWith('.tiktok.com')) break;
      const res = await fetchFn(current, { redirect: 'manual', signal: AbortSignal.timeout(20000) }).catch(() => null);
      const next = res?.headers.get('location');
      if (!next) break;
      current = new URL(next, current).href;
    }
    throw coded('BAD_LINK', 'Không mở được link rút gọn, hãy dán link đầy đủ có mã sản phẩm');
  }

  async function read(url) {
    const full = await resolve(url);
    const productId = productIdFromUrl(full);
    const region = regionFromUrl(full);
    const market = MARKETS.includes(region) ? region : 'vn';
    for (let attempt = 0; ; attempt++) {
      try {
        const data = await call('/tiktok-shop/v1/product_detail', { method: 'POST', body: JSON.stringify({ product_id: productId, market }) });
        return { productId, raw: JSON.stringify(data), data: parseApiProduct(data) };
      } catch (e) {
        if (!e.retryable || attempt >= 2) throw e;
        await wait(retryDelay * (attempt + 1));
      }
    }
  }

  /** Số điểm còn lại; lệnh này miễn phí nên dùng để kiểm tra khóa */
  async function credits(key) {
    const data = await call('/account/v1/credits', { key });
    return Number.isFinite(data.remaining) ? data.remaining : null;
  }

  return { ready: () => !!getKey(), read, credits };
}

module.exports = { createProductApi };
