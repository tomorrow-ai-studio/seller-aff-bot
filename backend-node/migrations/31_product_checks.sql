-- Kiểm tra trước khi đăng: kết quả so video với ảnh sản phẩm và dấu đã bật nhãn AI, đều gắn với đúng một tệp video
CREATE TABLE IF NOT EXISTS product_checks (
  script_id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT '',
  video_path TEXT,
  issues TEXT NOT NULL DEFAULT '[]',
  error_msg TEXT,
  checked_at TEXT,
  labeled_path TEXT,
  labeled_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
