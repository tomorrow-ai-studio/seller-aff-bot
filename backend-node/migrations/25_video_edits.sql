-- Bản dựng studio: mỗi tập một dòng
CREATE TABLE IF NOT EXISTS video_edits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  episode_id INTEGER NOT NULL UNIQUE,
  revision INTEGER NOT NULL DEFAULT 1,
  document TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
