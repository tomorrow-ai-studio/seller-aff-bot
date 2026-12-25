-- Thêm trường api_protocol: chỉ định rõ chuẩn API, độc lập với provider (tên nhà cung cấp).
-- Ưu tiên cao hơn suy luận từ provider, giúp trạm trung chuyển/nhà cung cấp tự định nghĩa nêu rõ định dạng API.
-- Giá trị hợp lệ: openai / volcengine / dashscope / gemini / nano_banana
ALTER TABLE ai_service_configs ADD COLUMN api_protocol TEXT DEFAULT '' NOT NULL;
