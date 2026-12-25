-- bổ sung completed_at / error_msg khi image_generations còn thiếu (imageClient dùng để cập nhật trạng thái hoàn tất và lỗi)
ALTER TABLE image_generations ADD COLUMN completed_at TEXT;
ALTER TABLE image_generations ADD COLUMN error_msg TEXT;
