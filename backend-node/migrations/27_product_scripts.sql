-- Kịch bản bán hàng của từng sản phẩm, duyệt xong thành một tập (episodes) kèm phân cảnh
CREATE TABLE IF NOT EXISTS product_scripts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  note TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  error_msg TEXT,
  episode_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_product_scripts_product ON product_scripts (product_id);
