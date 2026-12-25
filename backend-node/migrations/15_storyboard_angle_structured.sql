-- Thêm các trường góc nhìn có cấu trúc (bộ ba) cho bảng storyboards
-- angle_h: hướng ngang (front / front_left / left / back_left / back / back_right / right / front_right)
-- angle_v: góc ngẩng/cúi (worm / low / eye_level / high)
-- angle_s: cỡ cảnh (close_up / medium / wide)
-- Giữ trường angle cũ (văn bản) để tương thích dữ liệu sẵn có, dữ liệu mới ưu tiên dùng bộ ba
ALTER TABLE storyboards ADD COLUMN angle_h TEXT;
ALTER TABLE storyboards ADD COLUMN angle_v TEXT;
ALTER TABLE storyboards ADD COLUMN angle_s TEXT;
