# Thiết kế cấu hình sẵn cho nhà cung cấp video Seedance2 giá rẻ

Ngày: 2026-10-02  
Trạng thái: đã chốt (chờ triển khai)

## Bối cảnh

Sau khi người dùng kết nối [API bàn làm việc video ohmybb](https://workbench.ohmybb.xyz/docs/api), việc gửi/polling tác vụ thành công nhưng địa chỉ video thành phẩm là `/v1/videos/{id}/content` cần xác thực. Thẻ `<video>` của trình duyệt và cơ chế tải về máy hiện tại đều không gửi `Authorization` nên không phát được. Cấu hình thủ công còn dễ bị lệch endpoint, và mức thời lượng mặc định của Sora (4/8/12) xung đột với mức của bên kia (5/10/15).

Mục tiêu: thêm cấu hình sẵn «Seedance2 giá rẻ» vào nhà cung cấp video trong phần cấu hình AI; người dùng chỉ cần điền API Key; Base URL, giao thức, model, ánh xạ thời lượng/độ phân giải và tải về máy kèm khoá đều được xử lý tự động.

## Tóm tắt quyết định

| Quyết định | Lựa chọn |
|------|------|
| API thượng nguồn | **Tương thích Sora** theo mục 9 của tài liệu (`/api/openai`) |
| Chiến lược triển khai | nhà cung cấp cấu hình sẵn + **dùng lại giao thức `sora` sẵn có** + xử lý riêng theo nhà cung cấp |
| Thời lượng | tự ánh xạ về 5/10/15 theo nhà cung cấp này |
| Tải về có xác thực | **chỉ** bật cho nhà cung cấp mới này |

## Cấu hình sẵn của nhà cung cấp

| Mục | Giá trị |
|----|-----|
| Tên hiển thị | Seedance2 giá rẻ |
| id nội bộ | `cheap_seedance2` |
| Loại dịch vụ | `video` |
| `api_protocol` | `sora` |
| Base URL | `https://workbench.ohmybb.xyz/api/openai` |
| Endpoint gửi | `/v1/videos` (có thể để trống, dùng mặc định của Sora) |
| Endpoint truy vấn | `/v1/videos/{taskId}` (có thể để trống, dùng mặc định của Sora) |
| Danh sách model | `wb-seedance-2-fast`, `wb-seedance-2.5` |
| Model mặc định | `wb-seedance-2-fast` |

### Điểm sửa ở frontend

Tệp: `frontweb/src/components/AIConfigContent.vue`

1. Thêm vào `providerConfigs.video` một mục `{ id: 'cheap_seedance2', name: 'Seedance2 giá rẻ', models: [...] }`
2. `providerProtocolMap.cheap_seedance2 = 'sora'`
3. `getBaseUrlForProvider`:`cheap_seedance2` → `https://workbench.ohmybb.xyz/api/openai`
4. Khi chọn nhà cung cấp này: tự điền giao thức, Base URL, model; endpoint có thể để trống hoặc điền mặc định nêu trên

Người dùng chỉ cần điền API Key (`vw_…`) rồi lưu.

### Điểm sửa ở backend (mặc định cấu hình)

Tệp: `backend-node/src/services/aiConfigService.js` (nếu có logic điền endpoint mặc định theo provider)

- Khi nhận ra `cheap_seedance2`, làm giống video Sora/openai: mặc định `/v1/videos` và `/v1/videos/{taskId}` (nếu logic hiện tại đã bao phủ nhờ `api_protocol=sora` thì không cần lặp lại)

## Ánh xạ thời lượng và độ phân giải

Chỉ khi `provider === 'cheap_seedance2'` (không phân biệt hoa thường) thì ghi đè mức 4/8/12 và bảng size Sora dùng chung trong `callSoraVideoApi` (hoặc ngay trước lời gọi).

### Thời lượng

| Số giây yêu cầu | `wb-seedance-2-fast` | `wb-seedance-2.5` |
|----------|----------------------|-------------------|
| ≤5 | 5 | 5 |
| 6–10 | 10 | 10 |
| ≥11 | 15 | 10 (không có mức 15) |
| Không truyền | 10 | 10 |

`seconds` vẫn được ghi vào multipart dưới dạng chuỗi (giống Sora hiện tại).

### Độ phân giải

| Tỉ lệ | size |
|------|------|
| 16:9 | `1280x720` |
| 9:16 | `720x1280` |
| 1:1 | `1024x1024` |
| 4:3 | `960x720` |
| 3:4 | `720x960` |
| Khác | `1280x720` |

Ảnh tham chiếu: tiếp tục dùng logic multipart `input_reference` sẵn có của Sora; nếu bên kia yêu cầu kích thước ảnh thì giữ hành vi resize hiện có về `size` đích.

## Tải video thành phẩm kèm khoá

### Vấn đề

`video_url` mà tác vụ trả về trỏ tới `/content` cùng nguồn, bắt buộc kèm `Authorization: Bearer <api_key>`. `downloadVideoToLocal` hiện chỉ `GET` trần.

### Hành vi

1. Polling vẫn đi theo nhánh Sora sẵn có, phân tích ra `video_url`.
2. Khi `finalizeSuccessfulVideo` → `downloadVideoToLocal`: nếu `provider` trong cấu hình của tác vụ đó là `cheap_seedance2` thì yêu cầu tải kèm `Authorization: Bearer ${api_key}`.
3. Tải thành công: ghi `local_path`, frontend phát `/static/...`.
4. Tải thất bại (401/404…): ghi log (ghi rõ «tải về có xác thực thất bại»); với nhà cung cấp này **không** đánh dấu tác vụ là thành công phát được, và **không** đưa URL từ xa cần xác thực cho frontend làm `<video src>` (tránh màn hình đen mà báo thành công giả). Có thể giữ `video_url` để tra lỗi, nhưng `local_path` để trống và trạng thái phải cho người dùng biết là thất bại hoặc có thể tải lại.

### Cách truyền tham số

Ưu tiên mở rộng `downloadVideoToLocal(storagePath, videoUrl, videoGenId, log, projectSubdir, options?)`, `options` chứa `{ apiKey }` hoặc `{ authHeader }`; `finalizeSuccessfulVideo` / chuỗi gọi quyết định có truyền hay không dựa trên config.provider. Tránh đổi hành vi tải của các nhà cung cấp khác trên toàn cục.

### Dứt khoát không làm

- Không kèm Key cho mọi URL `/content` cùng nguồn (chỉ nhà cung cấp này)
- Không tự thêm `?compat=1` (chuyển mã tương thích H.265); sau này có thể mở yêu cầu riêng

## Xử lý lỗi

| Tình huống | Hành vi |
|------|------|
| Key không hợp lệ / chưa điền | gửi hoặc tải bị 401 → tác vụ thất bại, nhắc kiểm tra API Key |
| Thượng nguồn vẫn trả 400 sau khi ánh xạ | chuyển nguyên thông tin lỗi của bên kia |
| Tác vụ thất bại / không đủ hạn mức | giữ luồng polling thất bại sẵn có |
| Tải thành phẩm bị 401/404 | không đánh dấu thành công phát được; log ghi rõ tải về có xác thực thất bại |
| `wechat_unbound` | chuyển nguyên lời nhắc (tài khoản miễn phí cần liên kết WeChat trên trang web) |

## Kế hoạch kiểm thử

1. UI: chọn «Seedance2 giá rẻ» thì Base URL / `api_protocol` / model tự điền đúng.
2. Unit: bảng ánh xạ thời lượng (gồm 2.5 không có 15 giây, không truyền thì mặc định 10).
3. Unit: yêu cầu tải của nhà cung cấp này có `Authorization`; nhà cung cấp khác thì không.
4. (Khi còn hạn mức) đầu-cuối: tạo → polling completed → tải về máy thành công → phát được qua `/static`.

## Tệp liên quan (dự kiến)

- `frontweb/src/components/AIConfigContent.vue` — cấu hình sẵn, giao thức, Base URL
- `backend-node/src/services/videoClient.js` — xử lý riêng thời lượng/độ phân giải khi gửi qua Sora
- `backend-node/src/services/videoService.js` — tải kèm Key, truyền tham số trong chuỗi gọi
- Tuỳ chọn: `backend-node/src/services/aiConfigService.js` — endpoint mặc định
- Tuỳ chọn: `backend-node/test/*.test.js` — unit test cho ánh xạ và xác thực khi tải

## Ngoài phạm vi

- Không triển khai giao thức gốc `/api/v1/videos` khác
- Không đổi hành vi mặc định 4/8/12 của các trạm trung chuyển Sora khác
- Không làm endpoint proxy phát video dùng chung
