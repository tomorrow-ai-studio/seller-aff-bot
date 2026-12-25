-- Thêm cột default_model cho cơ sở dữ liệu đã có (cơ sở dữ liệu mới đã có từ tệp 01 thì bỏ qua)
ALTER TABLE ai_service_configs ADD COLUMN default_model TEXT;
