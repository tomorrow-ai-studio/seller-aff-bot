# Hướng dẫn đóng góp / Contributing Guide

Cảm ơn bạn đã quan tâm đến LocalMiniStudio! Dù là báo lỗi, đề xuất tính năng hay đóng góp mã, chúng tôi đều rất hoan nghênh.

> Thank you for your interest in LocalMiniStudio! All forms of contribution are welcome — bug reports, feature suggestions, or code.

---

## Mục lục / Table of Contents

- [Quy tắc ứng xử](#quy-tắc-ứng-xử--code-of-conduct)
- [Báo lỗi](#báo-lỗi--reporting-bugs)
- [Đề xuất tính năng](#đề-xuất-tính-năng--feature-requests)
- [Đóng góp mã](#đóng-góp-mã--contributing-code)
- [Cài đặt môi trường phát triển](#cài-đặt-môi-trường-phát-triển--development-setup)
- [Phong cách mã](#phong-cách-mã--code-style)
- [Quy ước commit](#quy-ước-commit--commit-convention)

---

## Quy tắc ứng xử / Code of Conduct

Khi tham gia dự án, bạn đồng ý tuân thủ [Quy tắc ứng xử](CODE_OF_CONDUCT.md).  
By participating, you agree to abide by our [Code of Conduct](CODE_OF_CONDUCT.md).

---

## Báo lỗi / Reporting Bugs

1. Trước hết hãy tìm trong [Issues](../../issues) xem vấn đề đã có chưa
2. Nếu chưa, bấm [Tạo Issue mới](../../issues/new/choose) và chọn mẫu **Báo lỗi**
3. Cố gắng điền đầy đủ các bước tái hiện, thông tin môi trường và ảnh chụp màn hình

---

## Đề xuất tính năng / Feature Requests

1. Tìm trong [Issues](../../issues) xem đã có đề xuất tương tự chưa
2. Tạo Issue mới theo mẫu **Đề xuất tính năng**
3. Mô tả rõ tình huống sử dụng để chúng tôi dễ đánh giá mức ưu tiên

---

## Đóng góp mã / Contributing Code

### Quy trình cơ bản

```bash
# 1. Fork kho này, rồi clone bản Fork của bạn
git clone https://github.com/ten-nguoi-dung-cua-ban/LocalMiniDrama.git
cd LocalMiniDrama

# 2. Tạo nhánh tính năng (tách từ nhánh main)
git checkout -b feature/your-feature-name
# hoặc bugfix/your-bug-description

# 3. Hoàn thành công việc và commit
git add .
git commit -m "feat: mô tả ngắn thay đổi"

# 4. Đẩy nhánh lên
git push origin feature/your-feature-name

# 5. Tạo Pull Request trên GitHub
```

### Yêu cầu đối với PR

- Tạo dựa trên nhánh `main`
- Mỗi PR chỉ làm một việc, không trộn các thay đổi không liên quan
- Điền đủ các mục trong mẫu PR
- Kiểm thử cục bộ đạt rồi mới gửi

---

## Cài đặt môi trường phát triển / Development Setup

> Cần Node.js >= 18 / Requires Node.js >= 18

### Khởi động backend

```bash
cd backend-node
npm install
cp configs/config.example.yaml configs/config.yaml
# Sửa config.yaml, điền cấu hình API AI của bạn
npm run migrate   # lần chạy đầu, khởi tạo cơ sở dữ liệu
npm start         # cổng mặc định 5679
```

### Khởi động frontend

```bash
cd frontweb
npm install
npm run dev       # cổng mặc định 3013
```

Mở `http://localhost:3013` trên trình duyệt

### Khởi động chỉ với một cú nhấp (Windows)

Nhấp đúp `run_dev.bat` ở thư mục gốc để chạy cả frontend và backend.

### Phát triển bản desktop (Electron)

```bash
cd desktop
npm install
npm start
```

> Phát triển Electron cần cài Python 3 và Visual Studio C++ Build Tools (để biên dịch better-sqlite3).  
> Xem [tài liệu bắt đầu nhanh](docs/quickstart.md).

---

## Phong cách mã / Code Style

- **Ngôn ngữ**: JavaScript thuần, không dùng TypeScript
- **Frontend**: Vue 3 Composition API + Element Plus, theo cấu trúc component hiện có
- **Backend**: route Express theo mô-đun, giữ đúng phong cách trong `src/routes/`
- **Đặt tên**: biến/hàm dùng camelCase, tên tệp dùng kebab-case
- **Chú thích**: phần logic quan trọng chú thích bằng tiếng Việt hoặc tiếng Anh đều được

---

## Quy ước commit / Commit Convention

Theo định dạng [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>: <mô tả ngắn>

[phần thân tuỳ chọn]
```

Các loại thường dùng:

| type | Ý nghĩa |
|------|------|
| `feat` | Tính năng mới |
| `fix` | Sửa lỗi |
| `docs` | Cập nhật tài liệu |
| `style` | Định dạng mã (không ảnh hưởng logic) |
| `refactor` | Tái cấu trúc |
| `perf` | Tối ưu hiệu năng |
| `chore` | Thay đổi build/thư viện/cấu hình |

Ví dụ:
```
feat: thêm chức năng tạo phân cảnh hàng loạt
fix: sửa lỗi mất tệp video khi xuất ZIP
docs: cập nhật phần cấu hình Volcengine trong hướng dẫn cấu hình AI
```

---

Một lần nữa cảm ơn bạn đã đóng góp! Có thắc mắc, hãy hỏi trong Issue.  
Thanks again for contributing! Feel free to open an issue if you have any questions.
