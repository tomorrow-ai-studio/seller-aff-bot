-- Mô tả video bạn đã tự sửa. refs là các ảnh theo thứ tự @ảnh1, @ảnh2… lúc sửa, version là dấu của kịch bản và ảnh lúc đó
CREATE TABLE IF NOT EXISTS product_video_prompts (
  script_id INTEGER PRIMARY KEY,
  text TEXT NOT NULL,
  refs TEXT NOT NULL DEFAULT '[]',
  version TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);
