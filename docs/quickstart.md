# Bắt đầu nhanh / Hướng dẫn phát triển

**Điều hướng: [Trang chủ dự án](../README.md) | [English](en.md) | [Cấu hình AI](configuration.md) | [Lịch sử phiên bản](changelog.md)**

---

## Mục lục

- [Cách chạy 1: tải exe (khuyên dùng cho người dùng thông thường)](#cách-chạy-1-tải-exe-khuyên-dùng-cho-người-dùng-thông-thường)
- [Cách chạy 2: chế độ phát triển (khuyên dùng cho lập trình viên)](#cách-chạy-2-chế-độ-phát-triển-khuyên-dùng-cho-lập-trình-viên)
  - [Yêu cầu môi trường](#yêu-cầu-môi-trường)
  - [Khởi động backend](#1-khởi-động-backend)
  - [Khởi động frontend](#2-khởi-động-frontend)
  - [Script khởi động một chạm](#3-script-khởi-động-một-chạm)
- [Đóng gói thành exe cho Windows](#đóng-gói-thành-exe-cho-windows)
- [Tệp cấu hình](#tệp-cấu-hình)
- [Cơ sở dữ liệu và thư mục dữ liệu](#cơ-sở-dữ-liệu-và-thư-mục-dữ-liệu)
- [Câu hỏi thường gặp FAQ](#câu-hỏi-thường-gặp-faq)

---

## Cách chạy 1: tải exe (khuyên dùng cho người dùng thông thường)

1. Vào trang **[Releases](../../releases)** tải phiên bản mới nhất:
   - `LocalMiniDrama Setup x.x.x.exe` — bộ cài NSIS (khuyên dùng, chọn được đường dẫn cài đặt)
   - `LocalMiniDrama x.x.x.exe` — bản portable không cần cài, giải nén là dùng

2. Nhấp đúp để chạy, phần mềm tự khởi động dịch vụ backend đi kèm.

3. Lần chạy đầu, tệp cấu hình được tạo tại đường dẫn sau:
   ```
   %APPDATA%\LocalMiniDrama\backend\configs\config.yaml
   ```

4. Bấm «Cấu hình AI» ở góc trên bên phải, điền AI API Key của bạn là bắt đầu dùng được.

> 💡 Chưa biết xin API Key ở đâu? Xem → [Hướng dẫn cấu hình AI](configuration.md)

---

## Cách chạy 2: chế độ phát triển (khuyên dùng cho lập trình viên)

### Yêu cầu môi trường

| Phụ thuộc | Yêu cầu phiên bản |
|------|----------|
| Node.js | >= 18 |
| npm | Đi kèm Node.js |
| Git | Phiên bản bất kỳ |

---

### 1. Khởi động backend

```bash
cd backend-node

# Cài phụ thuộc
npm install

# Sao chép tệp cấu hình mẫu
cp configs/config.example.yaml configs/config.yaml
# Windows PowerShell:
# copy configs\config.example.yaml configs\config.yaml

# Sửa config.yaml, điền địa chỉ và khoá AI API của bạn (xem hướng dẫn cấu hình)

# Chạy lần đầu: khởi tạo cơ sở dữ liệu
npm run migrate

# Khởi động dịch vụ (cổng mặc định 5679)
npm start

# Chế độ phát triển (tự nạp lại)
npm run dev
```

Khi backend khởi động thành công, terminal sẽ in:
```
Server started on port 5679
```

---

### 2. Khởi động frontend

**Mở một cửa sổ terminal mới:**

```bash
cd frontweb

# Cài phụ thuộc
npm install

# Khởi động máy chủ phát triển (cổng mặc định 3013, tự proxy sang backend 5679)
npm run dev
```

Mở `http://localhost:3013` trên trình duyệt để xem giao diện.

---

### 3. Script khởi động một chạm

Thư mục gốc dự án có sẵn script khởi động một chạm, **chạy cả backend và frontend cùng lúc**:

**Windows (nhấp đúp để chạy):**
```
run_dev.bat
```

**PowerShell:**
```powershell
.\run_dev.ps1
```

Script khởi động backend (cổng 5679) và frontend (cổng 3013) trong hai cửa sổ riêng, rồi tự mở trình duyệt.

---

## Đóng gói thành exe cho Windows

> Trước khi đóng gói, hãy chắc chắn đã chạy `npm install` cho backend và frontend.

```bash
cd desktop

# Cài các phụ thuộc của Electron
npm install

# Đóng gói (tạo bộ cài NSIS + exe portable)
npm run dist

# Khi tải Electron chậm (mạng tại Trung Quốc), dùng mirror để tăng tốc:
npm run dist:cn
```

Tệp đóng gói nằm trong thư mục `desktop/release/`:
- `LocalMiniDrama Setup x.x.x.exe` — bộ cài NSIS
- `LocalMiniDrama x.x.x.exe` — bản portable

**Các bước đóng gói:**
1. Build các tệp tĩnh của frontend
2. Sao chép mã backend và bản build frontend vào `desktop/`
3. electron-builder đóng gói thành exe cho Windows

---

## Tệp cấu hình

Tệp cấu hình nằm tại `backend-node/configs/config.yaml` (chế độ phát triển) hoặc `%APPDATA%\LocalMiniDrama\backend\configs\config.yaml` (chế độ exe).

Các mục cấu hình chính:

```yaml
server:
  port: 5679          # cổng backend

database:
  path: ./data/drama_generator.db   # đường dẫn cơ sở dữ liệu SQLite

storage:
  local_path: ./data/storage        # thư mục lưu ảnh/video đã tạo

language: zh          # ngôn ngữ giao diện và prompt (zh = tiếng Việt / en)

style:
  default_style: realistic           # phong cách vẽ mặc định
  default_image_ratio: "16:9"        # tỉ lệ ảnh mặc định
  default_video_ratio: "16:9"        # tỉ lệ video mặc định
```

Cấu hình dịch vụ AI được quản lý ở trang «Cấu hình AI» trong phần mềm, không cần sửa YAML bằng tay.  
Chi tiết xem → [Hướng dẫn cấu hình AI](configuration.md)

---

## Cơ sở dữ liệu và thư mục dữ liệu

| Đường dẫn | Mô tả |
|------|------|
| `backend-node/data/drama_generator.db` | Cơ sở dữ liệu SQLite (chế độ phát triển) |
| `backend-node/data/storage/` | Tệp ảnh và video đã tạo |
| `%APPDATA%\LocalMiniDrama\` | Toàn bộ dữ liệu ở chế độ exe |

> ⚠️ Nên sao lưu thư mục `data/` trước khi nâng cấp; cơ sở dữ liệu tự chạy script migration khi khởi động, thường không cần thao tác tay.

---

## Câu hỏi thường gặp FAQ

### Q: Backend khởi động báo lỗi `Cannot find module 'better-sqlite3'`

```bash
cd backend-node
npm install
```

Nếu vẫn lỗi, có thể phiên bản Node.js không tương thích, hãy nâng lên >= 18.

---

### Q: Frontend báo `Failed to fetch` hoặc yêu cầu API trả 404

Kiểm tra backend đã khởi động bình thường (terminal hiện `Server started on port 5679`) và cấu hình proxy của frontend trỏ đúng cổng.  
Xem cấu hình `proxy` trong `frontweb/vite.config.js`, bảo đảm target là `http://localhost:5679`.

---

### Q: Tải Electron thất bại khi đóng gói exe

Dùng mirror tại Trung Quốc:
```bash
cd desktop
npm run dist:cn
```

Hoặc đặt biến môi trường bằng tay rồi chạy:
```bash
set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
npm run dist
```

---

### Q: Ảnh/video đã tạo được lưu ở đâu?

Chế độ phát triển: `backend-node/data/storage/`  
Chế độ exe: `%APPDATA%\LocalMiniDrama\backend\data\storage\`

Cấu trúc thư mục:
```
storage/
├── images/        # ảnh tạo cho phân cảnh
├── characters/    # ảnh nhân vật
├── scenes/        # ảnh bối cảnh
├── videos/        # các đoạn video đã tạo
└── merged/        # video hoàn chỉnh sau khi ghép
```

---

### Q: Sao lưu/chuyển dữ liệu dự án thế nào?

**Cách 1 (khuyên dùng)**: ở trang chủ phần mềm, bấm nút «Xuất» trên thẻ dự án, tải tệp dự án dạng ZIP rồi nhập vào máy mới.

**Cách 2**: sao lưu trực tiếp toàn bộ thư mục `data/` rồi chép vào đúng vị trí đó trên máy mới.

---

### Q: Có hỗ trợ Mac / Linux không?

Hiện mới kiểm thử trên Windows. Về lý thuyết backend (Node.js) chạy đa nền tảng, frontend (Vue 3) đa nền tảng hoàn toàn, nhưng việc đóng gói bản desktop (Electron) mới cấu hình cho Windows.  
Rất mong nhận được PR bổ sung đóng gói cho Mac / Linux.

---

[← Về trang chủ dự án](../README.md)
