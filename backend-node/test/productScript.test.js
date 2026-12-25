const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Database = require('better-sqlite3');
const { createProductService } = require('../src/services/productService');
const { createProductScriptService } = require('../src/services/productScriptService');
const rules = require('../src/services/productScript');

const log = { info() {}, warn() {}, error() {} };
const FACTS = [
  { id: 1, text: 'Bộ 4 gói, mỗi gói 368 tờ', quote: '', source: 'Mô tả', group: '', use: true },
  { id: 2, text: 'Giấy 5 lớp', quote: '', source: 'Mô tả', group: '', use: true },
  { id: 3, text: 'Mỗi gói 184 lần rút', quote: '', source: 'Mô tả', group: '', use: false },
];
const shot = (over = {}) => ({ type: 'can_canh', duration: 2, voice: 'Giấy 5 lớp mềm', text: '', visual: 'Gói khăn giấy trên bàn gỗ', image: 1, facts: [2], ...over });
const script = (over = {}) => ({
  title: 'Nhà đông người', setting: { location: 'Phòng bếp', description: 'Bếp sáng' },
  shots: [shot({ type: 'nguoi_dan', voice: 'Nhà bạn hay hết giấy đúng lúc nồi canh vừa đổ ra bàn?', facts: [], image: 0 }), shot(), shot({ voice: 'Bộ 4 gói 368 tờ', facts: [1] }), shot({ type: 'su_dung' }), shot({ type: 'nguoi_dan', voice: 'Lau bàn nhẹ nhàng, các bác bấm giỏ hàng', facts: [] })],
  ...over,
});
/** AI giả: lượt viết lấy lần lượt trong drafts, lượt soát lấy trong checks */
function fakeAi(drafts, checks = []) {
  const seen = [];
  const next = (list) => (list.length > 1 ? list.shift() : list[0]);
  const askText = async (prompt) => {
    seen.push(prompt);
    const value = prompt.startsWith('Viết') ? next(drafts) : next(checks) || { issues: [] };
    if (value instanceof Error) throw value;
    return typeof value === 'string' ? value : JSON.stringify(value);
  };
  return { askText, seen };
}

function setup(t, { drafts = [script()], checks, count = 1, hasSource } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'scripts-'));
  const db = new Database(':memory:');
  require('../src/db/migrate').runMigrationsAndEnsure(db);
  t.after(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const products = createProductService({ db, log, storageRoot: root, reader: { ready: () => false } });
  const images = [{ path: 'products/1/a.jpg', use: true, main: true, kind: 'sach' }, { path: 'products/1/b.jpg', use: true, main: false, kind: '' }];
  for (let i = 1; i <= count; i++) {
    db.prepare("INSERT INTO products (url, status, title, data, images, facts, created_at, updated_at) VALUES (?, 'review', ?, '{}', ?, ?, '', '')")
      .run('u' + i, 'Khăn giấy ' + i, JSON.stringify(images), JSON.stringify(FACTS));
    products.approve(i);
  }
  const ai = fakeAi(drafts, checks);
  return { db, products, ai, scripts: createProductScriptService({ db, log, products, askText: ai.askText, hasSource }) };
}

test('so số liệu, đếm tiếng và chỉnh tổng thời lượng', () => {
  assert.deepEqual(rules.numbersIn('1.472 tờ, dày 1,5 mm, 5 lớp'), ['1472', '1.5', '5']);
  assert.equal(rules.syllables('Bộ 4 gói, 368 tờ!'), 1 + 1 + 1 + 5 + 1);
  const ok = { voice: 'Có 368 tờ', text: '', facts: [1], unsupported: '' };
  assert.deepEqual(rules.problemsOf(ok, FACTS), []);
  assert.match(rules.problemsOf({ ...ok, voice: 'Có 356 tờ' }, FACTS)[0], /356/);
  assert.match(rules.problemsOf({ ...ok, facts: [] }, FACTS)[0], /368/);
  assert.match(rules.problemsOf({ ...ok, voice: 'Rút mãi', facts: [3] }, FACTS)[0], /không còn được dùng/);
  const parse = (shots) => rules.parseScript(JSON.stringify(script({ shots })), { images: [{ path: 'a' }], facts: FACTS, log });
  assert.equal(rules.totalOf(parse(Array(5).fill(shot({ duration: 1 }))).shots), 12);
  assert.equal(rules.totalOf(parse(Array(7).fill(shot({ duration: 9 }))).shots), 15);
  assert.throws(() => parse(Array(4).fill(shot())), /5 đến 7 cảnh/);
  assert.throws(() => parse(Array(5).fill(shot({ image: 0 }))), /Không cảnh nào có sản phẩm/);
});

test('viết cả lô: bỏ qua bản đã có, một sản phẩm lỗi không dừng sản phẩm sau', async (t) => {
  const { db, scripts, ai } = setup(t, { count: 3, drafts: [new Error('mất mạng'), new Error('mất mạng'), script()] });
  db.prepare("UPDATE products SET status = 'review' WHERE id = 3").run();
  assert.deepEqual(scripts.add({ product_ids: [1, 2, 3, 99] }), { queued: 2, skipped: 2 });
  await scripts.idle();
  // askText hỏng ngay thì dừng sản phẩm đó, bản kế vẫn chạy
  assert.equal(scripts.listFor(1)[0].status, 'error');
  assert.equal(scripts.listFor(1)[0].error_msg, 'mất mạng');
  const done = scripts.add({ product_ids: [1, 2] });
  await scripts.idle();
  assert.equal(done.queued >= 1, true);
  assert.equal(scripts.listFor(1)[0].status, 'review');
  assert.equal(scripts.listFor(2)[0].status, 'review');
  const calls = ai.seen.length;
  assert.deepEqual(scripts.add({ product_ids: [1, 2] }), { queued: 0, skipped: 0 });
  await scripts.idle();
  assert.equal(ai.seen.length, calls);
});

test('nhiều kịch bản: tối đa 3 và bản sau thấy bản trước; chỉ gửi thông tin được chọn', async (t) => {
  // Ba bài khác hẳn nhau, vì bài na ná sẽ bị viết lại
  const say = (hook, mid, end, visual) => script({ shots: [
    shot({ type: 'nguoi_dan', voice: hook, visual, facts: [], image: 0 }), shot({ voice: mid, visual }), shot({ voice: mid, visual, facts: [1] }), shot({ type: 'su_dung', voice: mid, visual }), shot({ type: 'nguoi_dan', voice: end, visual, facts: [] })] });
  const { scripts, ai } = setup(t, { drafts: [
    script(),
    say('Mẹ ơi con làm đổ sữa ra ghế rồi, lấy gì lau bây giờ?', 'Dày dặn nên lau nhanh', 'Lau ghế khỏi phiền, các bác mở giỏ hàng chọn liền', 'Bé đứng cạnh ghế sofa màu xám'),
    say('Đi cắm trại mà quên món này thì cả nhóm nhìn nhau luôn đó', 'Cầm đã tay lắm nha', 'Cắm trại cả ngày, vào giỏ hàng xem ngay', 'Lều dựng giữa bãi cỏ buổi sáng'),
  ] });
  assert.equal(scripts.add({ product_ids: [1], count: 9 }).queued, 3);
  await scripts.idle();
  const writes = ai.seen.filter((p) => p.startsWith('Viết'));
  assert.equal(writes.length, 3);
  assert.ok(!writes[0].includes('Kịch bản đã có') && writes[2].includes('Kịch bản đã có'));
  assert.ok(writes[0].includes('368 tờ') && !writes[0].includes('184'));
});

test('câu không có căn cứ: viết lại một lần, còn thì đánh dấu và chặn duyệt tới khi sửa', async (t) => {
  const { scripts, ai } = setup(t, { checks: [{ issues: [{ no: 2, reason: 'Không có thông tin về độ mềm' }] }] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.equal(ai.seen.filter((p) => p.startsWith('Viết')).length, 2);
  assert.match(ai.seen[2], /độ mềm/);
  let s = scripts.listFor(1)[0];
  assert.equal(s.problem_count, 1);
  assert.throws(() => scripts.approve(s.id), /Cảnh 2 cần sửa/);
  s = scripts.update(s.id, { shots: s.shots.map((x, i) => (i === 1 ? { ...x, voice: 'Giấy 5 lớp', unsupported: 'x' } : x)) });
  assert.equal(s.problem_count, 0);
  s = scripts.update(s.id, { shots: s.shots.map((x, i) => (i === 1 ? { ...x, voice: 'Giấy 7 lớp' } : x)) });
  assert.match(s.shots[1].problems[0], /Số 7/);
});

test('lời dài: cảnh được giãn theo lời, đọc không kịp thì viết lại một lần', async (t) => {
  const tiếng = (n) => Array(n).fill('giấy').join(' ');
  const parse = (shots) => rules.parseScript(JSON.stringify(script({ shots })), { images: [{ path: 'a' }], facts: FACTS, log });
  const fitted = parse([shot({ voice: tiếng(12), facts: [] }), ...Array(5).fill(shot({ duration: 2.9 }))]);
  assert.equal(rules.totalOf(fitted.shots), 15);
  assert.deepEqual(fitted.shots.flatMap(rules.warningsOf), []);
  const { scripts, ai } = setup(t, { drafts: [script({ shots: [shot({ voice: tiếng(30), facts: [] }), ...script().shots.slice(1)] }), script()] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.match(ai.seen[2], /30 tiếng, đọc không kịp/);
  assert.equal(scripts.listFor(1)[0].shots[0].warnings.length, 0);
});

test('lượt soát tự rút lại nghi ngờ thì không chặn', async (t) => {
  const { scripts, ai } = setup(t, { checks: [{ issues: [{ no: 2, reason: 'Xét kỹ thì khớp', wrong: false }] }] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.equal(scripts.listFor(1)[0].problem_count, 0);
  assert.equal(ai.seen.length, 2);
});

test('không soát được thì báo lỗi, không coi là đạt', async (t) => {
  const { scripts } = setup(t, { checks: ['{"ok":true}'] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.equal(scripts.listFor(1)[0].status, 'error');
  assert.match(scripts.listFor(1)[0].error_msg, /không soát được/);
});

test('duyệt tạo tập và phân cảnh; duyệt lại giữ mã cảnh, cảnh thừa bị ẩn; tập bị xoá thì chờ duyệt lại', async (t) => {
  const six = script({ shots: script().shots.toSpliced(2, 0, shot()) });
  const { db, products, scripts } = setup(t, { drafts: [six, script()] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  let s = scripts.approve(1);
  assert.equal(s.status, 'approved');
  const boards = () => db.prepare('SELECT * FROM storyboards WHERE episode_id = ? AND deleted_at IS NULL ORDER BY storyboard_number').all(s.episode_id);
  const first = boards();
  assert.equal(first.length, 6);
  assert.equal(first[1].narration, 'Giấy 5 lớp mềm');
  assert.equal(first[1].duration, 2);
  assert.match(first[0].video_prompt, /Người dẫn: Phụ nữ Việt Nam/);
  assert.equal(JSON.parse(first[0].characters)[0].name, 'Người dẫn');
  const props = (id) => db.prepare('SELECT prop_id FROM storyboard_props WHERE storyboard_id = ?').all(id).map((x) => x.prop_id);
  assert.deepEqual(props(first[0].id), []);
  assert.deepEqual(props(first[1].id), [products.get(1).prop_id]);
  const drama = require('../src/services/dramaService').getDrama(db, s.drama_id);
  const episode = drama.episodes.find((e) => e.id === s.episode_id);
  assert.equal(episode.characters.length, 1);
  assert.equal(episode.scenes.length, 1);

  db.prepare("UPDATE storyboards SET local_path = 'anh.png' WHERE id = ?").run(first[0].id);
  scripts.rewrite(1, 'ngắn hơn');
  assert.throws(() => scripts.approve(1), { code: 'CONFLICT' });
  await scripts.idle();
  const episodeId = s.episode_id;
  s = scripts.approve(1);
  assert.equal(s.episode_id, episodeId);
  assert.deepEqual(boards().map((x) => x.id), first.slice(0, 5).map((x) => x.id));
  assert.equal(boards()[0].local_path, 'anh.png');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM characters').get().n, 1);

  db.prepare("UPDATE episodes SET deleted_at = 'x' WHERE id = ?").run(episodeId);
  assert.equal(scripts.get(1).status, 'review');
  assert.notEqual(scripts.approve(1).episode_id, episodeId);
});

test('viết lại hỏng vẫn giữ bản cũ; mở lại app thì viết tiếp; chưa có nguồn AI thì báo', async (t) => {
  const { db, scripts } = setup(t, { drafts: [script(), new Error('hết lượt'), script({ title: 'Bản mới' })] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  scripts.rewrite(1);
  await scripts.idle();
  assert.deepEqual([scripts.get(1).status, scripts.get(1).title, scripts.get(1).error_msg], ['review', 'Nhà đông người', 'hết lượt']);
  db.prepare("UPDATE product_scripts SET status = 'writing'").run();
  await scripts.resume();
  assert.equal(scripts.get(1).title, 'Bản mới');
  const none = setup(t, { hasSource: () => false });
  assert.throws(() => none.scripts.add({ product_ids: [1] }), /Chưa có nguồn AI/);
});

test('kiểu mở: lưu lại, bản sau không được chọn lại kiểu đã dùng', async (t) => {
  const { scripts, ai, db } = setup(t, { drafts: [script({ hook: 'tinh_huong' }), script({ hook: 'la' })] });
  scripts.add({ product_ids: [1], count: 2 });
  await scripts.idle();
  const writes = ai.seen.filter((p) => p.startsWith('Viết'));
  assert.ok(writes[0].includes('"tinh_huong"') && !writes[1].includes('"tinh_huong"') && writes[1].includes('"cau_thoai"'));
  assert.deepEqual(db.prepare('SELECT data FROM product_scripts ORDER BY id').all().map((x) => JSON.parse(x.data).hook), ['tinh_huong', '']);
});

test('ưu đãi và khan hiếm phải có trong thông tin đã dẫn', () => {
  const facts = [...FACTS, { id: 4, text: 'Miễn ship toàn quốc', use: true }];
  const say = (voice, ids = []) => rules.problemsOf({ voice, text: '', facts: ids, unsupported: '' }, facts);
  assert.match(say('Đang giảm giá, sắp hết rồi')[0], /"giảm giá", "sắp hết"/);
  assert.match(say('Miễn ship nha')[0], /miễn ship/);
  assert.deepEqual(say('Miễn ship nha', [4]), []);
  assert.deepEqual(say('Các bác bấm giỏ hàng xem giá nha'), []);
});

test('sản phẩm chỉ có thông số: tự rút từ mô tả trước khi viết, một lần, không đụng ý bạn đã chọn', async (t) => {
  const spec = [{ id: 1, text: 'Tên tổ chức: Khác', quote: '', source: 'Thông số', group: '', use: true }];
  const prepare = (facts) => {
    const x = setup(t);
    const asked = [];
    const products = createProductService({
      db: x.db, log, storageRoot: os.tmpdir(), reader: { ready: () => false },
      askText: async (p) => { asked.push(p); return JSON.stringify({ facts: [{ text: 'Giấy 5 lớp', quote: 'giấy 5 lớp' }, { text: 'Bịa', quote: 'không có' }] }); },
    });
    x.db.prepare('UPDATE products SET data = ?, facts = ? WHERE id = 1').run(JSON.stringify({ description: 'Khăn giấy 5 lớp mềm' }), JSON.stringify(facts));
    return { products, asked };
  };
  const a = prepare(spec);
  const got = (await a.products.enrich(1)).facts;
  assert.deepEqual(got.filter((f) => f.use).map((f) => [f.id, f.text]), [[2, 'Giấy 5 lớp']]);
  await a.products.enrich(1);
  assert.equal(a.asked.length, 1);
  assert.equal((await prepare(spec).products.enrich(1, new Set([1]))).facts[0].use, true);
  for (const mine of [[{ ...spec[0], use: false }], [{ ...spec[0], source: 'Bạn nhập' }]]) {
    const b = prepare(mine);
    await b.products.enrich(1);
    assert.equal(b.asked.length, 0);
  }
});

test('cảnh mở dài 3 đến 4 giây, cảnh khác tối đa 3 giây, câu hook ngắn thì viết lại', async (t) => {
  const parse = (d) => rules.parseScript(JSON.stringify(script({ shots: script().shots.map((s) => ({ ...s, duration: d })) })), { images: [{ path: 'a' }], facts: FACTS, log }).shots;
  for (const d of [1, 9]) {
    const [hook, ...rest] = parse(d);
    assert.ok(hook.duration >= 3 && hook.duration <= 4);
    assert.ok(rest.every((s) => s.duration >= 1.5 && s.duration <= 3));
  }
  const short = script(); short.shots[0].voice = 'Hết giấy rồi';
  const { scripts, ai } = setup(t, { drafts: [short, script()] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.match(ai.seen[2], /câu hook mới 3 tiếng/);
  const s = scripts.listFor(1)[0];
  const saved = scripts.update(s.id, { shots: s.shots.map((x) => ({ ...x, duration: 4 })) }).shots.map((x) => x.duration);
  assert.deepEqual(saved, [4, 3, 3, 3, 3]);
});

test('hook hoặc chốt yếu thì viết lại một lần, không chặn duyệt', async (t) => {
  const { scripts, ai } = setup(t, { checks: [{ issues: [], weak: [{ no: 1, reason: 'món nào cũng đúng' }, { no: 2, reason: 'ngoài phần chấm' }, { no: 5, reason: 'xét lại thì ổn', wrong: false }] }] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.equal(ai.seen.filter((p) => p.startsWith('Viết')).length, 2);
  assert.match(ai.seen[2], /câu hook còn yếu, món nào cũng đúng/);
  assert.ok(!ai.seen[2].includes('ngoài phần chấm') && !ai.seen[2].includes('xét lại thì ổn'));
  assert.equal(scripts.listFor(1)[0].problem_count, 0);

  const bad = script(); bad.shots.at(-1).voice = 'Giấy mềm lắm nha';
  const b = setup(t, { drafts: [bad, script()] });
  b.scripts.add({ product_ids: [1] });
  await b.scripts.idle();
  assert.match(b.ai.seen[2], /câu chốt phải giục bấm giỏ hàng/);
  assert.equal(b.scripts.listFor(1)[0].shots.at(-1).voice, 'Lau bàn nhẹ nhàng, các bác bấm giỏ hàng');
});

test('phần giữa bám mô tả lấy từ TikTok Shop', async () => {
  const facts = [...FACTS, { id: 4, text: 'Brand: mise', source: 'Thông số', use: true }];
  const product = { title: 'Khăn giấy', images: [{ path: 'a', use: true }], facts, data: { description: 'Giấy 5 lớp mềm\n#giấy #lau' } };
  const off = script({ shots: script().shots.map((s, i) => (i && i < 4 ? { ...s, voice: 'Giấy mise đây', facts: [4] } : s)) });
  const ai = fakeAi([off, script()]);
  const done = await rules.writeScript({ product, askText: ai.askText, log });
  assert.ok(ai.seen[0].includes('Giấy 5 lớp mềm') && !ai.seen[0].includes('#lau'));
  assert.ok(ai.seen[0].includes('2. Giấy 5 lớp (mô tả)') && ai.seen[0].includes('4. Brand: mise\n'));
  assert.match(ai.seen[2], /chưa bám mô tả sản phẩm/);
  assert.equal(done.shots[2].voice, 'Bộ 4 gói 368 tờ');
});

test('quy định TikTok và phân loại hàng có trong lời nhắc viết lẫn lời nhắc soát', async (t) => {
  const { db, scripts, ai } = setup(t);
  db.prepare('UPDATE products SET data = ?').run(JSON.stringify({ variants: [{ name: 'Màu', values: ['Gấu nâu', 'Gấu xanh'] }] }));
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  const { SCRIPT_RULES } = require('../src/services/productPolicy');
  const write = ai.seen.find((x) => x.startsWith('Viết'));
  const check = ai.seen.find((x) => x.startsWith('Với từng cảnh'));
  for (const prompt of [write, check]) {
    assert.ok(prompt.includes(SCRIPT_RULES));
    assert.match(prompt, /Màu: Gấu nâu, Gấu xanh/);
  }
  assert.match(check, /Mô tả hình: Gói khăn giấy trên bàn gỗ/);
});

test('trái quy định TikTok: viết lại một lần, còn thì chặn duyệt tới khi sửa hình', async (t) => {
  const banned = { issues: [], banned: [{ no: 2, reason: 'Hình trước và sau khi dùng', wrong: true }, { no: 3, reason: 'x', wrong: false }] };
  const { scripts, ai } = setup(t, { checks: [banned] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.match(ai.seen.filter((x) => x.startsWith('Viết'))[1], /Trái quy định TikTok: Hình trước và sau khi dùng/);
  const [s] = scripts.listFor(1);
  assert.equal(s.problem_count, 1);
  assert.throws(() => scripts.approve(s.id), /Cảnh 2 cần sửa: Trái quy định TikTok/);
  // Lưu mà không sửa cảnh đó thì vẫn chặn
  assert.equal(scripts.update(s.id, { shots: s.shots.map(() => ({})) }).problem_count, 1);
  const fixed = scripts.update(s.id, { shots: s.shots.map((x, i) => (i === 1 ? { visual: 'Tay cầm gói khăn giấy' } : {})) });
  assert.equal(fixed.problem_count, 0);
  assert.equal(scripts.approve(s.id).status, 'approved');
});

test('nhân vật bị cấm trong mô tả hình chặn duyệt', () => {
  const s = { voice: 'Giấy 5 lớp', text: '', facts: [2], visual: 'Bác sĩ cầm gói giấy' };
  assert.match(rules.problemsOf(s, FACTS)[0], /TikTok cấm nhân vật AI/);
  assert.deepEqual(rules.problemsOf({ ...s, visual: 'Người mẹ cầm gói giấy' }, FACTS), []);
});

test('bài gần giống bài của sản phẩm khác thì viết lại một lần, không chặn duyệt', async (t) => {
  const { scripts, ai } = setup(t, { count: 2 });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  const before = ai.seen.length;
  scripts.add({ product_ids: [2] });
  await scripts.idle();
  const writes = ai.seen.slice(before).filter((x) => x.startsWith('Viết'));
  assert.equal(writes.length, 2);
  assert.match(writes[1], /gần giống bài "Nhà đông người"/);
  assert.equal(scripts.listFor(2)[0].problem_count, 0);
});

test('dùng sai từ kiểu "mặc tất" thì viết lại một lần, không chặn duyệt', async (t) => {
  const { scripts, ai } = setup(t, { checks: [{ issues: [], wording: [{ no: 3, reason: '"mặc tất" phải là "đi tất"', wrong: true }, { no: 4, reason: 'nói vui', wrong: false }] }] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.ok(ai.seen[0].includes('đi tất'));
  assert.match(ai.seen[2], /Cảnh 3 .*dùng từ chưa đúng, "mặc tất" phải là "đi tất"/);
  assert.ok(!ai.seen[2].includes('nói vui'));
  assert.equal(scripts.listFor(1)[0].problem_count, 0);
});

const PICTURES = [
  { path: 'nau.jpg', use: true, main: true, kind: 'sach', look: 'Đôi tất gấu nâu trải phẳng', model: 'gấu nâu' },
  { path: 'xanh.jpg', use: true, main: false, kind: 'sach', look: 'Đôi tất gấu xanh trải phẳng', model: 'gấu xanh' },
  { path: 'nau2.jpg', use: true, main: false, kind: 'su_dung', look: 'Bé đi tất gấu nâu', model: 'gấu nâu' },
];
const socks = { title: 'Tất', data: {}, images: PICTURES, facts: FACTS };
const withImages = (list) => script({ shots: script().shots.map((x, i) => ({ ...x, image: list[i] })) });

test('viết cảnh theo ảnh: AI thấy mô tả và mẫu hàng của từng ảnh, cả lúc viết lẫn lúc soát', async () => {
  const ai = fakeAi([withImages([0, 1, 1, 3, 1])]);
  await rules.writeScript({ product: socks, askText: ai.askText, log });
  assert.match(ai.seen[0], /2\. ảnh sản phẩm rõ\. Mẫu "gấu xanh"\. Đôi tất gấu xanh trải phẳng/);
  assert.match(ai.seen[1], /Ảnh mẫu: Bé đi tất gấu nâu/);
  assert.equal(ai.seen.length, 2);
});

test('trộn hai mẫu hàng: bắt viết lại, vẫn trộn thì đổi ảnh về mẫu dùng nhiều nhất', async () => {
  const ai = fakeAi([withImages([0, 1, 2, 3, 1])]);
  const out = await rules.writeScript({ product: socks, askText: ai.askText, log });
  const writes = ai.seen.filter((p) => p.startsWith('Viết'));
  assert.equal(writes.length, 2);
  assert.match(writes[1], /trộn các mẫu hàng "gấu nâu", "gấu xanh"/);
  assert.deepEqual(out.shots.map((x) => x.image), ['', 'nau.jpg', 'nau.jpg', 'nau2.jpg', 'nau.jpg']);
});

test('mô tả hình không khớp ảnh mẫu thì viết lại, không chặn duyệt', async () => {
  const ai = fakeAi([withImages([0, 1, 1, 3, 1])], [{ issues: [], picture: [{ no: 2, reason: 'ảnh là gấu nâu, cảnh tả gấu xanh', wrong: true }] }, { issues: [] }]);
  const out = await rules.writeScript({ product: socks, askText: ai.askText, log });
  assert.match(ai.seen[2], /không khớp ảnh mẫu, ảnh là gấu nâu/);
  assert.deepEqual(out.shots.flatMap((s) => rules.problemsOf(s, FACTS)), []);
});

test('viết kịch bản: tự xem ảnh trước, xem hỏng thì vẫn viết', async (t) => {
  const { scripts, products } = setup(t, { count: 2 });
  const order = [];
  products.inspect = async (id) => { order.push(id); if (id === 2) throw new Error('hết lượt'); const p = products.get(id); return { ...p, images: p.images.map((x) => ({ ...x, look: 'Đã xem', model: '' })) }; };
  scripts.add({ product_ids: [1, 2] });
  await scripts.idle();
  assert.deepEqual(order, [1, 2]);
  assert.deepEqual([scripts.listFor(1)[0].status, scripts.listFor(2)[0].status], ['review', 'review']);
});

const long = (n) => script({ shots: [script().shots[0], ...Array(n - 2).fill(0).map((_, i) => shot({ type: i % 2 ? 'su_dung' : 'can_canh' })), script().shots[4]] });

test('chọn thời lượng trước khi viết: số cảnh, số tiếng và tổng giây theo mức đã chọn', async (t) => {
  const { scripts, ai } = setup(t, { drafts: [long(10)] });
  scripts.add({ product_ids: [1], length: 30 });
  await scripts.idle();
  const asked = ai.seen.find((p) => p.startsWith('Viết'));
  assert.match(asked, /10 đến 12 cảnh/);
  assert.match(asked, /tổng 26 đến 30 giây/);
  assert.match(asked, /cả bài 104 đến 120 tiếng/);
  const s = scripts.listFor(1)[0];
  assert.equal(s.shots.length, 10);
  assert.deepEqual([s.length, s.min_total, s.max_total], [30, 26, 30]);
  assert.ok(s.total >= 26 && s.total <= 30, `tổng ${s.total}`);
  assert.equal(scripts.approve(s.id).status, 'approved');
});

test('không chọn thời lượng hoặc kịch bản cũ thì vẫn là 12 đến 15 giây, mức lạ bị từ chối', async (t) => {
  const { db, scripts, ai } = setup(t);
  assert.throws(() => scripts.add({ product_ids: [1], length: 99 }), /Thời lượng/);
  assert.equal(scripts.listFor(1).length, 0);
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.match(ai.seen[0], /5 đến 7 cảnh.*tổng 12 đến 15 giây/);
  const s = scripts.listFor(1)[0];
  const { length, ...old } = JSON.parse(db.prepare('SELECT data FROM product_scripts WHERE id = ?').get(s.id).data);
  assert.equal(length, 15);
  db.prepare('UPDATE product_scripts SET data = ? WHERE id = ?').run(JSON.stringify(old), s.id);
  assert.deepEqual([scripts.get(s.id).length, scripts.get(s.id).max_total], [15, 15]);
});

test('viết lại theo thời lượng khác; viết hỏng thì bản cũ vẫn duyệt được theo mức cũ', async (t) => {
  const { scripts, ai } = setup(t, { drafts: [script(), new Error('mất mạng')] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.throws(() => scripts.rewrite(1, '', 7), /Thời lượng/);
  scripts.rewrite(1, '', 20);
  await scripts.idle();
  assert.match(ai.seen.filter((p) => p.startsWith('Viết')).at(-1), /7 đến 9 cảnh.*tổng 18 đến 22 giây/);
  const s = scripts.get(1);
  assert.match(s.error_msg, /mất mạng/);
  assert.equal(s.length, 15);
  assert.equal(scripts.approve(1).status, 'approved');
});

test('bản viết lỗi được chạy lại theo thời lượng vừa chọn', async (t) => {
  const { scripts, ai } = setup(t, { drafts: [new Error('mất mạng'), long(8)] });
  scripts.add({ product_ids: [1] });
  await scripts.idle();
  assert.equal(scripts.get(1).status, 'error');
  scripts.add({ product_ids: [1], length: 20 });
  await scripts.idle();
  assert.match(ai.seen.filter((p) => p.startsWith('Viết')).at(-1), /tổng 18 đến 22 giây/);
  assert.equal(scripts.get(1).length, 20);
});

test('nhận ra câu chốt có vần: tiếng cuối vế đầu cùng vần với tiếng cuối câu, không kể dấu thanh', () => {
  for (const ok of ['Vừa nấu vừa xay, các bác bấm giỏ ngay!', 'Nấu sữa nhẹ nhàng, các bác bấm giỏ hàng!', 'Xay nấu khỏi phiền, các bác bấm giỏ liền!',
    'Mẹ đỡ phải lau, các bác bấm giỏ chọn màu!', 'Quà nhỏ mà quý, bấm giỏ hàng đi']) assert.equal(rules.rhymes(ok), true, ok);
  for (const no of ['Nhỏ mà nấu khỏe thế, các bác bấm giỏ hàng luôn!', 'Mua ngay, bấm giỏ ngay!', 'Các bác bấm giỏ hàng', 'Nhà có hai, các bác bấm giỏ ngay', '']) assert.equal(rules.rhymes(no), false, no);
});

test('câu chốt không vần thì viết lại một lần, không chặn duyệt; "bấm giỏ ngay" vẫn là giục bấm giỏ hàng', async (t) => {
  const flat = script(); flat.shots.at(-1).voice = 'Giấy mềm thế này, các bác bấm giỏ hàng luôn';
  const good = script(); good.shots.at(-1).voice = 'Lau sạch bàn tay, các bác bấm giỏ ngay';
  const a = setup(t, { drafts: [flat, good] });
  a.scripts.add({ product_ids: [1] });
  await a.scripts.idle();
  const writes = a.ai.seen.filter((p) => p.startsWith('Viết'));
  assert.equal(writes.length, 2);
  assert.match(writes[0], /phải vần/);
  assert.match(writes[1], /Cảnh 5 \("Giấy mềm thế này, các bác bấm giỏ hàng luôn"\): câu chốt chưa có vần/);
  assert.equal(a.scripts.listFor(1)[0].shots.at(-1).voice, 'Lau sạch bàn tay, các bác bấm giỏ ngay');

  const b = setup(t, { drafts: [flat] });
  b.scripts.add({ product_ids: [1] });
  await b.scripts.idle();
  assert.equal(b.scripts.listFor(1)[0].status, 'review');
  assert.equal(b.scripts.listFor(1)[0].problem_count, 0);
});
