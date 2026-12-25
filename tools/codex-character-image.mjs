import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateWithCodex } from '../backend-node/src/services/codexImageSession.mjs';

const api = 'http://127.0.0.1:5679/api/v1';
const root = fileURLToPath(new URL('../', import.meta.url));
const reviewRoot = join(root, 'backend-node/data/.codex-image-review');

async function request(path, options) {
  const response = await fetch(api + path, { ...options, signal: AbortSignal.timeout(15000) });
  const body = await response.json();
  if (!response.ok || !body.success) throw new Error(body.error?.message || 'LocalMiniStudio trả HTTP ' + response.status);
  return body.data;
}

async function character(id) {
  const data = await request('/characters/' + id);
  return data.character;
}

function checksum(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

async function prepare(id, prompt, reference) {
  const target = await character(id);
  const source = await generateWithCodex(prompt, reference ? [{ type: 'localImage', path: resolve(reference) }] : []);
  const bytes = await readFile(source);
  if (bytes.length > 16 * 1024 * 1024 ||
      !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    throw new Error('Ảnh xem trước phải là PNG và không quá 16 MB.');
  }
  await mkdir(reviewRoot, { recursive: true, mode: 0o700 });
  const folder = await mkdtemp(join(reviewRoot, 'anh-'));
  await writeFile(join(folder, 'preview.png'), bytes, { mode: 0o600 });
  const manifest = join(folder, 'review.json');
  await writeFile(manifest, JSON.stringify({
    characterId: target.id, dramaId: target.drama_id, name: target.name, sha256: checksum(bytes),
  }, null, 2), { mode: 0o600 });
  process.stdout.write(JSON.stringify({ character: target.name, preview: join(folder, 'preview.png'), manifest }) + '\n');
}

async function reviewTarget(entry) {
  if (!Number.isSafeInteger(entry.dramaId) || !Number.isSafeInteger(entry.characterId)) {
    throw new Error('Phiếu duyệt thiếu mã dự án hoặc nhân vật.');
  }
  const rows = await request('/dramas/' + entry.dramaId + '/characters');
  const target = rows.find((row) => row.id === entry.characterId);
  if (!target || target.name !== entry.name) throw new Error('Hồ sơ nhân vật đã thay đổi.');
  return target;
}

function extraImages(target) {
  return Array.isArray(target.extra_images) ? target.extra_images : JSON.parse(target.extra_images || '[]');
}

async function apply(manifest) {
  const entry = JSON.parse(await readFile(manifest, 'utf8'));
  const blob = await readFile(join(dirname(manifest), 'preview.png'));
  if (checksum(blob) !== entry.sha256) throw new Error('Ảnh xem trước đã thay đổi sau khi tạo.');
  await reviewTarget(entry);
  const form = new FormData();
  form.append('file', new Blob([blob], { type: 'image/png' }), 'codex-imagegen-' + basename(dirname(manifest)) + '.png');
  form.append('drama_id', String(entry.dramaId));
  const uploaded = await request('/upload/image', { method: 'POST', body: form });
  const current = await reviewTarget(entry);
  const extras = extraImages(current);
  const update = current.ref_image
    ? { extra_images: JSON.stringify([...extras, uploaded.local_path]) }
    : { ref_image: uploaded.local_path };
  await request('/characters/' + entry.characterId + '/image', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(update),
  });
  const saved = await reviewTarget(entry);
  if (saved.ref_image !== uploaded.local_path && !extraImages(saved).includes(uploaded.local_path)) {
    throw new Error('Chưa thấy ảnh trong hồ sơ nhân vật sau khi lưu.');
  }
  process.stdout.write(JSON.stringify({ character: saved.name, path: uploaded.local_path }) + '\n');
}

const [action, idOrManifest, prompt, reference] = process.argv.slice(2);
try {
  if (action === 'prepare' && /^\d+$/.test(idOrManifest || '') && prompt?.trim()) {
    await prepare(idOrManifest, prompt, reference);
  } else if (action === 'apply' && idOrManifest && prompt === '--approved') {
    await apply(resolve(idOrManifest));
  } else {
    throw new Error('Dùng prepare <id nhân vật> <mô tả> [ảnh tham chiếu] hoặc apply <review.json> --approved sau khi đã duyệt.');
  }
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
