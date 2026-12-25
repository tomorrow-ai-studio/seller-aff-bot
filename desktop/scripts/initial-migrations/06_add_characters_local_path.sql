-- Bổ sung local_path nếu bảng characters còn thiếu
ALTER TABLE characters ADD COLUMN local_path TEXT;
