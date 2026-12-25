-- bổ sung local_path khi bảng characters còn thiếu (đường dẫn ảnh cục bộ của nhân vật)
ALTER TABLE characters ADD COLUMN local_path TEXT;
