# Backend LocalMiniStudio

**Node.js + Express + SQLite · JavaScript thuần · không TypeScript**

→ [Trang chủ dự án](../README.md) | [Bắt đầu nhanh](../docs/quickstart.md) | [Cấu hình AI](../docs/configuration.md) | [Lịch sử phiên bản](../docs/changelog.md) | [English](../docs/en.md)

**Kho mã chính thức:**
[![GitHub](https://img.shields.io/badge/GitHub-mrbipss%2FLocalMiniDrama-181717?logo=github)](https://github.com/mrbipss/LocalMiniDrama)

> Gặp lỗi hoặc có đề xuất tính năng, hãy gửi phản hồi tại [GitHub Issues](https://github.com/mrbipss/LocalMiniDrama/issues).

> **Phiên bản gói này:** `1.2.10` (đồng bộ với [CHANGELOG](../CHANGELOG.md) ở thư mục gốc và `package.json` của frontend, desktop)

---

## Mục lục

- [Yêu cầu môi trường](#yêu-cầu-môi-trường)
- [Cài đặt và khởi động](#cài-đặt-và-khởi-động)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Tệp cấu hình](#tệp-cấu-hình)
- [Tổng quan API](#tổng-quan-api)
- [Cơ sở dữ liệu](#cơ-sở-dữ-liệu)
- [Cấu hình mẫu cho các trạm trung chuyển](#cấu-hình-mẫu-cho-các-trạm-trung-chuyển)
- [Tích hợp dịch vụ AI](#tích-hợp-dịch-vụ-ai)
- [Hướng dẫn phát triển](#hướng-dẫn-phát-triển)

---

## Yêu cầu môi trường

| Phụ thuộc | Phiên bản |
|------|------|
| Node.js | >= 18 |
| npm | đi kèm Node.js |

---

## Cài đặt và khởi động

```bash
cd backend-node

# Cài phụ thuộc
npm install

# Sao chép tệp cấu hình
cp configs/config.example.yaml configs/config.yaml
# Windows: copy configs\config.example.yaml configs\config.yaml

# Sửa config.yaml, điền cấu hình API AI (cũng có thể quản lý ở trang «Cấu hình AI» trên giao diện)

# Lần chạy đầu: khởi tạo bảng dữ liệu
npm run migrate

# Chạy bản production (cổng mặc định 5679)
npm start

# Chế độ phát triển (tự nạp lại khi sửa mã)
npm run dev
```

Khởi động thành công, terminal in ra:
```
Server started on port 5679
```

---

## Cấu trúc thư mục

```
backend-node/
├── configs/
│   ├── config.example.yaml     # Mẫu cấu hình (commit lên Git)
│   └── config.yaml             # Cấu hình thật (không commit, tự tạo)
├── data/
│   ├── drama_generator.db      # Cơ sở dữ liệu SQLite
│   └── storage/                # Tệp ảnh/video đã tạo, lưu cục bộ
│       ├── images/             # Ảnh tạo cho phân cảnh
│       ├── characters/         # Ảnh nhân vật
│       ├── scenes/             # Ảnh bối cảnh
│       ├── videos/             # Đoạn video đã tạo
│       └── merged/             # Video hoàn chỉnh sau khi ghép
├── migrations/
│   ├── 01_init.sql             # Tạo bảng ban đầu
│   ├── 02_local_path.sql       # Trường đường dẫn cục bộ
│   └── 03_async_tasks_frame_prompts.sql
├── src/
│   ├── app.js                  # Ứng dụng Express (đăng ký route, middleware)
│   ├── server.js               # Điểm vào máy chủ HTTP
│   ├── logger.js               # Ghi log (pino)
│   ├── response.js             # Tiện ích định dạng phản hồi thống nhất
│   ├── config/
│   │   └── index.js            # Nạp cấu hình YAML
│   ├── db/
│   │   ├── index.js            # Kết nối better-sqlite3
│   │   └── migrate.js          # Tự bổ sung cột khi khởi động (ensureColumns)
│   ├── routes/
│   │   ├── index.js            # Điểm vào chung của route
│   │   ├── drama.js            # Kịch bản / xuất / nhập
│   │   ├── videos.js           # Tác vụ tạo video
│   │   ├── images.js           # Tác vụ tạo ảnh
│   │   ├── tasks.js            # Tra cứu tác vụ bất đồng bộ
│   │   ├── aiConfig.js         # CRUD cấu hình nhà cung cấp AI
│   │   ├── settings.js         # Thiết lập chung
│   │   └── static.js           # Phục vụ tệp tĩnh (/static)
│   └── services/
│       ├── dramaService.js             # CRUD kịch bản và lắp ghép dữ liệu
│       ├── episodeStoryboardService.js # Logic cốt lõi tạo phân cảnh
│       ├── imageService.js             # Xử lý tác vụ tạo ảnh
│       ├── videoService.js             # Xử lý tác vụ tạo video
│       ├── videoMergeService.js        # Ghép video (ffmpeg)
│       ├── videoClient.js              # Gọi API video (Volcengine...)
│       ├── imageClient.js              # Gọi API ảnh (DashScope...)
│       ├── characterGenerationService.js  # Trích và tạo nhân vật
│       ├── characterLibraryService.js     # Quản lý thư viện nhân vật
│       ├── backgroundExtractionService.js # Trích bối cảnh nền
│       ├── propExtractionService.js       # Trích đạo cụ
│       ├── propImageGenerationService.js  # Tạo ảnh đạo cụ
│       ├── framePromptService.js          # Tạo prompt khung đầu/cuối
│       ├── dramaExportService.js          # Xuất dự án thành ZIP
│       ├── dramaImportService.js          # Nhập dự án từ ZIP
│       ├── promptI18n.js                  # Mẫu prompt đa ngôn ngữ
│       └── uploadService.js              # Quản lý lưu trữ tệp cục bộ
└── tools/                      # Script phụ trợ (chuyển dữ liệu...)
```

---

## Tệp cấu hình

Các mục chính trong `configs/config.yaml`:

```yaml
server:
  port: 5679                      # Cổng dịch vụ HTTP

database:
  path: ./data/drama_generator.db # Đường dẫn tệp SQLite

storage:
  local_path: ./data/storage      # Thư mục gốc lưu ảnh/video cục bộ

language: zh                      # Ngôn ngữ prompt (zh / en); nhánh zh nay dùng tiếng Việt

style:
  default_style: realistic         # Phong cách vẽ mặc định
  default_image_ratio: "16:9"      # Tỉ lệ ảnh mặc định
  default_video_ratio: "16:9"      # Tỉ lệ video mặc định
```

> Cấu hình dịch vụ AI (API Key, tên model, URL endpoint) được quản lý ở trang «Cấu hình AI» trên giao diện và lưu trong bảng `ai_service_configs`, không cần sửa YAML bằng tay.

---

## Cấu hình mẫu cho các trạm trung chuyển

Thư mục [`cau_hinh_trung_chuyen/`](../cau_hinh_trung_chuyen) ở gốc kho mã (cùng cấp `backend-node`) chứa **ví dụ JSON đầy đủ** của nhiều trạm trung chuyển phổ biến; bạn có thể đối chiếu để nhập vào trang «Cấu hình AI», rồi đổi sang Key và địa chỉ của mình.

| Tệp | Mô tả |
|------|------|
| `huong-dan-su-dung.txt` | Sau khi nhập, phải thay `api_key` trong **từng** dịch vụ bằng key của bạn |
| `302ai-302.json` | Ví dụ 302.AI |
| `yunwu-ai.json` | Ví dụ Yunwu AI |
| `vector.json` | Ví dụ nền tảng Xiangliang |
| `ffir-api.json` | Ví dụ Feier API |

Nếu tên sản phẩm trên trang quản trị của trạm trung chuyển (như «Jimeng 2.0») khác với **ID model** trong ví dụ (như `doubao-seedream-4-0-250828`), hãy lấy ID model mà bên đó thực sự mở làm chuẩn và giữ khớp với JSON trong hệ thống này. Giải thích thêm cho người dùng cuối xem khối về AI và các trạm trung chuyển trong [`index.html`](../index.html) ở thư mục gốc (dùng cho trang phát hành).

---

## Tổng quan API

Tiền tố chung của mọi API: `/api/v1`

Định dạng phản hồi thống nhất:
```json
{
  "success": true,
  "data": { ... },
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```
Phản hồi lỗi:
```json
{
  "success": false,
  "error": { "code": "INTERNAL_ERROR", "message": "..." },
  "timestamp": "..."
}
```

### Phim (Drama)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/dramas` | Lấy danh sách phim (phân trang) |
| POST | `/dramas` | Tạo phim mới |
| GET | `/dramas/:id` | Lấy chi tiết phim (gồm tập, nhân vật, bối cảnh...) |
| PUT | `/dramas/:id` | Cập nhật thông tin phim |
| DELETE | `/dramas/:id` | Xoá mềm phim |
| GET | `/dramas/:id/export` | Xuất dự án ZIP |
| POST | `/dramas/import` | Nhập dự án ZIP (multipart/form-data, tên trường `file`) |
| GET | `/dramas/stats` | Thông tin thống kê |

### Tập (Episode)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/episodes/:id` | Lấy chi tiết tập |
| PUT | `/episodes/:id` | Cập nhật tập (nội dung kịch bản, tiêu đề...) |
| POST | `/dramas/:id/episodes` | Thêm tập |
| DELETE | `/episodes/:id` | Xoá tập |

### Phân cảnh (Storyboard)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/episodes/:id/storyboards` | Lấy mọi phân cảnh của tập |
| POST | `/episodes/:id/generate-storyboard` | Kích hoạt tác vụ tạo phân cảnh |
| PUT | `/storyboards/:id` | Cập nhật trường của phân cảnh |

### Tạo ảnh (Image)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| POST | `/images` | Tạo tác vụ tạo ảnh |
| GET | `/images/:id` | Tra trạng thái tác vụ |
| GET | `/storyboards/:id/images` | Lấy mọi ảnh của phân cảnh |
| POST | `/storyboards/:id/images/upload` | Tải ảnh lên thủ công |

### Tạo video (Video)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| POST | `/videos` | Tạo tác vụ tạo video |
| GET | `/videos/:id` | Tra trạng thái tác vụ |
| POST | `/episodes/:id/merge-video` | Kích hoạt ghép video |
| GET | `/episodes/:id/merge-status` | Tra tiến độ ghép |

### Cấu hình AI (AI Config)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/ai-configs` | Lấy mọi cấu hình AI |
| POST | `/ai-configs` | Thêm cấu hình |
| PUT | `/ai-configs/:id` | Sửa cấu hình |
| DELETE | `/ai-configs/:id` | Xoá cấu hình |
| POST | `/ai-configs/:id/test` | Kiểm tra kết nối |
| POST | `/ai-configs/preset/dashscope` | Tạo nhanh bộ cấu hình Tongyi |
| POST | `/ai-configs/preset/volcengine` | Tạo nhanh bộ cấu hình Volcengine |

### Tác vụ bất đồng bộ (Task)

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/tasks/:id` | Tra trạng thái và tiến độ tác vụ |
| GET | `/tasks` | Lấy danh sách tác vụ |

### Nhân vật và thư viện tư liệu

| Phương thức | Đường dẫn | Mô tả |
|------|------|------|
| GET | `/dramas/:id/characters` | Lấy nhân vật của phim |
| POST | `/dramas/:id/characters/extract` | Trích nhân vật từ kịch bản (tạo tác vụ) |
| POST | `/characters/:id/generate-image` | Tạo ảnh nhân vật |
| GET | `/dramas/:id/scenes` | Lấy bối cảnh của phim |
| POST | `/episodes/:id/extract-backgrounds` | Trích bối cảnh nền (tạo tác vụ) |
| GET | `/dramas/:id/props` | Lấy đạo cụ của phim |
| POST | `/episodes/:id/extract-props` | Trích đạo cụ từ kịch bản (tạo tác vụ) |
| POST | `/props/:id/generate-image` | Tạo ảnh đạo cụ |

### Tệp tĩnh

| Đường dẫn | Mô tả |
|------|------|
| `GET /static/*` | Truy cập tệp ảnh/video trong `data/storage/` |

---

## Cơ sở dữ liệu

Dùng better-sqlite3 (API đồng bộ), cơ sở dữ liệu là một tệp SQLite duy nhất.

**Các bảng chính:**

| Bảng | Mô tả |
|------|------|
| `dramas` | Thông tin cơ bản của phim (tiêu đề, thể loại, phong cách, metadata) |
| `episodes` | Tập (thuộc phim nào, nội dung kịch bản) |
| `storyboards` | Phân cảnh (thuộc tập nào, lời thoại, hành động, prompt...) |
| `characters` | Nhân vật (thuộc phim nào, mô tả ngoại hình, đường dẫn ảnh) |
| `episode_characters` | Bảng liên kết nhân vật - tập (nhiều - nhiều) |
| `scenes` | Bối cảnh (thuộc phim/tập, địa điểm, thời gian, prompt) |
| `props` | Đạo cụ (thuộc phim/tập, loại, mô tả) |
| `image_generations` | Bản ghi tác vụ tạo ảnh (trạng thái, đường dẫn cục bộ) |
| `video_generations` | Bản ghi tác vụ tạo video (trạng thái, đường dẫn cục bộ, tham số) |
| `video_merges` | Bản ghi tác vụ ghép video |
| `ai_service_configs` | Cấu hình nhà cung cấp AI (API Key, model, endpoint) |
| `async_tasks` | Tác vụ bất đồng bộ chung (tạo phân cảnh, trích nhân vật...) |
| `character_libraries` | Thư viện nhân vật chung/theo phim |
| `scene_libraries` | Thư viện bối cảnh chung/theo phim |
| `prop_libraries` | Thư viện đạo cụ chung/theo phim |

**Quy ước trường:**
- `deleted_at IS NULL` — mọi truy vấn đều lọc bỏ bản ghi đã xoá mềm
- `metadata TEXT` — chuỗi JSON chứa thuộc tính mở rộng (như `aspect_ratio`, `video_clip_duration`)
- `local_path TEXT` — đường dẫn tương đối so với thư mục gốc `storage/`

**Migration cơ sở dữ liệu:**
- `npm run migrate` — chạy các tệp SQL trong `migrations/`
- Mỗi lần khởi động dịch vụ tự chạy `ensureColumns()` để đảm bảo đủ cột (hỗ trợ nâng cấp database cũ)

---

## Tích hợp dịch vụ AI

### Quy trình tạo ảnh

1. Frontend gọi `POST /images` → tạo bản ghi `image_generations` (status=pending)
2. `imageService.js` xử lý bất đồng bộ: gọi API ảnh đã cấu hình → tải ảnh về máy → cập nhật bản ghi (status=completed, local_path)
3. Frontend hỏi `GET /images/:id` định kỳ cho tới khi status=completed

**API ảnh được hỗ trợ:**
- DashScope (Tongyi Wanxiang): `POST /api/v1/services/aigc/text2image/image-synthesis`
- Volcengine (Doubao): `POST /api/v3/images/generations` (định dạng tương thích OpenAI)

### Jimeng (Seedream) qua Volcengine: ảnh sang ảnh và chữ sang ảnh

- Trong **ảnh sang ảnh** (`storyboard_image`) và **chữ sang ảnh** (`image`) của phân cảnh, mọi model dòng `doubao-seedream-*` đều đi theo nhánh **giao thức ảnh Volcengine** của `imageClient.js`; mục **`api_protocol`** phải là `volcengine`, `base_url`, `endpoint` phải khớp tài liệu của trạm trung chuyển đang dùng, đừng trộn với mục tương thích OpenAI thuần.
- Nếu giao diện của trạm ghi tên như «Jimeng 2.0», hãy lấy **ID model** bên đó trả về làm chuẩn (ví dụ hay gặp `doubao-seedream-4-0-250828`, `doubao-seedream-4-5-251128`...), đối chiếu với JSON ở mục [Cấu hình mẫu](#cấu-hình-mẫu-cho-các-trạm-trung-chuyển) rồi sửa.
- **Seedream 4.5+** có mức sàn số pixel đầu ra (diện tích tương đương khoảng 1920×1920); `imageClient.js` phóng to cân đối kích thước quá nhỏ trước khi gửi (`fixSeedreamSize`). Nếu vẫn lỗi, xem thông báo của trạm trung chuyển để kiểm tra model và kích thước.

**Kích thước ảnh:** hệ thống tự tính độ phân giải đạt yêu cầu tối thiểu của nhà cung cấp theo `metadata.aspect_ratio` của dự án (tối thiểu 3.686.400 pixel).

### Quy trình tạo video

1. Frontend gọi `POST /videos` → tạo bản ghi `video_generations`
2. `videoService.js` xử lý bất đồng bộ: gọi API video → hỏi trạng thái tác vụ → tải về máy
3. Frontend hỏi `GET /videos/:id` định kỳ cho tới khi status=completed

**Tham số video (chuỗi Seedance cổ điển của Volcengine, ví dụ):**
```json
{
  "model": "doubao-seedance-1-0-pro-250528",
  "content": [{ "type": "text", "text": "..." }],
  "ratio": "16:9",
  "duration": 5,
  "resolution": "720p",
  "seed": null,
  "camera_fixed": false,
  "watermark": false
}
```

**Volcengine Ark Seedance 2.0 · toàn năng / nhiều ảnh tham chiếu (`volcengine_omni`):**

- Ở trang «Cấu hình AI → Tạo video» chọn chuẩn API **`volcengine_omni`**, nhà cung cấp vẫn là Volcengine; **Base URL** thường là `https://ark.cn-beijing.volces.com/api/v3`; **model** điền điểm truy cập trên trang quản trị (như `doubao-seedance-2-0-260128`, `doubao-seedance-2-0-fast-260128`).
- Phối hợp với **«chế độ toàn năng»** của phân cảnh ở trang sản xuất: mục đầu là prompt văn bản, các ảnh tham chiếu còn lại là bối cảnh/nhân vật/đạo cụ/ảnh chính phân cảnh..., mỗi ảnh có **`role: reference_image`**; phía Ark lấy tối đa **9** ảnh.
- Thời lượng yêu cầu của **Seedance 2.x** được backend ép vào khoảng **4–15 giây**; mặc định gọi `POST /v1/videos/generations` (ghi đè được bằng **Endpoint** trong cấu hình). Xem `videoClient.js` (nhánh `volcengine_omni`).

**Kling Omni (`kling_omni`)** cũng hỗ trợ tham chiếu nhiều ảnh và gửi chỉ mô tả đoạn của chế độ toàn năng; cách cấu hình xem hướng dẫn ở trang Cấu hình AI.

### Quốc tế hoá prompt

`promptI18n.js` quản lý mọi mẫu prompt, gồm hai bộ `zh` (nay là tiếng Việt) và `en`, chuyển bằng trường `language` trong `config.yaml`.

---

## Hướng dẫn phát triển

### Thêm nhà cung cấp AI mới

1. Thêm nhánh `provider` mới trong `imageClient.js` hoặc `videoClient.js`
2. Cài đặt logic gọi API tương ứng
3. Thêm lựa chọn nhà cung cấp ở trang «Cấu hình AI» (`AIConfigContent.vue`)

### Jimeng AI API (dịch vụ Jimeng tự dựng, tương thích OpenAI)

Nếu dùng nhà cung cấp video **Jimeng AI API** (API Jimeng miễn phí tự dựng):

1. Tự clone và chạy dự án dịch vụ Jimeng tương thích của bên thứ ba (như `jimeng-free-api-all`), cài phụ thuộc và Chromium theo README của họ; cổng mặc định xem tài liệu của họ (thường là `8000`).
2. Trong Cấu hình AI của hệ thống, điền **Base URL** (như `http://127.0.0.1:8000`), ô **API Key** điền **Session** của Jimeng (nhiều giá trị ngăn bằng dấu phẩy `,`).
3. Backend gọi `POST /v1/videos/generations` của dịch vụ đó (ghi đè đường dẫn được bằng mục **Endpoint**); với Seedance nhiều ảnh, phân cảnh cần có ảnh tham chiếu; kết quả trả về đồng bộ ở `data[0].url`, không cần hỏi trạng thái.

Đường này là **proxy Jimeng cục bộ tương thích OpenAI (chủ yếu cho video)**, khác giao thức với **API ảnh trung chuyển `volcengine`** ở mục Jimeng (Seedream) phía trên; hãy cấu hình riêng theo cách kết nối thực tế, đừng trộn trường.

### Thêm trường dữ liệu mới

1. Thêm định nghĩa trường mới (kiểu + giá trị mặc định) vào `ensureColumns()` trong `migrate.js`
2. Cập nhật câu INSERT/SELECT trong tệp Service tương ứng

### Mức log

Điều khiển bằng biến môi trường `LOG_LEVEL`:
```bash
LOG_LEVEL=debug npm run dev   # log chi tiết
LOG_LEVEL=info  npm start     # log production (mặc định)
```

---

[← Về trang chủ dự án](../README.md)
