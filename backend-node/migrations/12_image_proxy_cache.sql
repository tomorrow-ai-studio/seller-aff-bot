-- Bảng đệm tải ảnh lên: ghi quan hệ giữa tệp cục bộ và URL trên dịch vụ lưu ảnh trung gian, tránh tải lặp.
-- cache_key: đường dẫn tương đối cục bộ (vd. scenes/ig_xxx.png) hoặc tiền tố hash sha256 của nội dung data URL
CREATE TABLE IF NOT EXISTS image_proxy_cache (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  cache_key  TEXT NOT NULL UNIQUE,
  proxy_url  TEXT NOT NULL,
  created_at TEXT NOT NULL
);
