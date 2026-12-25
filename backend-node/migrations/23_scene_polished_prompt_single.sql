-- Thêm vào bảng scenes trường prompt ảnh đơn đầy đủ
-- polished_prompt_single: prompt ảnh đơn sau khi AI văn bản trau chuốt, người dùng sửa được, dùng thẳng khi sinh ảnh đơn
ALTER TABLE scenes ADD COLUMN polished_prompt_single TEXT;
