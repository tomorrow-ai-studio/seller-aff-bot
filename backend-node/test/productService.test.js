const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const Database = require('better-sqlite3');
const { createProductService } = require('../src/services/productService');
const { downloadImages } = require('../src/services/productImages');
const { cleanFacts } = require('../src/services/productAnalysis');
const { apiProduct } = require('./helpers/apiProduct');
const { parseApiProduct } = require('../src/services/tiktokProduct');

const log = { info() {}, warn() {}, error() {} };
const A = '1736191204289906030';
const B = '1736541757984572782';
const C = '1737465149841048942';
const url = (id) => `https://shop.tiktok.com/vn/pdp/${id}`;
const fail = (code) => Object.assign(new Error(code), { code });
const page = (id) => ({ productId: id, raw: JSON.stringify(apiProduct(id)), data: parseApiProduct(apiProduct(id)) });
const picture = (color) => sharp({ create: { width: 40, height: 40, channels: 3, background: color } }).png().toBuffer();

function setup(t, over = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'products-'));
  const db = new Database(':memory:');
  require('../src/db/migrate').runMigrationsAndEnsure(db);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const reads = [];
  const reader = {
    ready: () => true,
    read: async (u) => { reads.push(u); return page(u.split('/').pop()); },
    ...over.reader,
  };
  const colors = { a: 'red', b: 'blue', c: 'green', d: 'yellow' };
  const deps = {
    db, log, storageRoot: root, reader, pause: async () => {},
    downloadImages: (images, dir) => downloadImages(images, dir, { fetchOne: over.fetchOne || ((u) => picture(colors[/tos\/(\w)/.exec(u)[1]])) }),
    askImage: over.askImage, askText: over.askText,
  };
  return { db, root, reads, deps, service: createProductService(deps) };
}

test('dán nhiều link: đọc hết, tải ảnh, bỏ trùng và lần dán sau không thêm lại', async (t) => {
  const { service, root, reads } = setup(t);
  assert.deepEqual(service.add(`${url(A)}\n${url(B)}\n${url(A)}\nrác`), { added: 2, duplicated: 0, invalid: ['rác'] });
  await service.idle();
  const p = service.get(1);
  assert.equal(p.status, 'review');
  assert.equal(p.images.length, 4);
  assert.ok(p.images.every((x) => fs.existsSync(path.join(root, x.path))));
  assert.ok(fs.existsSync(path.join(root, 'products/1/goc.json')));
  assert.deepEqual(service.add(url(A)), { added: 0, duplicated: 1, invalid: [] });
  await service.idle();
  assert.equal(reads.length, 2);
});

test('một sản phẩm lỗi thì sản phẩm sau vẫn chạy, và nhập tay được', async (t) => {
  const { service } = setup(t, { reader: { read: async (u) => { if (u.endsWith(A)) throw fail('NOT_FOUND'); return page(B); } } });
  service.add(`${A}\n${B}`);
  await service.idle();
  assert.deepEqual([service.get(1).status, service.get(2).status], ['error', 'review']);
  service.manual(1);
  await service.upload(1, [await picture('red')]);
  service.update(1, { title: 'Khăn', facts: [{ text: 'Mềm', use: true }] });
  assert.equal(service.approve(1).status, 'approved');
});

test('một ảnh hỏng thì vẫn giữ các ảnh còn lại và báo số ảnh hỏng', async (t) => {
  const { service } = setup(t, { fetchOne: async (u) => { if (u.includes('tos/b')) throw new Error('404'); return picture(u.includes('tos/a') ? 'red' : u.includes('tos/c') ? 'green' : 'gray'); } });
  service.add(A);
  await service.idle();
  assert.equal(service.get(1).images.length, 3);
  assert.match(service.get(1).error_msg, /1 trong 4 ảnh/);
});

test('chưa có khóa thì link nằm chờ, có khóa thì chạy', async (t) => {
  let ready = false;
  const { service, reads } = setup(t, { reader: { ready: () => ready } });
  service.add(A);
  await service.idle();
  assert.deepEqual([service.get(1).status, reads.length], ['queued', 0]);
  ready = true;
  await service.run();
  assert.equal(service.get(1).status, 'review');
});

test('khóa sai hoặc hết điểm: dừng cả lô, bấm thử lại thì chạy tiếp hết', async (t) => {
  let blocked = true;
  let calls = 0;
  const { service } = setup(t, { reader: { read: async (u) => { calls++; if (blocked) throw fail('QUOTA_EXCEEDED'); return page(u.split('/').pop()); } } });
  service.add(`${A}\n${B}`);
  await service.idle();
  assert.equal(calls, 1);
  assert.deepEqual([service.get(1).status, service.get(2).status], ['queued', 'queued']);
  assert.ok(service.get(1).error_msg);
  blocked = false;
  service.retry(1);
  await service.idle();
  assert.deepEqual([service.get(1).status, service.get(2).status], ['review', 'review']);
  assert.equal(service.get(1).error_msg, null);
});

test('xoá sản phẩm đang đọc thì không hiện lại và sản phẩm sau vẫn chạy', async (t) => {
  let release;
  const { service } = setup(t, { reader: { read: (u) => (u.endsWith(A) ? new Promise((ok) => { release = () => ok(page(A)); }) : Promise.resolve(page(B))) } });
  service.add(`${A}\n${B}`);
  await new Promise(setImmediate);
  service.remove(1);
  release();
  await service.idle();
  assert.deepEqual(service.list().map((x) => [x.id, x.status]), [[2, 'review']]);
});

test('app đóng giữa chừng: mục đang đọc chạy lại', async (t) => {
  const { service, db, deps } = setup(t, { reader: { read: async () => { throw fail('CLOSED'); } } });
  service.add(A);
  await service.idle();
  db.prepare("UPDATE products SET status = 'reading', ai_status = 'running'").run();
  const again = createProductService({ ...deps, reader: { ready: () => true, read: async () => page(A) } });
  await again.resume();
  assert.equal(again.get(1).status, 'review');
  assert.equal(again.get(1).ai_status, 'error');
  assert.equal(again.list().length, 1);
});

test('API trả sản phẩm khác, hoặc link rút gọn trỏ về sản phẩm đã có: báo lỗi', async (t) => {
  const { service } = setup(t, { reader: { read: async (u) => ({ ...page(B), productId: u.endsWith(A) ? A : B }) } });
  service.add(`${B}\n${A}\nhttps://vt.tiktok.com/ZSx1/`);
  await service.idle();
  assert.match(service.get(2).error_msg, /sản phẩm khác/);
  assert.match(service.get(3).error_msg, /Trùng/);
});

const ai = {
  askImage: async () => JSON.stringify({ images: [{ no: 1, kind: 'nhieu_chu', text: 'Dai gấp 3 lần' }, { no: 2, kind: 'su_dung' }, { no: 3, kind: 'sach' }, { no: 99, kind: 'sach' }] }),
  askText: async () => JSON.stringify({ facts: [
    { text: 'Có 368 tờ', quote: 'tổng cộng 368 tờ', conflict: 'số tờ' },
    { text: 'Có 356 tờ', quote: '356 tờ', conflict: 'số tờ' },
    { text: 'Dai gấp 3', quote: 'dai gấp 3 lần', conflict: '' },
    { text: 'Diệt khuẩn', quote: 'diệt 99% vi khuẩn', conflict: '' },
  ] }),
};

test('AI: chọn ảnh sạch trước, chặn ý bịa, chỗ mâu thuẫn chờ người dùng và chỉ dùng một ý', async (t) => {
  const { service } = setup(t, ai);
  service.add(A);
  await service.idle();
  const { item, done } = service.analyze(1);
  assert.equal(item.ai_status, 'running');
  assert.throws(() => service.update(1, { title: 'x' }), /AI đang xem/);
  await done;
  let p = service.get(1);
  assert.deepEqual(p.images.map((x) => [x.use, x.main]), [[false, false], [true, false], [true, true], [false, false]]);
  assert.deepEqual(p.facts.map((f) => [f.use, f.source]), [[false, 'Tên sản phẩm'], [false, 'Mô tả'], [true, 'Ảnh 1'], [false, '']]);
  p = service.update(1, { facts: p.facts.map((f) => ({ ...f, use: true })) });
  assert.deepEqual(p.facts.map((f) => f.use), [true, false, true, true]);
  const sent = [...p.facts.slice(1), { text: 'Thêm tay', use: true }];
  service.update(1, { facts: sent });
  p = service.update(1, { facts: sent });
  assert.deepEqual(p.facts.map((f) => [f.text, f.source]), [['Có 356 tờ', 'Mô tả'], ['Dai gấp 3', 'Ảnh 1'], ['Diệt khuẩn', ''], ['Thêm tay', 'Bạn nhập']]);
});

test('AI lỗi thì giữ nguyên dữ liệu và báo lý do', async (t) => {
  const { service } = setup(t, { ...ai, askImage: async () => { throw new Error('hết lượt'); } });
  service.add(A);
  await service.idle();
  const before = service.get(1).images;
  await service.analyze(1).done;
  assert.deepEqual([service.get(1).ai_status, service.get(1).ai_error], ['error', 'hết lượt']);
  assert.deepEqual(service.get(1).images, before);
});

test('duyệt tạo dự án 9:16 và đạo cụ ảnh thật; duyệt lại không tạo thêm; xoá dự án thì duyệt lại được', async (t) => {
  const { service, db } = setup(t);
  service.add(A);
  await service.idle();
  const second = service.get(1).images[1].path;
  service.update(1, { images: service.get(1).images.map((x) => ({ ...x, main: x.path === second })) });
  const p = service.approve(1);
  service.approve(1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM dramas').get().n, 1);
  assert.match(db.prepare('SELECT metadata FROM dramas').get().metadata, /9:16/);
  const props = db.prepare('SELECT * FROM props').all();
  assert.equal(props.length, 1);
  assert.equal(props[0].local_path, second);
  assert.equal(JSON.parse(props[0].extra_images).length, 3);
  db.prepare("UPDATE dramas SET deleted_at = 'x' WHERE id = ?").run(p.drama_id);
  assert.equal(service.get(1).status, 'review');
  assert.notEqual(service.approve(1).drama_id, p.drama_id);
});

test('không duyệt được khi thiếu ảnh hoặc thông tin', async (t) => {
  const { service } = setup(t);
  service.add(A);
  await service.idle();
  service.update(1, { images: service.get(1).images.map((x) => ({ ...x, use: false })) });
  assert.throws(() => service.approve(1), /ít nhất một ảnh/);
});

test('chỉ tải ảnh từ kho ảnh TikTok', async (t) => {
  const { root } = setup(t);
  const asked = [];
  const r = await downloadImages([{ urls: ['http://p16.ibyteimg.com/a', 'https://127.0.0.1/a', 'https://ibyteimg.com.evil.vn/a'], source: 'gallery' }], root, { fetchOne: async (u) => asked.push(u) });
  assert.deepEqual([asked.length, r.failed], [0, 1]);
});

test('nhóm mâu thuẫn chỉ có một ý thì coi như không mâu thuẫn', () => {
  assert.deepEqual(cleanFacts([{ text: 'Mềm', quote: 'mềm', conflict: 'x' }], [['Mô tả', 'Khăn mềm mịn']]).map((f) => [f.group, f.use]), [['', true]]);
});

const wide = (color) => sharp({ create: { width: 800, height: 800, channels: 3, background: color } }).png().toBuffer();
const COLORS = { a: 'red', b: 'blue', c: 'green', d: 'yellow' };
const bigImages = { fetchOne: (u) => wide(COLORS[/tos\/(\w)/.exec(u)[1]]) };
/** AI giả: tờ ghép thì tả từng ảnh, ảnh lẻ thì trả khung món hàng */
const viewer = (images, box = [100, 100, 500, 700]) => {
  const seen = [];
  return { seen, askImage: async (prompt) => { seen.push(prompt); return JSON.stringify(prompt.startsWith('Tờ này') ? { images } : { box, look: 'một món' }); } };
};
const LOOKS = [
  { no: 1, kind: 'nhieu_chu', look: 'Bịch giấy gấu', model: 'gấu' }, { no: 2, kind: 'su_dung', look: 'Tay rút giấy', model: 'gấu' },
  { no: 3, kind: 'sach', look: 'Bịch giấy thỏ', model: 'thỏ' }, { no: 4, kind: 'nhieu_chu', look: 'Bảng cỡ', model: '' },
];

test('xem ảnh: ghi mô tả, mẫu hàng của từng ảnh rồi không hỏi lại', async (t) => {
  const v = viewer(LOOKS);
  const { service } = setup(t, { ...bigImages, askImage: v.askImage });
  service.add(A);
  await service.idle();
  const p = await service.inspect(1);
  assert.deepEqual(p.images.map((x) => [x.kind, x.look, x.model]), LOOKS.map((x) => [x.kind, x.look, x.model]));
  // Chưa ai chọn ảnh thì ưu tiên ảnh sạch
  assert.deepEqual(p.images.map((x) => [x.use, x.main]), [[false, false], [true, false], [true, true], [false, false]]);
  const calls = v.seen.length;
  await service.inspect(1);
  assert.equal(v.seen.length, calls);
});

test('xem ảnh: giữ lựa chọn của người bán, ảnh nhiều chữ đang dùng thì cắt riêng món hàng', async (t) => {
  const v = viewer(LOOKS);
  const { service, root } = setup(t, { ...bigImages, askImage: v.askImage });
  service.add(A);
  await service.idle();
  service.update(1, { images: service.get(1).images.map((x, i) => ({ ...x, use: i < 2, main: i === 0 })) });
  const { images } = await service.inspect(1);
  assert.deepEqual(images.map((x) => x.use), [true, true, false, false]);
  assert.deepEqual(images.map((x) => !!x.cut), [true, false, false, false]);
  assert.equal(images[0].cut_look, 'một món');
  const { width, height } = await sharp(path.join(root, images[0].cut)).metadata();
  assert.ok(height > width && height >= 1000);
});

test('xem ảnh: không thấy món nào trọn thì dùng ảnh gốc và không hỏi lại', async (t) => {
  const v = viewer(LOOKS.map((x) => ({ ...x, kind: 'nhieu_chu' })), []);
  const { service } = setup(t, { ...bigImages, askImage: v.askImage });
  service.add(A);
  await service.idle();
  assert.deepEqual((await service.inspect(1)).images.map((x) => x.cut), ['', '', '', '']);
  const calls = v.seen.length;
  await service.inspect(1);
  assert.equal(v.seen.length, calls);
});

test('xem ảnh: thêm ảnh mới thì chỉ xem ảnh mới và nhắc lại tên mẫu đã đặt', async (t) => {
  const v = viewer(LOOKS);
  const { service } = setup(t, { ...bigImages, askImage: v.askImage });
  service.add(A);
  await service.idle();
  await service.inspect(1);
  await service.upload(1, [await wide('pink')]);
  v.seen.length = 0;
  const { images } = await service.inspect(1);
  assert.match(v.seen[0], /ảnh số 1 đến 1 [\s\S]*gấu, thỏ/);
  assert.equal(images[4].look, 'Bịch giấy gấu');
  assert.equal(images[2].look, 'Bịch giấy thỏ');
});
