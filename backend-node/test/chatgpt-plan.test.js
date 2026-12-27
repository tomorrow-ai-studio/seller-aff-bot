const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { generateKeyPairSync } = require('node:crypto');
const { test } = require('node:test');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const express = require('express');

const session = require('../src/services/chatgptSession');
const chatgpt = require('../src/routes/chatgpt');
const text = require('../src/services/aiClient');
const { setupRouter } = require('../src/routes');
const { runMigrationsAndEnsure } = require('../src/db/migrate');
const { loadConfig } = require('../src/config');
const { getTask } = require('../src/services/taskService');
const nativeFetch = globalThis.fetch;

const log = { info() {}, warn() {}, error() {}, debug() {} };
const usage = { input_tokens: 8, output_tokens: 5, total_tokens: 13 };

function events(...items) {
  return new Response(items.map((item) => 'data: ' + JSON.stringify(item) + '\n\n').join(''), {
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

function answer(value) {
  return events(
    { type: 'response.output_text.delta', item_id: 'msg_1', delta: value },
    { type: 'response.completed', response: { usage } },
  );
}

async function listen(app, t) {
  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

async function waitForTask(db, id) {
  for (let i = 0; i < 100; i++) {
    const task = getTask(db, id);
    if (['completed', 'failed'].includes(task.status)) return task;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail('Tác vụ mô phỏng chưa kết thúc.');
}

test('Đăng nhập, dùng Responses cho trợ lý và tác vụ văn bản, rồi thu hồi phiên', async (t) => {
  const previous = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localminidrama-chatgpt-test-'));
  fs.mkdirSync(path.join(temp, 'configs'));
  fs.copyFileSync(path.join(__dirname, '../configs/config.yaml'), path.join(temp, 'configs/config.yaml'));
  process.chdir(temp);
  t.after(() => {
    process.chdir(previous);
    fs.rmSync(temp, { recursive: true, force: true });
  });

  const db = new Database(':memory:');
  runMigrationsAndEnsure(db);
  db.exec(`
    INSERT INTO dramas (id, title, created_at, updated_at) VALUES (1, 'Phim thử', '2026-01-01', '2026-01-01');
    INSERT INTO episodes (id, drama_id, episode_number, title, script_content, created_at, updated_at)
    VALUES (1, 1, 1, 'Tập thử', 'Một nhân vật trở về nhà.', '2026-01-01', '2026-01-01');
  `);
  const app = express();
  app.use(express.json());
  app.use('/api/v1', setupRouter(loadConfig(), db, log));
  const base = await listen(app, t);

  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let authUrl;
  let exchangeCount = 0;
  let refreshCount = 0;
  let revokeCount = 0;
  let streamCount = 0;
  let responseFor = () => answer('Nội dung mô phỏng.');
  const recordedInputs = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const destination = String(url);
    if (destination.endsWith('/oauth/token')) {
      const form = init.body;
      if (form.get('grant_type') === 'refresh_token') {
        refreshCount++;
        assert.equal(form.get('refresh_token'), 'refresh-1');
        return Response.json({ access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 3600 });
      }
      exchangeCount++;
      assert.equal(form.get('client_id'), 'oaiapp_fixture');
      assert.equal(form.get('redirect_uri'), authUrl.searchParams.get('redirect_uri'));
      assert.equal(form.get('resource'), session.API);
      assert.ok(form.get('code_verifier'));
      return Response.json({
        id_token: jwt.sign({ nonce: authUrl.searchParams.get('nonce'), email: 'thu@example.com' }, privateKey, {
          algorithm: 'RS256', keyid: 'fixture', issuer: 'https://auth.openai.com',
          audience: 'oaiapp_fixture', subject: 'fixture', expiresIn: 300,
        }),
        access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 30,
        scope: 'openid offline_access resource.invoke chatgpt.tokens.use.direct',
      });
    }
    if (destination.endsWith('/jwks.json')) {
      return Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'fixture' }] });
    }
    if (destination.endsWith('/openid-configuration')) {
      return Response.json({ revocation_endpoint: 'https://auth.openai.com/api/accounts/oauth/revoke' });
    }
    if (destination.endsWith('/oauth/revoke')) {
      revokeCount++;
      assert.equal(init.body.get('token'), 'refresh-2');
      return new Response('');
    }
    assert.equal(init.headers.Authorization, 'Bearer access-2');
    if (destination.endsWith('/models')) {
      return Response.json({ models: [
        { slug: 'test-model', display_name: 'Mô hình thử', visibility: 'list' },
        { slug: 'hidden', visibility: 'hidden' },
      ] });
    }
    assert.equal(destination, session.API + '/responses');
    const request = JSON.parse(init.body);
    assert.equal(request.model, 'test-model');
    assert.equal(request.stream, true);
    assert.equal(request.store, false);
    assert.ok(!('max_output_tokens' in request));
    assert.ok(request.input.every(({ role }) => role !== 'system'));
    recordedInputs.push(request);
    streamCount++;
    return responseFor(request);
  });
  const post = (route, body = {}, headers = {}) => nativeFetch(base + '/api/v1' + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const postJson = async (...args) => (await post(...args)).json();
  assert.equal((await post('/chatgpt/sign-in', {}, { Origin: 'https://example.com' })).status, 403);
  const start = await postJson('/chatgpt/sign-in');
  authUrl = new URL(start.data.authorizationUrl);
  assert.equal(authUrl.searchParams.get('client_id'), 'dynamic_agent_client');
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  const callback = new URL(authUrl.searchParams.get('redirect_uri'));
  assert.equal(callback.hostname, '127.0.0.1');
  assert.equal((await nativeFetch(callback)).status, 400);
  assert.equal(exchangeCount, 0);
  callback.search = new URLSearchParams({
    state: authUrl.searchParams.get('state'), code: 'fixture', client_id: 'oaiapp_fixture',
  });
  assert.equal((await nativeFetch(callback)).status, 200);
  assert.equal(exchangeCount, 1);

  // App ở máy khác: callback được dán vào thay vì trình duyệt gọi tới
  assert.equal((await post('/chatgpt/callback', { url: callback.href })).status, 400);
  authUrl = new URL((await postJson('/chatgpt/sign-in', { newAccount: true })).data.authorizationUrl);
  const pasted = new URL(authUrl.searchParams.get('redirect_uri'));
  pasted.search = new URLSearchParams({ state: 'sai', code: 'fixture', client_id: 'oaiapp_fixture' });
  const foreign = 'https://example.com/auth/callback?state=' + authUrl.searchParams.get('state');
  for (const url of [undefined, 'khong-phai-url', foreign, pasted.href]) {
    assert.equal((await post('/chatgpt/callback', { url })).status, 400);
  }
  assert.equal(exchangeCount, 1);
  assert.equal((await postJson('/chatgpt/status')).data.pending, true);
  pasted.searchParams.set('state', authUrl.searchParams.get('state'));
  assert.equal((await post('/chatgpt/callback', { url: pasted.href }, { Origin: 'https://example.com' })).status, 403);
  const linked = await postJson('/chatgpt/callback', { url: ' ' + pasted.href + ' ' });
  assert.equal(linked.data.connected, true);
  assert.equal(linked.data.pending, false);
  assert.equal(exchangeCount, 2);
  assert.equal((await post('/chatgpt/callback', { url: pasted.href })).status, 400);
  const status = await postJson('/chatgpt/status');
  assert.equal(status.data.connected, true);
  assert.equal(status.data.email, 'thu@example.com');
  assert.doesNotMatch(JSON.stringify(status), /access-1|refresh-1/);

  await Promise.all([postJson('/chatgpt/models'), postJson('/chatgpt/models')]);
  assert.equal(refreshCount, 1);
  assert.equal((await postJson('/chatgpt/model', { model: 'test-model' })).data.model, 'test-model');
  assert.equal((await postJson('/chatgpt/text-provider')).data.source, 'api');
  assert.equal((await postJson('/chatgpt/select-text-provider', { source: 'chatgpt' })).data.source, 'chatgpt');
  assert.equal((await postJson('/chatgpt/select-text-provider', { source: 'api' })).data.source, 'api');
  assert.equal((await postJson('/chatgpt/text-provider')).data.source, 'api');
  assert.equal((await postJson('/chatgpt/select-text-provider', { source: 'chatgpt' })).data.source, 'chatgpt');
  assert.equal((await post('/generation/story', {}, { Origin: 'https://example.com' })).status, 403);

  responseFor = () => answer(JSON.stringify([{ episode: 1, title: 'Về nhà', content: 'Nam mở cửa.' }]));
  const story = await postJson('/generation/story', { premise: 'Nam về nhà' });
  assert.equal(story.data.episodes[0].title, 'Về nhà');

  responseFor = () => answer(JSON.stringify([{
    shot_number: 1, title: 'Mở cửa', description: 'Nam mở cửa', action: 'Nam mở cửa', duration: 5,
  }]));
  const boards = require('../src/services/episodeStoryboardService');
  const boardTask = await waitForTask(db, boards.generateStoryboard(db, log, 1, null, '', 1, 5).task_id);
  assert.equal(boardTask.status, 'completed', boardTask.error);
  const [board] = boards.getStoryboardsForEpisode(db, 1);

  responseFor = () => answer(JSON.stringify({ prompt: 'Nam đứng trước cửa gỗ', description: 'Toàn cảnh' }));
  const frame = require('../src/services/framePromptService');
  const frameTask = await waitForTask(db, frame.generateFramePrompt(db, log, board.id, 'first'));
  assert.equal(frameTask.status, 'completed', frameTask.error);
  assert.match(frameTask.result, /cửa gỗ/);

  const runtime = await import('../src/mastra/index.mjs');
  await runtime.initAgent({ db, log, config: loadConfig(), dataDir: temp });
  assert.equal(runtime.isAgentReady(), true);
  let toolCalled = false;
  responseFor = (request) => {
    if (request.input.some(({ type }) => type === 'function_call_output')) return answer('Dự án phim thử.');
    assert.equal(request.tools[0].type, 'namespace');
    assert.ok(request.tools[0].tools.some(({ name }) => name === 'get_current_project'));
    toolCalled = true;
    const item = {
      type: 'function_call', id: 'fc_1', call_id: 'call_1', name: 'get_current_project',
      namespace: 'localminidrama', arguments: '{}', status: 'completed',
    };
    return events(
      { type: 'response.output_item.added', output_index: 0, item: { ...item, arguments: '', status: 'in_progress' } },
      { type: 'response.output_item.done', output_index: 0, item },
      { type: 'response.completed', response: { usage } },
    );
  };
  const chat = await post('/agent/chat', { dramaId: 1, episodeId: 1, message: 'Đọc dự án hiện tại.' });
  const chatEvents = await chat.text();
  assert.equal(toolCalled, true, chatEvents);
  assert.match(chatEvents, /tool-result/);
  assert.match(chatEvents, /Dự án phim thử/);

  responseFor = () => events({
    type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
  });
  await assert.rejects(text.generateText(db, log, 'text', 'Nội dung', 'Chỉ dẫn'), /giới hạn ChatGPT/);
  const failed = await waitForTask(db, boards.generateStoryboard(db, log, 1, null, '', 1, 5).task_id);
  assert.equal(failed.status, 'failed');
  assert.equal(boards.getStoryboardsForEpisode(db, 1)[0].id, board.id);

  responseFor = () => events({ type: 'response.output_text.delta', item_id: 'msg_1', delta: 'Đang tạo…' });
  await assert.rejects(text.generateText(db, log, 'text', 'Nội dung', 'Chỉ dẫn'), /gián đoạn/);
  assert.ok(streamCount >= 7);
  assert.ok(recordedInputs.some((request) => request.input.some((item) => item.type === 'function_call_output')));
  assert.equal((await postJson('/chatgpt/sign-out')).data.revoked, true);
  assert.equal(revokeCount, 1);
  assert.equal((await postJson('/chatgpt/status')).data.enabled, false);
  const textProvider = require('../src/services/textProvider');
  const claudeCalls = [];
  t.mock.method(textProvider, 'current', () => 'claude');
  t.mock.method(textProvider, 'client', () => ({
    async generate(input, instructions, options, onDelta) {
      claudeCalls.push(input);
      onDelta('Claude đã trả lời.');
      return 'Claude đã trả lời.';
    },
  }));
  const claudeChat = await post('/agent/chat', { dramaId: 1, episodeId: 1, message: 'Phác thảo đoạn mở đầu.' });
  const claudeEvents = await claudeChat.text();
  assert.match(claudeEvents, /Claude đã trả lời/);
  assert.match(claudeEvents, /"type":"done"/);
  assert.equal(claudeCalls.length, 1);
  assert.match(claudeCalls[0], /Phác thảo đoạn mở đầu/);
  assert.doesNotMatch(claudeCalls[0], /Đọc dự án hiện tại/);
  assert.equal((await runtime.getHistory(1)).messages.at(-1).text, 'Claude đã trả lời.');

});
