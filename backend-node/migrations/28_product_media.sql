-- Hàng chờ ảnh và video của kịch bản bán hàng. ref_id: 0 với người dẫn, mã bối cảnh, hoặc mã cảnh
CREATE TABLE IF NOT EXISTS product_media (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  ref_id INTEGER NOT NULL DEFAULT 0,
  script_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  source_key TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  path_key TEXT NOT NULL DEFAULT '',
  retry TEXT NOT NULL DEFAULT '',
  error_msg TEXT,
  generation_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_media_ref ON product_media (kind, ref_id);
