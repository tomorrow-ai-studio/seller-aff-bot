const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');

const imageClient = require('../src/services/imageClient');
const { testConnection } = require('../src/services/aiConfigService');

const realFetch = global.fetch;
const BASE = 'https://api.cloudflare.com/client/v4/accounts/abc123/ai';
const config = { provider: 'cloudflare', base_url: BASE, api_key: 'cf-test' };
const log = { info() {}, warn() {}, error() {} };

function fakeFetch(status, json) {
  const calls = [];
  global.fetch = async (url, opts) => {
    calls.push({ url: String(url), opts });
    return new Response(JSON.stringify(json), { status });
  };
  return calls;
}

describe('Cloudflare Workers AI image', () => {
  afterEach(() => { global.fetch = realFetch; });

  it('FLUX.2 klein: multipart with aspect-preserving size and shrunken references', async () => {
    const big = await sharp({ create: { width: 1200, height: 800, channels: 3, background: '#f00' } }).png().toBuffer();
    const calls = fakeFetch(200, { success: true, result: { image: '/9j/AAAA' } });
    const out = await imageClient.callCloudflareImageApi(config, log, {
      prompt: 'hero',
      model: '@cf/black-forest-labs/flux-2-klein-4b',
      size: '2560x1440',
      reference_image_urls: ['data:image/png;base64,' + big.toString('base64')],
    });
    assert.equal(out.image_url, 'data:image/jpeg;base64,/9j/AAAA');
    assert.equal(calls[0].url, BASE + '/run/@cf/black-forest-labs/flux-2-klein-4b');
    assert.equal(calls[0].opts.headers.Authorization, 'Bearer cf-test');
    const form = calls[0].opts.body;
    assert.equal(form.get('prompt'), 'hero');
    assert.equal(form.get('width'), '1920');
    assert.equal(form.get('height'), '1080');
    const meta = await sharp(Buffer.from(await form.get('input_image_0').arrayBuffer())).metadata();
    assert.ok(meta.width < 512 && meta.height < 512);
  });

  it('FLUX.1 schnell: JSON body with prompt and steps only', async () => {
    const calls = fakeFetch(200, { success: true, result: { image: '/9j/BBBB' } });
    const out = await imageClient.callCloudflareImageApi(config, log, {
      prompt: 'x'.repeat(3000), model: '@cf/black-forest-labs/flux-1-schnell', size: '1792x1024',
    });
    assert.equal(out.image_url, 'data:image/jpeg;base64,/9j/BBBB');
    const body = JSON.parse(calls[0].opts.body);
    assert.deepEqual(Object.keys(body).sort(), ['prompt', 'steps']);
    assert.equal(body.prompt.length, 2048);
  });

  it('reports Cloudflare error messages', async () => {
    fakeFetch(429, { success: false, errors: [{ code: 3036, message: 'daily free allocation used' }] });
    const out = await imageClient.callCloudflareImageApi(config, log, { prompt: 'a' });
    assert.match(out.error, /429.*daily free allocation used/);
  });

  it('asks for the Account ID when the placeholder is left in base_url', async () => {
    const calls = fakeFetch(200, {});
    const out = await imageClient.callCloudflareImageApi(
      { ...config, base_url: BASE.replace('abc123', 'ACCOUNT_ID') }, log, { prompt: 'a' }
    );
    assert.match(out.error, /Account ID/);
    assert.equal(calls.length, 0);
  });

  it('connection test lists models without generating anything', async () => {
    const calls = fakeFetch(200, { success: true, result: [] });
    await testConnection({ provider: 'cloudflare', base_url: BASE, api_key: 'cf-test', service_type: 'image' });
    assert.equal(calls[0].url, BASE + '/models/search?per_page=1');

    fakeFetch(401, { success: false, errors: [{ message: 'Authentication error' }] });
    await assert.rejects(
      testConnection({ provider: 'cloudflare', base_url: BASE, api_key: 'bad', service_type: 'image' }),
      /Authentication error/
    );
  });
});
