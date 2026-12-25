const test = require('node:test');
const assert = require('node:assert/strict');
const cf = require('../src/services/cloudflareImage');

const A = 'a'.repeat(32);
const B = 'b'.repeat(32);
const C = 'c'.repeat(32);
const base = `https://api.cloudflare.com/client/v4/accounts/${A}/ai`;
const log = { info() {}, warn() {}, error() {} };
const config = (api_key) => ({ base_url: base, api_key });

/** Giả lập Cloudflare: status theo từng Account ID; trả về danh sách tài khoản đã gọi */
function fakeFetch(t, statusByAccount) {
  const calls = [];
  t.mock.method(global, 'fetch', async (url, opts) => {
    const account = /accounts\/([^/]+)/.exec(url)[1];
    calls.push({ account, auth: opts.headers.Authorization });
    const status = statusByAccount[account] || 200;
    const body = status === 200
      ? { success: true, result: { image: 'iVBORxx' } }
      : { success: false, errors: [{ message: 'loi' }] };
    return new Response(JSON.stringify(body), { status });
  });
  return calls;
}
const run = (c) => cf.generate(c, log, { prompt: 'x', model: '@cf/black-forest-labs/flux-1-schnell' });

test('một token đơn vẫn dùng Account ID trong Base URL', async (t) => {
  const calls = fakeFetch(t, {});
  await run(config('tok'));
  assert.deepEqual(calls, [{ account: A, auth: 'Bearer tok' }]);
});

test('nhiều tài khoản được gọi luân phiên, bỏ qua dòng chưa dán token', async (t) => {
  const calls = fakeFetch(t, {});
  const c = config(`${A}:ta\n${B}:tb\n${C}:DAN_TOKEN_VAO_DAY\n`);
  await run(c);
  await run(c);
  await run(c);
  const seq = calls.map((x) => x.account);
  assert.equal(new Set(seq.slice(0, 2)).size, 2);
  assert.equal(seq[2], seq[0]);
  assert.ok(!seq.includes(C));
});

test('tài khoản hết hạn mức thì chuyển sang tài khoản khác', async (t) => {
  const calls = fakeFetch(t, { [A]: 429 });
  const c = config(`${A}:ta\n${B}:tb`);
  for (let i = 0; i < 2; i += 1) assert.ok((await run(c)).image_url);
  assert.ok(calls.some((x) => x.account === A));
  assert.equal(calls.filter((x) => x.account === B).length, 2);
});

test('mọi tài khoản đều lỗi thì báo lỗi, lỗi nội dung thì không thử tiếp', async (t) => {
  const calls = fakeFetch(t, { [A]: 429, [B]: 401 });
  await assert.rejects(run(config(`${A}:ta\n${B}:tb`)), /(429|401)/);
  assert.equal(calls.length, 2);
  calls.length = 0;
  t.mock.restoreAll();
  const again = fakeFetch(t, { [A]: 400, [B]: 400 });
  await assert.rejects(run(config(`${A}:ta\n${B}:tb`)), /400/);
  assert.equal(again.length, 1);
});

test('kiểm tra kết nối thử mọi tài khoản và chỉ ra tài khoản lỗi', async (t) => {
  const calls = fakeFetch(t, { [B]: 401 });
  await assert.rejects(cf.testConnection(config(`${A}:ta\n${B}:tb`)), new RegExp(B.slice(0, 6)));
  assert.equal(calls.length, 2);
});
