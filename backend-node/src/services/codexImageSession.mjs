import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { createInterface } from 'node:readline';

async function withCodex(action, timeoutMs = 5 * 60_000) {
  const cwd = await mkdtemp(join(tmpdir(), 'localministudio-imagegen-'));
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.OPENAI_BASE_URL;
  delete env.CODEX_API_KEY;
  const proc = spawn('codex', [
    '-c', 'model_provider="openai"', '-c', 'features.shell_tool=false', '-c', 'features.image_generation=true',
    '-c', 'features.multi_agent=false', '-c', 'mcp_servers={}', 'app-server',
  ], { cwd, env, stdio: ['pipe', 'pipe', 'ignore'] });
  const output = createInterface({ input: proc.stdout });
  const pending = new Map();
  const images = new Set();
  let imageFailure;
  let assistantMessage;
  let sequence = 0;
  let finishTurn;
  let failTurn;
  const turnDone = new Promise((resolve, reject) => { finishTurn = resolve; failTurn = reject; });
  turnDone.catch(() => {});
  function fail(error) {
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
    failTurn(error);
  }
  function rpc(method, params) {
    const id = ++sequence;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ id, method, params }) + '\n', (err) => {
        if (err) fail(err);
      });
    });
  }
  proc.on('error', (error) => fail(error.code === 'ENOENT'
    ? new Error('Chưa tìm thấy Codex CLI. Hãy cài Codex rồi đăng nhập bằng ChatGPT Plus.')
    : error));
  proc.on('exit', () => fail(new Error('Codex App Server đã dừng.')));
  proc.stdin.on('error', fail);
  output.on('line', (line) => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.method && message.id !== undefined) {
      proc.stdin.write(JSON.stringify({ id: message.id, error: { code: -32601, message: 'Yêu cầu ngoài phạm vi tạo ảnh.' } }) + '\n');
      return;
    }
    const callback = pending.get(message.id);
    if (callback) {
      pending.delete(message.id);
      if (message.error) callback.reject(new Error(message.error.message));
      else callback.resolve(message.result);
      return;
    }
    if (message.method === 'item/completed') {
      const item = message.params.item;
      if (item.type === 'imageGeneration') {
        if (item.failure) imageFailure = item.failure.message;
        else if (isAbsolute(item.savedPath || '')) images.add(item.savedPath);
      }
      if (item.type === 'assistantMessage') assistantMessage = item.text;
    }
    if (message.method === 'turn/completed') finishTurn({ turn: message.params.turn, imageFailure, assistantMessage });
  });

  const timer = setTimeout(() => fail(new Error('Codex tạo ảnh quá thời gian chờ.')), timeoutMs);
  try {
    await rpc('initialize', { clientInfo: { name: 'localministudio_image_review', version: '0.1.0' }, capabilities: { experimentalApi: true } });
    proc.stdin.write(JSON.stringify({ method: 'initialized' }) + '\n');
    const account = (await rpc('account/read', { refreshToken: false })).account;
    if (account?.type !== 'chatgpt' || account.planType !== 'plus') throw new Error('Codex cần đăng nhập bằng tài khoản ChatGPT Plus.');
    if (!(await rpc('modelProvider/capabilities/read', {})).imageGeneration) throw new Error('Phiên Codex chưa có ImageGen tích hợp.');

    return await action({ rpc, cwd, images, turnDone, account });
  } finally {
    clearTimeout(timer);
    output.close();
    proc.kill();
    await rm(cwd, { recursive: true, force: true });
  }
}

export function checkCodexImageGen() {
  return withCodex(({ account }) => ({ connected: true, plan: account.planType }), 15000);
}

export function generateWithCodex(prompt, references = []) {
  return withCodex(async ({ rpc, cwd, images, turnDone }) => {
    const { thread } = await rpc('thread/start', { cwd, sandbox: 'read-only', approvalPolicy: 'never', ephemeral: true });
    const input = [{
      type: 'text', text_elements: [], text: [
        '$imagegen — Gọi đúng một lần công cụ tích hợp image_gen.imagegen để tạo ảnh PNG. Dùng công cụ ngay; chỉ trả lời bằng văn bản nếu ImageGen báo lỗi.',
        'Không chạy lệnh shell, không tạo ảnh bằng mã hoặc công cụ khác, không dùng API key.',
        references.length ? 'Dùng ảnh đính kèm làm tham chiếu cho cảnh mới.' : 'Tạo ảnh từ mô tả, không cần ảnh đầu vào.',
        prompt,
      ].join('\n'),
    }];
    input.push(...references);
    await rpc('turn/start', { threadId: thread.id, input });
    const { turn, imageFailure, assistantMessage } = await turnDone;
    if (turn.status !== 'completed') throw new Error(turn.error?.message || 'Lượt tạo ảnh Codex bị gián đoạn.');
    if (images.size > 1) throw new Error('Codex trả về nhiều ảnh cho một yêu cầu.');
    if (images.size === 0) {
      const detail = String(imageFailure || assistantMessage || '').trim().slice(0, 280);
      throw new Error('Codex kết thúc mà không lưu ảnh PNG.' + (detail ? ' ' + detail : ''));
    }
    return [...images][0];
  });
}
