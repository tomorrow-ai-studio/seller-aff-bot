const test = require('node:test');
const assert = require('node:assert/strict');
const { submitQueued } = require('../src/services/agnesQueue');

const full = { status: 503, raw: '{"message":"video queue is full, please retry later"}' };
const ok = { status: 200, raw: '{"id":"v1"}' };
const fast = { enabled: true, sleep: async () => {}, intervalMs: 1000, maxWaitMs: 5000 };
const sequence = (...items) => { let i = 0; const fn = async () => { fn.calls += 1; return items[Math.min(i++, items.length - 1)]; }; fn.calls = 0; return fn; };

test('hàng đợi đầy thì chờ rồi gửi lại, có báo tiến trình', async () => {
  const submit = sequence(full, full, ok);
  const waits = [];
  const r = await submitQueued(submit, { ...fast, onWait: (n) => waits.push(n) });
  assert.equal(r.status, 200);
  assert.deepEqual(waits, [1, 2]);
});

test('lỗi khác thì trả về ngay', async () => {
  const submit = sequence({ status: 503, raw: 'maintenance' });
  assert.equal((await submitQueued(submit, fast)).status, 503);
  assert.equal(submit.calls, 1);
});

test('quá thời gian chờ thì trả lỗi cuối', async () => {
  const submit = sequence(full);
  assert.equal((await submitQueued(submit, fast)).status, 503);
  assert.equal(submit.calls, 6);
});

test('tác vụ bị huỷ thì thôi gửi', async () => {
  const submit = sequence(full);
  await submitQueued(submit, { ...fast, shouldStop: () => submit.calls >= 2 });
  assert.equal(submit.calls, 2);
});

test('các yêu cầu được gửi lần lượt theo thứ tự', async () => {
  const log = [];
  const first = sequence(full, ok);
  await Promise.all([
    submitQueued(async () => { log.push('a'); return first(); }, fast),
    submitQueued(async () => { log.push('b'); return ok; }, fast),
  ]);
  assert.deepEqual(log, ['a', 'a', 'b']);
});

test('một yêu cầu lỗi không làm kẹt hàng đợi', async () => {
  await assert.rejects(submitQueued(async () => { throw new Error('mang'); }, fast), /mang/);
  assert.equal((await submitQueued(async () => ok, fast)).status, 200);
});

test('mặc định tắt: không chờ, không gửi lại', async () => {
  const submit = sequence(full, ok);
  assert.equal((await submitQueued(submit)).status, 503);
  assert.equal(submit.calls, 1);
});
