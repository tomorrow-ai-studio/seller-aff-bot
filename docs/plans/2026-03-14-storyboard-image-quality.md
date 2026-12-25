# Kế hoạch nâng cao chất lượng tạo ảnh phân cảnh

**Mục tiêu:** Giải quyết các vấn đề khi tạo ảnh phân cảnh như bố cục dạng lưới, ngoại hình nhân vật không nhất quán, nền không nhất quán, và lập lộ trình nâng cao chất lượng tiếp theo.

**Công nghệ:** Node.js (Express), better-sqlite3, Vue 3, Element Plus, API ảnh Gemini / NanoBanana

---

## Đã hoàn thành (2026-03-14)

### Vấn đề 1: Ảnh bốn góc nhìn của bối cảnh tạo xong không hiển thị

**Nguyên nhân:** `imageClient.createAndGenerateImage` là hàm thiết kế cho ảnh nhân vật, không hỗ trợ tham số `scene_id`, dẫn đến:
- Đường dẫn lưu ảnh bị hardcode là `characters/` (đúng ra phải là `scenes/`)
- Bảng `image_generations` không ghi `scene_id`
- Tạo xong không ghi ngược `image_url` / `local_path` vào bảng `scenes`

**Cách sửa:**
- `imageClient.js`: `createAndGenerateImage` thêm tham số `scene_id`, tự xác định thư mục lưu (`scenes` / `characters` / `images`), tạo xong ghi ngược vào bảng `scenes`
- `sceneService.js`: truyền `scene_id: sceneId` khi gọi

---

### Vấn đề 2: Ảnh phân cảnh tạo ra vẫn có bố cục dạng lưới

**Nguyên nhân:** Ảnh tham chiếu bối cảnh/nhân vật truyền vào là ảnh ghép bốn góc nhìn 2×2; AI tạo ảnh thấy ảnh tham chiếu dạng lưới thì bắt chước bố cục và xuất ra ảnh lưới, lại thêm prompt không có ràng buộc rõ ràng về "chỉ xuất một ảnh đơn".

**Cách sửa:**
- `imageService.js`: khi tạo ảnh phân cảnh đơn, ghi lại ánh xạ ảnh tham chiếu ở Step 2.5, truyền phần giải thích qua cấu trúc Gemini parts
- `imageClient.js`: tái cấu trúc đầu vào đa phương thức của Gemini theo đúng thứ tự:
  ```
  [Lời giải thích chung] → [Giải thích tham chiếu 1] → [Ảnh tham chiếu 1] → [Giải thích tham chiếu 2] → [Ảnh tham chiếu 2] → [Lệnh tạo + prompt chính]
  ```
  thay cho thứ tự sai trước đây là "prompt đứng trước, ảnh đính sau"

---

### Vấn đề 3: Ngoại hình nhân vật không nhất quán (do định dạng ảnh tham chiếu gây nhiễu)

**Nguyên nhân:** Ảnh tham chiếu truyền vào là ảnh ghép bốn góc nhìn 2×2 (4 ô: chân dung/chính diện/nghiêng/sau lưng); AI tạo ảnh khó trích xuất chính xác ngoại hình nhân vật từ ảnh ghép, và định dạng thị giác 4 ô còn gây nhiễu bố cục đầu ra.

**Cách sửa:**
- `imageService.js` (`splitQuadGridToImages`): thêm trường `character_id` khi INSERT, để bảng tách ảnh nhân vật truy vấn được theo ID
- `imageService.js` (phân giải ảnh tham chiếu ở Step 2): ưu tiên truy vấn từng ô đã tách làm tham chiếu:
  - Bối cảnh: `quad_panel_0` (ô trên trái = toàn cảnh thiết lập, đại diện môi trường tốt nhất)
  - Nhân vật: `quad_panel_1` (ô trên phải = ảnh toàn thân chính diện, đại diện ngoại hình nhân vật tốt nhất)
  - Không có ô đã tách thì fallback về ảnh ghép bốn góc nhìn
- Lấy tối đa 3 nhân vật (tránh vượt giới hạn ảnh tham chiếu của model), nâng giới hạn ảnh tham chiếu Gemini từ 3 lên 4 (1 bối cảnh + 3 nhân vật)

---

### Vấn đề 4: Nhãn ảnh tham chiếu không khớp số ảnh thực truyền

**Nguyên nhân:** Khi nhân vật có `extra_images` mà không có ảnh chính, `extra_images` vẫn bị đẩy vào refs nhưng không có nhãn chính tương ứng, làm đánh số nhân vật phía sau bị lệch; số lượng `refLabels` có thể vượt số ảnh Gemini thực nhận, khiến model bối rối.

**Cách sửa:**
- Chuyển logic đẩy `extra_images` vào trong khối `if (primaryRef)`, đảm bảo không có nhãn extra mồ côi khi thiếu ảnh chính
- `refLabels.slice(0, refs.length)` để ép số mục khớp nhau
- Khi dựng Gemini parts, cắt nhãn theo số ảnh thực truyền vào

---

## Chờ thực hiện (xếp theo mức ưu tiên)

### P1: Tối ưu lần hai cho prompt phân cảnh

**Bối cảnh:** Mô tả phân cảnh hiện tại (prompt khung đầu/khung chính/khung cuối do AI văn bản tạo) được thiết kế để "mô tả nội dung phân cảnh", gửi thẳng cho AI tạo ảnh thì hiệu quả bị giảm.

**Phương án:** Thêm một bước tối ưu bằng AI văn bản trước Step 3 trong `imageService.js`:
- Đầu vào: prompt phân cảnh gốc + phong cách + tỉ lệ khung hình + danh sách tên tài nguyên tham chiếu
- Đầu ra: prompt đã tối ưu cho model tạo ảnh (tăng mô tả chi tiết, thống nhất từ vựng phong cách, thêm ánh xạ tên tài nguyên tham chiếu)
- Model: dùng model văn bản nhẹ (như deepseek-v3), chi phí thấp
- Cache: ghi prompt đã tối ưu vào `image_generations.prompt`, tạo lại cùng phân cảnh thì dùng lại được

**Lợi ích kỳ vọng:** Ảnh giàu chi tiết hơn, phong cách nhất quán hơn, ánh xạ giữa tên nhân vật và ảnh tham chiếu rõ ràng hơn

---

### P2: Tạo lưới hàng loạt (nhiều khung của cùng một phân cảnh)

**Bối cảnh:** Hiện mỗi khung gọi API ảnh độc lập, khiến khung đầu/khung chính/khung cuối của cùng một phân cảnh có thể không nhất quán về phong cách, ánh sáng, tông màu.

**Phương án:** Dùng lại hạ tầng `quad_grid` / `nine_grid` sẵn có:
- Khi tạo ảnh phân cảnh, gộp nhiều khung của cùng phân cảnh thành một prompt lưới, tạo ảnh lưới trong một lần
- Tạo xong gọi `splitQuadGridToImages` để tự động tách thành các khung riêng
- Số lần gọi API giảm từ N xuống 1

**Lợi ích kỳ vọng:** Tính nhất quán thị giác trong cùng phân cảnh tăng mạnh, giảm chi phí API

---

### P3: Lọc thông minh ảnh tham chiếu

**Bối cảnh:** Hiện truyền toàn bộ ảnh tham chiếu nhân vật/bối cảnh gắn với phân cảnh, trong đó một số có thể hoàn toàn không xuất hiện ở khung hiện tại, làm tăng nhiễu vô ích.

**Phương án:** Sau khi phân giải ảnh tham chiếu ở Step 2, gọi AI văn bản để phán đoán:
- Đầu vào: mô tả phân cảnh + danh sách tài nguyên ứng viên (tên + tóm tắt)
- Đầu ra: danh sách tài nguyên liên quan trực tiếp đến nội dung khung này
- Chỉ truyền ảnh tham chiếu của tài nguyên liên quan

**Lợi ích kỳ vọng:** Giảm nhiễu từ ảnh tham chiếu không liên quan, tăng độ trung thực của nhân vật/bối cảnh

---

### P4: Nén ảnh tham chiếu

**Bối cảnh:** Ảnh tham chiếu không được nén trước khi truyền, có thể chạm giới hạn kích thước request của API.

**Phương án:** Nén buffer ảnh tham chiếu trong `callGeminiImageApi`:
- Mục tiêu mỗi ảnh: ≤ 3MB (nén bằng cách giảm dần JPEG quality)
- Tổng kích thước: ≤ 10MB (ưu tiên nén ảnh lớn trước, theo thứ tự kích thước giảm dần)
- Xử lý bằng `sharp` (dự án đã có phụ thuộc này)

---

### P5: Tạo đề cương bằng nhiều Agent

**Bối cảnh:** Hiện việc tạo đề cương/kịch bản chỉ gọi AI một lần, không thể tự động duyệt và chỉnh sửa lặp.

**Phương án:** Dựa trên Tool Use của Vercel AI SDK, triển khai ba Agent phối hợp:
- **Người kể chuyện**: phân tích chủ đề đầu vào, tạo mạch truyện (lưu vào bảng `storylines`)
- **Người lập đề cương**: dựa trên mạch truyện tạo đề cương từng tập (lưu vào bảng `outlines`)
- **Đạo diễn**: kiểm tra tính nhất quán giữa đề cương và mạch truyện, đề xuất và thực hiện chỉnh sửa

Chuỗi gọi công cụ: `Agent chính → Người kể chuyện → saveStoryline → Người lập đề cương → saveOutline → Đạo diễn → updateOutline`

---

### P6: Agent tự động tạo phân cảnh (shotAgent)

**Bối cảnh:** Hiện phân cảnh cần người dùng chia thủ công, hoặc dựa vào một lần gọi AI, thiếu quy trình tự động.

**Phương án:**
- **segmentAgent**: tự động tách các đoạn bối cảnh từ kịch bản (kèm mô tả cảm xúc, hành động)
- **shotAgent**: dựa trên từng đoạn tạo prompt phân cảnh (gồm cỡ cảnh, góc máy, chuyển động máy, nhân vật, hội thoại)
- Frontend nhận cập nhật tiến độ dạng luồng qua WebSocket
