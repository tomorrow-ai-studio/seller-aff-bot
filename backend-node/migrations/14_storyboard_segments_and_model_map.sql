-- Thêm trường nhóm đoạn cho bảng storyboards
ALTER TABLE storyboards ADD COLUMN segment_index INTEGER DEFAULT 0;
ALTER TABLE storyboards ADD COLUMN segment_title TEXT;

-- Bảng định tuyến mô hình: cấu hình mô hình AI khác nhau theo ngữ cảnh nghiệp vụ
-- key: khoá nghiệp vụ (storyboard_gen / character_gen / frame_prompt / image_polish...)
-- service_type: text / image
-- config_id: ứng với ai_service_configs.id (NULL = dùng cấu hình mặc định)
-- model_override: tuỳ chọn, dùng tên mô hình chỉ định trong cấu hình đó (NULL = dùng mô hình mặc định của cấu hình)
CREATE TABLE IF NOT EXISTS ai_model_map (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  key            TEXT NOT NULL UNIQUE,
  service_type   TEXT NOT NULL DEFAULT 'text',
  config_id      INTEGER,
  model_override TEXT,
  description    TEXT,
  created_at     TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL DEFAULT ''
);
