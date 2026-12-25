/**
 * Ảnh/media cục bộ phân theo "thư mục dự án": projects/{id}_{ngày}_{tên phim cố định}/…
 * - Tài nguyên chung, sản phẩm không có drama_id → library/{category}/…
 * - storage_folder_label ghi vào dramas.metadata, tránh người dùng đổi tên phim làm file mới rơi sang thư mục khác gây phân tán
 */

const PROJECTS = 'projects';
const LIBRARY = 'library';

function sanitizeFolderLabel(title) {
  let s = String(title || 'untitled').trim().slice(0, 20);
  s = s.replace(/[\\/:*?"<>|#\x00-\x1f]/g, '_').replace(/\s+/g, '_');
  return s || 'untitled';
}

function parseMetadata(raw) {
  if (raw == null || raw === '') return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  try {
    const o = JSON.parse(raw);
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch (_) {
    return {};
  }
}

/**
 * Khi thiếu thì ghi storage_folder_label vào dramas.metadata (chỉ ghi một lần)
 * @returns {object} các trường dòng drama sau cập nhật (gồm chuỗi metadata)
 */
function ensureDramaStorageFolderLabel(db, dramaRow) {
  if (!dramaRow || !dramaRow.id) return dramaRow;
  const meta = parseMetadata(dramaRow.metadata);
  if (meta.storage_folder_label && String(meta.storage_folder_label).trim()) {
    return dramaRow;
  }
  const label = sanitizeFolderLabel(dramaRow.title);
  meta.storage_folder_label = label;
  const metaStr = JSON.stringify(meta);
  try {
    db.prepare('UPDATE dramas SET metadata = ?, updated_at = ? WHERE id = ?').run(
      metaStr,
      new Date().toISOString(),
      dramaRow.id
    );
  } catch (_) {}
  return { ...dramaRow, metadata: metaStr };
}

function datePrefixFromCreatedAt(iso) {
  if (!iso) return new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const d = String(iso).slice(0, 10).replace(/-/g, '');
  return d || new Date().toISOString().slice(0, 10).replace(/-/g, '');
}

/**
 * Dựng thư mục tương đối ổn định từ dòng phim (không gồm category)
 */
function buildProjectRelativeDir(dramaRow) {
  const id = String(Number(dramaRow.id) || 0).padStart(4, '0');
  const datePart = datePrefixFromCreatedAt(dramaRow.created_at);
  const meta = parseMetadata(dramaRow.metadata);
  const labelSrc = meta.storage_folder_label || dramaRow.title;
  const label = sanitizeFolderLabel(labelSrc);
  return `${PROJECTS}/${id}_${datePart}_${label}`;
}

/**
 * @param {import('better-sqlite3').Database} db
 * @param {number|null|undefined} dramaId
 * @returns {string} tiền tố tương đối so với gốc storage: projects/… hoặc library
 */
function getProjectStorageSubdir(db, dramaId) {
  const id = Number(dramaId);
  if (!id || id <= 0) return LIBRARY;
  let row = db.prepare(
    'SELECT id, title, created_at, metadata FROM dramas WHERE id = ? AND deleted_at IS NULL'
  ).get(id);
  if (!row) return LIBRARY;
  row = ensureDramaStorageFolderLabel(db, row);
  return buildProjectRelativeDir(row);
}

module.exports = {
  PROJECTS,
  LIBRARY,
  sanitizeFolderLabel,
  parseMetadata,
  ensureDramaStorageFolderLabel,
  buildProjectRelativeDir,
  getProjectStorageSubdir,
};
