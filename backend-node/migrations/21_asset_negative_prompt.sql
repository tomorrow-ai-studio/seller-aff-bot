-- Nhân vật / bối cảnh / đạo cụ: prompt phủ định tuỳ chọn (gộp gửi vào API sinh ảnh khi chỉ định rõ model)
ALTER TABLE characters ADD COLUMN negative_prompt TEXT;
ALTER TABLE scenes ADD COLUMN negative_prompt TEXT;
ALTER TABLE props ADD COLUMN negative_prompt TEXT;
