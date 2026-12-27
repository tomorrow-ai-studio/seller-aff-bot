/**
 * Đăng nhập bằng một mật khẩu chung, dùng khi mở app qua tên miền.
 * Không đặt APP_PASSWORD thì tắt hẳn: bản chạy trên máy hoạt động như trước.
 */
const crypto = require('node:crypto');
const express = require('express');
const loginPage = require('./loginPage');
const response = require('./response');

const COOKIE = 'vbh_session';
const STATUS_PATH = '/api/v1/auth/status';
const SESSION_DAYS = 7;
const MIN_LENGTH = 12;
const WINDOW_MS = 15 * 60 * 1000;
const MAX_PER_IP = 10;
const MAX_TOTAL = 100;
const HSTS = 'max-age=' + 30 * 86400;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function readCookie(req) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0 && part.slice(0, at).trim() === COOKIE) return part.slice(at + 1).trim();
  }
  return '';
}

// Trang khác không được mượn cookie để gọi API, kể cả tên miền con cùng site.
function sameOrigin(req) {
  const site = req.get('Sec-Fetch-Site');
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.get('Host');
  } catch (_) {
    return false;
  }
}

// Chỉ quay về đường dẫn trong app, không chuyển hướng ra trang khác.
function safeNext(value) {
  const next = String(value || '');
  if (!next.startsWith('/') || /[\\\x00-\x1f]/.test(next)) return '/';
  try {
    const url = new URL(next, 'http://app.invalid');
    return url.origin === 'http://app.invalid' ? url.pathname + url.search + url.hash : '/';
  } catch (_) {
    return '/';
  }
}

function createLimiter(now) {
  const failures = new Map();
  let total = [];
  const recent = (list) => list.filter((t) => now() - t < WINDOW_MS);
  return {
    blocked(ip) {
      total = recent(total);
      return total.length >= MAX_TOTAL || recent(failures.get(ip) || []).length >= MAX_PER_IP;
    },
    fail(ip) {
      for (const [key, list] of failures) if (!recent(list).length) failures.delete(key);
      failures.set(ip, [...recent(failures.get(ip) || []), now()]);
      total.push(now());
    },
    clear(ip) { failures.delete(ip); },
  };
}

function createAuth({ db, log, password, required = false, now = Date.now }) {
  if (!password) {
    if (required) throw new Error('Bắt buộc đăng nhập nhưng chưa đặt APP_PASSWORD.');
    return { enabled: false, install(app) { app.get(STATUS_PATH, (_req, res) => response.success(res, { enabled: false })); } };
  }
  if (password.length < MIN_LENGTH) throw new Error(`APP_PASSWORD phải có ít nhất ${MIN_LENGTH} ký tự.`);

  db.exec('CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY, password_tag TEXT NOT NULL, expires_at INTEGER NOT NULL)');
  const expected = Buffer.from(sha256(password), 'hex');
  // Đổi mật khẩu thì mọi phiên cũ mất hiệu lực
  const passwordTag = crypto.scryptSync(password, 'vbh-session-tag', 32).toString('hex');
  db.prepare('DELETE FROM app_sessions WHERE expires_at <= ? OR password_tag <> ?').run(now(), passwordTag);
  const limiter = createLimiter(now);

  const find = db.prepare('SELECT 1 FROM app_sessions WHERE token_hash = ? AND password_tag = ? AND expires_at > ?');
  const loggedIn = (req) => {
    const token = readCookie(req);
    return !!token && !!find.get(sha256(token), passwordTag, now());
  };
  // cloudflared báo địa chỉ thật của người gọi; NetworkPolicy chỉ cho cloudflared gọi vào app
  const clientIp = (req) => req.get('CF-Connecting-IP') || req.socket.remoteAddress || '';
  const setCookie = (req, res, value, maxAge) => {
    const secure = req.get('X-Forwarded-Proto') === 'https' ? '; Secure' : '';
    res.append('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`);
  };
  const showLogin = (res, status, next, error) => {
    res.status(status).set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'same-origin',
    }).type('html').send(loginPage(next, error));
  };

  function install(app) {
    app.use((req, res, next) => {
      res.set({ 'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff' });
      next();
    });
    // Dùng cho kiểm tra sống của Kubernetes
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));

    // Chỉ proxy (Cloudflare) mới gửi X-Forwarded-Proto; mở thẳng trên máy thì không có nên không bị chuyển
    app.use((req, res, next) => {
      const proto = req.get('X-Forwarded-Proto');
      if (proto === 'https') res.set('Strict-Transport-Security', HSTS);
      if (proto !== 'http') return next();
      res.set('Cache-Control', 'no-store');
      if (req.method === 'GET' || req.method === 'HEAD') return res.redirect(308, 'https://' + req.get('Host') + req.originalUrl);
      // Không chuyển tiếp: nội dung gửi lên, kể cả mật khẩu, đã đi qua mạng không mã hóa
      return res.status(403).json({
        success: false, error: { code: 'HTTPS_REQUIRED', message: 'Hãy mở lại trang bằng https://.' }, timestamp: new Date(now()).toISOString(),
      });
    });

    app.get('/login', (req, res) => {
      const next = safeNext(req.query.next);
      if (loggedIn(req)) return res.redirect(303, next);
      return showLogin(res, 200, next);
    });
    app.post('/login', express.urlencoded({ extended: false, limit: '4kb' }), (req, res) => {
      const body = req.body || {};
      const next = safeNext(body.next);
      const ip = clientIp(req);
      if (!sameOrigin(req)) return showLogin(res, 403, next, 'Yêu cầu không hợp lệ. Hãy mở lại trang và thử lại.');
      if (limiter.blocked(ip)) return showLogin(res, 429, next, 'Sai quá nhiều lần. Hãy thử lại sau 15 phút.');
      const given = Buffer.from(sha256(String(body.password || '')), 'hex');
      if (!crypto.timingSafeEqual(given, expected)) {
        limiter.fail(ip);
        log.warn('Đăng nhập sai mật khẩu', { ip });
        return showLogin(res, 401, next, 'Mật khẩu không đúng.');
      }
      limiter.clear(ip);
      const token = crypto.randomBytes(32).toString('base64url');
      db.prepare('DELETE FROM app_sessions WHERE expires_at <= ?').run(now());
      db.prepare('INSERT INTO app_sessions (token_hash, password_tag, expires_at) VALUES (?, ?, ?)')
        .run(sha256(token), passwordTag, now() + SESSION_DAYS * 86400000);
      setCookie(req, res, token, SESSION_DAYS * 86400);
      log.info('Đăng nhập thành công', { ip });
      return res.redirect(303, next);
    });

    app.use((req, res, next) => {
      // private: Cloudflare không được giữ bản sao ảnh, video rồi phát cho người chưa đăng nhập
      res.set('Cache-Control', 'private, no-cache');
      if (!loggedIn(req)) {
        if (SAFE_METHODS.has(req.method) && !/^\/(api|static|assets)(\/|$)/i.test(req.path)) {
          return res.redirect(303, '/login?next=' + encodeURIComponent(safeNext(req.originalUrl)));
        }
        return res.status(401).set('X-Login-Required', '1').json({
          success: false, error: { code: 'LOGIN_REQUIRED', message: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.' }, timestamp: new Date(now()).toISOString(),
        });
      }
      if (!SAFE_METHODS.has(req.method) && !sameOrigin(req)) {
        return res.status(403).json({
          success: false, error: { code: 'FORBIDDEN', message: 'Yêu cầu đến từ trang khác nên bị chặn.' }, timestamp: new Date(now()).toISOString(),
        });
      }
      req.appLoggedIn = true;
      return next();
    });

    app.get(STATUS_PATH, (_req, res) => response.success(res, { enabled: true }));
    app.post('/api/v1/auth/logout', (req, res) => {
      db.prepare('DELETE FROM app_sessions WHERE token_hash = ?').run(sha256(readCookie(req)));
      setCookie(req, res, '', 0);
      response.success(res, null);
    });
  }

  return { enabled: true, install };
}

// Người đã đăng nhập được dùng các phần vốn chỉ mở cho máy đang chạy app.
const isLoggedIn = (req) => req.appLoggedIn === true && sameOrigin(req);

module.exports = { createAuth, isLoggedIn, safeNext };
