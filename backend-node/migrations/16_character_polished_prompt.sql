-- Thêm vào bảng characters trường prompt ảnh bốn góc nhìn sinh sẵn
-- polished_prompt: prompt sinh ảnh đầy đủ sau khi AI văn bản trau chuốt, người dùng sửa được, dùng thẳng khi sinh ảnh
ALTER TABLE characters ADD COLUMN polished_prompt TEXT;
