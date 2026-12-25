const test = require('node:test');
const assert = require('node:assert/strict');
const { createProductApi } = require('../src/services/productApi');

const A = '1736191204289906030';
const img = (id) => `https://p16-oec-general.ttcdn-us.com/tos-alisg/${id}~tplv-crop-webp:1600:1600.webp?t=1`;
const product = {
  product_id: A, title: ' Khăn giấy ', price: 39990, list_price: 119000, currency: 'VND',
  images: [img('a'), img('b'), img('a')], description: 'Mỗi bộ có 356 tờ.', description_images: [img('d'), img('b')],
  specifications: [{ name: 'Thương hiệu', value: 'mise' }], variant_options: [{ name: 'Màu', values: ['Gấu'] }],
  skus: [{ image: null }, { image: img('c') }], seller: { shop_name: 'Bách Hoá' },
};
const reply = (status, body) => new Response(JSON.stringify(body), { status });
const ok = () => reply(200, { ok: true, data: { product } });
const fault = (status, code, retryable) => reply(status, { ok: false, error: { code, message: 'bí mật k1', retryable } });
function setup(...replies) {
  const calls = [];
  const api = createProductApi({ getKey: () => 'k1', retryDelay: 0, fetchFn: async (url, options) => { calls.push({ url, ...options }); return replies.shift()(); } });
  return { api, calls };
}

test('gọi đúng sản phẩm, đúng thị trường và đổi sang dữ liệu của app', async () => {
  const { api, calls } = setup(ok);
  const r = await api.read(`https://shop.tiktok.com/vn/pdp/${A}`);
  assert.equal(calls[0].headers['x-api-key'], 'k1');
  assert.deepEqual(JSON.parse(calls[0].body), { product_id: A, market: 'vn' });
  assert.equal(r.productId, A);
  assert.deepEqual([r.data.title, r.data.shop, r.data.price, r.data.description], ['Khăn giấy', 'Bách Hoá', '39.990 ₫', 'Mỗi bộ có 356 tờ.']);
  assert.deepEqual(r.data.images.map((x) => x.source), ['gallery', 'gallery', 'variant', 'desc']);
  assert.deepEqual(r.data.variants, [{ name: 'Màu', values: ['Gấu'] }]);
});

test('link rút gọn: theo chuyển hướng lấy mã, không gửi khóa cho TikTok, không ra ngoài tiktok.com', async () => {
  const to = (location) => () => new Response(null, { status: 302, headers: { location } });
  const { api, calls } = setup(to(`https://www.tiktok.com/view/product/${A}?x=1`), ok);
  assert.equal((await api.read('https://vt.tiktok.com/ZSx1/')).productId, A);
  assert.equal(calls[0].headers, undefined);
  assert.equal(JSON.parse(calls[1].body).market, 'vn');
  const bad = setup(to('https://example.com/'), ok);
  await assert.rejects(bad.api.read('https://vt.tiktok.com/ZSx1/'), { code: 'BAD_LINK' });
  assert.equal(bad.calls.length, 1);
});

test('lỗi tạm thời thì thử lại, khóa sai hay hết điểm thì không', async () => {
  const a = setup(() => fault(502, 'TARGET_BLOCKED', true), ok);
  await a.api.read(`https://shop.tiktok.com/vn/pdp/${A}`);
  assert.equal(a.calls.length, 2);
  for (const [status, code] of [[401, 'AUTH_FAILED'], [402, 'QUOTA_EXCEEDED'], [404, 'NOT_FOUND']]) {
    const b = setup(() => fault(status, code, false), ok);
    await assert.rejects(b.api.read(`https://shop.tiktok.com/vn/pdp/${A}`), (e) => e.code === code && !e.message.includes('k1'));
    assert.equal(b.calls.length, 1);
  }
});

test('phản hồi thiếu sản phẩm thì báo lỗi; xem điểm bằng khóa vừa nhập', async () => {
  await assert.rejects(setup(() => reply(200, { ok: true, data: {} })).api.read(`https://shop.tiktok.com/vn/pdp/${A}`), /không trả thông tin/);
  const { api, calls } = setup(() => reply(200, { ok: true, data: { remaining: 998 } }));
  assert.equal(await api.credits('k2'), 998);
  assert.equal(calls[0].headers['x-api-key'], 'k2');
});
