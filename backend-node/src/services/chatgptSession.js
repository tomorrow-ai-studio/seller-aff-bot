const fs = require('node:fs');
const { AsyncLocalStorage } = require('node:async_hooks');
const http = require('node:http');
const path = require('node:path');
const { createHash, createPublicKey, randomBytes, randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { Agent } = require('undici');
const { loadConfig } = require('../config');

const ISSUER = 'https://auth.openai.com';
const API = 'https://api.openai.com/v1';
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const DYNAMIC_CLIENT = 'dynamic_agent_client';
const scopes = ['openid', 'profile', 'email', 'offline_access', 'resource.invoke', PLAN_SCOPE];
const dispatcher = new Agent({ connect: { rejectUnauthorized: true } });

const planContext = new AsyncLocalStorage();
let pending;
let signingOut = false;
let refresh;
let lastError = '';

function storagePath() {
  return path.resolve(path.dirname(loadConfig().database.path), '.chatgpt', 'session.json');
}

function read() {
  try {
    return JSON.parse(fs.readFileSync(storagePath(), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Không đọc được phiên ChatGPT đã lưu.');
  }
}

function save(session) {
  const file = storagePath();
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + randomUUID();
  try {
    fs.writeFileSync(temp, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function secureFetch(url, options = {}) {
  return fetch(url, { ...options, redirect: 'error', dispatcher });
}

function oauthFetch(url, options) {
  return secureFetch(url, { ...options, signal: AbortSignal.timeout(15000) });
}

function randomValue() {
  return randomBytes(32).toString('base64url');
}

function status() {
  const { enabled, clientId, email, accessToken, model } = read();
  return {
    enabled: Boolean(enabled),
    connected: Boolean(enabled && accessToken),
    registered: Boolean(clientId),
    email: email || '',
    model: model || '',
    pending: Boolean(pending),
    error: lastError,
  };
}

function enabled() {
  return planContext.getStore()?.enabled ?? (read().enabled === true);
}

async function requestTokens(params) {
  const response = await oauthFetch(ISSUER + '/api/accounts/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ ...params, resource: API }),
  });
  const body = await response.json();
  if (!response.ok) {
    const error = new Error('OpenAI chưa cấp quyền sử dụng gói ChatGPT. Hãy đăng nhập lại.');
    error.code = body.error;
    throw error;
  }
  return body;
}

function credentials(body, previous = {}) {
  const granted = typeof body.scope === 'string' ? body.scope.split(/\s+/) : (previous.scopes || []);
  const refreshToken = body.refresh_token || previous.refreshToken;
  const expiresIn = Number(body.expires_in);
  if (!granted.includes(PLAN_SCOPE) || !granted.includes('resource.invoke')) {
    throw new Error('Tài khoản chưa cấp quyền sử dụng hạn mức gói ChatGPT.');
  }
  if (!body.access_token || !refreshToken || !Number.isFinite(expiresIn) || expiresIn <= 0) {
    throw new Error('OpenAI chưa trả về phiên ChatGPT hợp lệ.');
  }
  return {
    scopes: granted,
    accessToken: body.access_token,
    refreshToken,
    expiresAt: Date.now() + expiresIn * 1000,
  };
}

async function identity(idToken, clientId, nonce) {
  const header = jwt.decode(idToken, { complete: true })?.header;
  if (!header?.kid || header.alg !== 'RS256') throw new Error('Danh tính ChatGPT không hợp lệ.');
  const response = await oauthFetch(ISSUER + '/.well-known/jwks.json');
  if (!response.ok) throw new Error('Không tải được khoá xác minh danh tính ChatGPT.');
  const { keys } = await response.json();
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) throw new Error('Không tìm thấy khoá xác minh danh tính ChatGPT.');
  const claims = jwt.verify(idToken, createPublicKey({ key: jwk, format: 'jwk' }), {
    algorithms: ['RS256'], issuer: ISSUER, audience: clientId,
  });
  if (!claims.sub || !claims.exp || claims.nonce !== nonce ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== clientId) ||
      (claims.azp && claims.azp !== clientId)) {
    throw new Error('Danh tính ChatGPT không khớp với phiên đăng nhập.');
  }
  return claims;
}

async function complete(attempt, query) {
  if (query.has('error')) throw new Error('Bạn chưa cấp quyền sử dụng ChatGPT.');
  const clientId = query.get('client_id') || attempt.registration.clientId;
  const code = query.get('code');
  if (!code || !/^oaiapp_[A-Za-z0-9_-]+$/.test(clientId || '') ||
      (attempt.registration.clientId && attempt.registration.clientId !== clientId)) {
    throw new Error('Đăng ký ứng dụng ChatGPT chưa hoàn tất.');
  }
  const body = await requestTokens({
    grant_type: 'authorization_code', client_id: clientId, code,
    code_verifier: attempt.verifier, redirect_uri: attempt.redirectUri,
  });
  const claims = await identity(body.id_token, clientId, attempt.nonce);
  if (attempt.registration.subject && attempt.registration.subject !== claims.sub) {
    throw new Error('Tài khoản ChatGPT không khớp với lần đăng nhập trước.');
  }
  if (refresh) await refresh.catch(() => {});
  save({
    hostId: attempt.hostId, enabled: true, clientId,
    email: claims.email || '', subject: claims.sub, model: attempt.registration.model,
    ...credentials(body),
  });
}

async function startSignIn(newAccount) {
  if (pending) throw new Error('Đang chờ một lần đăng nhập ChatGPT. Hãy hoàn tất hoặc huỷ lần đó.');
  lastError = '';
  const saved = read();
  const hostId = saved.hostId || 'urn:uuid:' + randomUUID();
  if (!saved.hostId) save({ ...saved, hostId });
  const attempt = {
    hostId,
    registration: newAccount ? {} : saved,
    state: randomValue(), nonce: randomValue(), verifier: randomValue(),
    handling: false,
  };
  pending = attempt;
  const finish = () => {
    clearTimeout(attempt.timer);
    attempt.server.close();
    pending = undefined;
  };
  attempt.cancel = () => {
    if (attempt.handling) throw new Error('ChatGPT đang xác minh lần đăng nhập này.');
    finish();
  };
  attempt.receive = async (params) => {
    attempt.handling = true;
    clearTimeout(attempt.timer);
    try {
      await complete(attempt, params);
    } catch (err) {
      lastError = err.message || 'Đăng nhập ChatGPT thất bại.';
      throw err;
    } finally {
      finish();
    }
  };
  attempt.server = http.createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    const query = new URL(req.url, 'http://127.0.0.1');
    if (req.method !== 'GET' || query.pathname !== '/auth/callback' ||
        query.searchParams.get('state') !== attempt.state || attempt.handling) {
      res.writeHead(400).end('Phản hồi đăng nhập không hợp lệ.');
      return;
    }
    try {
      await attempt.receive(query.searchParams);
      res.end('Đã kết nối ChatGPT. Bạn có thể đóng thẻ này và quay lại LocalMiniStudio.');
    } catch (_) {
      res.writeHead(400).end('Đăng nhập chưa hoàn tất. Quay lại LocalMiniStudio để xem chi tiết.');
    }
  });
  try {
    await new Promise((resolve, reject) => {
      attempt.server.once('error', reject);
      attempt.server.listen(0, '127.0.0.1', resolve);
    });
  } catch (err) {
    finish();
    throw err;
  }
  attempt.timer = setTimeout(() => {
    lastError = 'Phiên đăng nhập ChatGPT đã hết hạn.';
    finish();
  }, 10 * 60 * 1000).unref();
  attempt.redirectUri = 'http://127.0.0.1:' + attempt.server.address().port + '/auth/callback';
  const clientId = attempt.registration.clientId || DYNAMIC_CLIENT;
  const url = new URL(ISSUER + '/api/accounts/authorize');
  url.search = new URLSearchParams({
    client_id: clientId,
    ...(clientId === DYNAMIC_CLIENT ? { agent_name_hint: 'LocalMiniStudio' } : {}),
    ext_agent_host_id: hostId,
    response_type: 'code', redirect_uri: attempt.redirectUri,
    scope: scopes.join(' '), resource: API,
    state: attempt.state, nonce: attempt.nonce,
    code_challenge_method: 'S256',
    code_challenge: createHash('sha256').update(attempt.verifier).digest('base64url'),
  });
  return { authorizationUrl: url.href };
}

async function getAccess() {
  const previous = read();
  const context = planContext.getStore();
  if (context?.enabled && context.clientId !== previous.clientId) {
    throw new Error('Tài khoản ChatGPT đã thay đổi. Hãy bắt đầu lại tác vụ.');
  }
  if (signingOut || !previous.enabled || !previous.refreshToken) {
    throw new Error('Hãy đăng nhập và cho phép dùng gói ChatGPT trong Cấu hình AI.');
  }
  if (previous.expiresAt > Date.now() + 60000) return previous;
  if (!refresh) {
    refresh = (async () => {
      const body = await requestTokens({
        grant_type: 'refresh_token', client_id: previous.clientId,
        refresh_token: previous.refreshToken,
      }).catch((error) => {
        const current = read();
        if (error.code === 'invalid_grant' && current.refreshToken === previous.refreshToken) {
          const { accessToken, refreshToken, expiresAt, scopes, ...registration } = current;
          save(registration);
        }
        throw error;
      });
      const current = read();
      if (current.refreshToken !== previous.refreshToken || !current.enabled) {
        throw new Error('Phiên ChatGPT đã thay đổi. Hãy thử lại.');
      }
      const renewed = { ...current, ...credentials(body, current) };
      save(renewed);
      return renewed;
    })().finally(() => { refresh = undefined; });
  }
  return refresh;
}

async function listModels() {
  const session = await getAccess();
  const res = await oauthFetch(API + '/models', {
    headers: { Authorization: 'Bearer ' + session.accessToken },
  });
  if (!res.ok) throw new Error('Không tải được danh sách mô hình ChatGPT (HTTP ' + res.status + ').');
  const data = await res.json();
  const models = (data.models || []).filter((row) => row.visibility === 'list' && row.slug);
  if (!models.length) throw new Error('Gói ChatGPT hiện chưa cấp mô hình dùng được cho ứng dụng.');
  return models.map(({ slug, display_name }) => ({ slug, name: display_name || slug }));
}

async function selectModel(model) {
  const session = await getAccess();
  const models = await listModels();
  if (!models.some(({ slug }) => slug === model)) throw new Error('Mô hình này chưa được cấp cho tài khoản.');
  const current = read();
  if (!current.enabled || current.clientId !== session.clientId) {
    throw new Error('Phiên ChatGPT đã thay đổi. Hãy thử lại.');
  }
  save({ ...current, model });
  return status();
}

// App chạy trên máy khác: 127.0.0.1 là máy của người dùng nên callback không tới được đây,
// người dùng dán địa chỉ trên thanh trình duyệt vào thay.
async function submitCallback(value) {
  const attempt = pending;
  if (!attempt) throw new Error('Phiên đăng nhập đã hết hạn. Hãy bấm đăng nhập lại.');
  if (attempt.handling) throw new Error('ChatGPT đang xác minh lần đăng nhập này.');
  let url;
  try { url = new URL(String(value || '').trim()); } catch (_) { url = null; }
  if (!url || url.origin + url.pathname !== attempt.redirectUri) {
    throw new Error('Hãy dán toàn bộ địa chỉ bắt đầu bằng ' + attempt.redirectUri + '.');
  }
  if (url.searchParams.get('state') !== attempt.state) {
    throw new Error('Địa chỉ này thuộc lần đăng nhập khác. Hãy dán địa chỉ của lần vừa mở.');
  }
  await attempt.receive(url.searchParams);
  return status();
}

function cancelSignIn() {
  if (pending) pending.cancel();
  return status();
}

async function signOut() {
  if (signingOut) throw new Error('Đang đăng xuất ChatGPT.');
  if (pending) pending.cancel();
  signingOut = true;
  try {
    if (refresh) await refresh.catch(() => {});
    return await revokeCurrent();
  } finally {
    signingOut = false;
  }
}

async function revokeCurrent() {
  const before = read();
  save({ hostId: before.hostId, clientId: before.clientId, subject: before.subject, email: before.email });
  lastError = '';
  if (!before.refreshToken) return { revoked: true };
  try {
    const discovery = await oauthFetch(ISSUER + '/.well-known/openid-configuration');
    if (!discovery.ok) throw new Error();
    const { revocation_endpoint } = await discovery.json();
    if (new URL(revocation_endpoint).origin !== ISSUER) throw new Error();
    const result = await oauthFetch(revocation_endpoint, {
      method: 'POST',
      body: new URLSearchParams({
        token: before.refreshToken, token_type_hint: 'refresh_token', client_id: before.clientId,
      }),
    });
    return { revoked: result.ok };
  } catch (_) {
    return { revoked: false };
  }
}

module.exports = {
  API, enabled, status, startSignIn, getAccess, listModels, selectModel, secureFetch, signOut, cancelSignIn, submitCallback,
  runMode: (usePlan, callback) => planContext.run({
    enabled: usePlan, clientId: usePlan ? read().clientId : undefined,
  }, callback),
};
