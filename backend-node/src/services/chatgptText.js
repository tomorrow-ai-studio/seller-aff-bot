const { createOpenAI } = require('@ai-sdk/openai');
const session = require('./chatgptSession');

function formatRequest(original) {
  const body = {
    model: original.model,
    store: false,
    stream: true,
    input: original.input
      .filter((item) => item.type !== 'item_reference')
      .map((item) => {
        if (item.role === 'system') return { ...item, role: 'developer' };
        if (item.type === 'function_call') return { ...item, namespace: 'localminidrama' };
        return item;
      }),
    include: ['reasoning.encrypted_content'],
  };
  if (original.instructions) body.instructions = original.instructions;
  if (original.text) body.text = original.text;
  const functions = original.tools?.filter((tool) => tool.type === 'function') || [];
  if (functions.length) {
    body.tools = [{
      type: 'namespace',
      name: 'localminidrama',
      description: 'Công cụ dự án phim hiện tại',
      tools: functions,
    }];
  }
  return body;
}

class ChatGPTError extends Error {}

function displayError(error) {
  for (let cause = error; cause; cause = cause.cause) {
    if (cause instanceof ChatGPTError) return cause;
  }
  return error;
}

function inferenceError(code, status) {
  if (status === 401) return new ChatGPTError('Phiên ChatGPT đã hết hiệu lực. Hãy đăng nhập lại.');
  if (status === 429 || code === 'subscription_sharing_usage_limit_exceeded') {
    return new ChatGPTError('Đã chạm giới hạn ChatGPT. Hãy xem mức sử dụng trong ChatGPT.');
  }
  if (status === 403 || code === 'subscription_sharing_usage_unavailable') {
    return new ChatGPTError('Tài khoản ChatGPT chưa cấp quyền hoặc chưa có hạn mức dùng cho ứng dụng.');
  }
  return new ChatGPTError('ChatGPT không hoàn thành yêu cầu' + (status ? ' (HTTP ' + status + ')' : '') + '.');
}

// Chỉ ngắt khi ChatGPT ngừng gửi dữ liệu; trần tổng thời gian để một luồng không chạy mãi.
const IDLE_MS = 5 * 60 * 1000;
const MAX_MS = 30 * 60 * 1000;

function idleTimeout() {
  const controller = new AbortController();
  const abort = (message) => () => controller.abort(new ChatGPTError(message));
  const max = setTimeout(abort('ChatGPT chạy quá 30 phút nên đã bị ngắt.'), MAX_MS);
  let idle;
  const done = () => { clearTimeout(idle); clearTimeout(max); };
  const touch = () => {
    clearTimeout(idle);
    idle = setTimeout(abort('ChatGPT không gửi thêm dữ liệu trong 5 phút nên đã bị ngắt.'), IDLE_MS);
    idle.unref?.();
  };
  max.unref?.();
  touch();
  return { signal: controller.signal, touch, done };
}

// SDK xử lý chi tiết SSE và gọi công cụ. Bộ kiểm tra này đảm bảo luồng chỉ thành công khi có sự kiện kết thúc chính thức.
function requireCompletion(response, timer) {
  const decoder = new TextDecoder();
  let buffer = '';
  let completed = false;
  function inspect(block) {
    const data = block.split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    const event = JSON.parse(data);
    if (event.type === 'response.completed') completed = true;
    if (['error', 'response.failed', 'response.incomplete'].includes(event.type)) {
      throw inferenceError(event.response?.error?.code || event.code);
    }
  }
  const stream = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      timer.touch();
      buffer += decoder.decode(chunk, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop();
      for (const block of blocks) inspect(block);
      controller.enqueue(chunk);
    },
    flush() {
      timer.done();
      inspect(buffer + decoder.decode());
      if (!completed) throw new ChatGPTError('Kết nối ChatGPT bị gián đoạn trước khi hoàn tất.');
    },
  }));
  return new Response(stream, { status: response.status, headers: response.headers });
}

async function responsesFetch(url, init) {
  if (String(url) !== session.API + '/responses') throw new Error('Địa chỉ Responses API không hợp lệ.');
  const { accessToken } = await session.getAccess();
  const signal = init.signal;
  const timer = idleTimeout();
  const response = await session.secureFetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + accessToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(formatRequest(JSON.parse(init.body))),
    signal: signal ? AbortSignal.any([signal, timer.signal]) : timer.signal,
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw inferenceError(undefined, response.status);
  }
  return requireCompletion(response, timer);
}

const provider = createOpenAI({ apiKey: 'chatgpt-oauth', baseURL: session.API, fetch: responsesFetch });
const providerOptions = { openai: { store: false, strictJsonSchema: false } };

async function getModel() {
  const account = await session.getAccess();
  const slug = account.model || (await session.listModels())[0].slug;
  return provider.responses(slug);
}

async function generate(...args) {
  try {
    return await streamText(...args);
  } catch (error) {
    throw displayError(error);
  }
}

async function streamText(userPrompt, systemPrompt, options = {}, onDelta) {
  const model = await getModel();
  const { stream } = await model.doStream({
    prompt: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: Array.isArray(userPrompt) ? userPrompt : [{ type: 'text', text: userPrompt }] },
    ],
    providerOptions,
    ...(options.json_mode ? { responseFormat: { type: 'json' } } : {}),
  });
  let text = '';
  for await (const part of stream) {
    if (part.type === 'error') {
      throw part.error instanceof Error ? part.error : inferenceError(part.error?.code);
    }
    if (part.type !== 'text-delta') continue;
    text += part.delta;
    if (options.streamCallback) options.streamCallback(text);
    if (onDelta) onDelta(part.delta);
  }
  if (!text.trim()) throw new Error('ChatGPT trả về nội dung rỗng.');
  return text;
}

module.exports = { getModel, generate, providerOptions, displayError };
