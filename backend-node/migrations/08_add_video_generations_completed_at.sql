-- bổ sung completed_at / error_msg khi video_generations còn thiếu (videoService dùng để cập nhật trạng thái hoàn tất)
ALTER TABLE video_generations ADD COLUMN completed_at TEXT;
ALTER TABLE video_generations ADD COLUMN error_msg TEXT;
