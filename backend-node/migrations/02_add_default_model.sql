-- Mô hình mặc định khi sinh nội dung (chọn một trong danh sách model của cấu hình)
ALTER TABLE ai_service_configs ADD COLUMN default_model TEXT;
