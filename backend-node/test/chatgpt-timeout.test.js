const assert = require('node:assert/strict');
const { test } = require('node:test');

const session = require('../src/services/chatgptSession');
const chatgptText = require('../src/services/chatgptText');

const MINUTE = 60 * 1000;
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate); };
const sse = (event) => new TextEncoder().encode('data: ' + JSON.stringify(event) + '\n\n');

function fakeStream(t) {
  let controller;
  t.mock.method(session, 'getAccess', async () => ({ accessToken: 'x', model: 'm' }));
  t.mock.method(session, 'secureFetch', async (_url, init) => {
    const body = new ReadableStream({ start(c) { controller = c; } });
    init.signal.addEventListener('abort', () => controller.error(init.signal.reason));
    return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
  });
  t.mock.timers.enable({ apis: ['setTimeout'] });
  return { send: (event) => controller.enqueue(sse(event)), end: () => controller.close() };
}

test('ChatGPT ngừng gửi dữ liệu 5 phút thì ngắt và báo rõ lý do', async (t) => {
  fakeStream(t);
  let outcome = 'đang chờ';
  chatgptText.generate('a', '', {}).then(() => { outcome = 'xong'; }, (error) => { outcome = error.message; });
  await settle();
  t.mock.timers.tick(5 * MINUTE);
  await settle();
  assert.match(outcome, /không gửi thêm dữ liệu/);
});

test('ChatGPT vẫn đang trả dữ liệu thì chạy quá 5 phút không bị ngắt', async (t) => {
  const stream = fakeStream(t);
  const result = chatgptText.generate('a', '', {});
  await settle();
  stream.send({ type: 'response.output_item.added', output_index: 0, item: { type: 'message', id: 'i' } });
  for (const delta of ['Một ', 'hai ', 'ba']) {
    t.mock.timers.tick(4 * MINUTE);
    stream.send({ type: 'response.output_text.delta', item_id: 'i', delta });
    await settle();
  }
  stream.send({ type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } });
  stream.end();
  assert.equal(await result, 'Một hai ba');
});
