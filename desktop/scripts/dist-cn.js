process.env.ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/';
process.env.ELECTRON_BUILDER_BINARIES_MIRROR = 'https://cdn.npmmirror.com/binaries/electron-builder-binaries/';

const { spawnSync } = require('child_process');
const path = require('path');
const isWin = process.platform === 'win32';
const cwd = path.join(__dirname, '..');

// Bước 1: dựng bản đầy đủ (kèm tài nguyên mẫu), đồng thời chuẩn bị frontend/backend
console.log('\n========== [1/2] Dựng bản đầy đủ (kèm tài nguyên mẫu) ==========\n');
const full = spawnSync(isWin ? 'npm.cmd' : 'npm', ['run', 'dist'], {
  stdio: 'inherit',
  shell: isWin,
  cwd,
});
if (full.status !== 0) {
  console.error('Dựng bản đầy đủ thất bại, dừng lại.');
  process.exit(full.status || 1);
}

// Bước 2: dựng bản tinh gọn (không kèm tài nguyên mẫu), frontend/backend đã sẵn sàng nên gọi thẳng electron-builder
console.log('\n========== [2/2] Dựng bản tinh gọn (không kèm tài nguyên mẫu) ==========\n');
const clean = spawnSync(isWin ? 'npm.cmd' : 'npm', ['run', 'clean:unpacked'], {
  stdio: 'inherit',
  shell: isWin,
  cwd,
});
if (clean.status !== 0) {
  console.error('Dọn win-unpacked thất bại, hãy đóng tệp exe đang chạy rồi thử lại.');
  process.exit(clean.status || 1);
}
const lite = spawnSync(
  isWin ? 'npx.cmd' : 'npx',
  ['electron-builder', '--win', '--config', 'electron-builder-lite.json'],
  {
    stdio: 'inherit',
    shell: isWin,
    cwd,
  }
);
if (lite.status !== 0) {
  console.error('Dựng bản tinh gọn thất bại.');
  process.exit(lite.status || 1);
}

console.log('\n========== Đã dựng xong tất cả ==========');
console.log('Thư mục đầu ra: release/');
console.log('  Bộ cài bản đầy đủ: LocalMiniStudio Setup x.x.x.exe');
console.log('  Bản đầy đủ chạy ngay: LocalMiniStudio x.x.x.exe');
console.log('  Bộ cài bản tinh gọn: LocalMiniStudio-Lite-Setup-x.x.x.exe');
console.log('  Bản tinh gọn chạy ngay: LocalMiniStudio-Lite-x.x.x.exe\n');
process.exit(0);
