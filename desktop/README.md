# Ứng dụng desktop LocalMiniStudio

Ứng dụng desktop chạy cục bộ dựa trên Electron, nhúng sẵn `backend-node` và `frontweb`, đóng gói thành exe cho Windows / dmg cho macOS là chạy được ngay. Phiên bản hiện tại: **v1.2.11**

---

## Tính năng chính (v1.2.8)

| Mô-đun | Chức năng |
|------|------|
| Chế độ canvas (nâng cấp ở v1.2.8) | Node kịch bản, menu chuột phải, thanh công cụ nổi; tạo/xoá phân cảnh/nhân vật/bối cảnh/đạo cụ ngay trên canvas; sửa ngay trong node và tạo hàng loạt cả tập |
| Agnes AI (v1.2.8) | Cấu hình một chạm ba loại mô hình văn bản/ảnh/video tại trang Cấu hình AI, một Key dùng cho cả quy trình |
| Thư viện tư liệu riêng ModelArk (v1.2.8) | Chứng thực nhân vật SD2 nối với nhóm tư liệu Volcengine Ark; xác thực bằng cả chữ ký AK/SK và Bearer |
| Trang chủ (danh sách dự án) | Tạo/mở dự án phim; thư viện tư liệu (dùng chung nhân vật/bối cảnh/đạo cụ); Cấu hình AI; chuyển giao diện sáng/tối |
| Trang quản lý phim | Quản lý thông tin phim (tiêu đề/phong cách/tỷ lệ); danh sách tập (thêm/xoá/xem trước kịch bản); thư viện tài nguyên của phim (nhân vật/bối cảnh/đạo cụ lọc theo phim); nhập tài nguyên từ thư viện tư liệu |
| Trang dựng phim (theo tập) | Sửa kịch bản, AI tạo và quản lý ảnh nhân vật/bối cảnh/đạo cụ; tạo kịch bản phân cảnh và sửa từng cảnh (prompt ảnh, prompt video) |
| Chế độ toàn năng của phân cảnh | Chuyển được giữa **cổ điển** và **chế độ toàn năng**; ở chế độ toàn năng, phần giữa là **mô tả đoạn** (`@ảnh1`… tham chiếu nhiều ảnh), đi cùng **`volcengine_omni` (Seedance 2.0)** hoặc **`kling_omni` (Kling Omni)** trong Cấu hình AI; kiểm tra mô hình phù hợp trước khi tạo video; hỗ trợ «Tạo prompt theo phân cảnh» |
| Nối khung cuối / Xuất bảng phân cảnh | **Nối khung cuối**: lấy khung cuối video cảnh này làm khung đầu cảnh sau; **Xuất bảng phân cảnh**: bảng HTML gồm mọi trường của các cảnh trong tập |
| Tiến độ tác vụ tạo | Tác vụ nhân vật / bối cảnh / đạo cụ / ảnh phân cảnh / video được theo dõi và khôi phục thống nhất (`generationTaskStore`) |
| Tạo ảnh phân cảnh | **Góc máy**: góc ngước/cúi/nghiêng/sau lưng tự tác động đến phối cảnh nền; **ảnh chuỗi lưới 4 ô**: một chạm tạo ảnh tham chiếu 2×2 gồm bốn khung, tự tách ô, đổi ảnh chính bất cứ lúc nào |
| Dây chuyền một chạm | **Tạo video một chạm**: chạy tự động toàn quy trình; **Bổ sung rồi tạo**: chỉ tạo phần còn thiếu, tự bỏ qua phần đã có |
| Tạo ảnh/video | Hỗ trợ nhiều API như DashScope, Volcengine, Gemini; tự thử lại 3 lần khi lỗi; thông báo lỗi được giữ lại |
| Ghép video | Ghép và chỉnh các video phân cảnh trong studio rồi xuất thành tập phim hoàn chỉnh |
| Giao diện | Chế độ tối (mặc định) và sáng, lưu lại lựa chọn |

---

## Chạy khi phát triển

1. Bảo đảm đã dựng frontend (nếu không, cửa sổ sẽ báo cần dựng frontend trước):
   ```bash
   cd ../frontweb && npm install && npm run build
   ```
2. Cài thư viện và khởi động Electron:
   ```bash
   cd desktop
   npm install
   npm start
   ```

Khi phát triển, thư mục làm việc của backend là `backend-node/`, cấu hình và dữ liệu dùng đường dẫn trong kho.

---

## Đóng gói thành exe

Chạy trong thư mục `desktop`:

```bash
cd desktop
npm install
npm run dist
```

**Mạng tại Trung Quốc**: nếu tải Electron hoặc winCodeSign từ GitHub bị quá thời gian, hãy dùng máy chủ gương:

```bash
npm run dist:cn
```

Tệp `.npmrc` trong thư mục này đã đặt `registry=https://registry.npmmirror.com` nên `npm install` dùng nguồn gương; script `dist:cn` còn chuyển cả việc tải nhị phân Electron và electron-builder sang npmmirror.

Sản phẩm nằm trong `desktop/release/`:

| Tệp | Mô tả |
|------|------|
| `LocalMiniStudio Setup x.x.x.exe` | Bộ cài NSIS (có trình hướng dẫn, chọn được thư mục cài) |
| `LocalMiniStudio x.x.x.exe` | Bản chạy ngay (một tệp, không cần cài, nhấp đúp là chạy) |

Lần chạy đầu, thư mục dữ liệu người dùng (vd. `%APPDATA%/LocalMiniDrama`) sẽ có thư mục `backend/` gồm `configs/config.yaml` (chép từ example) và `data/` (cơ sở dữ liệu và tệp lưu trữ); sửa cấu hình theo nhu cầu.

---

## Đóng gói thành dmg (macOS)

```bash
cd desktop
npm ci --ignore-scripts
bash dist-mac.sh
```

Kết quả nằm trong `desktop/release/`: `VideoBanHang-x.x.x-mac-arm64.dmg` cho chip Apple (M1 trở lên), `VideoBanHang-x.x.x-mac-x64.dmg` cho chip Intel.

**Cài trên máy khác**

1. Mở tệp `.dmg` đúng loại chip, kéo VideoBanHang vào Applications.
2. Lần mở đầu macOS sẽ chặn vì app chưa có chứng chỉ Apple. Vào Cài đặt hệ thống → Quyền riêng tư & Bảo mật → bấm "Vẫn mở".
3. Vào Cấu hình AI nhập khóa Frontie, ReefAPI. Dùng Gói Claude hoặc Codex thì cài lệnh `claude`, `codex` và đăng nhập trên máy đó. Giọng VieNeu phải cài riêng.

Dữ liệu của từng máy: `~/Library/Application Support/video-ban-hang-desktop/backend/`. Bộ cài không kèm dữ liệu hay khóa của máy tạo ra nó.

## Các script

| Script | Mô tả |
|------|------|
| `npm start` | Khởi động Electron (chế độ phát triển) |
| `npm run build:front` | Chỉ dựng frontend (frontweb) |
| `npm run copy-front` | Chép frontweb/dist sang desktop/frontweb-dist (bước trước khi đóng gói) |
| `npm run pack` | Dựng frontend + chép + xuất thư mục chưa nén (để kiểm tra nội dung đóng gói) |
| `npm run dist` | Dựng frontend + chép + xuất bộ cài Windows và exe chạy ngay |
| `npm run dist:cn` | Như trên, dùng máy chủ gương (nhị phân Electron, electron-builder) |
| `npm run prepare-backend` | Chép backend-node sang backend-app (bước trước khi đóng gói) |
| `bash dist-mac.sh` | Tạo bộ cài macOS cho chip Apple và Intel (thêm `lite` để không kèm `example_drama`) |
| `npm test` | Chạy test của phần desktop |

---

## Xem nhật ký / gỡ lỗi sau khi đóng gói

### 1. Xem tệp nhật ký backend (khuyên dùng)

Khi nhấp đúp chạy exe, nhật ký backend tự ghi vào:

```
%APPDATA%\LocalMiniDrama\backend\logs\app.log
```

Mở bằng Notepad hoặc VS Code, rồi bấm các nút như «AI tạo nhân vật» và xem có dòng yêu cầu hay lỗi tương ứng không, để biết yêu cầu chưa được gửi, AI quá thời gian hay cấu hình sai.

### 2. Chạy từ dòng lệnh (nhật ký trực tiếp)

```powershell
& "D:\path\to\release\LocalMiniStudio 1.2.10.exe"
```

Nhật ký in thẳng ra terminal, thao tác phần mềm là thấy ngay mọi đầu ra.

### 3. Mở công cụ nhà phát triển của frontend

```powershell
$env:LOCALMINIDRAMA_DEVTOOLS=1
& "D:\path\to\release\LocalMiniStudio 1.2.10.exe"
```

Trong bảng Network, kiểm tra các yêu cầu API (vd. `POST /api/v1/generation/characters`) có được gửi và trả về bình thường không.

### 4. Kiểm tra cấu hình và mạng

Tệp cấu hình ở:

```
%APPDATA%\LocalMiniDrama\backend\configs\config.yaml
```

Cấu hình AI cần điền và lưu trong hộp thoại «Cấu hình AI» của phần mềm (sẽ ghi vào tệp yaml trên); mạng máy bạn phải truy cập được API tương ứng (dashscope, volcengine…).

---

## Phụ thuộc

- Node.js >= 18
- `backend-node` trong kho này (khi đóng gói được chép sang `backend-app` bằng `prepare-backend`)
- Frontend cần chạy `npm run build` trong thư mục `frontweb` trước khi đóng gói hoặc chạy phát triển
