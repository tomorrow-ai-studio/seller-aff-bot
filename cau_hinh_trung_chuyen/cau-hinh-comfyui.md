# Chạy bằng PowerShell có sẵn của hệ thống
# 1. Bọc ComfyUI thành API chuẩn OpenAI
CD C:\ComfyUI
git clone https://github.com/pnyxai/comfyui-openai-api.git
# 2. Vào thư mục
CD C:\ComfyUI\comfyui-openai-api\apps\rust\comfyui-openai-api
# 3. Cài môi trường Rust cho proxy ComfyUI OpenAI API
https://rust-lang.org/zh-CN/tools/install/
# 4. Biên dịch mã proxy ComfyUI OpenAI API bằng Rust
cargo clean
cargo build --release
# 5. Khởi động; terminal hiện "Proxy server listening on 0.0.0.0:8080" là thành công.
./target/release/comfyui-openai-api

# Địa chỉ API OpenAI tạo ra: http://127.0.0.1:8080/v1/images/generations

Cảm ơn thành viên nhóm Âu tiên tạo (thành viên nhóm) đã tổng hợp hướng dẫn
