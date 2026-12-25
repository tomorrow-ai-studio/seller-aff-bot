const { AsyncLocalStorage } = require('node:async_hooks');
const { mkdtemp, readFile, realpath, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { isAbsolute, join, relative, resolve, sep } = require('node:path');
const { loadConfig } = require('../config');

const localRequest = new AsyncLocalStorage();
const provider = 'codex_imagegen';
const maxImageBytes = 16 * 1024 * 1024;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
// Codex chỉ tạo được mỗi lần một ảnh: yêu cầu đến sau xếp hàng chờ lượt
let queue = Promise.resolve();

function run(isLocal, callback) {
  return localRequest.run(isLocal, callback);
}

function requireLocal() {
  if (localRequest.getStore() !== true) throw new Error('Codex ImageGen chỉ dùng được khi mở ứng dụng trên máy đang chạy Codex.');
}

async function status() {
  requireLocal();
  const session = await import('./codexImageSession.mjs');
  return session.checkCodexImageGen();
}

async function referenceInput(value, folder, index, storageRoot, filesBaseUrl) {
  const ref = String(value).trim();
  const data = /^data:image\/(png|jpe?g|webp);base64,([a-z0-9+/=\s]+)$/i.exec(ref);
  if (data) {
    if (data[2].length > maxImageBytes * 1.4) throw new Error('Ảnh tham chiếu Codex quá lớn.');
    const file = join(folder, `ref-${index}.${data[1]}`);
    await writeFile(file, Buffer.from(data[2], 'base64'), { mode: 0o600 });
    return { type: 'localImage', path: file };
  }
  let local = ref;
  if (/^https?:\/\//i.test(ref)) {
    const url = new URL(ref);
    const base = filesBaseUrl && new URL(filesBaseUrl);
    if (base && url.origin === base.origin && url.pathname.startsWith(base.pathname.replace(/\/$/, '') + '/')) {
      local = decodeURIComponent(url.pathname.slice(base.pathname.replace(/\/$/, '').length + 1));
    } else {
      return { type: 'image', url: url.href };
    }
  } else if (ref.startsWith('/static/')) {
    local = decodeURIComponent(ref.slice('/static/'.length));
  }
  const root = await realpath(storageRoot);
  const file = await realpath(resolve(root, local)).catch(() => {
    throw new Error('Không tìm thấy ảnh tham chiếu trong kho LocalMiniStudio.');
  });
  const rel = relative(root, file);
  if (!rel || rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)) {
    throw new Error('Ảnh tham chiếu phải nằm trong kho LocalMiniStudio.');
  }
  return { type: 'localImage', path: file };
}

async function generate(opts) {
  requireLocal();
  const turn = queue.then(() => generateOne(opts));
  queue = turn.catch(() => {});
  return turn;
}

async function generateOne(opts) {
  let folder;
  try {
    const cfg = loadConfig();
    const storage = opts.storage_local_path || cfg.storage?.local_path || './data/storage';
    const base = opts.files_base_url || cfg.storage?.base_url;
    folder = await mkdtemp(join(tmpdir(), 'lms-codex-refs-'));
    const refs = (opts.reference_image_urls || []).filter(Boolean);
    if (refs.length > 4) throw new Error('Codex ImageGen nhận tối đa 4 ảnh tham chiếu trong LocalMiniStudio.');
    const inputs = await Promise.all(refs.map((value, index) => referenceInput(value, folder, index, storage, base)));
    const session = await import('./codexImageSession.mjs');
    const prompt = [
      opts.prompt,
      opts.size && `Dùng bố cục theo tỷ lệ của kích thước ${opts.size}.`,
      opts.negativePrompt && `Tránh các chi tiết sau: ${opts.negativePrompt}.`,
    ].filter(Boolean).join('\n');
    const result = await session.generateWithCodex(prompt, inputs);
    const bytes = await readFile(result);
    if (bytes.length > maxImageBytes || !bytes.subarray(0, 8).equals(pngHeader)) {
      throw new Error('Codex chưa trả ảnh PNG hợp lệ dưới 16 MB.');
    }
    return { image_url: 'data:image/png;base64,' + bytes.toString('base64') };
  } finally {
    if (folder) await rm(folder, { recursive: true, force: true });
  }
}

module.exports = { provider, run, status, generate };
