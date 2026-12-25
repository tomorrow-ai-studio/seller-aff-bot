const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const videoClient = require('../src/services/videoClient');
const aiConfigService = require('../src/services/aiConfigService');

const originalListConfigs = aiConfigService.listConfigs;
const originalFetch = global.fetch;

const noopLog = { info() {}, warn() {}, error() {}, debug() {} };

function makeSoraConfig(overrides = {}) {
  return {
    id: 1,
    service_type: 'video',
    is_active: true,
    is_default: true,
    provider: 'agnes',
    api_protocol: 'sora',
    base_url: 'https://gateway.example.com/v1',
    api_key: 'test-key',
    model: ['sora-2'],
    default_model: 'sora-2',
    ...overrides,
  };
}

function extractMultipartField(bodyBuffer, fieldName) {
  const text = Buffer.from(bodyBuffer).toString('latin1');
  const pattern = new RegExp('name="' + fieldName + '"\\r\\n\\r\\n([^\\r\\n]+)\\r\\n');
  const m = text.match(pattern);
  return m ? m[1] : null;
}

async function captureSoraSubmission(opts) {
  let captured = null;
  global.fetch = async (url, options) => {
    captured = { url: String(url), body: options.body, headers: options.headers };
    return {
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: 'task-1', status: 'processing' }),
    };
  };
  const result = await videoClient.callVideoApi(null, noopLog, {
    prompt: 'khung phân cảnh thử',
    model: 'sora-2',
    duration: 8,
    video_gen_id: 1,
    ...opts,
  });
  return { result, captured };
}

describe('Giao thức tương thích Sora gửi kích thước theo tỉ lệ yêu cầu (issue #81)', () => {
  beforeEach(() => {
    aiConfigService.listConfigs = () => [makeSoraConfig()];
  });

  afterEach(() => {
    aiConfigService.listConfigs = originalListConfigs;
    global.fetch = originalFetch;
  });

  const expectedSizes = {
    '9:16': '720x1280',
    '3:4': '720x960',
    '1:1': '1024x1024',
    '16:9': '1280x720',
    '4:3': '960x720',
    '21:9': '1680x720',
  };

  for (const [ratio, expected] of Object.entries(expectedSizes)) {
    it(`gửi ${ratio} thì size trong multipart là ${expected}`, async () => {
      const { result, captured } = await captureSoraSubmission({ aspect_ratio: ratio });
      assert.equal(result.error, undefined);
      assert.equal(result.task_id, 'task-1');
      assert.match(captured.url, /\/videos$/);
      assert.equal(extractMultipartField(captured.body, 'size'), expected);
    });
  }

  it('không chỉ định tỉ lệ thì giữ mặc định dọc 720x1280', async () => {
    const { result, captured } = await captureSoraSubmission({ aspect_ratio: '' });
    assert.equal(result.task_id, 'task-1');
    assert.equal(extractMultipartField(captured.body, 'size'), '720x1280');
  });

  it('tỉ lệ rộng cao của mỗi mục sizeMap khớp với khoá, tránh lệch trở lại', () => {
    for (const [ratio, size] of Object.entries(expectedSizes)) {
      const [w, h] = size.split('x').map(Number);
      const [rw, rh] = ratio.split(':').map(Number);
      const diff = Math.abs(w / h - rw / rh);
      assert.ok(
        diff <= 0.01,
        `${ratio} -> ${size}: tỷ lệ khung ${w}/${h}=${(w / h).toFixed(4)} lệch ${(rw / rh).toFixed(4)} vượt quá 0.01`
      );
    }
  });
});
