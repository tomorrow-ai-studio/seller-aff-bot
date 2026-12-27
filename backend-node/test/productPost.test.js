const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const express = require('express');
const { createProductPostService, buildCaption, captionProblems, parsePostUrl, DISCLOSURE } = require('../src/services/productPostService');
const { createProductService } = require('../src/services/productService');

const log = { info() {}, warn() {}, error() {} };
const URL1 = 'https://www.tiktok.com/@nha.dep/video/111';
const GOOD = JSON.stringify({ caption: 'Khăn giấy 5 lớp mềm dày cho bàn ăn', hashtags: ['#khăn giấy', 'nhabep', 'nhabep'] });

function setup(t) {
  const db = new Database(':memory:');
  require('../src/db/migrate').runMigrationsAndEnsure(db);
  t.after(() => db.close());
  const product = { id: 7, title: 'Khăn giấy', showcase: true, facts: [{ id: 1, text: 'Giấy 5 lớp', use: true }, { id: 2, text: 'Giảm giá 30%', use: false }] };
  const item = {
    script: { id: 1, title: 'Bài 1', product_id: 7 }, video: { status: 'done', path: 'v/1.mp4' },
    export: { status: 'done', path: 'x.mp4', stale: false }, check: { status: 'done', issues: [], similar: null },
  };
  const ai = { calls: [], answers: [GOOD], source: true };
  const make = () => createProductPostService({
    db, log, products: { get: () => product }, scripts: { get: (id) => ({ id: Number(id), product_id: 7, shots: [{ voice: 'Lau một phát' }, { voice: '' }] }) },
    media: { forScript: (id) => ({ ...item, script: { ...item.script, id: Number(id) } }) },
    hasSource: () => ai.source,
    askText: async (prompt) => { ai.calls.push(prompt); const a = ai.answers[Math.min(ai.calls.length, ai.answers.length) - 1]; if (a instanceof Error) throw a; return a; },
  });
  const service = make();
  const of = () => service.attach({ scripts: [item] }).scripts[0].post;
  const write = async () => { ai.calls.length = 0; service.writeCaption(1); await service.idle(); return of(); };
  return { db, product, item, ai, service, make, of, write };
}

test('AI viết mô tả có dòng khai báo quảng cáo và hashtag sạch', async (t) => {
  const { service, ai, of, write } = setup(t);
  service.writeCaption(1);
  assert.equal(of().status, 'running');
  assert.equal(service.attach({ scripts: [] }).post.busy, 1);
  assert.throws(() => service.writeCaption(1), { code: 'CONFLICT' });
  assert.throws(() => service.saveCaption(1, 'x'), { code: 'CONFLICT' });
  await service.idle();
  const done = await write();
  assert.equal(done.caption, `Khăn giấy 5 lớp mềm dày cho bàn ăn\n\n${DISCLOSURE}\n\n#khăngiấy #nhabep`);
  assert.deepEqual([done.status, done.problems, ai.calls.length], ['', [], 1]);
  assert.match(ai.calls[0], /Giấy 5 lớp[\s\S]*Lau một phát/);
  assert.doesNotMatch(ai.calls[0], /Giảm giá 30%/); // thông tin đã bỏ thì không gửi
});

test('AI bịa số thì viết lại một lần, vẫn sai thì đưa ra kèm lời báo', async (t) => {
  const { ai, write } = setup(t);
  const bad = JSON.stringify({ caption: 'Giảm giá 70% hôm nay', hashtags: [] });
  ai.answers = [bad, GOOD];
  assert.deepEqual((await write()).problems, []);
  assert.match(ai.calls[1], /Bản trước bị lỗi[\s\S]*70/);
  ai.answers = [bad];
  const r = await write();
  assert.equal(ai.calls.length, 2);
  assert.match(r.problems.join(), /Số 70[\s\S]*giảm giá/);
});

test('AI lỗi hoặc sai mẫu thì giữ mô tả cũ', async (t) => {
  const { service, ai, write } = setup(t);
  service.saveCaption(1, 'Bản tôi viết, quảng cáo');
  for (const [answer, error] of [['không phải json', /không đúng mẫu/], ['{"caption":{}}', /không đúng mẫu/], [new Error('hết lượt'), /hết lượt/]]) {
    ai.answers = [answer];
    const r = await write();
    assert.deepEqual([r.status, r.caption], ['error', 'Bản tôi viết, quảng cáo']);
    assert.match(r.error_msg, error);
  }
  ai.answers = ['xin lỗi', GOOD]; // sai mẫu một lần thì hỏi lại
  assert.match((await write()).caption, /^Khăn giấy 5 lớp/);
  ai.source = false;
  assert.throws(() => service.writeCaption(1), { code: 'CONFLICT' });
});

test('app đóng khi AI đang viết thì báo để bấm lại', (t) => {
  const { db, service, make, of } = setup(t);
  service.saveCaption(1, 'a');
  db.prepare("UPDATE product_captions SET status = 'running'").run();
  make().resume();
  assert.deepEqual([of().status, of().caption], ['error', 'a']);
});

test('tự sửa mô tả: báo số lạ, tự xưng bác sĩ và thiếu khai báo quảng cáo', (t) => {
  const { product, service, of } = setup(t);
  assert.deepEqual(captionProblems('', product), []);
  assert.match(captionProblems('Khăn 5 lớp', product).join(), /quảng cáo/);
  assert.match(captionProblems('Mình là bác sĩ. Quảng cáo', product).join(), /y tế/);
  assert.throws(() => service.saveCaption(1, 'a'.repeat(2201)), /2200/);
  service.saveCaption(1, ' a\r\nb ');
  assert.equal(of().caption, 'a\nb');
  assert.equal(buildCaption({ caption: 'Mềm #sale', hashtags: null }), `Mềm\n\n${DISCLOSURE}`);
});

test('chặn đăng theo từng điều kiện', (t) => {
  const { product, item, of, service } = setup(t);
  const steps = () => of().blocks.map((x) => x.step);
  assert.deepEqual(steps(), []);
  product.showcase = false;
  assert.deepEqual(steps(), ['thong-tin']);
  product.showcase = true;
  for (const check of [{ issues: null }, { status: 'running', issues: [] }, undefined]) { item.check = check; assert.deepEqual(steps(), ['video']); }
  item.check = { status: 'done', issues: [{ text: 'Sai màu' }], similar: { percent: 60, title: 'Bài 2' } };
  assert.deepEqual(steps(), []); // AI soát có thể nhầm nên chỉ nhắc
  assert.match(of().warnings.join(), /1 chỗ[\s\S]*60%/);
  for (const e of [null, { status: 'running', path: 'x' }, { status: 'done', path: 'x', stale: true }, { status: 'error', path: 'x' }]) { item.export = e; assert.deepEqual(steps(), ['xuat']); }
  item.video.status = 'running';
  assert.deepEqual(steps(), ['video']);
  item.video = null;
  assert.equal(of(), null);
  assert.throws(() => service.addPost(1, { url: URL1 }), { code: 'CONFLICT' });
});

test('link TikTok: nhận link đầy đủ và rút gọn, từ chối thứ khác', () => {
  assert.deepEqual(parsePostUrl(' https://m.tiktok.com/@nha.dep/video/111/?is_from=1#a '), { url: URL1, account: 'nha.dep' });
  assert.deepEqual(parsePostUrl('https://vt.tiktok.com/ZSabc/'), { url: 'https://vt.tiktok.com/ZSabc', account: '' });
  assert.equal(parsePostUrl('https://www.tiktok.com/t/ZSabc/').url, 'https://www.tiktok.com/t/ZSabc');
  for (const x of ['', 'abc', 'javascript:alert(1)', 'https://tiktok.com.evil.vn/@a/video/1', 'https://eviltiktok.com/@a/video/1', 'https://www.tiktok.com/@a', 'https://vt.tiktok.com/', 'https://shop.tiktok.com/view/product/1']) {
    assert.throws(() => parsePostUrl(x), /TikTok/, x);
  }
});

test('ghi video đã đăng: nhớ tài khoản, không ghi trùng, video mới thì lần cũ không còn tính', (t) => {
  const { item, service, of } = setup(t);
  assert.throws(() => service.addPost(1, { url: 'https://vt.tiktok.com/ZS1/' }), /tài khoản/);
  assert.throws(() => service.addPost(1, { url: URL1, posted_at: 'x' }), /không hợp lệ/);
  assert.throws(() => service.addPost(1, { url: URL1, posted_at: new Date(Date.now() + 864e5).toISOString() }), /tương lai/);
  service.addPost(1, { url: URL1 + '?a=1', account: 'khac' });
  assert.throws(() => service.addPost(2, { url: URL1 }), { code: 'CONFLICT' });
  assert.deepEqual([of().posts.length, of().posts[0].account, of().posts[0].current, service.count(1)], [1, 'nha.dep', true, 1]);
  assert.match(of().warnings.join(), /đã đăng rồi/);
  assert.equal(service.attach({ scripts: [] }).post.account, 'nha.dep');
  item.video.path = 'v/2.mp4';
  assert.equal(of().posts[0].current, false);
  assert.throws(() => service.removePost(2, of().posts[0].id), { code: 'NOT_FOUND' });
  service.removePost(1, of().posts[0].id);
  assert.equal(service.count(1), 0);
});

test('nhắc từ video thứ tư trong 7 ngày, đếm riêng từng tài khoản và bỏ bài cũ', (t) => {
  const { service, of } = setup(t);
  const add = (n, account, days) => service.addPost(9, { url: `https://www.tiktok.com/@${account}/video/${n}`, posted_at: new Date(Date.now() - days * 864e5).toISOString() });
  add(1, 'khac', 1);
  add(2, 'toi', 8);
  for (const n of [3, 4, 5]) add(n, 'toi', 6);
  assert.deepEqual(of().warnings, []);
  add(6, 'toi', 0);
  assert.equal(service.attach({ scripts: [] }).post.recent, 4);
  assert.match(of().warnings.join(), /@toi đã đăng 4 video/);
});

test('sản phẩm: lưu gian hàng và hoa hồng, chặn số sai', (t) => {
  const { db } = setup(t);
  const products = createProductService({ db, log, storageRoot: os.tmpdir(), reader: { ready: () => false } });
  db.prepare("INSERT INTO products (id, url, status, data, images, facts, created_at, updated_at) VALUES (1, 'u', 'review', '{}', '[]', '[]', '', '')").run();
  assert.deepEqual([products.get(1).showcase, products.get(1).commission], [false, null]);
  products.update(1, { showcase: true, commission: 12.5 });
  assert.deepEqual([products.get(1).showcase, products.get(1).commission], [true, 12.5]);
  products.update(1, { commission: null });
  assert.deepEqual([products.get(1).showcase, products.get(1).commission, products.list()[0].showcase], [true, null, true]);
  for (const commission of [-1, 101, 'abc']) assert.throws(() => products.update(1, { commission }), /0 đến 100/);
});

test('tuyến HTTP: mã lỗi đúng', async (t) => {
  const { db } = setup(t);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dang-'));
  const router = express.Router();
  require('../src/routes/products')(router, { db, log, storageRoot: root });
  const app = express().use(express.json()).use('/api/v1', router);
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(() => { fs.rmSync(root, { recursive: true, force: true }); r(); }); }));
  const call = (tail, method = 'GET', body) => fetch(`http://127.0.0.1:${server.address().port}/api/v1/products/${tail}`, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  assert.deepEqual((await (await call('media')).json()).data.post, { busy: 0, account: '', recent: 0 });
  for (const [tail, method] of [['scripts/99/caption', 'POST'], ['scripts/99/caption', 'PUT'], ['scripts/99/posts', 'POST'], ['scripts/99/posts/1', 'DELETE']]) {
    assert.equal((await call(tail, method, {})).status, 404, `${method} ${tail}`);
  }
});
