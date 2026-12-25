// Gói Claude: tạo văn bản bằng lệnh `claude` (Claude Code) đã cài và đã đăng nhập trên máy này.
// Ứng dụng không đọc hay lưu token; việc đăng nhập do chính Claude Code quản lý.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { loadConfig } = require('../config');

const MODELS = [
  { slug: 'sonnet', name: 'Claude Sonnet' },
  { slug: 'opus', name: 'Claude Opus' },
  { slug: 'haiku', name: 'Claude Haiku' },
];
const TIMEOUT_MS = 10 * 60 * 1000;
const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

function storagePath() {
  return path.resolve(path.dirname(loadConfig().database.path), '.claude-plan.json');
}

function read() {
  try {
    return JSON.parse(fs.readFileSync(storagePath(), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw new Error('Không đọc được cài đặt Gói Claude.');
  }
}

function save(data) {
  const file = storagePath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data), { mode: 0o600 });
}

function enabled() {
  return read().enabled === true;
}

function cliPath() {
  if (process.env.CLAUDE_CLI_PATH) return process.env.CLAUDE_CLI_PATH;
  // App desktop mở từ Finder có PATH rất ngắn, nên thử thêm vị trí cài mặc định.
  const local = path.join(os.homedir(), '.local', 'bin', process.platform === 'win32' ? 'claude.exe' : 'claude');
  return fs.existsSync(local) ? local : 'claude';
}

// Bỏ biến môi trường trỏ sang proxy/API key để lệnh dùng đúng tài khoản Claude đã đăng nhập.
function cliEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(
    ([key]) => key === 'CLAUDE_CONFIG_DIR' || !/^(ANTHROPIC_|CLAUDE)/.test(key) || key === 'CLAUDE_CLI_PATH',
  ));
}

function spawnCli(args, timeout) {
  const cli = cliPath();
  const script = cli.endsWith('.js');
  const child = spawn(script ? process.execPath : cli, script ? [cli, ...args] : args, {
    cwd: os.tmpdir(), env: cliEnv(), windowsHide: true, timeout,
  });
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdin.on('error', () => {});
  return child;
}

function runCli(args, { input = '', onLine, timeout = TIMEOUT_MS } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnCli(args, timeout);
    let stdout = '';
    let buffer = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      if (!onLine) {
        stdout += chunk;
        return;
      }
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) onLine(line);
    });
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-500); });
    child.on('error', (error) => {
      reject(error.code === 'ENOENT'
        ? new Error('Không tìm thấy Claude Code trên máy này. Hãy cài đặt rồi thử lại.')
        : error);
    });
    child.on('close', (code, signal) => {
      if (onLine && buffer) onLine(buffer);
      resolve({ code, signal, stdout, stderr });
    });
    child.stdin.end(input);
  });
}

async function account() {
  try {
    const { stdout } = await runCli(['--setting-sources', '', 'auth', 'status'], { timeout: 20000 });
    const info = JSON.parse(stdout);
    return {
      installed: true,
      connected: Boolean(info.loggedIn && info.authMethod === 'claude.ai'),
      email: info.email || '',
      subscription: info.subscriptionType || '',
    };
  } catch (_) {
    return { installed: false, connected: false, email: '', subscription: '' };
  }
}

async function status() {
  const stored = read();
  const info = await account();
  return {
    enabled: stored.enabled === true,
    model: stored.model || MODELS[0].slug,
    models: MODELS,
    loginUrl: login?.url || '',
    ...info,
  };
}

// Đăng nhập trên giao diện web: chạy lệnh đăng nhập chính thức ở nền. Lệnh tự mở trình duyệt;
// nếu trang đăng nhập đưa ra mã thì người dùng dán vào web và mã được chuyển cho lệnh.
let login = null;

function startLogin() {
  stopLogin();
  const child = spawnCli(['--setting-sources', '', 'auth', 'login', '--claudeai'], LOGIN_TIMEOUT_MS);
  const session = { child, url: '' };
  login = session;
  session.done = new Promise((resolve) => {
    child.on('close', (code) => resolve(code));
    child.on('error', () => resolve(-1));
  }).then((code) => {
    if (login === session) login = null;
    return code;
  });

  return new Promise((resolve, reject) => {
    let output = '';
    const fail = () => {
      clearTimeout(timer);
      stopLogin();
      reject(new Error('Không mở được trang đăng nhập Claude. Hãy kiểm tra Claude Code đã được cài đặt.'));
    };
    const timer = setTimeout(fail, 20000);
    const read = (chunk) => {
      output = (output + chunk).slice(-4000);
      const url = /(https:\/\/\S+)\s/.exec(output)?.[1];
      if (!url || session.url) return;
      session.url = url;
      clearTimeout(timer);
      status().then(resolve, reject);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    session.done.then(() => { if (!session.url) fail(); });
  });
}

async function submitLoginCode(code) {
  const session = login;
  if (!session) throw new Error('Phiên đăng nhập đã hết hạn. Hãy bấm đăng nhập lại.');
  const value = String(code || '').trim();
  if (!value || value.length > 2000 || /\s/.test(value)) throw new Error('Hãy dán mã lấy từ trang đăng nhập Claude.');
  session.child.stdin.write(value + '\n');
  let timer;
  const exit = await Promise.race([session.done, new Promise((resolve) => { timer = setTimeout(resolve, 30000, null); })]);
  clearTimeout(timer);
  if (exit !== 0) {
    stopLogin();
    throw new Error('Đăng nhập không thành công. Hãy bấm đăng nhập lại và dán đúng mã.');
  }
  return status();
}

function stopLogin() {
  login?.child.kill();
  login = null;
}

async function cancelLogin() {
  stopLogin();
  return status();
}

async function enable(model) {
  const slug = model || read().model || MODELS[0].slug;
  if (!MODELS.some((item) => item.slug === slug)) throw new Error('Mô hình Claude không hợp lệ.');
  const info = await account();
  if (!info.installed) throw new Error('Không tìm thấy Claude Code trên máy này. Hãy cài đặt rồi thử lại.');
  if (!info.connected) throw new Error('Chưa đăng nhập gói Claude. Hãy bấm “Đăng nhập Claude” rồi thử lại.');
  save({ enabled: true, model: slug });
  return status();
}

async function disable() {
  save({ ...read(), enabled: false });
  return status();
}

function toContent(part) {
  if (part.type === 'text') return { type: 'text', text: part.text };
  const url = String(part.data);
  const match = /^data:([^;]+);base64,(.*)$/s.exec(url);
  return {
    type: 'image',
    source: match ? { type: 'base64', media_type: match[1], data: match[2] } : { type: 'url', url },
  };
}

async function generate(userPrompt, systemPrompt, options = {}, onDelta) {
  const content = Array.isArray(userPrompt) ? userPrompt.map(toContent) : [{ type: 'text', text: String(userPrompt) }];
  const system = [
    systemPrompt || 'Bạn là trợ lý viết nội dung phim ngắn.',
    options.json_mode ? 'Chỉ trả về JSON hợp lệ, không kèm giải thích hay khối mã.' : '',
  ].filter(Boolean).join('\n\n');

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'localminidrama-claude-'));
  try {
    const systemFile = path.join(temp, 'system.txt');
    fs.writeFileSync(systemFile, system);
    let text = '';
    let result;
    const onLine = (line) => {
      let event;
      try { event = JSON.parse(line); } catch (_) { return; }
      if (event.type === 'result') result = event;
      const delta = event.type === 'stream_event' && event.event?.delta;
      if (!delta || delta.type !== 'text_delta') return;
      text += delta.text;
      if (options.streamCallback) options.streamCallback(text);
      if (onDelta) onDelta(delta.text);
    };
    // Tắt toàn bộ công cụ và cấu hình người dùng: nội dung dự án nhập vào không được phép điều khiển máy.
    const run = await runCli([
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--include-partial-messages',
      '--safe-mode',
      '--setting-sources', '',
      '--tools', '',
      '--strict-mcp-config',
      '--no-session-persistence',
      '--system-prompt-file', systemFile,
      '--model', read().model || MODELS[0].slug,
    ], { input: JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n', onLine });

    if (run.signal) throw new Error('Claude không phản hồi kịp, yêu cầu đã bị dừng.');
    if (!result || result.is_error || run.code !== 0) {
      const reason = String(result?.result || run.stderr || 'mã lỗi ' + run.code);
      if (/failed to authenticate|oauth|not logged in|please run \/login/i.test(reason)) {
        throw new Error('Phiên đăng nhập Claude đã hết hạn. Hãy vào “Cấu hình AI” và đăng nhập Claude lại.');
      }
      throw new Error('Claude không hoàn thành yêu cầu: ' + reason.slice(0, 300));
    }
    const output = text || result.result || '';
    if (!output.trim()) throw new Error('Claude trả về nội dung rỗng.');
    return output;
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { enabled, status, enable, disable, generate, startLogin, submitLoginCode, cancelLogin };
