```markdown
Tệp do Âu Tiên Tạo (thành viên nhóm) cung cấp

# ComfyUI OpenAI API Proxy

Reverse proxy hiệu năng cao viết bằng Rust, chuyển liền mạch các lời gọi API tạo ảnh/video chuẩn OpenAI thành yêu cầu tới backend ComfyUI. Hỗ trợ kiểm tra sức khoẻ nhiều backend, cân bằng tải thông minh, hai kênh WebSocket, lùi theo cấp số nhân với full jitter, giới hạn tốc độ bằng token bucket, bộ đệm khoá idempotency, bộ đệm phản hồi theo yêu cầu và khả năng quan sát bằng OpenTelemetry, đem lại độ tin cậy mức sản xuất cho dịch vụ tạo.

## Tổng quan

`comfyui-openai-api` là cầu nối giữa các client tương thích API OpenAI và bộ máy workflow ComfyUI, nhiệm vụ chính:

- **Nhận** yêu cầu tạo ảnh/video theo định dạng chuẩn OpenAI
- **Chuyển đổi** tham số yêu cầu sang định dạng chèn vào workflow ComfyUI
- **Định tuyến** yêu cầu tới backend ComfyUI đang khoẻ theo chiến lược cấu hình
- **Quản lý** vòng đời tác vụ bất đồng bộ, hỗ trợ lưu và truy vấn trạng thái
- **Trả về** phản hồi đúng đặc tả API OpenAI (ảnh/video mã hoá Base64)

Trong hệ sinh thái các dự án như **LocalMiniStudio** (công cụ sáng tác phim ngắn AI trọn quy trình chạy cục bộ), proxy này đóng vai trò nền API thống nhất cho bộ máy tạo bên dưới, cung cấp khả năng điều phối suy luận ổn định, mở rộng được cho toàn bộ chuỗi từ kịch bản đến thành phẩm.

## Tính năng cốt lõi

### Tương thích API
- **Tạo ảnh kiểu OpenAI** —— `POST /v1/images/generations`, trả đồng bộ ảnh Base64
- **Mở rộng tạo video** —— `POST /v1/videos/generations`, trả bất đồng bộ `task_id`, truy vấn kết quả qua `GET /v1/tasks/{task_id}`
- **Quản lý vòng đời tác vụ** —— truy vấn, liệt kê, xoá tác vụ (`GET /v1/tasks`, `GET /v1/tasks/{task_id}`, `DELETE /v1/tasks/{task_id}`)
- **Danh sách model** —— `GET /v1/models` trả về mọi workflow (model) khả dụng
- **Truy vấn trạng thái backend** —— `GET /v1/backends` xem sức khoẻ từng backend
- **Kiểm tra sức khoẻ** —— `GET /v1/health` kiểm tra còn sống
- **Trạng thái hệ con video** —— `GET /v1/videos/health`
- **Chỉ số Prometheus** —— `GET /v1/metrics`
- **Tài liệu trợ giúp API** —— `GET /v1/help`

### Quản lý nhiều backend
- Cấu hình được nhiều node backend ComfyUI, chỉ định theo tên (`?backend=xxx`) hoặc chọn tự động
- **Kiểm tra sức khoẻ định kỳ**: gọi `/system_stats` của từng backend, thất bại liên tiếp đến ngưỡng thì tự loại ra, phục hồi thì tự thêm lại
- **Chiến lược cân bằng tải**: luân phiên (Round Robin), ít kết nối nhất (Least Connections), ngẫu nhiên (Random), chuyển được trong tệp cấu hình

### Điều kiện tiên quyết
- Rust 1.70+
- Backend ComfyUI (phải bật chế độ `--api`)


### Chạy

./target/release/comfyui-openai-api



## Chi tiết các endpoint API

Mọi endpoint đều có tiền tố `/v1`. Danh sách đầy đủ:

| Endpoint | Phương thức | Mô tả |
|------|------|------|
| `/v1/models` | GET | Liệt kê mọi model khả dụng (tên tệp workflow) |
| `/v1/health` | GET | Kiểm tra còn sống đơn giản |
| `/v1/backends` | GET | Xem trạng thái sức khoẻ của mọi backend |
| `/v1/images/generations` | POST | Tạo ảnh, trả đồng bộ |
| `/v1/videos/generations` | POST | Tạo video, trả bất đồng bộ `task_id` |
| `/v1/tasks` | GET | Liệt kê trạng thái mọi tác vụ |
| `/v1/tasks/{task_id}` | GET / DELETE | Truy vấn hoặc xoá một tác vụ |
| `/v1/videos/health` | GET | Trạng thái hệ con tạo video |
| `/v1/metrics` | GET | Xuất chỉ số Prometheus |
| `/v1/help` | GET | Tài liệu trợ giúp API (JSON) |

### 1. Tạo ảnh `POST /v1/images/generations`

**Ví dụ yêu cầu**
```bash
curl -X POST 'http://localhost:8080/v1/images/generations?backend=backend-a' \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "sdxl-workflow",
    "prompt": "a cat wearing a hat, masterpiece",
    "negative_prompt": "low quality, blurry",
    "size": "1024x1024",
    "n": 1,
    "seed": 42,
    "reference_images": [
      {"name": "ref1", "data": "data:image/png;base64,iVBOR..."}
    ]
  }'
```

**Tham số yêu cầu (Body)**

| Tham số | Kiểu | Bắt buộc | Mô tả |
|------|------|------|------|
| `model` | string | Có | Tên tệp workflow (không gồm `.json`) |
| `prompt` | string | Không | Prompt tích cực |
| `negative_prompt` | string | Không | Prompt tiêu cực |
| `size` | string | Không | Kích thước, ví dụ `"1024x1024"` (tệp cấu hình có thể ghi đè) |
| `seed` | integer | Không | Seed ngẫu nhiên |
| `n` | integer | Không | Số lượng tạo (kích thước lô) |
| `reference_images` | array | Không | Mảng ảnh tham chiếu `[{name, data}]` |
| `image` | array | Không | Mảng chuỗi ảnh Base64 (tương đương `reference_images`) |

**Tham số truy vấn**

| Tham số | Kiểu | Bắt buộc | Mô tả |
|------|------|------|------|
| `backend` | string | Không | Chỉ định tên backend, không chỉ định thì tự dùng chiến lược cân bằng tải |

**Định dạng phản hồi**
```json
{
  "created": 1704067200,
  "data": [
    {
      "b64_json": "iVBORw0KGgoAAAANSUhEUg..."
    }
  ]
}
```

### 2. Tạo video `POST /v1/videos/generations`

**Ví dụ yêu cầu**
```bash
curl -X POST 'http://localhost:8080/v1/videos/generations?backend=backend-b' \
  -H 'Content-Type: application/json' \
  -d '{
    "model": "video-workflow",
    "content": [
      {"type": "text", "text": "a dog running in the park"},
      {"type": "image_url", "image_url": {"url": "https://example.com/ref.png"}, "role": "reference_image"}
    ],
    "duration": 5,
    "resolution": "720p"
  }'
```

**Tham số yêu cầu (Body)**

| Tham số | Kiểu | Bắt buộc | Mô tả |
|------|------|------|------|
| `model` | string | Có | Tên tệp workflow video |
| `content` | array | Có | Mảng nội dung, mỗi mục là `{"type":"text", "text":"..."}` hoặc `{"type":"image_url", "image_url":{"url":"..."}, "role":"reference_image"}` |
| `duration` | integer | Không | Thời lượng (giây), mặc định 5 |
| `resolution` | string | Không | `"720p"` hoặc `"1080p"` |
| `ratio` | string | Không | Tỉ lệ khung hình, ví dụ `"16:9"` |
| `local_prompts` | string | Không | Prompt nhiều cảnh quay, định dạng `[bắt đầu-kết thúc]\nmô tả` |
| `global_prompt` | string | Không | Prompt toàn cục |
| `guide_strengths` | array | Không | Mảng cường độ dẫn hướng |

**Định dạng phản hồi**
```json
{
  "task_id": "vid-1715432100123-789"
}
```

### 3. Truy vấn tác vụ `GET /v1/tasks/{task_id}`

```bash
curl http://localhost:8080/v1/tasks/vid-1715432100123-789
```

Ví dụ phản hồi (đang xử lý):
```json
{
  "status": "processing"
}
```

Ví dụ phản hồi (đã xong):
```json
{
  "status": "completed",
  "video_url": "http://backend-b:8000/view?filename=video.mp4&subfolder=&type=output",
  "b64_json": "..."
}
```

Ví dụ phản hồi (thất bại):
```json
{
  "status": "failed",
  "error": "ComfyUI node error: ..."
}
```

### 4. Liệt kê mọi tác vụ `GET /v1/tasks`

```bash
curl http://localhost:8080/v1/tasks
```

Trả về:
```json
{
  "tasks": [
    {
      "task_id": "vid-1715432100123-789",
      "status": "completed"
    },
    {
      "task_id": "img-1715432100456-123",
      "status": "processing"
    }
  ]
}
```

### 5. Xoá tác vụ `DELETE /v1/tasks/{task_id}`

```bash
curl -X DELETE http://localhost:8080/v1/tasks/img-1715432100456-123
```
Thành công thì trả HTTP `204 No Content`.

### 6. Các endpoint khác

- **Liệt kê model** `GET /v1/models`
```bash
curl http://localhost:8080/v1/models
```
Phản hồi:
```json
{
  "object": "list",
  "data": [
    { "id": "sdxl-workflow", "object": "model", "owned_by": "comfyui-openai-api" },
    { "id": "video-workflow", "object": "model", "owned_by": "comfyui-openai-api" }
  ]
}
```

- **Trạng thái sức khoẻ backend** `GET /v1/backends`
```json
{
  "backends": [
    { "name": "backend-a", "healthy": true },
    { "name": "backend-b", "healthy": false }
  ]
}
```

- **Kiểm tra còn sống** `GET /v1/health`: trả về `OK`

- **Chỉ số Prometheus** `GET /v1/metrics`: trả về chỉ số theo định dạng văn bản chuẩn của Prometheus.


### Giải thích đầy đủ các mục cấu hình

```yaml
# Mức log: trace, debug, info, warn, error
log_level: "info"

# Địa chỉ và cổng lắng nghe của proxy
server:
  host: "0.0.0.0"
  port: 8080

# Danh sách backend, cần ít nhất một
comfyui_backends:
  - name: "backend-a"        # tên duy nhất, dùng để chọn qua ?backend=
    host: "127.0.0.1"        # địa chỉ ComfyUI
    port: 8000               # cổng ComfyUI
    default: true            # có phải backend mặc định không (dùng cho kết nối WebSocket)
  - name: "backend-b"
    host: "192.168.1.100"
    port: 8188
    default: false

# Cài đặt nội bộ của proxy
comfyui_backend:
  client_id: "comfyui-api"         # ID client WebSocket
  workflows_folder: "./workflows"  # thư mục chứa JSON workflow
  use_ws: true                     # có mở WebSocket tới backend mặc định không
  input_dir: "./cache"             # thư mục đệm ảnh, lưu ảnh tham chiếu tải lên

# Cấu hình định tuyến và lúc chạy
routing:
  timeout_seconds: 3600            # tổng thời gian chờ tác vụ ComfyUI (giây)
  max_payload_size_mb: 500         # kích thước tối đa của thân yêu cầu (MB)
  Image_Width: 1280                # chiều rộng ảnh mặc định (size trong yêu cầu có thể ghi đè)
  Image_Height: 704                # chiều cao ảnh mặc định
  video_Width: 1024                # chiều rộng video mặc định
  video_Height: 576                # chiều cao video mặc định
  fps: 24                          # tốc độ khung hình mặc định
  free_model_before_video: true    # có gọi ComfyUI /free để giải phóng VRAM trước khi tạo video không

  # Chiến lược cân bằng tải, giá trị: RoundRobin, LeastConnections, Random
  lb_strategy: "RoundRobin"

  # Giới hạn tốc độ token bucket (tuỳ chọn, chú thích hoặc xoá thì không giới hạn)
  rate_limit:
    max_tokens: 60       # dung lượng thùng
    refill_rate: 1.0     # số token bù mỗi giây

  # Bộ đệm phản hồi theo yêu cầu (tuỳ chọn, chú thích hoặc xoá thì không đệm)
  response_cache:
    ttl_secs: 600        # thời gian hiệu lực (giây)
    max_entries: 500     # số mục LRU tối đa

  # Có bật kiểm tra khoá idempotency (header Idempotency-Key) không
  enable_idempotency: true

  # Thời gian chờ tối đa khi tắt êm (giây), quá hạn thì buộc thoát
  graceful_shutdown_timeout_secs: 30

  # Chu kỳ kiểm tra sức khoẻ (giây) và ngưỡng thất bại liên tiếp
  health_check_interval_secs: 15
  health_check_fail_threshold: 3
```

## Kiến trúc và luồng yêu cầu

### Tổng quan kiến trúc

```
┌──────────────────────────────────────┐
│    Client tương thích OpenAI         │
│   (Python, JS, curl, LocalMiniStudio) │
└────────────────┬─────────────────────┘
                 │ HTTP POST /v1/images/generations
                 ▼
┌──────────────────────────────────────┐
│        comfyui-openai-api            │
│  ┌──────────┐ ┌────────────────┐     │
│  │ Giới hạn │ │ Kiểm tra khoá  │     │
│  └──────────┘ └────────────────┘     │
│  ┌──────────┐ ┌────────────────┐     │
│  │ Bộ chèn  │ │ Nhóm backend   │     │
│  │ workflow │ │ + LB, sức khoẻ │     │
│  └──────────┘ └────────────────┘     │
│  ┌──────────────────────────────┐    │
│  │ WebSocket / thăm trạng thái định kỳ qua HTTP     │    │
│  │ (lùi với full jitter)        │    │
│  └──────────────────────────────┘    │
└────────────────┬─────────────────────┘
                 │
                 ▼
┌──────────────────────────────────────┐
│  Backend ComfyUI A (khoẻ)            │
│  Backend ComfyUI B (khoẻ)            │
│  Backend ComfyUI C (lỗi, đã loại)    │
└──────────────────────────────────────┘
```

## Phối hợp hệ sinh thái với LocalMiniStudio

- **API tạo thống nhất**: `LocalMiniStudio` gọi proxy này qua API chuẩn OpenAI, không cần quan tâm chi tiết workflow ComfyUI bên dưới.
- **Tạo phân cảnh hàng loạt**: quy trình tạo từng cảnh có thể tận dụng cân bằng tải nhiều backend để chạy song song nhanh hơn.
- **Nhất quán nhân vật**: liên động header `X-Consistent-Role` với bộ theo dõi seed để giữ ngoại hình cùng một nhân vật qua nhiều phân cảnh.
- **Hỗ trợ model video**: có sẵn khả năng chèn workflow tương thích Doubao Seedance, Tongyi Wanxiang, Vidu…, đáp ứng nhu cầu nhiều model khi làm phim ngắn.

## Khắc phục sự cố

| Hiện tượng | Nguyên nhân có thể | Cách kiểm tra |
|------|---------|---------|
| 502 Bad Gateway | Không tới được backend ComfyUI | Kiểm tra host/port trong `comfyui_backends`, xác nhận ComfyUI đã chạy với `--api` |
| 404 Workflow not found | Không có tệp workflow ứng với tham số `model` | Xác nhận thư mục `workflows_folder` có tệp `{model}.json` |
| 400 Invalid request | Thân yêu cầu sai định dạng hoặc giải mã Base64 lỗi | Kiểm tra định dạng JSON, xác nhận Base64 hợp lệ |
| 504 Timeout | Thời gian tạo vượt `timeout_seconds` | Tăng thời gian chờ hoặc xem thông tin lỗi node trong log ComfyUI |
| 429 Too Many Requests | Chạm giới hạn token bucket | Chỉnh cấu hình `rate_limit` hoặc giảm tần suất yêu cầu |
| Backend bị loại | Kiểm tra sức khoẻ thất bại liên tiếp | Xem `/system_stats` của ComfyUI có trả bình thường không, kiểm tra mạng |

## Lịch sử phiên bản

### v0.3.0
- 🏗️ Tái cấu trúc theo mô-đun, tách handlers/backend/transport/middleware/cache/workflows
- 🔄 Kiểm tra sức khoẻ nhiều backend và cân bằng tải (RoundRobin / LeastConnections / Random)
- 🔒 Middleware giới hạn tốc độ bằng token bucket
- 🆔 Hỗ trợ khoá idempotency
- 💾 Bộ đệm phản hồi LRU theo yêu cầu
- 📡 Truy vết phân tán OpenTelemetry
- 🧹 Tắt êm và chờ xử lý hết tác vụ
- 🌱 Bộ theo dõi độ ổn định seed nhân vật
- 📋 Thêm các endpoint như `/v1/models`, `/v1/backends`, `/v1/tasks` (liệt kê, xoá)

### v0.2.0
- Hỗ trợ tạo video
- Định tuyến thủ công nhiều backend
- Lưu tác vụ bền vững (tasks.json)
- Chèn node PromptRelayEncode / LTXVAddGuideMulti

### v0.1.0
- Bản đầu tiên, tương thích tạo ảnh OpenAI

## Hướng dẫn đóng góp

Hoan nghênh đóng góp qua Issue và Pull Request. Vui lòng tuân theo các nguyên tắc sau:

- Viết chú thích tài liệu cho các hàm và mô-đun công khai mới
- Thay đổi tính năng phía người dùng phải cập nhật đồng thời ví dụ cấu hình và tài liệu API (tức README này và endpoint /v1/help)
- Kiểm thử với nhiều cấu hình workflow
- Giữ đúng phong cách mã và cách tổ chức mô-đun hiện có