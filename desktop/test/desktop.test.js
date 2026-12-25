const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mergeShellPath } = require('../shell-path');

function fakeShell(body) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'vbh-shell-')), 'sh');
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return file;
}

test('mở từ Finder: thêm PATH của Terminal để thấy codex, claude; bỏ dòng thừa do shell in ra', () => {
  const shell = fakeShell('echo "chào bạn"; PATH="/opt/tools/bin:/usr/bin"; eval "$2"');
  assert.equal(mergeShellPath('/usr/bin:/bin', shell), '/opt/tools/bin:/usr/bin:/bin');
});

test('shell lỗi hoặc không có thì giữ nguyên PATH', () => {
  assert.equal(mergeShellPath('/usr/bin:/bin', fakeShell('exit 1')), '/usr/bin:/bin');
  assert.equal(mergeShellPath('/usr/bin:/bin', '/khong/co/shell'), '/usr/bin:/bin');
});

test('bản đóng gói không mang theo thư mục giọng đọc của máy này', () => {
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'copy-backend.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const text = fs.readFileSync(path.join(__dirname, '..', 'backend-app', 'configs', 'config.yaml'), 'utf8');
  assert.match(text, /vieneu_home: ''/);
  assert.doesNotMatch(text, /\/Users\//);
});
