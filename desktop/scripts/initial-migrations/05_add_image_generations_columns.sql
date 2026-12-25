-- Bổ sung completed_at / error_msg nếu image_generations còn thiếu
ALTER TABLE image_generations ADD COLUMN completed_at TEXT;
ALTER TABLE image_generations ADD COLUMN error_msg TEXT;
