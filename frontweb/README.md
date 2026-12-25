# Giao diện web LocalMiniStudio

Giao diện thực hiện trọn quy trình từ câu chuyện đến thành phẩm trên **một trang**, kết nối với backend Node `backend-node`.

**Phiên bản gói:** `1.2.10` (khớp với [CHANGELOG](../CHANGELOG.md) ở thư mục gốc)

## Quy trình

1. **Tạo câu chuyện**: nhập tóm tắt + phong cách/thể loại → tạo dự án và lưu kịch bản tập 1
2. **Kịch bản**: sửa kịch bản, tiêu đề/ngôn ngữ/phong cách phân cảnh → lưu
3. **Nhân vật**: AI tạo danh sách nhân vật → mỗi nhân vật có thể «Tạo bằng AI» hình tượng (dùng mô hình ảnh cấu hình bên dưới)
4. **Đạo cụ**: trích từ kịch bản / thêm tay → mỗi đạo cụ có thể «Tạo bằng AI» ảnh
5. **Bối cảnh**: trích bối cảnh từ kịch bản → mỗi bối cảnh có thể «Tạo bằng AI» ảnh
6. **Phân cảnh**: tạo phân cảnh theo tập hiện tại
7. **Cấu hình video**: độ phân giải, nhạc nền, hiệu ứng âm thanh, chất lượng, phụ đề, watermark; **cấu hình mô hình AI** (mô hình tạo ảnh, mô hình tạo video)
8. **Tạo video**: gửi tác vụ ghép

## Chạy

```bash
# Cài thư viện
npm install

# Chạy phát triển (cổng mặc định 3013, chuyển tiếp tới backend 5679)
npm run dev

# Đóng gói
npm run build
```

Hãy khởi động `backend-node` trước (ví dụ `http://localhost:5679`) và bảo đảm target của proxy trong `vite.config.js` khớp với backend.

## Công nghệ

- Vue 3 + Vite
- Element Plus
- Pinia
- Vue Router
- Axios
- JavaScript thuần (không TypeScript)
