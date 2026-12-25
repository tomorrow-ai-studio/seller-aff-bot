-- Bổ sung image_url / local_path nếu bảng scenes còn thiếu
ALTER TABLE scenes ADD COLUMN image_url TEXT;
ALTER TABLE scenes ADD COLUMN local_path TEXT;
