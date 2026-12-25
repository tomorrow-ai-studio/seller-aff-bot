const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const muse = require('../src/services/museai');
const image = require('../src/services/imageClient');
const video = require('../src/services/videoClient');
const aiConfig = require('../src/services/aiConfigService');
const tts = require('../src/services/ttsService');
const preset = require('../../cau_hinh_trung_chuyen/MuseAI.json');

const log = { info() {}, warn() {}, error() {}, debug() {} };
const cfg = (service_type, model) => ({
  service_type, provider: 'museai', api_protocol: 'museai', base_url: 'https://museai.vn/v1',
  api_key: 'sk-fixture', model: [model], default_model: model,
});
function mockFetch(t, handler) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts = {}) => {
    const call = { url: String(url), method: opts.method || 'GET', headers: opts.headers, body: opts.body ? JSON.parse(opts.body) : null };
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

test('ảnh: luồng tạo ảnh của app đi qua MuseAI', async (t) => {
  const db = configDb();
  t.after(() => db.close());
  aiConfig.createConfig(db, log, { ...cfg('image', 'muse-image-native'), api_protocol: '', name: 'Muse' });
  const calls = mockFetch(t, () => Response.json({ data: [{ url: 'https://cdn.example/a.png' }] }));
  const r = await image.callImageApi(db, log, { prompt: 'con dế', size: '1920x1080', image_gen_id: 1 });
  assert.equal(r.image_url, 'https://cdn.example/a.png');
  assert.equal(calls[0].body.aspect_ratio, '16:9');
});

test('ảnh: gửi đúng tỉ lệ, chất lượng và liên kết tham chiếu công khai', async (t) => {
  const calls = mockFetch(t, () => Response.json({ data: [{ url: 'https://cdn.example/a.png' }] }));
  const r = await muse.generate(cfg('image', 'muse-image-native'), 'image', 'muse-image-native', 'con dế', {
    aspect_ratio: '16:9', reference_image_urls: ['https://cdn.example/ref.png'],
  });
  assert.equal(r.image_url, 'https://cdn.example/a.png');
  assert.equal(calls[0].url, 'https://museai.vn/v1/images/generations');
  assert.equal(calls[0].headers.Authorization, 'Bearer sk-fixture');
  assert.ok(calls[0].headers['Idempotency-Key']);
  assert.equal(calls[0].body.aspect_ratio, '16:9');
  assert.equal(calls[0].body.image_quality, '1K');
  assert.equal(calls[0].body.n, 1);
  assert.deepEqual(calls[0].body.reference_images, [{ url: 'https://cdn.example/ref.png' }]);
});

test('ảnh tham chiếu trên máy được thu nhỏ, không đọc ra ngoài storage', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const storage = path.join(dir, 'storage');
  fs.mkdirSync(storage);
  const noise = (w, h) => sharp({ create: { width: w, height: h, channels: 3, background: '#888', noise: { type: 'gaussian', mean: 128, sigma: 60 } } }).png();
  await noise(2400, 1600).toFile(path.join(storage, 'a.png'));
  await noise(50, 50).toFile(path.join(dir, 'ngoai.png'));
  const calls = mockFetch(t, () => Response.json({ data: [{ url: 'https://cdn.example/a.png' }] }));
  const refs = Array(8).fill('http://localhost:5679/static/a.png');
  const r = await muse.generate(cfg('image', 'muse-image-native'), 'image', 'muse-image-native', 'x', {
    reference_image_urls: refs, storage_local_path: storage,
  });
  assert.ok(r.image_url, r.error);
  assert.equal(calls[0].body.reference_images.length, 8);
  assert.match(calls[0].body.reference_images[0].data_url, /^data:image\/jpeg;base64,/);
  assert.ok(JSON.stringify(calls[0].body).length < 1900000);

  const bad = await muse.generate(cfg('image', 'muse-image-native'), 'image', 'muse-image-native', 'x', {
    reference_image_urls: ['http://localhost:5679/static/../ngoai.png'], storage_local_path: storage,
  });
  assert.match(bad.error, /ảnh tham chiếu/);
  assert.equal(calls.length, 1);
});

test('video: gửi việc ở gốc trang rồi hỏi kết quả theo job_id', async (t) => {
  const c = cfg('video', 'muse-video-10s');
  const calls = mockFetch(t, (call, n) => {
    if (call.method === 'POST') return Response.json({ ok: true, job_id: 'job_1' }, { status: 202 });
    if (n === 2) return Response.json({ ok: true, status: 'running' });
    if (n === 3) return Response.json({ ok: true, status: 'completed', assets: [] });
    return Response.json({ ok: true, status: 'completed', assets: [{ media_type: 'video', signed_download_url: 'https://cdn.example/v.mp4' }] });
  });
  const db = configDb();
  t.after(() => db.close());
  aiConfig.createConfig(db, log, { ...c, name: 'Muse' });
  const sent = await video.callVideoApi(db, log, {
    prompt: 'dế bay', duration: 5.4, aspect_ratio: '9:16', resolution: '1080p',
    image_url: 'https://cdn.example/f.png', video_gen_id: 1,
  });
  assert.equal(sent.task_id, 'job_1');
  assert.equal(calls[0].url, 'https://museai.vn/api/v2/jobs');
  assert.equal(calls[0].body.mode, 'video');
  assert.equal(calls[0].body.duration_sec, 6);
  assert.equal(calls[0].body.aspect_ratio, '9:16');
  assert.equal(calls[0].body.size, '1080x1920');
  assert.equal(calls[0].body.video_quality, '1080p');
  assert.equal(calls[0].body.video_reference_mode, 'ingredients');
  assert.deepEqual(calls[0].body.reference_images, [{ url: 'https://cdn.example/f.png' }]);
  assert.equal(video.resolveVideoProtocol({ ...c, api_protocol: '' }), 'museai');
  const done = await video.pollVideoTask(null, log, 1, 'job_1', c, 10, 1);
  assert.equal(done.video_url, 'https://cdn.example/v.mp4');
  assert.equal(calls[1].url, 'https://museai.vn/v1/jobs/job_1');
});

test('video: máy chủ từ chối cảnh dưới 10 giây thì gửi lại 10 giây đúng một lần', async (t) => {
  const calls = mockFetch(t, (call) => call.body.duration_sec < 10
    ? Response.json({ ok: false, error: { message: 'duration_sec must be 10-60', code: 'invalid_duration' } }, { status: 422 })
    : Response.json({ job_id: 'job_2' }, { status: 202 }));
  const r = await muse.generate(cfg('video', 'muse-video-10s'), 'video', 'muse-video-10s', 'x', { duration: 5 });
  assert.equal(r.task_id, 'job_2');
  assert.deepEqual(calls.map((c) => c.body.duration_sec), [5, 10]);
  assert.notEqual(calls[0].headers['Idempotency-Key'], calls[1].headers['Idempotency-Key']);
});

test('video: lỗi hết tiền giữ nguyên lời báo, không gửi lại', async (t) => {
  const calls = mockFetch(t, () => Response.json({ ok: false, error: { message: 'Không đủ credit' } }, { status: 402 }));
  const r = await muse.generate(cfg('video', 'muse-video-2'), 'video', 'muse-video-2', 'x', { duration: 45 });
  assert.match(r.error, /Không đủ credit/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.duration_sec, 30);
});

test('hỏi kết quả: bỏ qua lỗi tạm thời, dừng khi việc thất bại', async (t) => {
  mockFetch(t, (call, n) => {
    if (n === 1) throw new TypeError('fetch failed');
    if (n === 2) return new Response('bad gateway', { status: 502 });
    return Response.json({ ok: true, status: 'failed', error: 'Nội dung bị từ chối', error_code: 'refused' });
  });
  const r = await muse.poll(cfg('video', 'muse-video-10s'), 'video', 'job_3', 10, 1);
  assert.match(r.error, /Nội dung bị từ chối/);
});

test('kiểm tra kết nối chỉ đọc danh sách mô hình miễn phí', async (t) => {
  let status = 200;
  const calls = mockFetch(t, () => Response.json(status === 200 ? { data: [] } : { ok: false, error: { message: 'Khoá sai' } }, { status }));
  for (const type of ['text', 'image', 'video', 'tts']) await aiConfig.testConnection(cfg(type, 'm'));
  assert.ok(calls.every((c) => c.method === 'GET' && c.url === 'https://museai.vn/v1/models'));
  status = 401;
  await assert.rejects(aiConfig.testConnection(cfg('video', 'm')), /Khoá sai/);
});

test('giọng đọc: để trống giọng thì không gửi giọng của hãng khác', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-tts-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const calls = mockFetch(t, () => new Response(Buffer.from('ID3abc'), { headers: { 'content-type': 'audio/mpeg' } }));
  const out = await tts.synthesize(null, log, { text: 'xin chào', config: cfg('tts', 'muse-tts-1'), storage_base: dir });
  assert.equal(fs.readFileSync(path.join(dir, out.local_path), 'utf8'), 'ID3abc');
  assert.equal(calls[0].url, 'https://museai.vn/v1/audio/speech');
  assert.equal('voice' in calls[0].body, false);
  await tts.synthesize(null, log, { text: 'xin chào', voice_id: 'giong-1', config: cfg('tts', 'muse-tts-1'), storage_base: dir });
  assert.equal(calls[1].body.voice, 'giong-1');
});

test('cấu hình mẫu tạo được và điền đúng endpoint', () => {
  const db = configDb();
  try {
    assert.ok(preset.every((c) => !c.api_key && !c.is_default));
    const expected = {
      text: ['/chat/completions', ''], image: ['/images/generations', ''], storyboard_image: ['/images/generations', ''],
      video: ['/api/v2/jobs', '/jobs/{taskId}'], tts: ['/audio/speech', ''],
    };
    assert.deepEqual(preset.map((c) => c.service_type).sort(), Object.keys(expected).sort());
    for (const c of preset) {
      aiConfig.createConfig(db, log, { ...c, endpoint: '', query_endpoint: '' });
      const [row] = aiConfig.listConfigs(db, c.service_type);
      assert.deepEqual([row.endpoint || '', row.query_endpoint || ''], expected[c.service_type]);
    }
  } finally { db.close(); }
});
