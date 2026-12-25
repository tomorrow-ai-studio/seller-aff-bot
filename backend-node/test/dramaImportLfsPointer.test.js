const { it } = require('node:test');
const assert = require('node:assert/strict');
const { importDrama } = require('../src/services/dramaImportService');

it('báo rõ khi file nhập chỉ là con trỏ Git LFS chưa tải nội dung', () => {
  const pointer = Buffer.from('version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 82156132\n');
  assert.throws(() => importDrama(null, {}, { info() {}, error() {} }, pointer), /Git LFS/);
});
