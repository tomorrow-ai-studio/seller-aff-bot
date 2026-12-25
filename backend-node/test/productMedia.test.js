const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { createProductService } = require('../src/services/productService');
const { createProductScriptService } = require('../src/services/productScriptService');
const { createProductMediaService, classify } = require('../src/services/productMediaService');
const { productRefs, videoRequest } = require('../src/services/productMediaPrompt');

const log = { info() {}, warn() {}, error() {} };
const SHOTS = ['nguoi_dan', 'can_canh', 'can_canh', 'su_dung', 'nguoi_dan'];
const DRAFT = JSON.stringify({
  title: 'Nhà đông người', setting: { location: 'Phòng bếp', description: 'Bếp sáng' },
  shots: SHOTS.map((type, i) => ({ type, duration: 2.5, voice: 'Giấy mềm lắm nha', text: '', visual: `Hình cảnh ${i + 1}`, image: i && 2 - (i % 2), facts: [1] })),
});
const NETWORK = 'Frontie mất kết nối (reset). Hãy xem lịch sử';

/** Dịch vụ giả: outcomes lấy lần lượt, hết thì thành công */
async function setup(t, { count = 1 } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'media-'));
  const db = new Database(':memory:');
  require('../src/db/migrate').runMigrationsAndEnsure(db);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const products = createProductService({ db, log, storageRoot: root, reader: { ready: () => false } });
  const images = [{ path: 'products/1/a.jpg', use: true, main: true, kind: 'sach' }, { path: 'products/1/b.jpg', use: true, main: false, kind: '' }];
  for (let i = 1; i <= count; i++) {
    db.prepare("INSERT INTO products (url, status, title, data, images, facts, created_at, updated_at) VALUES (?, 'review', 'Khăn giấy', '{}', ?, ?, '', '')")
      .run('u' + i, JSON.stringify(images), JSON.stringify([{ id: 1, text: 'Giấy mềm', quote: '', source: '', group: '', use: true }]));
    products.approve(i);
  }
  const scripts = createProductScriptService({ db, log, products, askText: async (p) => (p.startsWith('Viết') ? DRAFT : '{"issues":[]}') });
  scripts.add({ product_ids: Array.from({ length: count }, (_, i) => i + 1) });
  await scripts.idle();
  const ids = db.prepare('SELECT id FROM product_scripts ORDER BY id').all().map((x) => x.id);
  ids.forEach((id) => scripts.approve(id));

  const fake = { calls: [], videoCalls: [], resumes: [], outcomes: [], videoOutcomes: [], saves: [], live: 0, peak: 0, hold: null, info: { provider: 'frontie', model: 'x' } };
  const settleVideo = (id) => {
    const o = fake.videoOutcomes.shift() || {};
    db.prepare('UPDATE video_generations SET status = ?, local_path = ?, provider_task_id = ?, error_msg = ? WHERE id = ?')
      .run(o.error ? 'failed' : 'completed', o.error || o.noFile ? null : `v/${id}.mp4`, o.task === undefined ? 'job' + id : o.task, o.error || null, id);
  };
  const make = () => createProductMediaService({
    db, log, products, scripts, onVideo: (id) => fake.onVideo?.(id), wait: () => new Promise((r) => setImmediate(r)),
    images: {
      info: () => fake.info,
      create: async (o) => {
        fake.calls.push(o);
        fake.peak = Math.max(fake.peak, ++fake.live);
        await (fake.hold || new Promise((r) => setImmediate(r)));
        fake.live--;
        return fake.outcomes.shift() || { image_url: 'https://x/' + o.image_gen_id };
      },
      store: async (buffer) => { if (!buffer.length) throw new Error('hỏng'); return 'products/nguoi-dan/' + buffer; },
      read: async (path) => { if (path.includes('mat')) throw new Error('ENOENT'); return Buffer.from(path.split('/').pop()); },
      save: async (url) => (fake.saves.length ? fake.saves.shift() : 'i/' + url.split('/').pop() + '.png'),
    },
    videos: {
      info: () => fake.info,
      create: (b) => {
        fake.videoCalls.push(b);
        const id = Number(db.prepare("INSERT INTO video_generations (drama_id, storyboard_id, provider, prompt, status, created_at, updated_at) VALUES (?, ?, 'frontie', ?, 'processing', '', '')").run(b.drama_id, b.storyboard_id ?? null, b.prompt).lastInsertRowid);
        setImmediate(() => settleVideo(id));
        return { id };
      },
      get: (id) => db.prepare('SELECT * FROM video_generations WHERE id = ?').get(id),
      resume: (id) => { fake.resumes.push(id); db.prepare("UPDATE video_generations SET status = 'processing' WHERE id = ?").run(id); setImmediate(() => settleVideo(id)); return { ok: true }; },
    },
  });
  const media = make();
  const run = async (step, script_ids = ids) => {
    const p = media.start({ script_ids, step, expect: media.plan({ script_ids, step }).total });
    await media.idle();
    return p;
  };
  const rows = (kind) => db.prepare('SELECT * FROM product_media WHERE kind = ? ORDER BY id').all(kind);
  return { db, products, scripts, media, make, fake, ids, run, rows };
}

test('phân loại lỗi: chỉ tự thử lại khi chắc chắn chưa tạo việc', () => {
  assert.equal(classify(NETWORK), 'ask');
  assert.equal(classify('Frontie: HTTP 502'), 'ask');
  assert.equal(classify('Frontie: Insufficient balance'), 'stop');
  assert.equal(classify('Frontie: HTTP 429'), 'safe');
  assert.equal(classify('Frontie: không tải được ảnh tham chiếu 1 lên (HTTP 502)'), 'safe');
  assert.equal(classify('Frontie: nội dung bị từ chối'), 'new');
});

test('chọn ảnh sản phẩm: chỉ ảnh có cảnh dùng, theo thứ tự cảnh, ảnh nhiều chữ thì gửi bản đã cắt', () => {
  const img = (path, over) => ({ path, use: true, main: false, kind: '', ...over });
  const list = [img('chinh', { main: true }), img('canh1', { look: 'Gói giấy' }), img('chu', { kind: 'nhieu_chu', cut: 'chu-cat', look: 'Gói giấy cạnh vịt bông', cut_look: 'Một gói giấy' }), img('sach', { kind: 'sach', cut: 'cu' }), img('bo', { use: false })];
  assert.deepEqual(productRefs(list, ['chu', 'canh1', 'chu', 'bo', 'sach']),
    [{ path: 'chu-cat', image: 'chu', look: 'Một gói giấy' }, { path: 'canh1', image: 'canh1', look: 'Gói giấy' }, { path: 'sach', image: 'sach', look: '' }]);
  // Ảnh kịch bản chọn đã bị bỏ hết thì còn ảnh chính để giữ đúng hàng
  assert.deepEqual(productRefs(list, ['bo']).map((x) => x.path), ['chinh']);
});

test('lời nhắc một video: cảnh theo mốc giây, nhãn @ảnh khớp thứ tự ảnh gửi', () => {
  const shots = [
    { type: 'nguoi_dan', duration: 2, visual: 'Lắc đầu', image: '' },
    { type: 'can_canh', duration: 1.5, visual: 'Gói giấy trên bàn', image: 'b.jpg' },
    { type: 'nguoi_dan', duration: 2, visual: 'Cầm gói giấy', image: 'a.jpg' },
  ];
  const base = { shots, title: '[TẶNG VỊT 50CM] Khăn giấy', scene: { location: 'Bếp', prompt: 'Bếp sáng.' }, appearance: 'Nữ 28 tuổi', products: [{ path: 'a.jpg', image: 'a.jpg', look: 'Gói giấy gấu nâu.' }, { path: 'cat.jpg', image: 'b.jpg', look: '' }], note: '' };
  const a = videoRequest({ ...base, presenter: 'nguoi.png' });
  assert.deepEqual(a.refs, ['nguoi.png', 'a.jpg', 'cat.jpg']);
  assert.match(a.prompt, /dài 6 giây[\s\S]*3 cảnh[\s\S]*@ảnh1 : người dẫn[\s\S]*@ảnh2 : ảnh thật của sản phẩm, dùng cho cảnh 3: Gói giấy gấu nâu\.[^\n]*\n@ảnh3 : ảnh thật của sản phẩm, dùng cho cảnh 2\.[\s\S]*Bối cảnh chung, cảnh nào ghi nơi khác thì theo cảnh đó: Bếp\. Bếp sáng\.\n/);
  assert.doesNotMatch(a.prompt, /một mình/); // cảnh khác có thể có bé hoặc người dùng
  assert.match(a.prompt, /Cảnh 1 \(giây 0–2\): Trung cảnh[^.]*\. Lắc đầu\. Chưa có sản phẩm/);
  assert.match(a.prompt, /Cảnh 2 \(giây 2–3,5\): Cận cảnh[^.]*\. Gói giấy trên bàn\. Sản phẩm giống @ảnh3 /);
  assert.match(a.prompt, /Cảnh 3 \(giây 3,5–6\)/);
  assert.match(a.prompt, /Sản phẩm là "Khăn giấy"/);
  assert.match(a.prompt, /Không lời thoại/);
  const talk = videoRequest({ ...base, shots: shots.map((x, i) => ({ ...x, voice: i === 2 ? '' : `Lời "${i + 1}"` })), presenter: 'p.jpg' }).prompt;
  assert.match(talk, /Cảnh 1 .*khớp môi: "Lời '1'"/);
  assert.match(talk, /Cảnh 2 .*Giọng người dẫn ngoài hình nói: "Lời '2'"/);
  assert.match(talk, /Cảnh 3 .*không có lời\./);
  assert.match(talk, /Âm thanh: một giọng duy nhất của người dẫn[^\n]*tiếng Việt/);
  assert.doesNotMatch(talk, /Không lời thoại|miệng khép/);
  assert.doesNotMatch(a.prompt, /Nữ 28 tuổi/);
  const b = videoRequest({ ...base, presenter: '' });
  assert.deepEqual(b.refs, ['a.jpg', 'cat.jpg']);
  assert.match(b.prompt, /Người dẫn: Nữ 28 tuổi/);
  const c = videoRequest({ ...base, presenter: 'nguoi.png', shots: [{ ...shots[1], image: '' }], scene: null, products: [] });
  assert.deepEqual(c.refs, []);
  assert.doesNotMatch(c.prompt, /@ảnh|Khăn giấy|Bối cảnh|Người dẫn/);
});

test('lời nhắc một video: tên sản phẩm gọn, máy cầm tay, không bắt vẽ đúng số lượng', () => {
  const name = (title) => /Sản phẩm là "([^"]*)"/.exec(videoRequest({ shots: [{ type: 'can_canh', duration: 2, visual: 'Gói', image: 'a' }], title, products: [{ path: 'a', image: 'a', look: '' }] }).prompt)[1];
  assert.equal(name('[ MUA 1 THÙNG TẶNG VỊT 50CM] COMBO 4 BỊCH Mise Giấy treo tường, bao bì gấu xinh xắn, 1472 tờ, khăn giấy rút đáy, mua 4 bịch tặng 1 móc treo, làm từ bột gỗ tự nhiên an toàn, không bụi giấy, ĐẠT QUY CHUẨN BỘ CÔNG THƯƠNG'), 'Mise Giấy treo tường, bao bì gấu xinh xắn, khăn giấy rút đáy');
  assert.equal(name('Sét 10 Đôi Tất Cho Bé Trai Với Hoạ Tiết Sinh Động Chất Cotton Mềm Mại Mang Lại Sự Ấm Áp Cho Đôi Chân Bé'), 'Tất Cho Bé Trai');
  assert.equal(name('[TẶNG VỊT] Combo 2 gói'), '[TẶNG VỊT] Combo 2 gói');
  const { prompt } = videoRequest({ shots: [{ type: 'su_dung', duration: 2, visual: 'Gói', image: 'a' }], title: 'Giấy', products: [{ path: 'a', image: 'a', look: '' }] });
  assert.match(prompt, /điện thoại cầm tay, rung nhẹ/);
  assert.doesNotMatch(prompt, /số lượng|NO TEXT/);
});

test('video cũ có gửi kèm ảnh không cảnh nào dùng thì mở lại app vẫn là bản mới', async (t) => {
  const { db, media, make, ids, run, rows } = await setup(t);
  await run('video');
  const [r] = rows('video');
  const key = JSON.parse(r.path_key);
  key[2] = ['products/1/b.jpg', 'products/1/thua.jpg', 'products/1/a.jpg'];
  const old = JSON.stringify(key);
  const edited = JSON.stringify([old, 'Bản sửa']);
  db.prepare('UPDATE product_media SET path_key = ?, source_key = ? WHERE id = ?').run(old, edited, r.id);
  assert.equal(media.forScript(ids[0]).video.stale, true);
  assert.equal(make().forScript(ids[0]).video.stale, false);
  assert.equal(rows('video')[0].source_key, JSON.stringify([r.path_key, 'Bản sửa']));
});

test('chạy cả lô: một ảnh nhân vật dùng chung, mỗi kịch bản đúng một video, chạy lại không tốn thêm', async (t) => {
  const { media, fake, ids, run, rows, db } = await setup(t, { count: 2 });
  const plan = media.plan({ script_ids: ids, step: 'image' });
  assert.deepEqual([plan.presenter, plan.total], [1, 1]);
  assert.throws(() => media.start({ script_ids: ids, step: 'image', expect: 2 }), /đã đổi thành 1/);
  await run('image');
  assert.equal(fake.calls.length, 1);
  assert.equal(fake.calls[0].size, '1536x1024');

  await run('video');
  assert.equal(fake.calls.length, 1); // không tạo ảnh từng cảnh
  assert.equal(fake.videoCalls.length, 2);
  const host = '/static/' + rows('presenter')[0].path;
  for (const c of fake.videoCalls) {
    assert.deepEqual(c.reference_image_urls, [host, '/static/products/1/a.jpg', '/static/products/1/b.jpg']);
    assert.equal(c.duration, 13); // 5 cảnh x 2,5 giây, làm tròn lên
    for (let i = 1; i <= 5; i++) assert.ok(c.prompt.includes(`Hình cảnh ${i}`));
    // Có khung đầu thì dịch vụ bỏ qua ảnh tham chiếu; có storyboard_id thì thời lượng bị đổi thành của riêng một cảnh
    assert.ok(!c.first_frame_url && !c.image_url && c.storyboard_id === undefined);
  }
  assert.equal(db.prepare("SELECT COUNT(DISTINCT local_path) n FROM characters WHERE name = 'Người dẫn'").get().n, 1);

  assert.equal(media.plan({ script_ids: ids, step: 'video' }).total, 0);
  const all = media.board();
  assert.deepEqual([all.scripts.length, all.busy, all.presenter.item.status, all.props.length], [2, 0, 'done', 2]);
  assert.deepEqual([all.scripts[0].seconds, all.scripts[0].shots.length, all.scripts[0].video.status], [13, 5, 'done']);
  assert.equal(media.board(2).scripts.length, 1);
  assert.deepEqual(media.board(2).choices.map((x) => x.status), ['approved']);
  assert.deepEqual(all.choices, []);
  assert.deepEqual(media.summary(ids[0]), { done: true, busy: false, error: false });
});

test('chưa có ảnh nhân vật vẫn ra video theo mô tả, có ảnh rồi thì báo bản cũ', async (t) => {
  const { media, fake, ids, run } = await setup(t);
  await run('video');
  assert.equal(fake.videoCalls.length, 1);
  assert.match(fake.videoCalls[0].prompt, /Người dẫn: Phụ nữ Việt Nam/);
  await run('image');
  const plan = media.plan({ script_ids: ids, step: 'video' });
  assert.deepEqual([plan.video, plan.renew], [1, 1]);
});

test('nhân vật: tải ảnh lên không tốn phí, đổi ảnh hay mô tả chỉ báo bản cũ', async (t) => {
  const { media, fake, ids, run, rows, db } = await setup(t);
  fake.info = null; // chưa có cấu hình ảnh vẫn tải lên được
  await assert.rejects(media.uploadPresenter(Buffer.from('')), /không phải ảnh/);
  await media.uploadPresenter(Buffer.from('a.png'));
  assert.equal(media.plan({ script_ids: ids, step: 'image' }).total, 0);
  fake.info = { provider: 'frontie', model: 'x' };
  await run('video');
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.videoCalls[0].reference_image_urls[0], '/static/products/nguoi-dan/a.png');

  await media.uploadPresenter(Buffer.from('b.png'));
  const plan = media.plan({ script_ids: ids, step: 'video' });
  assert.deepEqual([plan.video, plan.renew], [1, 1]);
  assert.equal(media.forScript(ids[0]).video.stale, true);
  assert.equal(fake.videoCalls.length, 1);

  // Đổi mô tả không làm hỏng ảnh đã tải lên; tạo bằng AI thì dùng mô tả mới
  media.setPresenter({ appearance: 'Nam 40 tuổi' });
  assert.throws(() => media.setPresenter({ appearance: ' ' }), /mô tả ngoại hình/);
  assert.equal(media.board().presenter.appearance, 'Nam 40 tuổi');
  assert.equal(db.prepare("SELECT appearance FROM characters WHERE name = 'Người dẫn'").get().appearance, 'Nam 40 tuổi');
  assert.equal(media.plan({ script_ids: ids, step: 'image' }).total, 0);
  media.redo(rows('presenter')[0].id, {});
  await media.idle();
  assert.match(fake.calls[0].prompt, /Nam 40 tuổi/);
  media.setPresenter({ appearance: 'Nữ 20 tuổi' });
  assert.equal(media.board().presenter.item.stale, true);
  assert.equal(media.plan({ script_ids: ids, step: 'image' }).total, 1);
});

test('kho nhân vật: lưu người dẫn rồi dùng lại, cùng ảnh thì không lưu trùng', async (t) => {
  const { media, fake, db } = await setup(t);
  await assert.rejects(media.savePresenter({ name: 'Lan' }), /Chưa có ảnh/);
  await media.uploadPresenter(Buffer.from('a.png'));
  await assert.rejects(media.savePresenter({ name: ' ' }), /đặt tên/);
  const lan = await media.savePresenter({ name: 'Lan', description: 'Nữ tóc ngắn' });
  assert.equal(lan.updated, false);
  assert.deepEqual(await media.savePresenter({ name: 'Lan mới', description: 'Nữ tóc ngắn' }), { id: lan.id, name: 'Lan mới', updated: true });
  assert.equal(db.prepare('SELECT COUNT(*) n FROM character_libraries WHERE drama_id IS NULL').get().n, 1);

  await media.uploadPresenter(Buffer.from('b.png'));
  media.setPresenter({ appearance: 'Nam 40 tuổi' });
  assert.deepEqual(await media.usePresenter(lan.id), { appearance: 'Nữ tóc ngắn' });
  const { presenter } = media.board();
  assert.deepEqual([presenter.item.path, presenter.uploaded, presenter.appearance], ['products/nguoi-dan/a.png', true, 'Nữ tóc ngắn']);
  assert.equal(fake.calls.length, 0);
});

test('kho nhân vật: mục thiếu ảnh, mất tệp hoặc đã xoá thì giữ nguyên người dẫn', async (t) => {
  const { media, db } = await setup(t);
  await media.uploadPresenter(Buffer.from('a.png'));
  const add = (image_url, local_path = null) => db.prepare("INSERT INTO character_libraries (name, image_url, local_path, description) VALUES ('x', ?, ?, '')").run(image_url, local_path).lastInsertRowid;
  await assert.rejects(media.usePresenter(999), /không còn trong kho/);
  await assert.rejects(media.usePresenter(add('')), /chưa có ảnh/);
  await assert.rejects(media.usePresenter(add('', 'k/mat.png')), /Không còn tệp ảnh/);
  assert.equal(media.board().presenter.item.path, 'products/nguoi-dan/a.png');
  const before = media.board().presenter.appearance;
  await media.usePresenter(add('http://localhost:5680/static/k/c.png'));
  assert.deepEqual([media.board().presenter.item.path, media.board().presenter.appearance], ['products/nguoi-dan/c.png', before]);
});

test('đạo cụ: đổi ảnh sản phẩm đã duyệt thì đạo cụ và video đổi theo', async (t) => {
  const { media, products, fake, ids, run, db } = await setup(t);
  await media.uploadPresenter(Buffer.from('a.png'));
  await run('video');
  const [a, b] = products.get(1).images;
  products.update(1, { images: [{ ...a, use: false, main: false }, { ...b, main: true }] });
  assert.deepEqual(db.prepare('SELECT local_path, extra_images FROM props').get(), { local_path: b.path, extra_images: '[]' });
  const plan = media.plan({ script_ids: ids, step: 'video' });
  assert.deepEqual([plan.video, plan.renew], [1, 1]);
  await run('video');
  assert.deepEqual(fake.videoCalls.at(-1).reference_image_urls.filter((x) => /products\/1/.test(x)), ['/static/' + b.path]);
  assert.throws(() => products.update(1, { images: [{ ...a, use: false }, { ...b, use: false }] }), /ít nhất một ảnh/);
});

test('ảnh nhân vật lỗi: 429 tự thử lại, mất kết nối thì chờ bạn quyết', async (t) => {
  const { media, fake, ids, run, rows } = await setup(t);
  fake.outcomes = [{ error: 'Frontie: HTTP 429' }, { error: NETWORK }];
  await run('image');
  assert.equal(fake.calls.length, 2);
  let plan = media.plan({ script_ids: ids, step: 'image' });
  assert.deepEqual([plan.total, plan.held], [0, 1]);
  media.redo(rows('presenter')[0].id, { note: 'tóc ngắn' });
  await media.idle();
  assert.match(fake.calls.at(-1).prompt, /tóc ngắn/);
  assert.equal(rows('presenter')[0].status, 'done');
});

test('video: hỏi lại bằng mã cũ thay vì tạo việc mới, một video lỗi không dừng phần còn lại', async (t) => {
  const { media, fake, ids, run, rows } = await setup(t, { count: 5 });
  await run('image');
  fake.videoOutcomes = [{ error: 'Frontie chưa trả kết quả' }, { noFile: true }, { error: 'Frontie: tạo video thất bại' }, { error: NETWORK, task: null }];
  await run('video');
  assert.equal(fake.videoCalls.length, 5);
  assert.equal(fake.resumes.length, 2);
  assert.deepEqual(rows('video').map((r) => r.status).sort(), ['done', 'done', 'done', 'error', 'error']);
  const plan = media.plan({ script_ids: ids, step: 'video' });
  assert.deepEqual([plan.video, plan.held], [1, 1]);
});

test('hết số dư thì dừng cả lô và giữ phần đã xong', async (t) => {
  const { media, fake, ids, run, rows } = await setup(t, { count: 5 });
  await run('image');
  fake.videoOutcomes = [{}, {}, { error: 'Frontie: insufficient credits', task: null }];
  await run('video');
  assert.ok(fake.videoCalls.length <= 4);
  assert.ok(rows('video').some((r) => r.status === 'done'));
  assert.ok(rows('video').some((r) => /Đã dừng cả lô/.test(r.error_msg)));
  await run('video');
  assert.ok(rows('video').every((r) => r.status === 'done'));
});

test('ảnh tải về hỏng thì lấy lại từ liên kết cũ, không tạo ảnh mới', async (t) => {
  const { media, fake, ids, run, rows } = await setup(t);
  fake.saves = [null, null, null, null];
  await run('image');
  assert.equal(media.plan({ script_ids: ids, step: 'image' }).recover, 1);
  await run('image');
  await run('image');
  assert.equal(fake.calls.length, 1);
  assert.equal(rows('presenter')[0].status, 'done');
});

test('sửa kịch bản thì video phải làm lại, và hỏng thì bản cũ vẫn bị coi là cũ', async (t) => {
  const { scripts, media, fake, ids, run, rows } = await setup(t);
  await run('image');
  await run('video');
  const s = scripts.get(ids[0]);
  scripts.update(ids[0], { shots: s.shots.map((x, i) => (i === 1 ? { ...x, visual: 'Hình khác' } : x)) });
  assert.equal(media.plan({ script_ids: ids, step: 'video' }).total, 0); // chưa duyệt lại
  scripts.approve(ids[0]);
  assert.equal(media.plan({ script_ids: ids, step: 'video' }).total, 1);
  fake.videoOutcomes = [{ error: 'Frontie: bị từ chối' }];
  await run('video');
  assert.ok(rows('video').find((r) => r.error_msg).path);
  assert.equal(media.forScript(ids[0]).video.stale, true);
  await run('video');
  assert.equal(media.plan({ script_ids: ids, step: 'video' }).total, 0);
});

test('mở lại app: việc chờ chạy tiếp, video hỏi lại mã cũ, ảnh dở dang không tự tạo lại', async (t) => {
  const { db, make, fake, run, rows } = await setup(t, { count: 2 });
  await run('image');
  await run('video');
  const [a, b] = rows('video');
  const p = rows('presenter')[0];
  db.prepare("UPDATE product_media SET status = 'running', path = '' WHERE id IN (?, ?)").run(a.id, p.id);
  db.prepare("UPDATE image_generations SET status = 'processing', image_url = NULL WHERE id = ?").run(p.generation_id);
  db.prepare("UPDATE video_generations SET status = 'processing' WHERE id = ?").run(a.generation_id);
  db.prepare("UPDATE product_media SET status = 'queued' WHERE id = ?").run(b.id);
  const [images, videos] = [fake.calls.length, fake.videoCalls.length];
  const again = make();
  again.resume();
  await again.idle();
  assert.equal(fake.calls.length, images);
  assert.equal(fake.videoCalls.length, videos); // ảnh nhân vật dở dang nên video đang chờ cũng dừng
  assert.match(rows('video')[1].error_msg, /ảnh nhân vật/);
  assert.equal(fake.resumes.length, 1);
  assert.deepEqual([rows('presenter')[0].status, rows('presenter')[0].retry], ['error', 'ask']);
  assert.ok(rows('video').every((r) => r.status === 'done'));
  db.prepare("UPDATE product_media SET status = 'queued', path = '', retry = '' WHERE id = ?").run(b.id);
  const third = make();
  third.resume();
  await third.idle();
  assert.equal(fake.videoCalls.length, videos + 1);
  assert.equal(rows('video')[1].status, 'done');
});

test('dừng phần chưa chạy, video chờ ảnh nhân vật đang tạo, chặn khi thiếu cấu hình', async (t) => {
  const { media, fake, ids, run, rows } = await setup(t);
  const args = { script_ids: ids, step: 'image', expect: 1 };
  fake.info = null;
  assert.throws(() => media.start(args), /Chưa có mô hình ảnh/);
  fake.info = { provider: 'frontie', model: 'x' };
  let go;
  fake.hold = new Promise((r) => { go = r; });
  media.start(args);
  assert.throws(() => media.start(args), /đã đổi/);
  media.start({ script_ids: ids, step: 'video', expect: 1 });
  assert.equal(fake.videoCalls.length, 0);
  assert.equal(media.stop({ script_ids: [999999] }).stopped, 0);
  assert.equal(media.stop({ script_ids: ids }).stopped, 1);
  go();
  await media.idle();
  assert.equal(rows('presenter')[0].status, 'done');
  assert.ok(rows('video').every((r) => r.status === 'error'));
  await run('video');
  assert.equal(fake.videoCalls.length, 1);
  assert.equal(media.setParallel(3).parallel, 3);
  assert.throws(() => media.setParallel(9), /từ 1 đến 4/);
});

test('ảnh nhân vật hỏng thì video đang chờ không tự chạy thiếu ảnh', async (t) => {
  const { media, fake, ids, rows } = await setup(t);
  let go;
  fake.hold = new Promise((r) => { go = r; });
  fake.outcomes = [{ error: 'Frontie: bị từ chối' }];
  media.start({ script_ids: ids, step: 'image', expect: 1 });
  media.start({ script_ids: ids, step: 'video', expect: 1 });
  go();
  await media.idle();
  assert.equal(fake.videoCalls.length, 0);
  assert.match(rows('video')[0].error_msg, /ảnh nhân vật chưa tạo được/);
});

test('mô tả video: đọc trước đúng bản sẽ gửi, sửa thì gửi bản đã sửa, về bản tự động thì video cũ dùng lại được', async (t) => {
  const { media, fake, ids, run } = await setup(t);
  await run('image');
  const auto = media.forScript(ids[0]).prompt;
  assert.deepEqual([auto.edited, auto.refs.length], [false, 3]);
  await run('video');
  assert.match(auto.text, /@ảnh1 /);
  assert.equal(fake.videoCalls[0].prompt, auto.text.replace(/@ảnh/g, '@Image'));

  assert.throws(() => media.setPrompt(ids[0], { ...auto, text: 'Có @ảnh4 đây' }), /chỉ có 3 ảnh/);
  assert.throws(() => media.setPrompt(ids[0], { ...auto, text: '  ' }), /trống/);
  assert.equal(media.setPrompt(ids[0], { ...auto, text: auto.text + '\n' }).edited, false); // không đổi gì
  assert.equal(media.forScript(ids[0]).video.stale, false);

  media.setPrompt(ids[0], { ...auto, text: 'Bản tôi viết, @ảnh1 cầm @ảnh3' });
  assert.equal(media.forScript(ids[0]).video.stale, true);
  await run('video');
  assert.equal(fake.videoCalls[1].prompt, 'Bản tôi viết, @Image1 cầm @Image3');
  assert.equal(fake.videoCalls[1].reference_image_urls.length, 3);
  assert.equal(media.plan({ script_ids: ids, step: 'video' }).total, 0);
  assert.equal(media.clearPrompt(ids[0]).text, auto.text);
});

test('mô tả đã sửa: đổi ảnh người dẫn vẫn dùng được, đổi ảnh sản phẩm thì phải đọc lại và nhãn theo đúng ảnh', async (t) => {
  const { media, products, fake, ids, run, rows } = await setup(t);
  await run('image');
  media.setPrompt(ids[0], { ...media.forScript(ids[0]).prompt, text: '@ảnh1 cầm @ảnh2 cạnh @ảnh3' });
  await media.uploadPresenter(Buffer.from('moi.jpg'));
  assert.deepEqual([media.forScript(ids[0]).prompt.outdated, media.forScript(ids[0]).prompt.text], [false, '@ảnh1 cầm @ảnh2 cạnh @ảnh3']);
  await run('video');
  assert.equal(fake.videoCalls.length, 1);

  products.update(1, { images: [{ path: 'products/1/a.jpg', use: false }, { path: 'products/1/b.jpg', use: true, main: true }] });
  const p = media.forScript(ids[0]).prompt;
  assert.deepEqual([p.outdated, p.text, p.refs.length], [true, '@ảnh1 cầm @ảnh đã bỏ cạnh @ảnh2', 2]);
  const plan = media.plan({ script_ids: ids, step: 'video' });
  assert.deepEqual([plan.review, plan.total], [1, 0]);
  assert.throws(() => media.redo(rows('video')[0].id), /đọc lại/);
  assert.throws(() => media.setPrompt(ids[0], p), /không còn dùng/);
  media.setPrompt(ids[0], { ...p, text: '@ảnh1 cạnh @ảnh2' });
  await run('video');
  assert.equal(fake.videoCalls[1].prompt, '@Image1 cạnh @Image2');
});

test('sửa lời đọc ngay ở trang làm video: mô tả tự động đổi theo, lời không duyệt được thì giữ bản cũ', async (t) => {
  const { scripts, media, ids } = await setup(t);
  const voices = (fn) => ({ shots: scripts.get(ids[0]).shots.map((x, i) => ({ voice: fn(x, i) })) });
  scripts.revise(ids[0], voices((x, i) => (i ? x.voice : 'Lời mới đây nha')));
  assert.match(media.forScript(ids[0]).prompt.text, /"Lời mới đây nha"/);
  assert.throws(() => scripts.revise(ids[0], voices(() => '')), /chưa có lời đọc/);
  assert.deepEqual([scripts.get(ids[0]).status, scripts.get(ids[0]).shots[0].voice], ['approved', 'Lời mới đây nha']);
});

test('video xong thì báo để tự xuất; tạo hỏng thì không báo, xuất hỏng vẫn giữ video', async (t) => {
  const { fake, run, media, ids } = await setup(t);
  const seen = [];
  fake.onVideo = (id) => { seen.push([id, media.forScript(id).video.status]); throw new Error('thiếu giọng'); };
  fake.videoOutcomes.push({ error: 'Nội dung bị từ chối' });
  await run('video');
  assert.deepEqual(seen, []);
  await run('video');
  assert.deepEqual(seen, [[ids[0], 'done']]);
  const { video } = media.forScript(ids[0]);
  assert.equal(video.status, 'done');
  assert.ok(video.path);
});

// ---- Vai nhân vật TikTok cấm ----

const BANNED = /TikTok cấm nhân vật AI/;
const paid = (fake) => fake.calls.length + fake.videoCalls.length;

test('vai cấm: không lưu ngoại hình, không đổi ảnh nửa chừng khi lấy từ kho', async (t) => {
  const { media, fake, db } = await setup(t);
  await media.uploadPresenter(Buffer.from('a.png'));
  const before = media.board().presenter;
  assert.throws(() => media.setPresenter({ appearance: 'Nữ bác sĩ mặc áo blouse' }), BANNED);
  const add = (name, description) => db.prepare("INSERT INTO character_libraries (name, image_url, local_path, description) VALUES (?, '', 'k/b.png', ?)").run(name, description).lastInsertRowid;
  await assert.rejects(media.usePresenter(add('Lan', 'Y tá trẻ')), BANNED);
  await assert.rejects(media.usePresenter(add('Bác sĩ Lan', '')), BANNED);
  assert.deepEqual(media.board().presenter, before);
  assert.equal(paid(fake), 0);
});

test('vai cấm: chặn lưu mô tả video, tên sản phẩm trong ngoặc kép thì được', async (t) => {
  const { media, fake, ids, run } = await setup(t);
  const { prompt } = media.forScript(ids[0]);
  const save = (text) => media.setPrompt(ids[0], { ...prompt, text });
  assert.throws(() => save('Một bác sĩ cầm gói giấy'), BANNED);
  assert.throws(() => save('Người dẫn nói: "Mình là dược sĩ"'), BANNED);
  assert.throws(() => save('Màn 6" sáng\nMột bác sĩ cầm máy\nNói: "Chào'), BANNED); // ngoặc kép lẻ không che được
  assert.equal(media.forScript(ids[0]).prompt.edited, false);
  save('Cầm hộp "Kem Bác Sĩ Lan" và nói "Bác sĩ khuyên dùng"');
  assert.equal(media.forScript(ids[0]).blocked, '');
  await run('video');
  assert.equal(fake.videoCalls.length, 1);
});

test('vai cấm: tên sản phẩm có tên vai vẫn tạo được', async (t) => {
  const { media, fake, ids, run, db } = await setup(t);
  db.prepare("UPDATE products SET title = 'Kem Bác Sĩ Lan'").run();
  assert.equal(media.forScript(ids[0]).blocked, '');
  await run('video');
  assert.match(fake.videoCalls[0].prompt, /"Kem Bác Sĩ Lan"/);
});

test('vai cấm: start chặn cả lô, không gửi cái nào', async (t) => {
  const { media, fake, ids, rows, db } = await setup(t, { count: 2 });
  const { data } = db.prepare('SELECT data FROM product_scripts WHERE id = ?').get(ids[1]);
  const put = (from, to) => db.prepare('UPDATE product_scripts SET data = ? WHERE id = ?').run(data.replace(from, to), ids[1]);
  const go = () => media.start({ script_ids: ids, step: 'video', expect: 2 });
  for (const [from, to] of [['Hình cảnh 2', 'Bác sĩ cầm giấy'], ['Giấy mềm lắm nha', 'Mình là dược sĩ nha']]) {
    put(from, to);
    assert.match(media.forScript(ids[1]).blocked, BANNED);
    assert.throws(go, { code: 'CONFLICT', message: BANNED });
  }
  put('Giấy mềm lắm nha', 'Bác sĩ khuyên dùng nha');
  assert.equal(media.forScript(ids[1]).blocked, '');
  // Ngoại hình lưu từ trước khi có quy định
  db.prepare("INSERT OR REPLACE INTO global_settings (key, value) VALUES ('product_presenter', ?)").run(JSON.stringify('Nam công an'));
  assert.throws(go, BANNED);
  assert.throws(() => media.start({ script_ids: ids, step: 'image', expect: 1 }), BANNED);
  await media.idle();
  assert.deepEqual([paid(fake), rows('video').length, rows('presenter').length], [0, 0, 0]);
});

test('vai cấm: redo bị chặn, nhưng vẫn lấy về được video đã trả tiền', async (t) => {
  const { media, fake, ids, run, rows, db } = await setup(t);
  await run('image');
  const presenter = rows('presenter')[0];
  assert.throws(() => media.redo(presenter.id, { note: 'mặc như y tá' }), BANNED);
  fake.videoOutcomes = Array.from({ length: 3 }, () => ({ error: 'Frontie chưa trả kết quả' }));
  await run('video');
  const video = rows('video')[0];
  assert.equal(video.retry, 'poll');
  const before = paid(fake);
  assert.throws(() => media.redo(video.id, { note: 'thêm bác sĩ đứng cạnh' }), BANNED);
  db.prepare("UPDATE product_scripts SET data = REPLACE(data, 'Hình cảnh 2', 'Bác sĩ cầm giấy') WHERE id = ?").run(ids[0]);
  assert.throws(() => media.redo(video.id), BANNED);
  assert.equal(rows('video')[0].status, 'error');
  media.redo(video.id, { recover: true });
  await media.idle();
  assert.deepEqual([rows('video')[0].status, paid(fake)], ['done', before]);
});

test('vai cấm: nội dung đổi khi đang chờ thì không gửi đi', async (t) => {
  const { media, fake, ids, rows, db } = await setup(t);
  media.start({ script_ids: ids, step: 'video', expect: 1 });
  db.prepare("UPDATE product_scripts SET data = REPLACE(data, 'Hình cảnh 2', 'Bác sĩ cầm giấy') WHERE id = ?").run(ids[0]);
  await media.idle();
  assert.equal(paid(fake), 0);
  assert.match(rows('video')[0].error_msg, BANNED);
});

test('thay đồ người dẫn: gửi ảnh đang dùng kèm ảnh mẫu, xong thì thành ảnh có sẵn, lần sau không dùng lại mẫu', async (t) => {
  const { media, fake, rows } = await setup(t);
  await media.uploadPresenter(Buffer.from('mai.jpg'));
  const ao = (await media.uploadSample(Buffer.from('ao.jpg'))).path;
  const giay = (await media.uploadSample(Buffer.from('giay.jpg'))).path;
  const { id } = rows('presenter')[0];
  const samples = [{ kind: 'trang_phuc', path: ao }, { kind: 'kieu_toc', path: ao }, { kind: 'giay', path: giay }];
  assert.throws(() => media.redo(id, { samples: [{ kind: 'giay', path: '../x.jpg' }] }), /không hợp lệ/);
  assert.throws(() => media.redo(id, { samples: [{ kind: 'giay', path: 'products/nguoi-dan/mai.jpg' }] }), /trùng/);
  fake.info = { provider: 'frontie', model: 'x', max_refs: 2 };
  assert.throws(() => media.redo(id, { samples }), /chỉ nhận 1 ảnh mẫu/);
  assert.equal(fake.calls.length, 0);
  fake.info = { provider: 'frontie', model: 'x', max_refs: 10 };

  // Tách món thứ hai hỏng thì chưa tạo người dẫn, ảnh cũ và ảnh mẫu còn nguyên
  fake.outcomes.push({ image_url: 'https://x/ao-tach' }, { error: 'Frontie: nội dung bị từ chối' });
  media.redo(id, { note: 'sơ vin', samples });
  await media.idle();
  assert.equal(fake.calls.length, 2);
  assert.deepEqual(fake.calls[0].reference_image_urls, ['/static/' + ao]); // một ảnh dùng cho hai món chỉ tách một lần
  assert.match(fake.calls[0].prompt, /trang phục và kiểu tóc/);
  assert.deepEqual(media.board().presenter.item.samples, samples);
  assert.equal(rows('presenter')[0].path, 'products/nguoi-dan/mai.jpg');

  // Thử lại chỉ tách món còn thiếu
  fake.outcomes.push({ image_url: 'https://x/giay-tach' });
  media.redo(id, { note: 'sơ vin', samples });
  await media.idle();
  assert.equal(fake.calls.length, 4);
  assert.deepEqual(fake.calls[2].reference_image_urls, ['/static/' + giay]);
  const call = fake.calls[3];
  // Không gửi ảnh mẫu gốc, kẻo lẫn gương mặt người trong đó
  assert.deepEqual(call.reference_image_urls, ['/static/products/nguoi-dan/mai.jpg', '/static/i/ao-tach.png', '/static/i/giay-tach.png']);
  assert.match(call.prompt, /Ảnh 1 là người dẫn/);
  assert.match(call.prompt, /Ảnh 2 là mẫu trang phục và kiểu tóc/);
  assert.match(call.prompt, /Ảnh 3 là mẫu giày/);
  assert.match(call.prompt, /sơ vin/);
  assert.doesNotMatch(call.prompt, /Nhân vật:/); // mô tả còn tả đồ cũ
  const { presenter } = media.board();
  assert.equal(presenter.uploaded, true);
  assert.equal(presenter.item.stale, false);
  assert.match(presenter.item.path, /^i\//);

  media.redo(id, {});
  await media.idle();
  assert.equal(fake.calls[4].reference_image_urls, undefined);
  assert.match(fake.calls[4].prompt, /Nhân vật:/);
});

test('thay đồ người dẫn: tắt app lúc đang tách món thì hỏi lại, không lấy nhầm ảnh cũ', async (t) => {
  const { media, make, fake, run, rows } = await setup(t);
  await run('image');
  const row = rows('presenter')[0];
  const { path } = await media.uploadSample(Buffer.from('ao.jpg'));
  let open;
  fake.hold = new Promise((r) => { open = r; });
  media.redo(row.id, { samples: [{ kind: 'trang_phuc', path }] });
  await new Promise((r) => setTimeout(r, 20));
  assert.notEqual(rows('presenter')[0].generation_id, row.generation_id);
  make().resume();
  const after = rows('presenter')[0];
  assert.equal(after.retry, 'ask');
  assert.equal(after.path, row.path);
  assert.equal(fake.calls.length, 2);
  open();
  await media.idle();
});

test('thay kiểu tóc bằng mẫu có sẵn: đủ 50 mẫu, dùng thẳng không tốn bước tách', async (t) => {
  const { hairPresets } = require('../src/services/hairPresets');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toc-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const list = hairPresets(root);
  assert.equal(new Set(list.map((x) => x.path)).size, 50);
  assert.equal(new Set(list.map((x) => x.name)).size, 50);
  assert.ok(list.every((x) => fs.existsSync(path.join(root, x.path))));

  const { media, fake, rows } = await setup(t);
  await media.uploadPresenter(Buffer.from('mai.jpg'));
  const { id } = rows('presenter')[0];
  assert.throws(() => media.redo(id, { samples: [{ kind: 'giay', path: list[0].path }] }), /không hợp lệ/);
  media.redo(id, { samples: [{ kind: 'kieu_toc', path: list[0].path }] });
  await media.idle();
  assert.equal(fake.calls.length, 1);
  assert.deepEqual(fake.calls[0].reference_image_urls, ['/static/products/nguoi-dan/mai.jpg', '/static/' + list[0].path]);
});

test('mô hình video không làm được thời lượng của kịch bản thì chặn trước khi gửi', async (t) => {
  const { media, fake, ids, run } = await setup(t);
  await run('image');
  fake.info = { provider: 'frontie', model: 'x', max_seconds: 10 };
  const expect = media.plan({ script_ids: ids, step: 'video' }).total;
  assert.throws(() => media.start({ script_ids: ids, step: 'video', expect }), /tối đa 10 giây/);
  assert.equal(fake.videoCalls.length, 0);
  fake.info = { provider: 'frontie', model: 'x', max_seconds: 30 };
  await run('video');
  assert.equal(fake.videoCalls.length, 1);
});
