# Hướng dẫn cấu hình AI

**Điều hướng: [Trang chủ dự án](../README.md) | [Bắt đầu nhanh](quickstart.md) | [English](en.md)**

---

## Mục lục

- [Mở trang cấu hình](#mở-trang-cấu-hình)
- [Ba loại cấu hình mô hình](#ba-loại-cấu-hình-mô-hình)
- [Alibaba Cloud DashScope (Tongyi)](#alibaba-cloud-dashscope-tongyi)
  - [Xin API Key](#xin-api-key)
  - [Mô hình khả dụng](#mô-hình-khả-dụng)
  - [Ví dụ cấu hình](#ví-dụ-cấu-hình)
- [Volcengine (Doubao)](#volcengine-doubao)
  - [Xin API Key](#xin-api-key-1)
  - [Mô hình khả dụng](#mô-hình-khả-dụng-1)
  - [Ví dụ cấu hình](#ví-dụ-cấu-hình-1)
- [Mô hình triển khai cục bộ (Ollama…)](#mô-hình-triển-khai-cục-bộ-ollama)
- [Các API tương thích OpenAI khác](#các-api-tương-thích-openai-khác)
- [Tính năng cấu hình nhanh](#tính-năng-cấu-hình-nhanh)
- [Kiểm tra kết nối](#kiểm-tra-kết-nối)
- [Câu hỏi thường gặp](#câu-hỏi-thường-gặp)

---

## Mở trang cấu hình

Bấm nút **«Cấu hình AI»** ở góc trên bên phải phần mềm để vào trang quản lý dịch vụ AI.

Trang chia thành ba tab:
- **Tạo văn bản** — dùng để tạo kịch bản, kịch bản phân cảnh, prompt…
- **Tạo ảnh** — dùng để tạo ảnh nhân vật, ảnh bối cảnh, ảnh phân cảnh
- **Tạo video** — dùng để tạo các đoạn video phân cảnh

Mỗi loại mô hình cấu hình được nhà cung cấp và mô hình riêng, không ảnh hưởng lẫn nhau.

---

## Ba loại cấu hình mô hình

| Loại | Công dụng | Nhà cung cấp khuyên dùng |
|------|------|----------|
| Tạo văn bản | Tạo kịch bản, trích nhân vật, kịch bản phân cảnh, tối ưu prompt | Tongyi Qwen, Doubao Pro |
| Tạo ảnh | Ảnh tạo hình nhân vật, ảnh nền bối cảnh, ảnh tĩnh phân cảnh | Tongyi Wanxiang, Doubao Image |
| Tạo video | Đoạn video phân cảnh | Doubao Seedance (luồng đơn cổ điển hoặc **Seedance 2.0 nhiều ảnh / chế độ toàn năng**) |

---

## Alibaba Cloud DashScope (Tongyi)

### Xin API Key

1. Truy cập [bảng điều khiển Alibaba Cloud Bailian](https://bailian.console.aliyun.com/)
2. Đăng ký/đăng nhập tài khoản Alibaba Cloud
3. Vào «Model Square» (chợ mô hình), kích hoạt mô hình bạn cần (văn bản, ảnh…)
4. Ở menu bên trái bấm «API-KEY» (quản lý API-KEY), tạo API Key mới
5. Sao chép API Key (bắt đầu bằng `sk-`)

> Người dùng mới thường có hạn mức miễn phí, nên dùng nó để thử trước.

### Mô hình khả dụng

**Tạo văn bản:**
| Tên mô hình | Mô tả |
|--------|------|
| `qwen-turbo` | Nhanh, chi phí thấp, hợp để tạo hàng loạt |
| `qwen-plus` | Hiệu năng cân bằng, khuyên dùng hằng ngày |
| `qwen-max` | Năng lực văn bản mạnh nhất, hợp để tạo kịch bản |
| `qwen-long` | Ngữ cảnh siêu dài, hợp với kịch bản dài |

**Tạo ảnh:**
| Tên mô hình | Mô tả |
|--------|------|
| `wanx2.1-t2i-turbo` | Nhanh, tạo ảnh đa dụng |
| `wanx2.1-t2i-plus` | Chất lượng cao hơn |
| `wanx-v1` | Bản cổ điển |

**Tạo video:**
| Tên mô hình | Mô tả |
|--------|------|
| `wan2.1-t2v-turbo` | Văn bản thành video, khá nhanh |
| `wan2.1-t2v-plus` | Chất lượng cao hơn |

### Ví dụ cấu hình

Thêm cấu hình mới ở trang «Cấu hình AI»:

```
Nhà cung cấp: DashScope
Base URL: https://dashscope.aliyuncs.com/compatible-mode/v1
API Key: sk-xxxxxxxxxxxxxxxx
Model: qwen-plus (văn bản) / wanx2.1-t2i-turbo (ảnh) / wan2.1-t2v-turbo (video)
```

---

## Volcengine (Doubao)

### Xin API Key

1. Truy cập [bảng điều khiển Volcengine Ark](https://console.volcengine.com/ark)
2. Đăng ký/đăng nhập tài khoản Volcengine
3. Vào «Model Square» (chợ mô hình), kích hoạt mô hình cần dùng (văn bản/ảnh/video)
4. Bên trái bấm «API Key» (quản lý API Key), tạo API Key
5. Sao chép API Key

> 💡 Tạo video (Seedance) phải kích hoạt riêng và tính phí theo thời lượng tạo, hãy chú ý kiểm soát lượng dùng.

### Mô hình khả dụng

**Tạo văn bản:**
| Tên mô hình | ID endpoint API | Mô tả |
|--------|------------|------|
| `Doubao-pro-32k` | `doubao-pro-32k-241215` | Mô hình đa dụng hiệu năng cao |
| `Doubao-lite-32k` | `doubao-lite-32k-241215` | Mô hình chi phí thấp |
| `Doubao-pro-128k` | `doubao-pro-128k-241215` | Ngữ cảnh siêu dài |

**Tạo ảnh:**
| Tên mô hình | ID endpoint API | Mô tả |
|--------|------------|------|
| `Doubao-seedream-4.5` | `doubao-seedream-4-5-251128` | Tạo ảnh chất lượng cao |

**Tạo video:**
| Tên mô hình | ID endpoint API | Mô tả |
|--------|------------|------|
| `Doubao-Seedance-1.0-pro-fast` | `doubao-seedance-1-0-pro-250528` | Tốc độ khá nhanh |
| `Doubao-Seedance-1.5-pro` | `doubao-seedance-1-5-pro-251215` | Bản chất lượng cao |
| `Doubao-Seedance-2.0-pro` | `doubao-seedance-2-0-260128` | **Seedance 2.0**, nhiều ảnh tham chiếu trên Ark; dùng cùng chuẩn API **`volcengine_omni`** và **chế độ toàn năng** của phân cảnh |
| `Doubao-Seedance-2.0-fast` | `doubao-seedance-2-0-fast-260128` | Bản nhanh của Seedance 2.0 |

> ⚠️ Khi điền tên mô hình trong cấu hình, hệ thống tự ánh xạ sang đúng ID endpoint API, viết kiểu nào cũng được.

**«Chế độ toàn năng» của phân cảnh và chuẩn API (v1.2.5+, v1.2.7 tăng cường kiểm tra):**

- Ở trang sản xuất, từng phân cảnh có thể chuyển sang **«Chế độ toàn năng»**: ô soạn ở giữa là **mô tả đoạn**, dùng **`@ảnh1`, `@ảnh2`…** ứng với thứ tự ảnh tham chiếu (thường là bối cảnh → nhân vật → vật dụng; không gồm ảnh chính ở giữa của phân cảnh cổ điển; nên thêm **dấu cách nửa độ rộng** sau `@ảnhN`). Nếu ô này có nội dung, khi tạo video **chỉ gửi đoạn văn bản này**, không ghép thêm «prompt video» dạng cấu trúc bên dưới.
- Ở **Cấu hình AI → Tạo video**, chọn **chuẩn API** là **`volcengine_omni`** (tham chiếu nhiều ảnh như Volcengine Jimeng Seedance 2.0) hoặc **`kling_omni`** (Kling Omni). Thời lượng mỗi đoạn của Seedance **2.x** được backend đưa về **4–15 giây**; phía nhiều ảnh của Ark tối đa **9** ảnh tham chiếu.
- **v1.2.7**: trước khi tạo từng video sẽ kiểm tra cấu hình có khớp không (`kling_omni`, hoặc `volcengine_omni` + tên mô hình Seedance 2.x); không khớp thì hiện hộp thoại giải thích, có thể chọn vẫn tiếp tục (hạ cấp thành tham chiếu ảnh bối cảnh / ảnh chính phân cảnh). **Chế độ cổ điển** khi chưa có ảnh tham chiếu sẽ nhắc tạo ảnh phân cảnh trước, không cho tạo video chỉ từ văn bản.
- Bạn cũng có thể dùng **Kling Omni** cho quy trình phân cảnh toàn năng, xem hướng dẫn ngay trong trang Cấu hình AI.

### Ví dụ cấu hình

```
Nhà cung cấp: Volcengine
Base URL: https://ark.cn-beijing.volces.com/api/v3
API Key: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
Model: Doubao-pro-32k (văn bản) / Doubao-seedream-4.5 (ảnh) / Doubao-Seedance-1.0-pro-fast (video)
```

**Tham số tạo video (tuỳ chọn):**
| Tham số | Mô tả | Mặc định |
|------|------|--------|
| Độ phân giải | `720p` / `1080p` / `480p` | `720p` |
| Thời lượng video | Số giây video của mỗi phân cảnh (4 / 5 / 8 / 10s) | `5` |
| seed | Seed ngẫu nhiên, cố định để tái tạo được kết quả | ngẫu nhiên |
| camera_fixed | Có cố định máy quay không | `false` |
| watermark | Có thêm watermark không | `false` |

---

## Mô hình triển khai cục bộ (Ollama…)

Nếu bạn triển khai dịch vụ mô hình tương thích API OpenAI trên máy hoặc mạng nội bộ (như Ollama, LM Studio, vLLM…):

```
Nhà cung cấp: Tuỳ chỉnh / tương thích OpenAI
Base URL: http://localhost:11434/v1   (ví dụ với Ollama)
API Key: ollama   (hoặc chuỗi bất kỳ, dịch vụ cục bộ thường không kiểm tra)
Model: qwen2.5:7b   (tên model bạn đã tải)
```

> ⚠️ Mô hình cục bộ chỉ dùng cho **tạo văn bản**, tạo ảnh và video thường cần API đám mây chuyên dụng.

---

## Các API tương thích OpenAI khác

Mọi API hỗ trợ giao thức OpenAI Chat Completions đều kết nối được:

```
Base URL: https://your-api-endpoint/v1
API Key: your-api-key
Model: your-model-name
```

Các nhà cung cấp tương thích thường gặp: DeepSeek, SiliconFlow, Groq, OpenRouter, MuseAI, Frontie…

---

## Tính năng cấu hình nhanh

Ở trang «Cấu hình AI», bấm ở phía trên:
- **«Cấu hình nhanh Tongyi»** — tự tạo ba mẫu cấu hình văn bản/ảnh/video của Alibaba Cloud DashScope
- **«Cấu hình nhanh Volcengine»** — tự tạo ba mẫu cấu hình văn bản/ảnh/video của Volcengine
- **«Cấu hình nhanh Agnes»** (v1.2.8+) — tự tạo ba mẫu cấu hình văn bản/ảnh/video của Agnes AI (`agnes-2.0-flash` / `agnes-image-2.1-flash` / `agnes-video-v2.0`)

Sau khi cấu hình nhanh, chỉ cần điền API Key, các tham số khác đã điền sẵn, bấm «Lưu» là dùng được.

---

## Cấu hình dịch vụ lưu ảnh (v1.2.8+)

Một số API AI (như Gemini tạo ảnh từ ảnh, xác thực nhân vật Seedance 2.0) cần tải ảnh trên máy lên một dịch vụ lưu ảnh công khai. Cấu hình tại phần `image_proxy` trong `backend-node/configs/config.yaml`:

```yaml
image_proxy:
  expire_hours: 2              # thời gian hiệu lực của bộ đệm (giờ)
  use_for_video: true
  upload_timeout_seconds: 180  # thời gian chờ tải lên (giây), mặc định 180
  upload_max_attempts: 2       # số lần thử lại khi thất bại
  # upload_url: https://your-proxy.example.com/api/upload
```

Khi chưa cấu hình `upload_url` sẽ dùng địa chỉ trung chuyển mặc định có sẵn. Trước khi dùng, hệ thống kiểm tra URL trong bộ đệm còn hiệu lực không, hết hiệu lực thì tự tải lên lại.

---

## Kiểm tra kết nối

Bên phải mỗi bản ghi Cấu hình AI có nút «Kiểm tra», bấm vào sẽ gửi một yêu cầu ngắn để xác nhận kết nối bình thường.  
Thành công thì hiện thông báo xanh, thất bại thì hiện thông tin lỗi cụ thể (như xác thực thất bại, mô hình không tồn tại…).

---

## Câu hỏi thường gặp

### Q: Điền sai hoặc API Key hết hạn thì làm sao?

Ở trang «Cấu hình AI» tìm bản ghi tương ứng, bấm sửa, đổi API Key rồi lưu là có hiệu lực ngay.

---

### Q: Khi tạo ảnh báo «image size must be at least 3686400 pixels»

Đây là yêu cầu số điểm ảnh tối thiểu của API tạo ảnh Volcengine. Hệ thống tự tính độ phân giải phù hợp theo tỉ lệ khung hình của dự án (tối thiểu 2560×1440), thường không cần xử lý tay. Nếu vẫn lỗi, hãy kiểm tra xem có cấu hình tham số size tuỳ chỉnh không.

---

### Q: Tạo video báo «model does not exist»

ID endpoint API của mô hình video Volcengine khác với tên hiển thị. Hãy chắc chắn bạn đã kích hoạt mô hình đó trên bảng điều khiển Volcengine Ark và dùng đúng tên mô hình. Hệ thống có sẵn ánh xạ tên các mô hình thường gặp, hỗ trợ cả hai cách viết (tên hiển thị / ID endpoint).

---

### Q: Tạo quá chậm thì làm sao?

- Tạo ảnh thường mất 15–60 giây
- Tạo video thường mất 1–5 phút (tuỳ thời lượng và độ phân giải)
- Nên dùng mô hình có hậu tố `turbo` hoặc `fast` để nhanh hơn
- Nếu hay bị giới hạn tốc độ 429, hệ thống tự thử lại, không cần can thiệp

---

[← Về trang chủ dự án](../README.md)
