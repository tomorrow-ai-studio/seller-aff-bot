const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { supportsDashScopeWanInterleaveStream } = require('../src/services/imageClient');

describe('#40 supportsDashScopeWanInterleaveStream: dòng Tongyi Wanxiang Wan có hỗ trợ tổ hợp «stream không ảnh tham chiếu + enable_interleave» hay không', () => {
  // wan2.6 là model duy nhất chắc chắn hỗ trợ tổ hợp này
  it('dòng wan2.6: hỗ trợ', () => {
    assert.equal(supportsDashScopeWanInterleaveStream('wan2.6-image'), true);
    assert.equal(supportsDashScopeWanInterleaveStream('wan2.6'), true);
    assert.equal(supportsDashScopeWanInterleaveStream('WAN2.6-IMAGE'), true);
  });

  // wan2.7 là model lỗi mà người báo issue tái hiện được
  it('dòng wan2.7+: không hỗ trợ (sẽ gây lỗi 400)', () => {
    assert.equal(supportsDashScopeWanInterleaveStream('wan2.7-image'), false);
    assert.equal(supportsDashScopeWanInterleaveStream('wan2.8-image'), false);
    assert.equal(supportsDashScopeWanInterleaveStream('wan3.0-image'), false);
  });

  // Model tương lai (giữ chỗ): cho an toàn cũng trả false, tránh giẫm lại lỗi cũ
  it('model lạ: không hỗ trợ (chính sách thận trọng)', () => {
    assert.equal(supportsDashScopeWanInterleaveStream('qwen-image-max'), false);
    assert.equal(supportsDashScopeWanInterleaveStream('unknown-model'), false);
    assert.equal(supportsDashScopeWanInterleaveStream(''), false);
    assert.equal(supportsDashScopeWanInterleaveStream(null), false);
    assert.equal(supportsDashScopeWanInterleaveStream(undefined), false);
  });

  // Kiểm logic chọn «stream» trong 4 tình huống cốt lõi: 
  // stream = interleave = !hasRefs && supportsInterleaveStream
  it('4 tình huống cốt lõi: ma trận tham số đúng', () => {
    const cases = [
      // [model, hasRefs, expectedStream, expectedInterleave]
      ['wan2.6-image', false, true, true],   // Đường cũ: stream + interleave
      ['wan2.6-image', true, false, false],   // Nhiều ảnh tham chiếu: vốn đã không stream
      ['wan2.7-image', false, false, false],  // Đã sửa: wan2.7 không còn stream (hết lỗi 400)
      ['wan2.7-image', true, false, false],   // Nhiều ảnh tham chiếu: vốn không stream
    ];
    for (const [model, hasRefs, expStream, expInterleave] of cases) {
      const supports = supportsDashScopeWanInterleaveStream(model);
      const stream = !hasRefs && supports;
      const interleave = !hasRefs && supports;
      assert.equal(stream, expStream, `${model} hasRefs=${hasRefs}: stream`);
      assert.equal(interleave, expInterleave, `${model} hasRefs=${hasRefs}: interleave`);
    }
  });
});
