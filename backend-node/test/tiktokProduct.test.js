const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLinks, productIdFromUrl, parseApiProduct } = require('../src/services/tiktokProduct');
const { apiProduct } = require('./helpers/apiProduct');

const A = '1736191204289906030';

test('nhận link có tên, không tên, mã sản phẩm và bỏ trùng', () => {
  const { items, invalid } = parseLinks(`https://shop.tiktok.com/vn/pdp/${A}?a=1\nhttps://shop.tiktok.com/vn/pdp/khan-giay/${A}\n${A}\n1736541757984572782`);
  assert.deepEqual(items.map((x) => x.url), [`https://shop.tiktok.com/vn/pdp/${A}`, 'https://shop.tiktok.com/vn/pdp/1736541757984572782']);
  assert.deepEqual(invalid, []);
});

test('nhận link rút gọn nằm trong đoạn chữ chia sẻ', () => {
  const { items } = parseLinks('Xem ngay khăn giấy này! https://vt.tiktok.com/ZSabc12/ .');
  assert.deepEqual(items, [{ url: 'https://vt.tiktok.com/ZSabc12/', productId: null }]);
});

test('link lạ, tên miền giả và chữ thường bị trả lại', () => {
  const { items, invalid } = parseLinks(`https://shopee.vn/x\nhttps://tiktok.com.evil.vn/vn/pdp/${A}\nkhăn giấy`);
  assert.equal(items.length, 0);
  assert.equal(invalid.length, 3);
  assert.equal(productIdFromUrl(`https://eviltiktok.com/vn/pdp/${A}`), null);
});

test('tách đủ tên, giá, mô tả, phân loại và ảnh không trùng', () => {
  const p = parseApiProduct(apiProduct());
  assert.equal(p.productId, A);
  assert.equal(p.price, '39.990 ₫');
  assert.equal(p.shop, 'Thế Giới Hàng Bách Hoá');
  assert.equal(p.description, 'Mỗi bộ có 356 tờ.');
  assert.deepEqual(p.variants, [{ name: 'Màu', values: ['Gấu'] }]);
  assert.deepEqual(p.images.map((x) => [x.key.split('/tos/')[1], x.source]), [['a', 'gallery'], ['b', 'gallery'], ['c', 'variant'], ['d', 'desc']]);
});

test('thiếu mô tả, thông số, phân loại vẫn đọc được', () => {
  const p = parseApiProduct(apiProduct(A, { description: null, description_images: null, specifications: null, variant_options: null, skus: null, price: null }));
  assert.deepEqual([p.description, p.price, p.images.length], ['', '', 2]);
});
