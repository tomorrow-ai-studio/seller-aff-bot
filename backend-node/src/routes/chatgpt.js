const response = require('../response');
const session = require('../services/chatgptSession');
const textProvider = require('../services/textProvider');
const codexImage = require('../services/codexImageProvider');
const { isLoggedIn } = require('../auth');

function localHost(host) {
  try {
    const { hostname } = new URL('http://' + host);
    return ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  } catch (_) {
    return false;
  }
}

function isLocalRequest(req) {
  const remote = req.socket.remoteAddress;
  const site = req.get('Sec-Fetch-Site');
  const origin = req.get('Origin');
  const host = req.get('Host');
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remote) && localHost(host) &&
    (!site || site === 'same-origin' || site === 'none') &&
    (!origin || origin === 'http://' + host);
}

// Ngồi tại máy chạy app, hoặc đã đăng nhập qua tên miền
function isTrustedRequest(req) {
  return isLoggedIn(req) || isLocalRequest(req);
}

function requireLocal(req, res, next) {
  if (!isTrustedRequest(req)) {
    return response.forbidden(res, 'Gói đăng nhập chỉ dùng được khi mở LocalMiniStudio trên máy này.');
  }
  res.set('Cache-Control', 'no-store');
  return next();
}

function protectPlan(req, res, next) {
  const useChatGPT = session.enabled();
  const proceed = () => codexImage.run(isTrustedRequest(req), () => session.runMode(useChatGPT, () => textProvider.run(next)));
  if (useChatGPT || textProvider.current() !== 'api') return requireLocal(req, res, proceed);
  return proceed();
}

function register(router) {
  function endpoint(path, action) {
    router.post('/chatgpt/' + path, requireLocal, async (req, res) => {
      try {
        response.success(res, await action(req.body || {}));
      } catch (err) {
        response.badRequest(res, err.message || 'Không kết nối được ChatGPT.');
      }
    });
  }
  endpoint('status', () => session.status());
  endpoint('text-provider', () => textProvider.status());
  endpoint('select-text-provider', (body) => textProvider.select(body.source, body.model));
  endpoint('sign-in', (body) => {
    textProvider.preserveChoice();
    return session.startSignIn(body.newAccount === true);
  });
  endpoint('models', () => session.listModels());
  endpoint('callback', (body) => session.submitCallback(body.url));
  endpoint('cancel', () => session.cancelSignIn());
  endpoint('model', (body) => session.selectModel(body.model));
  endpoint('sign-out', () => {
    textProvider.preserveChoice();
    return session.signOut();
  });
}

module.exports = { protectPlan, register, requireLocal };
