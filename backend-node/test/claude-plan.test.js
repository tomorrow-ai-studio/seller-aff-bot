const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const plan = require('../src/services/claudePlan');
const routes = require('../src/routes/claude');
const aiClient = require('../src/services/aiClient');

// Lệnh claude giả: ghi lại tham số, môi trường, đầu vào rồi phát sự kiện stream-json.
const FAKE_CLI = `
const fs = require('fs');
const args = process.argv.slice(2);
if (args.includes('login')) {
  console.log("If the browser didn't open, visit: https://claude.test/oauth?state=x");
  process.stdout.write('Paste code here if prompted > ');
  require('readline').createInterface({ input: process.stdin }).once('line', (code) => {
    if (code !== 'ma-dung') {
      console.log('Login failed: Request failed with status code 400');
      process.exit(1);
    }
    fs.writeFileSync(process.env.FAKE_LOGIN, 'ok');
    process.exit(0);
  });
  return;
}
if (args.includes('auth')) {
  // Như CLI thật: nếu còn đọc settings người dùng (proxy) thì không thấy đăng nhập claude.ai.
  const isolated = args[args.indexOf('--setting-sources') + 1] === '';
  const loggedIn = !process.env.FAKE_LOGIN || fs.existsSync(process.env.FAKE_LOGIN);
  console.log(JSON.stringify({ loggedIn, authMethod: isolated ? 'claude.ai' : 'oauth_token', email: 'a@b.test', subscriptionType: 'pro' }));
  process.exit(0);
}
const input = fs.readFileSync(0, 'utf8');
const system = args.includes('--system-prompt-file') ? fs.readFileSync(args[args.indexOf('--system-prompt-file') + 1], 'utf8') : '';
fs.writeFileSync(process.env.FAKE_LOG, JSON.stringify({ args, input, system, env: process.env }));
const emit = (event) => console.log(JSON.stringify(event));
if (input.includes('HET_HAN')) {
  emit({ type: 'result', subtype: 'success', is_error: true, result: 'Failed to authenticate: OAuth session expired and could not be refreshed' });
  process.exit(1);
}
if (input.includes('GAY_LOI')) {
  emit({ type: 'result', subtype: 'success', is_error: true, result: 'Đã chạm giới hạn' });
  process.exit(1);
}
for (const text of ['Xin ', 'chào']) {
  emit({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } });
}
emit({ type: 'result', subtype: 'success', is_error: false, result: 'Xin chào' });
`;

test('Gói Claude: bật, tạo văn bản qua lệnh claude, rồi tắt', async (t) => {
  const previous = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localminidrama-claude-test-'));
  fs.mkdirSync(path.join(temp, 'configs'));
  fs.copyFileSync(path.join(__dirname, '../configs/config.yaml'), path.join(temp, 'configs/config.yaml'));
  const cli = path.join(temp, 'claude.js');
  const logFile = path.join(temp, 'log.json');
  fs.writeFileSync(cli, FAKE_CLI);
  const saved = { ...process.env };
  process.env.CLAUDE_CLI_PATH = cli;
  process.env.FAKE_LOG = logFile;
  process.env.ANTHROPIC_BASE_URL = 'http://127.0.0.1:1/proxy';
  process.env.ANTHROPIC_API_KEY = 'khoa-thu';
  process.chdir(temp);
  t.after(() => {
    process.chdir(previous);
    for (const key of ['CLAUDE_CLI_PATH', 'FAKE_LOG', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_API_KEY']) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const app = express();
  app.use(express.json());
  const router = express.Router();
  routes.register(router);
  app.use(router);
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => server.close());
  const post = (url, body = {}, headers = {}) => fetch('http://127.0.0.1:' + server.address().port + url, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });

  assert.equal(plan.enabled(), false);
  assert.equal((await post('/claude/enable', {}, { Origin: 'https://example.com' })).status, 403);
  const status = (await (await post('/claude/enable', { model: 'opus' })).json()).data;
  assert.equal(status.enabled, true);
  assert.equal(status.model, 'opus');
  assert.equal(status.email, 'a@b.test');

  const deltas = [];
  const text = await aiClient.streamGenerateText(null, console, 'text', 'Chào đi', 'Chỉ dẫn hệ thống', { json_mode: true }, (d) => deltas.push(d));
  assert.equal(text, 'Xin chào');
  assert.deepEqual(deltas, ['Xin ', 'chào']);

  const call = JSON.parse(fs.readFileSync(logFile, 'utf8'));
  // Không cho model dùng công cụ, không nạp cấu hình/proxy của người dùng.
  assert.equal(call.args[call.args.indexOf('--tools') + 1], '');
  assert.equal(call.args[call.args.indexOf('--setting-sources') + 1], '');
  assert.ok(call.args.includes('--safe-mode'));
  assert.equal(call.args[call.args.indexOf('--model') + 1], 'opus');
  assert.equal(call.env.ANTHROPIC_BASE_URL, undefined);
  assert.equal(call.env.ANTHROPIC_API_KEY, undefined);
  assert.match(call.system, /Chỉ dẫn hệ thống/);
  assert.match(call.system, /JSON/);
  assert.match(call.input, /Chào đi/);

  await plan.generate([{ type: 'file', data: new URL('data:image/png;base64,AAAA') }], '');
  const image = JSON.parse(JSON.parse(fs.readFileSync(logFile, 'utf8')).input).message.content[0];
  assert.deepEqual(image, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } });

  await assert.rejects(aiClient.generateText(null, console, 'text', 'GAY_LOI', ''), /Đã chạm giới hạn/);
  await assert.rejects(aiClient.generateText(null, console, 'text', 'HET_HAN', ''), /Phiên đăng nhập Claude đã hết hạn/);

  assert.equal((await (await post('/claude/disable')).json()).data.enabled, false);
  assert.equal(plan.enabled(), false);
});

test('Gói Claude: đăng nhập ngay trên giao diện web', async (t) => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localminidrama-claude-login-'));
  fs.mkdirSync(path.join(temp, 'configs'));
  fs.copyFileSync(path.join(__dirname, '../configs/config.yaml'), path.join(temp, 'configs/config.yaml'));
  const cli = path.join(temp, 'claude.js');
  fs.writeFileSync(cli, FAKE_CLI);
  const previous = process.cwd();
  process.env.CLAUDE_CLI_PATH = cli;
  process.env.FAKE_LOGIN = path.join(temp, 'logged-in');
  process.chdir(temp);
  t.after(() => {
    plan.cancelLogin();
    process.chdir(previous);
    delete process.env.CLAUDE_CLI_PATH;
    delete process.env.FAKE_LOGIN;
    fs.rmSync(temp, { recursive: true, force: true });
  });

  assert.equal((await plan.status()).connected, false);
  await assert.rejects(plan.submitLoginCode('ma-dung'), /hết hạn/);

  const started = await plan.startLogin();
  assert.equal(started.loginUrl, 'https://claude.test/oauth?state=x');
  await assert.rejects(plan.submitLoginCode('  '), /Hãy dán mã/);
  await assert.rejects(plan.submitLoginCode('ma-sai'), /Đăng nhập không thành công/);
  assert.equal((await plan.status()).loginUrl, '');

  await plan.startLogin();
  const done = await plan.submitLoginCode(' ma-dung ');
  assert.equal(done.connected, true);
  assert.equal(done.loginUrl, '');

  fs.rmSync(process.env.FAKE_LOGIN);
  await plan.startLogin();
  assert.equal((await plan.cancelLogin()).loginUrl, '');
});
