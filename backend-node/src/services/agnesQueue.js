'use strict';

/**
 * Agnes trả 503 "video queue is full" khi máy chủ quá tải. Xếp các yêu cầu gửi đi thành một hàng,
 * yêu cầu đầu hàng chờ rồi gửi lại cho tới khi được nhận hoặc quá thời gian chờ.
 */
// Đang tạm ẩn: đổi thành true để bật lại hàng chờ
const ENABLED = false;
const INTERVAL_MS = 30000;
const MAX_WAIT_MS = 30 * 60000;
let tail = Promise.resolve();

const isQueueFull = (res) => res.status === 503 && /queue is full/i.test(res.raw || '');

/** submit: () => Promise<{ status, raw }> */
function submitQueued(submit, {
  enabled = ENABLED,
  onWait,
  shouldStop,
  intervalMs = INTERVAL_MS,
  maxWaitMs = MAX_WAIT_MS,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  if (!enabled) return submit();
  const run = async () => {
    let res = await submit();
    for (let n = 1; isQueueFull(res) && n * intervalMs <= maxWaitMs; n += 1) {
      if (shouldStop?.()) break;
      onWait?.(n);
      await sleep(intervalMs);
      if (shouldStop?.()) break;
      res = await submit();
    }
    return res;
  };
  const result = tail.then(run);
  tail = result.catch(() => {});
  return result;
}

module.exports = { submitQueued };
