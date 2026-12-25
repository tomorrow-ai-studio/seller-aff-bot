const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const express = require('express');
const sharp = require('sharp');
const { createFixture, makeClip, log } = require('./helpers/videoEditFixture');
const { createProductCheckService } = require('../src/services/productCheckService');
const { createProductService } = require('../src/services/productService');
const { createProductScriptService } = require('../src/services/productScriptService');

const VOICES = ['Nồi canh đổ ra bàn rồi', 'Khăn giấy mềm dày năm lớp', 'Lau một phát khô liền', 'Gói to để bàn ăn', 'Bấm giỏ hàng ngay nha'];
const shotsOf = (voices) => voices.map((voice, i) => ({ number: i + 1, type: 'can_canh', duration: 1, visual: `Hình ${voice}`, voice, text: '' }));

/** Năm cảnh nên mỗi lần kiểm tra gọi AI giả hai lượt: cảnh 1-3 và cảnh 4-5 */
async function setup(t) {
  const fx = createFixture();
  t.after(fx.cleanup);
  makeClip(path.join(fx.root, 'v/1.mp4'), { sec: 4, size: '90x160' }); // ngắn hơn kịch bản 5 giây
  fs.copyFileSync(path.join(fx.root, 'v/1.mp4'), path.join(fx.root, 'v/2.mp4'));
  for (const [name, background] of [['nguoi.jpg', '#fff'], ['a.jpg', 'red'], ['b.jpg', 'blue']]) {
    await sharp({ create: { width: 40, height: 40, channels: 3, background } }).jpeg().toFile(path.join(fx.root, name));
  }
  const items = [1, 2].map((id) => ({
    script: { id, title: 'Kịch bản ' + id, product_id: 7 }, shots: shotsOf(VOICES),
    refs: ['nguoi.jpg', 'a.jpg', 'b.jpg'], presenter: 'nguoi.jpg', video: { status: 'done', path: 'v/1.mp4' },
  }));
  const ai = { calls: [], answer: () => '{"issues":[]}' };
  const make = () => createProductCheckService({
    db: fx.db, log, storageRoot: fx.root,
    products: { get: (id) => ({ id, title: 'Khăn giấy', url: 'https://shop.tiktok.com/view/product/1' }) },
    media: { forScript: (id) => items.find((x) => x.script.id === Number(id)) },
    askImage: async (prompt, system, buffer) => { ai.calls.push({ prompt, system, buffer }); return ai.answer(prompt); },
  });
  const service = make();
  const of = (id = 1) => service.attach({ scripts: items }).scripts.find((x) => x.script.id === id).check;
  const check = async () => { service.start(1); await service.idle(); return of(); };
  const addScript = (id, voices, visuals = voices) => fx.db.prepare("INSERT INTO product_scripts (id, product_id, status, data, created_at, updated_at) VALUES (?, 7, 'approved', ?, '', '')")
    .run(id, JSON.stringify({ title: 'Bài ' + id, shots: voices.map((voice, i) => ({ voice, visual: visuals[i] })) }));
  return { ...fx, items, ai, service, make, of, check, addScript };
}

test('đạt: danh sách lỗi rỗng, chỉ gửi ảnh sản phẩm chứ không gửi ảnh người dẫn', async (t) => {
  const { service, items, ai, of, check } = await setup(t);
  assert.deepEqual(of(), { status: '', error_msg: '', issues: null, stale: false, labeled: false, similar: null });
  const done = await check();
  assert.equal(done.status, 'done', done.error_msg);
  assert.deepEqual([done.issues, done.stale], [[], false]);
  assert.equal(service.attach({ scripts: items, busy: 0 }).check.busy, 0);
  assert.equal(ai.calls.length, 2);
  ai.calls.sort((x) => (x.prompt.includes('cảnh 1.') ? -1 : 1)); // hai nhóm chạy song song
  assert.match(ai.calls[0].prompt, /Ô 1 đến 2 là ảnh thật[\s\S]*Ô 3: cảnh 1\.[\s\S]*Ô 5: cảnh 3\./);
  assert.match(ai.calls[1].prompt, /Ô 3: cảnh 4\.[\s\S]*Ô 4: cảnh 5\./);
  assert.equal((await sharp(ai.calls[0].buffer).metadata()).format, 'jpeg');
});

test('có lỗi: gắn đúng số cảnh, ô không phải cảnh thì để trống số', async (t) => {
  const { ai, check } = await setup(t);
  ai.answer = (p) => JSON.stringify({ issues: p.includes('cảnh 4.') ? [{ cell: 4, text: 'Sai màu' }, { cell: 1, text: 'Lạ' }] : [{ cell: '5', text: ' Thừa một gói ' }] });
  assert.deepEqual((await check()).issues, [{ shot: 3, text: 'Thừa một gói' }, { shot: 5, text: 'Sai màu' }, { shot: null, text: 'Lạ' }]);
});

test('AI trả sai mẫu hoặc lỗi thì báo lỗi, không coi là đạt', async (t) => {
  const { ai, check } = await setup(t);
  for (const answer of ['Video ổn', '', '{}', '{"issues":"không có"}', '[]', '{"issues":["Sai màu"]}', '{"issues":[{"cell":4}]}', '{"issues":[{"cell":4,"text":""}]}', '{"issues":[', '{"issues":[{"cell":4,"te']) {
    ai.answer = () => answer;
    const r = await check();
    assert.deepEqual([r.status, r.issues], ['error', null], answer);
    assert.ok(r.error_msg, answer);
  }
  ai.answer = () => { throw new Error('hết lượt'); };
  assert.equal((await check()).error_msg, 'hết lượt');
  ai.answer = () => '```json\n{"issues": [ ]}\n```';
  const ok = await check();
  assert.deepEqual([ok.status, ok.error_msg, ok.issues], ['done', '', []]);
});

test('thiếu ảnh hoặc tệp thì báo lỗi rõ, không gọi AI', async (t) => {
  const { root, items, ai, check } = await setup(t);
  items[0].refs = ['nguoi.jpg'];
  assert.match((await check()).error_msg, /chưa có ảnh/);
  items[0].refs = ['nguoi.jpg', 'a.jpg'];
  fs.rmSync(path.join(root, 'a.jpg'));
  assert.match((await check()).error_msg, /Không còn tệp ảnh/);
  assert.equal(ai.calls.length, 0);
});

test('đổi video thì kết quả thành cũ và nhãn mất; bỏ nhãn được', async (t) => {
  const { service, items, of, check } = await setup(t);
  await check();
  service.setLabel(1, true);
  assert.deepEqual([of().labeled, of().status, of(2).labeled], [true, 'done', false]);
  items[0].video.path = 'v/2.mp4';
  assert.deepEqual([of().stale, of().issues, of().labeled], [true, null, false]);
  const again = await check();
  assert.deepEqual([again.stale, again.issues], [false, []]);
  service.setLabel(1, true);
  service.setLabel(1, false);
  assert.equal(of().labeled, false);
});

test('video đổi giữa lúc kiểm tra thì kết quả không gắn cho video mới', async (t) => {
  const { items, ai, check } = await setup(t);
  ai.answer = () => { items[0].video = { status: 'done', path: 'v/2.mp4' }; return '{"issues":[]}'; };
  const r = await check();
  assert.deepEqual([r.issues, r.stale], [null, true]);
});

test('bấm hai lần hoặc chưa có video thì báo CONFLICT', async (t) => {
  const { service, items, ai } = await setup(t);
  const conflict = { code: 'CONFLICT' };
  service.start(1);
  assert.throws(() => service.start(1), conflict);
  service.start(2); // kịch bản khác thì xếp hàng
  assert.equal(service.attach({ scripts: items }).check.busy, 2);
  assert.throws(() => service.start(2), conflict);
  await service.idle();
  assert.equal(ai.calls.length, 4);
  items[0].video.status = 'running';
  items[1].video = null;
  for (const id of [1, 2]) for (const fn of [service.start, service.evidence, (x) => service.setLabel(x, true)]) assert.throws(() => fn(id), conflict);
});

test('mở lại app thì làm lại việc đang dở và việc đang chờ', async (t) => {
  const { db, service, make, ai, of } = await setup(t);
  service.setLabel(1, true);
  service.setLabel(2, true);
  db.prepare("UPDATE product_checks SET status = CASE script_id WHEN 1 THEN 'running' ELSE 'queued' END").run();
  const again = make();
  again.resume();
  await again.idle();
  assert.deepEqual([of(1).status, of(2).status, ai.calls.length], ['done', 'done', 4]);
});

test('cảnh báo na ná: gần giống lời hoặc hình thì báo, khác thì không', async (t) => {
  const { db, of, addScript } = await setup(t);
  addScript(1, VOICES);
  assert.equal(of(1).similar, null); // không tự so với mình
  addScript(3, ['Áo thun cổ tròn', 'Vải cotton thoáng mát', 'Mặc đi chơi hợp', 'Có đủ năm màu', 'Chọn cỡ rồi đặt']);
  assert.equal(of(1).similar, null);
  addScript(2, [...VOICES.slice(0, 4), 'Chọn mẫu mua luôn đi']);
  const { score, ...same } = of(1).similar;
  assert.ok(score >= 0.5 && score < 1);
  assert.deepEqual(same, { id: 2, product_id: 7, title: 'Bài 2', percent: Math.round(score * 100) });
  assert.equal(of(2).similar.id, 1);
  db.prepare("UPDATE product_scripts SET status = 'draft' WHERE id = 2").run(); // chỉ so bài đã duyệt
  assert.equal(of(1).similar, null);
  addScript(4, ['Một hai ba bốn', 'Năm sáu bảy tám', 'Chín mười', 'Trời xanh mây trắng', 'Gió thổi rì rào'], VOICES);
  assert.equal(of(1).similar.id, 4);
});

/** Lịch sử tạo video và một ảnh tham chiếu do AI tạo */
function history(db, video = 'v/1.mp4', refs = ['nguoi.jpg', 'a.jpg']) {
  db.prepare("INSERT INTO video_generations (drama_id, provider, model, prompt, reference_image_urls, provider_task_id, local_path, status, created_at, updated_at) VALUES (1, 'frontie', 'mo-hinh-x', 'Cầm @ảnh1 lên', ?, 'job9', ?, 'completed', '2026-01-01', '')")
    .run(JSON.stringify(refs.map((x) => '/static/' + x)), video);
  db.prepare("INSERT INTO image_generations (provider, model, prompt, status, local_path, created_at, updated_at) VALUES ('frontie', 'anh-y', 'Chân dung', 'completed', 'nguoi.jpg', '2026-01-01', '')").run();
}
const open = (buffer) => {
  const zip = new AdmZip(buffer);
  return { names: zip.getEntries().map((x) => x.entryName).sort(), read: (name) => zip.readFile(name), info: JSON.parse(zip.readAsText('thong-tin.json')) };
};
const addExport = (db, video) => db.prepare("INSERT OR REPLACE INTO product_exports (script_id, status, path, path_key, created_at, updated_at) VALUES (1, 'done', 'xuat.mp4', ?, '', '')").run(JSON.stringify([video, []]));

test('bằng chứng: đủ video, ảnh tham chiếu, lời nhắc, mốc thời gian và không lộ khóa', async (t) => {
  const { db, root, service, check } = await setup(t);
  assert.throws(() => service.evidence(1), { code: 'NOT_FOUND' });
  const KEY = 'sk-bi-mat-gia';
  db.prepare("INSERT INTO ai_service_configs (service_type, provider, name, base_url, api_key, created_at, updated_at) VALUES ('video', 'frontie', 'x', 'https://x', ?, '', '')").run(KEY);
  history(db);
  fs.writeFileSync(path.join(root, 'xuat.mp4'), 'phim');
  addExport(db, 'v/1.mp4');
  await check();
  service.setLabel(1, true);
  const { name, buffer } = service.evidence(1);
  assert.equal(name, 'Bằng chứng Kịch bản 1');
  const { names, read, info } = open(buffer);
  assert.deepEqual(names, ['anh-tham-chieu/anh1.jpg', 'anh-tham-chieu/anh2.jpg', 'loi-nhac.txt', 'thong-tin.json', 'video-da-xuat.mp4', 'video-goc-do-ai-tao.mp4']);
  assert.equal(read('loi-nhac.txt').toString('utf8'), 'Cầm @ảnh1 lên');
  const video = fs.readFileSync(path.join(root, 'v/1.mp4'));
  assert.ok(read('video-goc-do-ai-tao.mp4').equals(video));
  assert.ok(read('anh-tham-chieu/anh2.jpg').equals(fs.readFileSync(path.join(root, 'a.jpg'))));
  assert.equal(info.tep[0].sha256, crypto.createHash('sha256').update(video).digest('hex'));
  assert.deepEqual([info.san_pham.ten, info.video.mo_hinh, info.video.ma_viec, info.kiem_tra.van_de, info.tep_khong_con], ['Khăn giấy', 'mo-hinh-x', 'job9', [], []]);
  assert.ok(info.da_bat_nhan_ai_luc);
  assert.equal(info.tep.find((x) => x.tep === 'anh-tham-chieu/anh1.jpg').tao_bang_ai.loi_nhac, 'Chân dung');
  assert.equal(info.tep.find((x) => x.tep === 'anh-tham-chieu/anh2.jpg').tao_bang_ai, undefined);
  for (const file of names) assert.ok(!read(file).includes(KEY), file);
});

test('bằng chứng: tệp mất thì ghi lại, kết quả, nhãn và bản xuất của video cũ không bị gộp vào', async (t) => {
  const { db, root, items, service, check } = await setup(t);
  await check();
  service.setLabel(1, true);
  items[0].video.path = 'v/2.mp4';
  history(db, 'v/2.mp4');
  fs.rmSync(path.join(root, 'a.jpg'));
  fs.writeFileSync(path.join(root, 'xuat.mp4'), 'phim');
  addExport(db, 'v/1.mp4');
  let { names, info } = open(service.evidence(1).buffer);
  assert.deepEqual(names, ['anh-tham-chieu/anh1.jpg', 'loi-nhac.txt', 'thong-tin.json', 'video-goc-do-ai-tao.mp4']);
  assert.deepEqual([info.tep_khong_con, info.kiem_tra, info.da_bat_nhan_ai_luc], [['anh-tham-chieu/anh2.jpg'], null, null]);
  addExport(db, 'v/2.mp4');
  fs.rmSync(path.join(root, 'xuat.mp4'));
  fs.rmSync(path.join(root, 'v/2.mp4'));
  ({ info } = open(service.evidence(1).buffer));
  assert.deepEqual(info.tep_khong_con, ['video-goc-do-ai-tao.mp4', 'video-da-xuat.mp4', 'anh-tham-chieu/anh2.jpg']);
});

test('tuyến HTTP: nhãn, tải bằng chứng và mã lỗi, với dịch vụ sản phẩm thật', async (t) => {
  const { db, root } = await setup(t);
  const products = createProductService({ db, log, storageRoot: root, reader: { ready: () => false } });
  db.prepare("INSERT INTO products (id, url, status, title, data, images, facts, created_at, updated_at) VALUES (1, 'u', 'review', 'Khăn giấy', '{}', ?, ?, '', '')")
    .run(JSON.stringify([{ path: 'a.jpg', use: true, main: true, kind: 'sach' }]), JSON.stringify([{ id: 1, text: 'Giấy mềm', quote: '', source: '', group: '', use: true }]));
  products.approve(1);
  const draft = JSON.stringify({ title: 'Giấy: mềm', setting: { location: 'Bếp', description: 'Sáng' }, shots: VOICES.map((voice, i) => ({ type: i % 4 ? 'can_canh' : 'nguoi_dan', duration: 2.5, voice, text: '', visual: 'Gói giấy', image: 1, facts: [1] })) });
  const scripts = createProductScriptService({ db, log, products, askText: async (p) => (p.startsWith('Viết') ? draft : '{"issues":[]}') });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  const { id } = db.prepare('SELECT id FROM product_scripts').get();
  scripts.approve(id);

  const router = express.Router();
  require('../src/routes/products')(router, { db, log, storageRoot: root });
  const app = express().use(express.json()).use('/api/v1', router);
  const server = await new Promise((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const call = (tail, init = {}) => fetch(`http://127.0.0.1:${server.address().port}/api/v1/products/${tail}`, { headers: { 'Content-Type': 'application/json' }, ...init });
  // Chưa có video nên bị chặn trước khi tới AI
  assert.equal((await call(`scripts/${id}/check`, { method: 'POST' })).status, 409);
  assert.equal((await call(`scripts/${id}/evidence`)).status, 409);
  assert.equal((await call('scripts/999/evidence')).status, 404);

  history(db, 'v/1.mp4', ['a.jpg']);
  db.prepare("INSERT INTO product_media (kind, ref_id, script_id, status, source_key, path, created_at, updated_at) VALUES ('video', ?, ?, 'done', '', 'v/1.mp4', '', '')").run(id, id);
  const label = async (on) => {
    assert.equal((await call(`scripts/${id}/label`, { method: 'PUT', body: JSON.stringify({ on }) })).status, 200);
    return (await (await call('media')).json()).data.scripts[0].check.labeled;
  };
  assert.equal(await label(true), true);
  assert.equal(await label(false), false);
  const res = await call(`scripts/${id}/evidence`);
  assert.deepEqual([res.status, res.headers.get('content-type')], [200, 'application/zip']);
  assert.equal(decodeURIComponent(res.headers.get('content-disposition').split("''")[1]), 'Bằng chứng Giấy  mềm.zip');
  const { names } = open(Buffer.from(await res.arrayBuffer()));
  assert.ok(names.includes('video-goc-do-ai-tao.mp4') && names.includes('anh-tham-chieu/anh1.jpg'));
});

test('kiểm tra: khác số món vì hình chỉ bày một phần của bộ thì không phải lỗi', async (t) => {
  const { ai, check } = await setup(t);
  await check();
  assert.match(ai.calls[0].prompt, /Số món chỉ là lỗi khi/);
  assert.doesNotMatch(ai.calls[0].prompt, /Số lượng sản phẩm sai so với kịch bản/);
});
