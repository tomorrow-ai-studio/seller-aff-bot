const test = require('node:test');
const assert = require('node:assert/strict');
const codex = require('../src/services/codexImageProvider');

// Năm ảnh tham chiếu bị từ chối trước khi gọi Codex: đủ để xem hai yêu cầu chồng nhau đi qua hàng chờ thế nào
const tooMany = { prompt: 'x', reference_image_urls: ['a', 'b', 'c', 'd', 'e'] };

test('yêu cầu đến khi đang tạo ảnh khác thì xếp hàng, không báo bận', async () => {
  const results = await codex.run(true, () => Promise.allSettled([codex.generate(tooMany), codex.generate(tooMany)]));
  for (const r of results) assert.match(r.reason.message, /tối đa 4 ảnh tham chiếu/);
});
