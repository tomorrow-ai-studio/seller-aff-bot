-- bổ sung image_url / local_path khi bảng scenes còn thiếu (dùng cho ảnh bối cảnh tải lên/sinh ra)
ALTER TABLE scenes ADD COLUMN image_url TEXT;
ALTER TABLE scenes ADD COLUMN local_path TEXT;
