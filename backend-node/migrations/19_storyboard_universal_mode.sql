-- Phân cảnh: chế độ ảnh tham chiếu cổ điển / chế độ sáng tác toàn năng (mô tả đoạn, trường riêng)
ALTER TABLE storyboards ADD COLUMN creation_mode TEXT DEFAULT 'classic';
ALTER TABLE storyboards ADD COLUMN universal_segment_text TEXT;
