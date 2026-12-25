// Nạp trước khi chạy kiểm thử: không đọc lựa chọn nguồn văn bản trong data/ thật,
// nếu không bài thử sẽ gọi Claude hoặc ChatGPT thật của người dùng.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const config = require('../../src/config');

const { loadConfig } = config;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'video-ban-hang-test-'));
const root = process.cwd();
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
config.loadConfig = () => {
  const c = loadConfig();
  if (process.cwd() !== root) return c; // bài thử tự chuyển sang thư mục tạm riêng
  return { ...c, database: { ...c.database, path: path.join(dir, 'test.db') } };
};
