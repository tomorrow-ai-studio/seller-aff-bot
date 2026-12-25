const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildVideoUrl, buildQueryUrl, callVideoApi } = require('../src/services/videoClient');

describe('Volcengine Omni endpoint routing', () => {
  const customConfig = {
    provider: 'custom-seedance-relay',
    api_protocol: 'volcengine_omni',
    base_url: 'https://relay.example.com/seedance/api/v3',
  };

  it('uses the Volcengine task endpoints for a custom provider', () => {
    assert.equal(
      buildVideoUrl(customConfig, { defaultEndpoint: '/v1/videos/generations' }),
      'https://relay.example.com/seedance/api/v3/contents/generations/tasks'
    );
    assert.equal(
      buildQueryUrl(customConfig, 'task/42'),
      'https://relay.example.com/seedance/api/v3/contents/generations/tasks/task%2F42'
    );
  });

  it('keeps explicit custom endpoint overrides', () => {
    const config = {
      ...customConfig,
      endpoint: '/custom/create',
      query_endpoint: '/custom/query/{taskId}',
    };
    assert.equal(buildVideoUrl(config), 'https://relay.example.com/seedance/api/v3/custom/create');
    assert.equal(
      buildQueryUrl(config, 'task/42'),
      'https://relay.example.com/seedance/api/v3/custom/query/task%2F42'
    );
  });

  it('does not change OpenAI-compatible custom providers', () => {
    const config = {
      provider: 'custom-relay',
      api_protocol: 'openai',
      base_url: 'https://relay.example.com',
    };
    assert.equal(
      buildVideoUrl(config, { defaultEndpoint: '/v1/videos/generations' }),
      'https://relay.example.com/v1/videos/generations'
    );
    assert.equal(buildQueryUrl(config, 'task-42'), 'https://relay.example.com/video/task/task-42');
  });

  it('một khung đầu, không kèm ảnh tham chiếu thì gửi đúng vai trò khung đầu', async (t) => {
    const bodies = [];
    t.mock.method(globalThis, 'fetch', async (url, opts) => {
      bodies.push(JSON.parse(opts.body));
      return Response.json({ id: 'tac-vu' });
    });
    const db = new (require('better-sqlite3'))(':memory:');
    t.after(() => db.close());
    db.exec(`CREATE TABLE ai_service_configs (id INTEGER PRIMARY KEY, service_type, provider, api_protocol, name, base_url, api_key,
      model, default_model, endpoint, query_endpoint, priority, is_default, is_active, settings, created_at, updated_at, deleted_at)`);
    const log = { info() {}, warn() {}, error() {}, debug() {} };
    require('../src/services/aiConfigService').createConfig(db, log, {
      ...customConfig, service_type: 'video', name: 'Trạm', api_key: 'sk-fixture', model: ['doubao-seedance-2-0'], default_model: 'doubao-seedance-2-0', is_default: true,
    });
    const A = 'https://cdn.example/a.png';
    const B = 'https://cdn.example/b.png';
    const send = (opts) => callVideoApi(db, log, { prompt: 'P', duration: 5, video_gen_id: 1, ...opts });
    await send({ image_url: A, first_frame_url: A });
    await send({ reference_urls: [A] });
    await send({ reference_urls: [A, B] });
    const roles = bodies.map((b) => b.content.filter((c) => c.type === 'image_url').map((c) => c.role));
    assert.deepEqual(roles, [['first_frame'], ['reference_image'], ['reference_image', 'reference_image']]);
  });
});
