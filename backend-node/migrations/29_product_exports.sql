-- Video hoàn chỉnh (giọng đọc, chữ, nhạc) của từng kịch bản, dựng trên máy
CREATE TABLE IF NOT EXISTS product_exports (
  script_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'queued',
  source_key TEXT NOT NULL DEFAULT '',
  path TEXT NOT NULL DEFAULT '',
  path_key TEXT NOT NULL DEFAULT '',
  warning TEXT NOT NULL DEFAULT '',
  error_msg TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
