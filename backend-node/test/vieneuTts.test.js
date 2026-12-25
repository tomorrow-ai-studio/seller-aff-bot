'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ttsService = require('../src/services/ttsService');
const aiConfigService = require('../src/services/aiConfigService');

const log = { info() {}, warn() {}, error() {} };

/** Bộ VieNeu giả: "python" là script node ghi ra một tệp WAV im lặng 0,2 giây và chép lại công việc nhận được. */
function fakeRuntime() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vieneu-fake-'));
  const bin = path.join(root, 'tools/vieneu/bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(root, 'dl/vieneu-v3-turbo/onnx_update'), { recursive: true });
  fs.writeFileSync(path.join(bin, 'python'), `#!${process.execPath}
const fs = require('fs'), path = require('path');
const job = JSON.parse(fs.readFileSync(process.argv[process.argv.length - 1]));
const data = Buffer.alloc(19200);
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8);
h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
h.writeUInt32LE(48000, 24); h.writeUInt32LE(96000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
h.write('data', 36); h.writeUInt32LE(data.length, 40);
fs.writeFileSync(path.join(job.out, '0.wav'), Buffer.concat([h, data]));
fs.writeFileSync(${JSON.stringify(root)} + '/job.json', JSON.stringify(job));
`, { mode: 0o755 });
  return root;
}

const config = (root, extra = {}) => ({ provider: 'vieneu', base_url: root, api_key: 'local', model: ['vieneu-v3-turbo'], ...extra });

test('VieNeu đọc lời và lưu thành tệp mp3', async () => {
  const root = fakeRuntime();
  const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'vieneu-out-'));
  const result = await ttsService.synthesize(null, log, { text: 'Xin chào', config: config(root, { voice_id: 'Thùy Dung' }), storage_base: storage });
  assert.match(result.local_path, /^audio\/.+\.mp3$/);
  assert.ok(fs.statSync(path.join(storage, result.local_path)).size > 0);
  const job = JSON.parse(fs.readFileSync(path.join(root, 'job.json')));
  assert.strictEqual(job.text, 'Xin chào');
  assert.strictEqual(job.voice, 'Thùy Dung');
});

test('VieNeu dùng giọng Hải Đăng khi chưa chọn giọng', async () => {
  const root = fakeRuntime();
  await ttsService.synthesize(null, log, { text: 'Chào', config: config(root), storage_base: root });
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(root, 'job.json'))).voice, 'Hải Đăng');
});

test('VieNeu báo rõ khi thư mục chưa có bộ cài', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'vieneu-empty-'));
  await assert.rejects(ttsService.synthesize(null, log, { text: 'Chào', config: config(empty), storage_base: empty }), /Chưa cài VieNeu/);
});

test('Kiểm tra kết nối VieNeu chỉ kiểm bộ cài trên máy', async () => {
  await aiConfigService.testConnection({ ...config(fakeRuntime()), service_type: 'tts' });
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'vieneu-empty-'));
  await assert.rejects(aiConfigService.testConnection({ ...config(empty), service_type: 'tts' }), /Chưa cài VieNeu/);
});
