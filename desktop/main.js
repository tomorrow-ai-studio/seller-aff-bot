const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Bản exe đóng gói hay gặp "hố đen" IPv6 khi kết nối ra ngoài (Cloudflare ETIMEDOUT), nên ưu tiên IPv4 từ sớm
try {
  require('dns').setDefaultResultOrder('ipv4first');
} catch (_) {}

// Cố định thư mục userData để chế độ phát triển và bản exe dùng chung đường dẫn, tránh lệch khi đổi productName
const USERDATA_DIR = path.join(app.getPath('appData'), 'video-ban-hang-desktop');
app.setPath('userData', USERDATA_DIR);

const MAIN_STARTUP_LOG = path.join(USERDATA_DIR, 'main-startup.log');
function writeMainLog(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  try {
    if (!fs.existsSync(USERDATA_DIR)) fs.mkdirSync(USERDATA_DIR, { recursive: true });
    fs.appendFileSync(MAIN_STARTUP_LOG, line);
  } catch (_) {}
}

process.on('uncaughtException', (err) => {
  writeMainLog(`uncaughtException: ${err && err.stack ? err.stack : err}`);
});
process.on('unhandledRejection', (reason) => {
  const text = reason instanceof Error ? reason.stack : String(reason);
  writeMainLog(`unhandledRejection: ${text}`);
});

writeMainLog(`main.js loaded packaged=${app.isPackaged} exec=${process.execPath}`);

const BACKEND_APP_PATH = path.join(__dirname, 'backend-app');
const BACKEND_NODE_PATH = path.join(__dirname, '..', 'backend-node');
const DEFAULT_PORT = 5680;

let serverInstance = null;

/** Chế độ phát triển dùng backend-node (sửa mã có hiệu lực ngay), bản đóng gói dùng backend-app */
function getBackendModulePath() {
  if (app.isPackaged) return BACKEND_APP_PATH;
  // Chế độ phát triển Electron phải dùng backend-app: require sẽ tìm ngược lên desktop/node_modules,
  // nơi better-sqlite3 đã được electron-builder install-app-deps (postinstall) biên dịch đúng ABI của Electron hiện tại.
  // Nếu dùng thẳng backend-node thì sẽ nạp backend-node/node_modules (thường theo ABI của Node trên máy, chắc chắn lỗi).
  if (process.versions.electron && fs.existsSync(path.join(BACKEND_APP_PATH, 'src', 'app.js'))) {
    return BACKEND_APP_PATH;
  }
  return fs.existsSync(BACKEND_NODE_PATH) ? BACKEND_NODE_PATH : BACKEND_APP_PATH;
}

function getBackendCwd() {
  if (app.isPackaged) {
    return path.join(app.getPath('userData'), 'backend');
  }
  return getBackendModulePath();
}

function ensureBackendCwd(backendCwd) {
  if (!fs.existsSync(backendCwd)) {
    fs.mkdirSync(backendCwd, { recursive: true });
  }
  const configsDir = path.join(backendCwd, 'configs');
  const dataDir = path.join(backendCwd, 'data');
  const logsDir = path.join(backendCwd, 'logs');
  const configPath = path.join(configsDir, 'config.yaml');

  if (!fs.existsSync(configsDir)) fs.mkdirSync(configsDir, { recursive: true });
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });

  // Khi cài lần đầu, sao chép config.yaml đóng gói sẵn vào thư mục dữ liệu người dùng
  const bundledConfig = path.join(getBackendModulePath(), 'configs', 'config.yaml');
  if (!fs.existsSync(configPath) && fs.existsSync(bundledConfig)) {
    fs.copyFileSync(bundledConfig, configPath);
  }

  // Mỗi lần khởi động, đồng bộ cưỡng bức mục vendor_lock trong config.yaml đi kèm sang config.yaml của người dùng,
  // để chính sách khoá đặt lúc đóng gói áp dụng cho mọi người dùng, không bị cấu hình cũ còn lại ảnh hưởng.
  if (fs.existsSync(bundledConfig) && fs.existsSync(configPath)) {
    try {
      const yaml = require('js-yaml');
      const userCfg = yaml.load(fs.readFileSync(configPath, 'utf8')) || {};
      const bundledCfg = yaml.load(fs.readFileSync(bundledConfig, 'utf8')) || {};
      if (bundledCfg.vendor_lock !== undefined) {
        userCfg.vendor_lock = bundledCfg.vendor_lock;
        fs.writeFileSync(configPath, yaml.dump(userCfg, { lineWidth: -1 }), 'utf8');
      }
    } catch (e) {
      console.warn('[config] Failed to sync vendor_lock from bundled config:', e.message);
    }
  }
}

/**
 * Lần khởi động đầu, tự sao chép ffmpeg đi kèm vào userData/backend/tools/ffmpeg/.
 * Nguồn: process.resourcesPath/ffmpeg/ (do electron-builder extraResources ghi vào).
 * Nếu đã có thì bỏ qua: không ghi đè, không ảnh hưởng phiên bản người dùng tự thay.
 */
function ensureFfmpeg(backendCwd) {
  if (!app.isPackaged) return;
  const isWin = process.platform === 'win32';
  const ffmpegName = isWin ? 'ffmpeg.exe' : 'ffmpeg';
  const ffprobeName = isWin ? 'ffprobe.exe' : 'ffprobe';

  const destDir = path.join(backendCwd, 'tools', 'ffmpeg');
  const destFfmpeg = path.join(destDir, ffmpegName);

  // Đã có thì bỏ qua (cho phép người dùng tự thay)
  if (fs.existsSync(destFfmpeg)) {
    console.log('[ffmpeg] Already exists at', destFfmpeg);
    return;
  }

  const srcDir = path.join(process.resourcesPath, 'ffmpeg');
  const srcFfmpeg = path.join(srcDir, ffmpegName);
  if (!fs.existsSync(srcFfmpeg)) {
    console.warn(
      '[ffmpeg] Bundled ffmpeg not found, skipping auto-extract. Expected:',
      srcFfmpeg,
      '(trước khi đóng gói hãy đặt ffmpeg.exe vào backend-node/tools/ffmpeg và bảo đảm extraResources trong package.json có thư mục này)'
    );
    return;
  }

  try {
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(srcFfmpeg, destFfmpeg);
    if (!isWin) fs.chmodSync(destFfmpeg, 0o755);

    const srcFfprobe = path.join(srcDir, ffprobeName);
    if (fs.existsSync(srcFfprobe)) {
      const destFfprobe = path.join(destDir, ffprobeName);
      fs.copyFileSync(srcFfprobe, destFfprobe);
      if (!isWin) fs.chmodSync(destFfprobe, 0o755);
    }
    console.log('[ffmpeg] Auto-extracted to', destDir);
  } catch (e) {
    console.warn('[ffmpeg] Auto-extract failed:', e.message);
  }
}

function getWebDistPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'frontweb', 'dist');
  }
  return path.join(__dirname, '..', 'frontweb', 'dist');
}

/**
 * Dò cổng trống: ưu tiên preferredPort, nếu bị chiếm thì để hệ điều hành cấp một cổng trống ngẫu nhiên.
 * Trả về số cổng dùng được.
 */
function findFreePort(preferredPort) {
  const net = require('net');
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => {
      // Cổng ưu tiên bị chiếm, để hệ điều hành cấp ngẫu nhiên
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const port = fallback.address().port;
        fallback.close(() => resolve(port));
      });
    });
    probe.listen(preferredPort, '127.0.0.1', () => {
      probe.close(() => resolve(preferredPort));
    });
  });
}

function createWindow(port) {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    webPreferences: { nodeIntegration: false, contextIsolation: true },
    show: false,
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    const target = new URL(url);
    const isChatGPT = (target.origin === 'https://auth.openai.com' &&
      target.pathname === '/api/accounts/authorize') ||
      (target.origin === 'https://chatgpt.com' && target.pathname === '/settings/usage');
    if (!isChatGPT) return { action: 'allow' };
    shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  win.once('ready-to-show', () => {
    win.show();
    writeMainLog('window ready-to-show');
  });
  // Phòng khi trang mãi không phát ready-to-show khiến người dùng tưởng bấm mà không có gì xảy ra
  setTimeout(() => {
    if (!win.isDestroyed() && !win.isVisible()) {
      win.show();
      writeMainLog('window shown (fallback timeout, check page load)');
    }
  }, 8000);
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    writeMainLog(`did-fail-load code=${code} desc=${desc} url=${url}`);
  });
  writeMainLog(`createWindow loadURL http://127.0.0.1:${port}`);
  win.loadURL(`http://127.0.0.1:${port}`);
  win.on('closed', () => app.quit());
  if (process.env.LOCALMINIDRAMA_DEVTOOLS === '1') {
    win.webContents.openDevTools();
  }
}

/** Backend luôn chạy trong tiến trình chính (dùng tiến trình con khi đóng gói sẽ mở exe lặp lại, tạo quá nhiều tiến trình nên đã bỏ) */
async function startBackend() {
  if (app.isPackaged && process.platform === 'darwin') {
    process.env.PATH = require('./shell-path').mergeShellPath(process.env.PATH, process.env.SHELL);
  }
  const backendCwd = getBackendCwd();
  ensureBackendCwd(backendCwd);
  ensureFfmpeg(backendCwd);
  process.env.WEB_DIST_PATH = getWebDistPath();
  if (app.isPackaged) {
    process.env.LOG_FILE = path.join(backendCwd, 'logs', 'app.log');
    process.env.EXAMPLE_DRAMA_PATH = path.join(process.resourcesPath, 'example_drama');
  } else {
    process.env.EXAMPLE_DRAMA_PATH = path.join(__dirname, '..', 'example_drama');
  }
  process.chdir(backendCwd);

  const backendModulePath = getBackendModulePath();
  try {
    require(path.join(backendModulePath, 'src', 'db', 'migrate.js'));
  } catch (err) {
    console.warn('Migration warning:', err.message);
  }

  const { createApp } = require(path.join(backendModulePath, 'src', 'app.js'));
  const { pathToFileURL } = require('url');
  const { createServer } = require('http');
  const { app: expressApp, config, db } = createApp();
  try {
    const logger = require(path.join(backendModulePath, 'src', 'logger.js'));
    const { initAgent } = await import(pathToFileURL(path.join(backendModulePath, 'src', 'mastra', 'index.mjs')).href);
    const dataDir = path.resolve(backendCwd, path.dirname(config.database.path));
    await initAgent({ db, log: logger, config, dataDir });
  } catch (err) {
    const detail = err && err.stack ? err.stack : (err && err.message ? err.message : err);
    writeMainLog(`Trợ lý chưa sẵn sàng ${detail}`);
    console.warn('Trợ lý chưa sẵn sàng', err && err.message ? err.message : err);
  }
  const preferredPort = config.server?.port || DEFAULT_PORT;

  // Tự dò cổng trống: ưu tiên cổng mặc định, bị chiếm thì hệ điều hành cấp, cho phép chạy nhiều bản cùng lúc
  const port = await findFreePort(preferredPort);
  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} in use, using ${port}`);
  }

  return new Promise((resolve, reject) => {
    const server = createServer(expressApp);
    serverInstance = server;
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => {
      console.log('Backend listening on', port);
      resolve(port);
    });
  });
}

app.whenReady().then(async () => {
  writeMainLog('app.whenReady');
  let port;
  try {
    port = await startBackend();
    writeMainLog(`startBackend ok port=${port}`);
  } catch (err) {
    const stack = err && err.stack ? err.stack : String(err);
    writeMainLog(`Failed to start backend\n${stack}`);
    console.error('Failed to start backend', err);
    const { dialog } = require('electron');
    dialog.showErrorBox(
      'Video Bán Hàng khởi động thất bại',
      `Dịch vụ backend không khởi động được, hãy xem nhật ký:\n${MAIN_STARTUP_LOG}\n\n${stack}`
    );
    app.quit();
    return;
  }
  // Promise của startBackend được resolve trong callback listen nên máy chủ đã sẵn sàng, tạo cửa sổ luôn
  createWindow(port);
});

app.on('before-quit', () => {
  if (serverInstance) {
    serverInstance.close();
    serverInstance = null;
  }
});
