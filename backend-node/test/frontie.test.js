const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const frontie = require('../src/services/frontie');
const image = require('../src/services/imageClient');
const video = require('../src/services/videoClient');
const videoService = require('../src/services/videoService');
const aiConfig = require('../src/services/aiConfigService');
const preset = require('../../cau_hinh_trung_chuyen/Frontie.json');

const BASE = 'https://media.frontie.stream/v1';
const log = { info() {}, warn() {}, error() {}, debug() {} };
const cfg = (service_type, model) => ({
  service_type, provider: 'frontie', api_protocol: 'frontie', base_url: BASE,
  api_key: 'sk-fixture', model: [model], default_model: model,
});
function mockFetch(t, handler) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    const call = { url: String(url), method: opts.method || 'GET', headers: opts.headers || {}, body };
    calls.push(call);
    return handler(call, calls.length);
  });
  return calls;
}
function configDb() {
  const db = new (require('better-sqlite3'))(':memory:');
  db.exec(`CREATE TABLE ai_service_configs (
    id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key, model,
    default_model, endpoint, query_endpoint, priority, is_default, is_active, settings,
    created_at, updated_at, deleted_at)`);
  return db;
}
async function storageWith(t, ...names) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frontie-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = path.join(dir, 'storage');
  fs.mkdirSync(storage);
  for (const n of [...names, '../ngoai.png']) {
    await sharp({ create: { width: 64, height: 36, channels: 3, background: '#888' } }).png().toFile(path.join(storage, n));
  }
  return storage;
}
const queued = () => Response.json({ id: 'task_1', status: 'queued' });
const make = (model, opts) => frontie.generate(cfg('video', model), 'video', model, 'dế bay', opts);
const A = 'https://cdn.example/a.png';
const B = 'https://cdn.example/b.png';

test('video toàn năng: tải ảnh trên máy lên rồi gửi chế độ r2v đủ các ảnh', async (t) => {
  const storage = await storageWith(t, 'canh.png', 'men.png');
  const db = configDb();
  t.after(() => db.close());
  aiConfig.createConfig(db, log, { ...cfg('video', 'meta/muse-video-2-economy'), api_protocol: '', name: 'Frontie' });
  let n = 0;
  const calls = mockFetch(t, (c) => c.url.endsWith('/media/upload') ? Response.json({ uri: 'frontie-media://v1/' + (++n) }) : queued());
  const r = await video.callVideoApi(db, log, {
    prompt: 'dế bay', duration: 5.4, aspect_ratio: '9:16', resolution: '1080p', video_gen_id: 1,
    reference_urls: ['http://localhost:5679/static/canh.png', '/static/men.png', A], storage_local_path: storage,
  });
  assert.equal(r.task_id, 'task_1', r.error);
  const uploads = calls.filter((c) => c.url === BASE + '/media/upload');
  assert.equal(uploads.length, 2);
  assert.equal(uploads[0].body.get('model'), 'meta/muse-video-2-economy');
  assert.equal(uploads[0].body.get('file').type, 'image/jpeg');
  const sent = calls.at(-1);
  assert.equal(sent.url, BASE + '/videos');
  assert.equal(sent.headers.Authorization, 'Bearer sk-fixture');
  assert.ok(sent.headers['Idempotency-Key']);
  assert.equal(sent.body.image_urls.length, 3);
  assert.equal(sent.body.image_urls[2], A);
  delete sent.body.image_urls;
  assert.deepEqual(sent.body, {
    model: 'meta/muse-video-2-economy', prompt: 'dế bay', mode: 'r2v', aspect_ratio: '9:16', resolution: '720p', duration: 6,
  });
});

test('video: một ảnh tham chiếu vẫn là r2v, có khung đầu thì là i2v hoặc startend', async (t) => {
  const calls = mockFetch(t, queued);
  await make('meta/muse-video-2', {});
  await make('meta/muse-video-2', { reference_urls: [A] });
  await make('meta/muse-video-2', { first_frame_url: A, last_frame_url: B, reference_urls: [A, B] });
  await make('klingai/kling-4.0', { first_frame_url: A, last_frame_url: B, reference_urls: [A, B] });
  await make('runway/gen-4.5', { reference_urls: [A, B] });
  assert.deepEqual(calls.map((c) => [c.body.mode, c.body.image_urls, c.body.first_frame, c.body.last_frame]), [
    ['t2v', undefined, undefined, undefined],
    ['r2v', [A], undefined, undefined],
    ['i2v', [A], undefined, undefined],
    ['startend', undefined, A, B],
    ['i2v', [A], undefined, undefined],
  ]);
});

test('video: đưa thời lượng, tỉ lệ, độ phân giải, số ảnh về mức mô hình nhận', async (t) => {
  const calls = mockFetch(t, queued);
  const many = Array.from({ length: 8 }, (_, i) => `https://cdn.example/${i}.png`);
  await make('google/veo-3.1-lite', { duration: 5, aspect_ratio: '4:3', resolution: '720p', reference_urls: many });
  await make('runway/gen-4.5', { duration: 6, aspect_ratio: '9:16', resolution: '720p' });
  await make('minimax/hailuo-3', { duration: 9, aspect_ratio: '9:16', resolution: '720p' });
  await make('minimax/hailuo-2.3', { duration: 9, aspect_ratio: '9:16' });
  await make('meta/muse-video-2-economy', { duration: 90 });
  await make('hang-moi/model-la', { duration: 7, aspect_ratio: '5:4', resolution: '1080p' });
  const shape = calls.map(({ body: b }) => [b.duration, b.aspect_ratio, b.resolution]);
  assert.deepEqual(shape, [
    [8, '16:9', '1080p'],
    [8, '9:16', undefined],
    [12, undefined, undefined],
    [undefined, undefined, '1080p'],
    [30, undefined, '720p'],
    [7, '5:4', '1080p'],
  ]);
  assert.equal(calls[0].body.image_urls.length, 3);
});

test('video: mất kết nối thì gửi lại đúng một lần với cùng mã chống trùng', async (t) => {
  let down = 1;
  const calls = mockFetch(t, () => { if (down-- > 0) throw new TypeError('fetch failed'); return queued(); });
  assert.equal((await make('meta/muse-video-2', {})).task_id, 'task_1');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key']);
  down = 5;
  const r = await make('meta/muse-video-2', {});
  assert.equal(calls.length, 4);
  assert.match(r.error, /trừ tiền hai lần/);
});

test('video: báo lỗi khi bị từ chối hoặc hỏng ngay lúc tạo', async (t) => {
  const answers = [
    Response.json({ id: 'x', status: 'failed', error: { code: 'video_generation_failed', message: 'Ảnh bị từ chối' } }),
    Response.json({ code: 'insufficient_user_quota', message: 'Hết credit' }, { status: 403 }),
  ];
  const calls = mockFetch(t, () => answers.shift());
  assert.match((await make('meta/muse-video-2', {})).error, /Ảnh bị từ chối/);
  assert.match((await make('meta/muse-video-2', {})).error, /Hết credit/);
  assert.equal(calls.length, 2);
});

test('hỏi kết quả: bỏ qua lỗi tạm thời, xong thì trả địa chỉ tải cần khoá', async (t) => {
  const c = cfg('video', 'meta/muse-video-2');
  const calls = mockFetch(t, (call, n) => {
    if (n === 1) throw new TypeError('fetch failed');
    if (n === 2) return new Response('bad gateway', { status: 502 });
    if (n === 3) return Response.json({ id: 'task_1', status: 'unknown' });
    return Response.json({ id: 'task_1', status: 'completed' });
  });
  const r = await video.pollVideoTask(null, log, 1, 'task_1', c, 10, 1);
  assert.equal(calls[0].url, BASE + '/videos/task_1');
  assert.equal(r.video_url, BASE + '/videos/task_1/content');
  assert.equal(video.needsAuthenticatedVideoDownload(c, 'frontie', r.video_url), true);
});

test('hỏi kết quả: việc thất bại hoặc không tồn tại thì dừng', async (t) => {
  const answers = [
    Response.json({ status: 'failed', error: { message: 'Quá thời gian' } }),
    Response.json({ code: 'task_not_exist', message: 'task_not_exist' }, { status: 400 }),
  ];
  mockFetch(t, () => answers.shift());
  const c = cfg('video', 'm');
  assert.match((await frontie.poll(c, 'video', 'a', 5, 1)).error, /Quá thời gian/);
  assert.match((await frontie.poll(c, 'video', 'b', 5, 1)).error, /task_not_exist/);
});

test('ảnh: luồng của app tạo ảnh mới, đổi tỉ lệ về mức mô hình nhận', async (t) => {
  const db = configDb();
  t.after(() => db.close());
  aiConfig.createConfig(db, log, { ...cfg('image', 'openai/gpt-image-2-economy'), api_protocol: '', name: 'Frontie' });
  const calls = mockFetch(t, () => Response.json({ data: [{ url: A }] }));
  const r = await image.callImageApi(db, log, { prompt: 'con dế', size: '1920x1080', image_gen_id: 1 });
  assert.equal(r.image_url, A, r.error);
  assert.equal(calls[0].url, BASE + '/images/generations');
  assert.equal(calls[0].body.aspect_ratio, '3:2');
  assert.equal('n' in calls[0].body, false);
});

test('ảnh: có ảnh tham chiếu trên máy thì gửi tệp, ảnh công khai thì gửi liên kết', async (t) => {
  const storage = await storageWith(t, 'a.png', 'b.png');
  const calls = mockFetch(t, () => Response.json({ data: [{ url: A }] }));
  const model = 'google/gemini-3.1-flash-image';
  const go = (refs) => frontie.generate(cfg('image', model), 'image', model, 'x', {
    aspect_ratio: '16:9', reference_image_urls: refs, storage_local_path: storage,
  });
  assert.ok((await go(['a.png', '/static/b.png'])).image_url);
  assert.equal(calls[0].url, BASE + '/images/edits');
  assert.equal(calls[0].body.getAll('image[]').length, 2);
  assert.equal(calls[0].body.get('aspect_ratio'), '16:9');
  assert.equal(calls[0].headers['Content-Type'], undefined);
  await go(['a.png']);
  assert.ok(calls[1].body.get('image'));
  await go([A]);
  assert.deepEqual(calls[2].body.image_urls, [A]);

  const bad = await go(['http://localhost:5679/static/../ngoai.png']);
  assert.match(bad.error, /ảnh tham chiếu/);
  assert.equal(calls.length, 3);
});

test('dịch vụ video giữ khung đầu/cuối cho Frontie dù có ảnh tham chiếu', () => {
  const row = { image_url: A, first_frame_url: A, last_frame_url: B };
  assert.deepEqual(videoService.framesForProvider({ provider: 'frontie' }, row, [A, B]), row);
  assert.deepEqual(videoService.framesForProvider({ provider: 'x', api_protocol: 'frontie' }, row, [A]), row);
  assert.deepEqual(videoService.framesForProvider({ provider: 'dashscope' }, row, [A]), row);
  assert.deepEqual(videoService.framesForProvider({ provider: 'museai' }, row, []), row);
  assert.deepEqual(videoService.framesForProvider({ provider: 'museai' }, row, [A]), {
    image_url: undefined, first_frame_url: undefined, last_frame_url: undefined,
  });
});

test('kiểm tra kết nối chỉ đọc danh sách mô hình miễn phí', async (t) => {
  let status = 200;
  const calls = mockFetch(t, () => Response.json(status === 200 ? { data: [] } : { error: { message: 'Invalid token' } }, { status }));
  for (const type of ['text', 'image', 'video']) await aiConfig.testConnection(cfg(type, 'm'));
  assert.ok(calls.every((c) => c.method === 'GET' && c.url === BASE + '/models'));
  status = 401;
  await assert.rejects(aiConfig.testConnection(cfg('video', 'm')), /Invalid token/);
});

test('cấu hình mẫu tạo được và điền đúng endpoint', () => {
  const db = configDb();
  try {
    assert.ok(preset.every((c) => !c.api_key && !c.is_default));
    const expected = {
      text: ['/chat/completions', ''], image: ['/images/generations', ''], storyboard_image: ['/images/generations', ''],
      video: ['/videos', '/videos/{taskId}'],
    };
    assert.deepEqual(preset.map((c) => c.service_type).sort(), Object.keys(expected).sort());
    for (const c of preset) {
      aiConfig.createConfig(db, log, { ...c, endpoint: '', query_endpoint: '' });
      const [row] = aiConfig.listConfigs(db, c.service_type);
      assert.deepEqual([row.endpoint || '', row.query_endpoint || ''], expected[c.service_type]);
    }
  } finally { db.close(); }
});

test('lỗi có lời nhắn vẫn kèm mã HTTP để hàng chờ biết có thể đã bị trừ tiền', async (t) => {
  const { classify } = require('../src/services/productMediaService');
  let status = 502;
  mockFetch(t, () => Response.json({ error: { message: 'Bad gateway' } }, { status }));
  const makeImage = () => frontie.generate(cfg('image', 'openai/gpt-image-2'), 'image', 'openai/gpt-image-2', 'dế', {});
  const all = async () => [(await makeImage()).error, (await make('meta/muse-video-2', {})).error];
  assert.deepEqual((await all()).map(classify), ['ask', 'ask']);
  status = 402;
  assert.deepEqual((await all()).map(classify), ['stop', 'stop']);
  status = 429;
  assert.deepEqual((await all()).map(classify), ['safe', 'safe']);
  status = 400;
  assert.deepEqual((await all()).map(classify), ['new', 'new']);
});

test('việc tạo ảnh hỏng phía Frontie thì gửi lại bằng mã mới, tối đa 3 lần; lỗi khác không gửi lại', async (t) => {
  const { classify } = require('../src/services/productMediaService');
  const failed = { error: { message: 'The image generation did not return a usable image. (request id: x)' } };
  let okAt = 2;
  let body = failed;
  const calls = mockFetch(t, (_, n) => (n === okAt ? Response.json({ data: [{ url: 'https://cdn.example/a.png' }] }) : Response.json(body, { status: 400 })));
  const make = () => frontie.generate(cfg('image', 'openai/gpt-image-2-economy'), 'image', 'openai/gpt-image-2-economy', 'dế', {});
  assert.equal((await make()).image_url, 'https://cdn.example/a.png');
  assert.equal(calls.length, 2);
  assert.notEqual(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key']);
  okAt = 0;
  const { error } = await make();
  assert.equal(calls.length, 5);
  assert.match(error, /đã thử 3 lần.*HTTP 400/);
  assert.equal(classify(error), 'new');
  body = { error: { message: 'unsupported field', code: 'unsupported_image_request' } };
  await make();
  assert.equal(calls.length, 6);
});

test('biết mỗi mô hình video làm được tối đa bao nhiêu giây', () => {
  const { maxVideoSeconds } = require('../src/services/frontie');
  assert.equal(maxVideoSeconds('meta/muse-video-2-economy'), 30);
  assert.equal(maxVideoSeconds('runway/gen-4.5'), 10);
  assert.equal(maxVideoSeconds('la/khong-biet'), undefined);
});
