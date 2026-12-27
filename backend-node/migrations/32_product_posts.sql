-- Mô tả bài đăng của từng kịch bản, AI viết rồi bạn sửa
CREATE TABLE IF NOT EXISTS product_captions (
  script_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT '',
  text TEXT NOT NULL DEFAULT '',
  error_msg TEXT,
  updated_at TEXT NOT NULL
);
-- Các lần đã đăng. Giữ tên và mã sản phẩm lúc đăng để xoá kịch bản hay sản phẩm vẫn đếm đủ số video trong tuần
CREATE TABLE IF NOT EXISTS product_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  script_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  video_path TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL,
  account TEXT NOT NULL,
  posted_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_posts_url ON product_posts (url);
CREATE INDEX IF NOT EXISTS idx_product_posts_script ON product_posts (script_id);
