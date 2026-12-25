# Thư mục FFmpeg cục bộ

Đặt tệp thực thi ffmpeg vào thư mục này, backend sẽ ưu tiên dùng, **không cần cấu hình biến môi trường**.

## Các tệp cần chép (Windows)

- `ffmpeg.exe`
- `ffprobe.exe` (nếu cần dò thời lượng và thông tin khác)

Chép từ thư mục `bin` của bản build FFmpeg chính thức vào thư mục này là được.

## Chép một lệnh (tuỳ chọn)

Nếu ffmpeg của bạn nằm ở `D:\Program Files\ffmpeg-8.0.1-essentials_build\bin`, có thể chạy trong thư mục **backend-node**: 

```bash
node scripts/copy-ffmpeg.js "D:\Program Files\ffmpeg-8.0.1-essentials_build\bin"
```

Lệnh này sẽ chép `ffmpeg.exe` và `ffprobe.exe` vào thư mục này.

## Thứ tự ưu tiên đường dẫn

1. Tệp trong thư mục này: `ffmpeg` (hoặc trên Windows là `ffmpeg.exe`)
2. Biến môi trường `FFMPEG_PATH` (nếu đã đặt)
3. Trong PATH hệ thống: `ffmpeg`
