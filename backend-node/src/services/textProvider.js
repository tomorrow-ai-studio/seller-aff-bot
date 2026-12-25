const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadConfig } = require('../config');
const chatgpt = require('./chatgptSession');

const claudePath = './claudePlan';
let claudeModule;
try {
  claudeModule = require.resolve(claudePath);
} catch (error) {
  if (error.code !== 'MODULE_NOT_FOUND') throw error;
}
const claude = claudeModule ? require(claudeModule) : null;
const selection = new AsyncLocalStorage();

function selectionPath() {
  return path.resolve(path.dirname(loadConfig().database.path), '.text-provider.json');
}

function savedSource() {
  try {
    const { source } = JSON.parse(fs.readFileSync(selectionPath(), 'utf8'));
    if (['api', 'chatgpt', 'claude'].includes(source)) return source;
    throw new Error('Nguồn văn bản đã lưu không hợp lệ.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function saveSource(source) {
  const file = selectionPath();
  const temp = file + '.' + randomUUID();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(temp, JSON.stringify({ source }), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function configuredSource() {
  const saved = savedSource();
  if (saved) return saved;
  if (claude?.enabled()) return 'claude';
  return chatgpt.status().enabled ? 'chatgpt' : 'api';
}

function preserveChoice() {
  if (!savedSource()) saveSource(configuredSource());
}

function current() {
  return selection.getStore() ?? configuredSource();
}

function run(callback) {
  return selection.run(configuredSource(), callback);
}

function client() {
  const source = current();
  if (source === 'claude') {
    if (!claude) throw new Error('Claude Code chưa sẵn sàng. Hãy kiểm tra gói Claude trong Cấu hình AI.');
    return claude;
  }
  if (source === 'chatgpt') return require('./chatgptText');
  return null;
}

/** Có nguồn nào viết được văn bản không: gói ChatGPT/Claude đang chọn, hoặc một cấu hình văn bản. */
function hasSource(db) {
  if (current() !== 'api') return true;
  return !!db.prepare("SELECT id FROM ai_service_configs WHERE service_type = 'text' AND deleted_at IS NULL LIMIT 1").get();
}

async function status() {
  const info = claude ? await claude.status() : null;
  return {
    source: configuredSource(),
    claude: info && { enabled: info.enabled, model: info.model, models: info.models, connected: info.connected },
  };
}

async function select(source, model) {
  if (source === 'claude' && claude) {
    await claude.enable(model);
  } else if (source === 'chatgpt') {
    if (!chatgpt.status().connected) throw new Error('Hãy kết nối ChatGPT trước khi chọn.');
  } else if (source !== 'api') {
    throw new Error('Nguồn tạo văn bản không hợp lệ.');
  }
  saveSource(source);
  return status();
}

module.exports = { current, run, client, hasSource, status, select, preserveChoice };
