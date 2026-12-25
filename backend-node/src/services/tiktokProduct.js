/** Đọc link TikTok Shop và đổi dữ liệu ReefAPI sang dạng của app */

const ID = /^\d{15,20}$/;
const pdpUrl = (id, region = 'vn') => `https://shop.tiktok.com/${region}/pdp/${id}`;

function toUrl(value) {
  try {
    const u = new URL(value);
    const ok = /^https?:$/.test(u.protocol) && (u.hostname === 'tiktok.com' || u.hostname.endsWith('.tiktok.com'));
    return ok ? u : null;
  } catch (_) {
    return null;
  }
}

function productIdFromUrl(value) {
  const u = toUrl(value);
  const m = u && /\/(?:pdp|product)\/(?:[^/]+\/)?(\d{15,20})(?:\/|$)/.exec(u.pathname);
  return m ? m[1] : null;
}

const regionFromUrl = (value) => /^\/(?:shop\/)?([a-z]{2})\//.exec(toUrl(value)?.pathname || '')?.[1] || null;

/** Nhận cả đoạn chữ chia sẻ có kèm link. Dòng không có link hay mã nào thì trả về ở `invalid`. */
function parseLinks(text) {
  const items = new Map();
  const invalid = [];
  for (const line of String(text || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)) {
    const urls = (line.match(/https?:\/\/[^\s"'<>]+/g) || []).map((s) => s.replace(/[),.;!?\]]+$/, ''));
    const found = [];
    for (const url of urls) {
      const id = productIdFromUrl(url);
      const u = toUrl(url);
      if (id) {
        const region = /^\/([a-z]{2})\//.exec(u.pathname)?.[1];
        found.push({ url: pdpUrl(id, region), productId: id });
      } else if (u && (/^(vt|vm)\.tiktok\.com$/.test(u.hostname) || /^\/t\//.test(u.pathname))) {
        found.push({ url: `https://${u.hostname}${u.pathname.replace(/\/+$/, '')}/`, productId: null });
      }
    }
    if (!urls.length) for (const word of line.split(/[\s,;]+/)) if (ID.test(word)) found.push({ url: pdpUrl(word), productId: word });
    if (!found.length) invalid.push(line.slice(0, 200));
    for (const item of found) items.set(item.productId || item.url, item);
  }
  return { items: [...items.values()], invalid };
}

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('\n');
  if (typeof value === 'object') return textOf(value.text ?? value.content ?? value.items);
  return '';
}

function money(value, currency) {
  if (value == null || value === '') return '';
  if (!Number.isFinite(Number(value))) return String(value);
  try {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: currency || 'VND' }).format(Number(value)).replace(/\u00a0/g, ' ');
  } catch (_) {
    return `${value} ${currency}`;
  }
}

/** data: phần `data` ReefAPI trả về cho product_detail */
function parseApiProduct(data) {
  const p = data?.product;
  if (!p?.title) throw new Error('ReefAPI không trả thông tin sản phẩm');
  const images = new Map();
  const add = (value, source) => {
    const urls = (typeof value === 'string' ? [value] : value?.url_list || [value?.url]).filter((u) => typeof u === 'string');
    if (!urls.length) return;
    const key = urls[0].split('?')[0].split('~')[0];
    if (!images.has(key)) images.set(key, { key, urls, source, width: null, height: null });
  };
  const each = (value) => (Array.isArray(value) ? value : []);
  each(p.images).forEach((x) => add(x, 'gallery'));
  each(p.skus).forEach((x) => add(x?.image, 'variant'));
  each(p.description_images).forEach((x) => add(x, 'desc'));
  const seller = p.seller || data.seller || {};
  return {
    productId: ID.test(String(p.product_id)) ? String(p.product_id) : null,
    title: String(p.title).trim(),
    shop: String(seller.shop_name || seller.name || p.shop_name || '').trim(),
    price: money(p.price, p.currency),
    originalPrice: money(p.list_price, p.currency),
    description: textOf(p.description).trim(),
    specifications: each(p.specifications).filter((s) => s?.name && s?.value).map((s) => ({ name: String(s.name), value: String(s.value) })),
    variants: each(p.variant_options).map((v) => ({ name: String(v?.name || 'Phân loại'), values: each(v?.values).map((x) => (typeof x === 'string' ? x : String(x?.value || x?.name || ''))).filter(Boolean) })).filter((v) => v.values.length),
    images: [...images.values()],
  };
}

module.exports = { parseLinks, productIdFromUrl, regionFromUrl, parseApiProduct };
