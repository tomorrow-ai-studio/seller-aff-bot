-- Sản phẩm lấy từ link TikTok Shop, duyệt xong thành một dự án (dramas) và một đạo cụ (props)
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  url TEXT NOT NULL,
  product_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  error_msg TEXT,
  title TEXT NOT NULL DEFAULT '',
  data TEXT NOT NULL DEFAULT '{}',
  images TEXT NOT NULL DEFAULT '[]',
  facts TEXT NOT NULL DEFAULT '[]',
  ai_status TEXT NOT NULL DEFAULT '',
  ai_error TEXT,
  drama_id INTEGER,
  prop_id INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_url ON products (url);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_product_id ON products (product_id) WHERE product_id IS NOT NULL;
