-- bổ sung trường ngoại hình cho character_libraries (tham chiếu khi sinh phân cảnh)
ALTER TABLE character_libraries ADD COLUMN appearance TEXT;
ALTER TABLE character_libraries ADD COLUMN identity_anchors TEXT;
ALTER TABLE character_libraries ADD COLUMN style_tokens TEXT;
ALTER TABLE character_libraries ADD COLUMN color_palette TEXT;
ALTER TABLE character_libraries ADD COLUMN four_view_image_url TEXT;

-- bổ sung trường điểm neo cho characters (trích ra khi AI sinh nhân vật)
ALTER TABLE characters ADD COLUMN identity_anchors TEXT;
ALTER TABLE characters ADD COLUMN style_tokens TEXT;
ALTER TABLE characters ADD COLUMN color_palette TEXT;
ALTER TABLE characters ADD COLUMN four_view_image_url TEXT;
