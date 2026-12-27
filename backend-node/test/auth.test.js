const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');
const Database = require('better-sqlite3');
const express = require('express');
const { createAuth, safeNext } = require('../src/auth');
const { requireLocal } = require('../src/routes/chatgpt');

const PASSWORD = 'mat-khau-du-dai-1';
const log = { info() {}, warn() {} };

async function start(t, opts = {}) {
  const db = opts.db || new Database(':memory:');
  const app = express();
  createAuth({ db, log, password: PASSWORD, ...opts }).install(app);
  app.get('/api/v1/ai-configs', (_req, res) => res.json({ key: 'bi-mat' }));
  app.post('/api/v1/ai-configs', (_req, res) => res.json({ ok: true }));
  app.get('/api/v1/products', requireLocal, (_req, res) => res.json({ ok: true }));
  app.get('/static/a.jpg', (_req, res) => res.send('anh'));
  app.get('*', (_req, res) => res.send('trang'));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  t.after(() => server.close());
  // Dùng http thay fetch để đặt được Host như khi đi qua tên miền
  const call = (method, path, { headers = {}, body } = {}) => new Promise((resolve, reject) => {
    const req = http.request({ port: server.address().port, host: '127.0.0.1', method, path, headers: { Host: 'app.example', ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on('error', reject);
    req.end(body);
  });
  const login = (password = PASSWORD, headers = {}, next = '/') => call('POST', '/login', {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://app.example', ...headers },
    body: new URLSearchParams({ password, next }).toString(),
  });
  const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];
  return { call, login, cookieOf, db };
}

test('chưa đăng nhập thì không vào được API, file hay trang', async (t) => {
  const { call } = await start(t);
  for (const path of ['/api/v1/ai-configs', '/API/v1/ai-configs', '/static/a.jpg', '/api/v1/products']) {
    const res = await call('GET', path);
    assert.equal(res.status, 401, path);
    assert.equal(res.headers['x-login-required'], '1');
    assert.doesNotMatch(res.text, /bi-mat|anh$/);
  }
  assert.equal((await call('POST', '/api/v1/ai-configs')).status, 401);
  const page = await call('GET', '/film/3?tab=1');
  assert.equal(page.status, 303);
  assert.equal(page.headers.location, '/login?next=' + encodeURIComponent('/film/3?tab=1'));
  assert.equal((await call('GET', '/health')).status, 200);
});

test('đăng nhập đúng thì vào được, kể cả phần chỉ dành cho máy đang chạy app', async (t) => {
  const { call, login, cookieOf } = await start(t);
  const res = await login(PASSWORD, { 'X-Forwarded-Proto': 'https' }, '/film/3');
  assert.equal(res.status, 303);
  assert.equal(res.headers.location, '/film/3');
  assert.match(res.headers['set-cookie'][0], /HttpOnly; SameSite=Strict; .*Secure/);
  const Cookie = cookieOf(res);
  assert.match((await call('GET', '/api/v1/ai-configs', { headers: { Cookie } })).text, /bi-mat/);
  assert.equal((await call('GET', '/api/v1/products', { headers: { Cookie } })).status, 200);
  assert.match((await call('GET', '/static/a.jpg', { headers: { Cookie } })).headers['cache-control'], /private/);
});

test('đi qua proxy bằng http thì chuyển sang https và không nhận mật khẩu', async (t) => {
  const { call, login, cookieOf, db } = await start(t);
  const plain = { 'X-Forwarded-Proto': 'http' };
  const page = await call('GET', '/login?next=%2Ffilm%2F3', { headers: plain });
  assert.equal(page.status, 308);
  assert.equal(page.headers.location, 'https://app.example/login?next=%2Ffilm%2F3');
  assert.equal(page.headers['strict-transport-security'], undefined);
  const sent = await login(PASSWORD, plain);
  assert.equal(sent.status, 403);
  assert.equal(sent.headers['set-cookie'], undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM app_sessions').get().n, 0);
  const Cookie = cookieOf(await login());
  assert.equal((await call('GET', '/api/v1/ai-configs', { headers: { ...plain, Cookie } })).status, 308);
  assert.equal((await call('GET', '/health', { headers: plain })).status, 200);
  assert.match((await call('GET', '/login', { headers: { 'X-Forwarded-Proto': 'https' } })).headers['strict-transport-security'], /max-age=\d+/);
  const local = await call('GET', '/login');
  assert.equal(local.status, 200);
  assert.equal(local.headers['strict-transport-security'], undefined);
});

test('trang khác không mượn được phiên', async (t) => {
  const { call, login, cookieOf } = await start(t);
  const Cookie = cookieOf(await login());
  const bad = { Cookie, Origin: 'https://xau.example' };
  assert.equal((await call('POST', '/api/v1/ai-configs', { headers: bad })).status, 403);
  assert.equal((await call('GET', '/api/v1/products', { headers: { Cookie, 'Sec-Fetch-Site': 'same-site' } })).status, 403);
  assert.equal((await login(PASSWORD, { Origin: 'https://xau.example' })).status, 403);
  assert.equal((await call('POST', '/api/v1/ai-configs', { headers: { Cookie, Origin: 'https://app.example' } })).status, 200);
});

test('sai nhiều lần thì bị khóa, hết 15 phút thì mở lại', async (t) => {
  let time = 1e12;
  const { login } = await start(t, { now: () => time });
  const from = (ip) => ({ 'CF-Connecting-IP': ip });
  for (let i = 0; i < 10; i++) assert.equal((await login('sai', from('1.1.1.1'))).status, 401);
  assert.equal((await login(PASSWORD, from('1.1.1.1'))).status, 429);
  assert.equal((await login(PASSWORD, from('2.2.2.2'))).status, 303);
  time += 16 * 60 * 1000;
  assert.equal((await login(PASSWORD, from('1.1.1.1'))).status, 303);
});

test('đăng xuất, hết hạn hoặc đổi mật khẩu đều làm phiên mất hiệu lực', async (t) => {
  let time = 1e12;
  const first = await start(t, { now: () => time });
  const get = (s, Cookie) => s.call('GET', '/api/v1/ai-configs', { headers: { Cookie } }).then((r) => r.status);
  const out = first.cookieOf(await first.login());
  assert.equal((await first.call('POST', '/api/v1/auth/logout', { headers: { Cookie: out } })).status, 200);
  assert.equal(await get(first, out), 401);

  const kept = first.cookieOf(await first.login());
  const restarted = await start(t, { db: first.db, now: () => time });
  assert.equal(await get(restarted, kept), 200, 'khởi động lại vẫn giữ phiên');
  time += 8 * 86400000;
  assert.equal(await get(restarted, kept), 401);

  const old = restarted.cookieOf(await restarted.login());
  const changed = await start(t, { db: first.db, password: 'mat-khau-moi-hoan-toan', now: () => time });
  assert.equal(await get(changed, old), 401);
});

test('không đặt mật khẩu thì tắt, bắt buộc mà thiếu hoặc quá ngắn thì không chạy', async (t) => {
  const { call } = await start(t, { password: '' });
  assert.equal((await call('GET', '/api/v1/ai-configs')).status, 200);
  assert.equal((await call('GET', '/api/v1/products')).status, 403, 'vẫn chỉ mở cho máy đang chạy app');
  assert.match((await call('GET', '/api/v1/auth/status')).text, /"enabled":false/);
  const db = new Database(':memory:');
  assert.throws(() => createAuth({ db, log, password: '', required: true }), /APP_PASSWORD/);
  assert.throws(() => createAuth({ db, log, password: 'ngan' }), /12 ký tự/);
});

test('chỉ quay về trang trong app và không chèn được mã vào trang đăng nhập', async (t) => {
  for (const bad of ['//xau.example', '/\\xau.example', 'https://xau.example', '/\t/xau.example', '', undefined]) assert.equal(safeNext(bad), '/', String(bad));
  assert.equal(safeNext('/film/3?a=1#b'), '/film/3?a=1#b');
  const { call } = await start(t);
  assert.doesNotMatch((await call('GET', '/login?next=' + encodeURIComponent('/"><script>x</script>'))).text, /<script>/);
});
