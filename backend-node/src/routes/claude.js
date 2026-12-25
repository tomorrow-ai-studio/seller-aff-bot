const response = require('../response');
const plan = require('../services/claudePlan');
const { requireLocal } = require('./chatgpt');

function register(router) {
  function endpoint(path, action) {
    router.post('/claude/' + path, requireLocal, async (req, res) => {
      try {
        response.success(res, await action(req.body || {}));
      } catch (err) {
        response.badRequest(res, err.message || 'Không kết nối được Claude.');
      }
    });
  }
  endpoint('status', () => plan.status());
  endpoint('enable', (body) => plan.enable(body.model));
  endpoint('disable', () => plan.disable());
  endpoint('login', () => plan.startLogin());
  endpoint('login/code', (body) => plan.submitLoginCode(body.code));
  endpoint('login/cancel', () => plan.cancelLogin());
}

module.exports = { register };
