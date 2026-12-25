# Quy trình canvas cho truyện phim (kiểu LibTV) - Kế hoạch triển khai

> Mục tiêu: trên dữ liệu `project.json` / SQLite hiện có của LocalMiniDrama, thêm chế độ xem canvas vô hạn kiểu LibTV; chế độ danh sách (FilmCreate) và chế độ canvas là hai chế độ xem, dùng chung một nguồn dữ liệu.

**Cập nhật lần cuối**: 2026-06-15 (Giai đoạn D: tăng cường tương tác, đồng bộ media, chế độ toàn năng)

## Nguyên tắc thiết kế

1. **Nguồn sự thật không đổi**: nhân vật, phân cảnh, ảnh, video vẫn lưu trong các bảng hiện có và cấu trúc `project.json`.
2. **Canvas là lớp hiển thị**: chỉ lưu thêm `drama.metadata.canvas_layout` (toạ độ, khung nhìn) và `workflow_groups` (nhóm quy trình).
3. **Tương thích JSON cũ**: không có `canvas_layout` thì tự dàn bố cục; nhập/xuất bỏ qua trường metadata lạ, không ảnh hưởng bản cũ.
4. **Đồng bộ với chế độ danh sách**: logic canvas đọc ảnh phân cảnh/video/khung đầu cuối/prompt toàn năng giống `FilmCreate.vue` (qua API `/images`, `/videos` + `storyboardMedia.js`).
5. **Công nghệ**: Vue 3 + `@vue-flow/core` ^1.48 (thống nhất với Element Plus / Pinia).

---

## Giai đoạn A: MVP canvas chỉ đọc (đã hoàn thành)

### Sản phẩm bàn giao

- [x] Route `/film/:id/canvas`
- [x] Lối vào "Chế độ canvas" trên đầu `FilmCreate` / `DramaDetail`
- [x] `dramaCanvasAdapter.js`: dữ liệu API `drama` → nodes/edges tự dàn bố cục
- [x] `DramaCanvas.vue`: kéo và thu phóng, bản đồ nhỏ, lọc theo tập
- [x] Nhấp đúp nút phân cảnh → chuyển sang chế độ danh sách và định vị đúng tập

---

## Giai đoạn B: Lưu bố cục + tương tác thanh tài nguyên bên (đã hoàn thành)

### Sản phẩm bàn giao

- [x] Kéo được nút, lưu `metadata.canvas_layout` có debounce (PUT `/dramas/:id/canvas-layout`)
- [x] Khi xuất ZIP, `canvas_layout` được ghi vào `drama.metadata`
- [x] Bấm tài nguyên trong thư viện bên trái thì tô sáng phân cảnh và đường nối liên quan
- [x] Lối vào hai chiều canvas ↔ chế độ danh sách, giữ tham số query lọc tập
- [x] Nút phân cảnh hiển thị trạng thái tạo, đang tạo thì tự động thăm dò làm mới

---

## Giai đoạn C: Điều phối quy trình (chạy lại cả nhóm) (đã hoàn thành)

### Sản phẩm bàn giao

- [x] Khoanh vùng / Ctrl chọn nhiều phân cảnh → "Tạo quy trình"
- [x] Lưu bền `metadata.workflow_groups` (xuất kèm dự án)
- [x] Cấu hình pipeline: tạo ảnh → tạo video → lồng tiếng (tích chọn được)
- [x] "Chạy lại cả nhóm" thực hiện lần lượt theo thứ tự phân cảnh trong nhóm
- [x] Nút phân cảnh hiển thị nhãn quy trình mà nó thuộc về

### Cấu trúc dữ liệu (cài đặt thực tế)

```json
{
  "canvas_layout": {
    "version": 1,
    "viewport": { "x": 0, "y": 0, "zoom": 0.75 },
    "nodes": { "sb:12": { "x": 360, "y": 144 } },
    "updated_at": "2026-06-15T12:00:00.000Z"
  },
  "workflow_groups": [
    {
      "id": "wg-1700000000-abc123",
      "title": "Lô cảnh đầu tiên",
      "storyboard_ids": [12, 13, 14],
      "pipeline": ["image", "video", "audio"],
      "created_at": "2026-06-15T12:00:00.000Z"
    }
  ]
}
```

> Ghi chú: `node_refs` trong bản nháp đầu đã đổi thành `storyboard_ids` (chỉ lưu ID phân cảnh, nút media do adapter sinh động).

---

## Giai đoạn D: Tương tác và đồng bộ media (2026-06-15, đã hoàn thành)

### Sản phẩm bàn giao

#### 1. Đường nối và bố cục

- [x] Đường nối đổi sang đường cong Bezier của Vue Flow (`type: default`, `curvature: 0.62`)
- [x] **Bố cục mặc định đổi sang xếp dọc**: mỗi phân cảnh chiếm một hàng, từ trên xuống; trong một hàng vẫn trải ngang theo "phân cảnh → chuỗi media"
- [x] Chuỗi thứ tự phân cảnh đổi sang nối trên dưới (điểm neo `chain-out` / `chain-in`)

#### 2. Bảng thao tác ngay trong nút (không cần chuyển chế độ danh sách)

- [x] Nhấp vào nút phân cảnh / media / tài nguyên thì mở bảng thao tác bên dưới; nhấp vùng trống của canvas để đóng
- [x] Bảng phân cảnh: sửa hành động, lời thoại, prompt; lưu / trau chuốt / tạo ảnh / tạo video / lồng tiếng
- [x] Bảng media: xem trước + chạy lại bước tương ứng
- [x] Bảng tài nguyên: hiển thị thông tin + tạo ảnh tham chiếu + tô sáng phân cảnh liên quan
- [x] Vùng bảng đặt `nodrag nopan`, tránh xung đột với thao tác kéo canvas

#### 3. Đọc media đồng bộ với chế độ danh sách

- [x] `useCanvasStoryboardMedia.js`: khi vào canvas thì tải hàng loạt `/images`, `/videos` theo tập
- [x] `storyboardMedia.js`: phân giải khung đầu / khung cuối / ảnh chính / video (đồng bộ với `FilmCreate.getSbFirstImage`, v.v.)
- [x] `dramaService.rowToStoryboard` ở backend bổ sung các trường `first_frame_*`, `last_frame_*`
- [x] Chế độ khung đầu cuối: canvas hiển thị hai nút ảnh **khung đầu** + **khung cuối** (`sbimg-first` / `sbimg-last`)
- [x] Khi tạo video trong canvas thì truyền `first_frame_url` / `last_frame_url`

#### 4. Chế độ toàn năng (`creation_mode === 'universal'`)

- [x] Không hiển thị nút ảnh phân cảnh rỗng
- [x] Pipeline: `phân cảnh → prompt phân cảnh toàn năng → video` (nút `sbuni:{id}`, kind `universal`)
- [x] Thẻ phân cảnh hiện huy hiệu "Toàn năng"; bảng thao tác sửa `universal_segment_text`, ẩn lối tạo ảnh

#### 5. Sửa tương tác khoanh vùng và quy trình

- [x] Vue Flow 1.48 đã bỏ `selection-on-drag`, đổi sang `:selection-key-code="true"` để khoanh vùng bằng chuột trái
- [x] `:pan-on-drag="[1, 2]"`: chuột trái khoanh vùng, chuột giữa/phải kéo canvas

---

## Quy tắc bố cục mặc định (2026-06-15)

```
┌─────────────────────────────────────────────────────────────────┐
│ Thanh trên: Chế độ danh sách | Tập | Thanh quy trình (tạo/chọn/chạy lại/xoá)  │
├──────────────┬──────────────────────────────────────────────────┤
│ Thư viện     │  Tập 1                                            │
│ 👤 Nhân vật  │  [SB#1] ─→ [văn bản] ─→ [khung đầu] ─→ [khung cuối] ─→ [video] │
│ 🏞 Bối cảnh  │  [SB#2] ─→ ...          (xếp dọc, mỗi cảnh một hàng) │
│ 🎭 Đạo cụ    │  [SB#3] ─→ [prompt toàn năng] ─→ [video]  (toàn năng) │
│ DS quy trình │                                                   │
└──────────────┴──────────────────────────────────────────────────┘
```

- Cột trái (x≈48): nhân vật / bối cảnh / đạo cụ + danh sách quy trình
- Cột phải (x≥360): tiêu đề mỗi tập + các phân cảnh xếp dọc; trong một hàng, các nút media xếp ngang
- Nét đứt (xanh lá): tài nguyên → phân cảnh
- Nét liền (tím/xanh dương): phân cảnh → media, phân cảnh ↓ phân cảnh (chuỗi thứ tự)
- Đường cong: mọi cạnh đều là đường cong Bezier

> Dự án đã có `canvas_layout` vẫn dùng toạ độ đã lưu; xoá `canvas_layout.nodes` trong metadata để khôi phục bố cục dọc mặc định mới.

---

## Quy ước ID nút

| Định dạng ID | Ý nghĩa |
|---------|------|
| `char:{id}` | Nhân vật |
| `scene:{id}` | Bối cảnh |
| `prop:{id}` | Đạo cụ |
| `episode:{id}` | Tiêu đề tập |
| `drama:header` | Tiêu đề dự án |
| `sb:{id}` | Phân cảnh |
| `sbtxt:{id}` | Tóm tắt văn bản phân cảnh (chế độ cổ điển) |
| `sbuni:{id}` | Prompt phân cảnh toàn năng (chế độ toàn năng) |
| `sbimg:{id}` | Ảnh phân cảnh (cổ điển, một ảnh) |
| `sbimg-first:{id}` | Ảnh khung đầu (chế độ khung đầu cuối) |
| `sbimg-last:{id}` | Ảnh khung cuối (chế độ khung đầu cuối) |
| `sbvid:{id}` | Video phân cảnh |
| `sbaud:{id}:dialogue` | Âm thanh lời thoại |

---

## Hướng dẫn sử dụng

### Thao tác cơ bản trên canvas

| Thao tác | Kết quả |
|------|------|
| Kéo chuột trái ở **vùng trống** | Khoanh chọn nhiều phân cảnh |
| Ctrl + nhấp phân cảnh | Chọn nhiều / bỏ chọn |
| Kéo bằng chuột giữa / phải | Di chuyển canvas |
| Con lăn | Thu phóng |
| Nhấp vào nút | Mở bảng thao tác bên dưới |
| Nhấp vùng trống | Đóng bảng thao tác |
| Nhấp đúp phân cảnh | Chuyển sang chế độ danh sách và định vị |
| Kéo nút | Lưu bố cục (debounce) |

### Quy trình (tạo hàng loạt)

1. Khoanh vùng hoặc Ctrl chọn nhiều **nút phân cảnh** (thẻ có `#N`, không phải nút con media)
2. Tích các bước: tạo ảnh / tạo video / lồng tiếng (phân cảnh chế độ toàn năng nên chỉ tích tạo video)
3. Bấm **Tạo quy trình**, nhập tên
4. Chọn nhóm đó trong ô thả xuống **Chọn quy trình** (hoặc danh sách bên trái)
5. Bấm **Chạy lại cả nhóm**: thực hiện lần lượt theo thứ tự phân cảnh trong nhóm; cảnh nào thất bại thì dừng
6. **Xoá quy trình** chỉ xoá cấu hình nhóm, không xoá phân cảnh và media

### Cách hiển thị ba loại pipeline: cổ điển / khung đầu cuối / toàn năng

| Chế độ | Chuỗi media trên canvas |
|------|------------|
| Cổ điển | Văn bản → ảnh phân cảnh → video → (âm thanh) |
| Khung đầu cuối (`metadata.storyboard_use_first_last_frame`) | Văn bản → khung đầu → khung cuối → video → (âm thanh) |
| Toàn năng (`creation_mode: universal`) | Prompt phân cảnh toàn năng → video → (âm thanh) |

---

## Cấu trúc file

```
frontweb/src/
  views/DramaCanvas.vue
  composables/
    useCanvasContext.js          # provide/inject ngữ cảnh canvas
    useCanvasStoryboardMedia.js  # Tải hàng loạt images/videos
    useCanvasWorkflowRunner.js   # Tạo từng bước/cả nhóm (export runImageStep, v.v.)
  utils/
    dramaCanvasAdapter.js        # drama → đồ thị Vue Flow
    canvasLayout.js              # Phân giải/lưu bền layout
    canvasWorkflow.js            # workflow_groups CRUD
    storyboardMedia.js           # Phân giải URL khung đầu/cuối/video (đồng bộ chế độ danh sách)
    mediaUrl.js
  components/dramaCanvas/
    CanvasAssetNode.vue
    CanvasAssetPanel.vue
    CanvasEpisodeNode.vue
    CanvasDramaHeaderNode.vue
    CanvasLabelNode.vue
    CanvasStoryboardNode.vue
    CanvasStoryboardPanel.vue
    CanvasMediaNode.vue
    CanvasMediaPanel.vue

backend-node/src/services/
  dramaService.js                # rowToStoryboard gồm trường khung đầu cuối
```

### API

- `GET /api/v1/dramas/:id` — dữ liệu dự án (kèm metadata)
- `PUT /api/v1/dramas/:id/canvas-layout` — lưu `canvas_layout` và/hoặc `workflow_groups`
- `GET /api/v1/images?storyboard_id=` — canvas tải danh sách ảnh phân cảnh
- `GET /api/v1/videos?storyboard_id=` — canvas tải danh sách video phân cảnh

---

## Điểm chính khi cấu hình Vue Flow

```vue
<VueFlow
  :selection-key-code="true"
  :pan-on-drag="[1, 2]"
  :pan-on-scroll="true"
  :elements-selectable="true"
/>
```

> **Không dùng** `selection-on-drag` đã lỗi thời (@vue-flow/core 1.41+ đã bỏ, cấu hình cũng không có tác dụng).

---

## Rủi ro và cách phòng tránh

| Rủi ro | Cách phòng tránh |
|------|------|
| Quá nhiều phân cảnh làm canvas quá dài | Lọc theo tập + fitView + bản đồ nhỏ + xếp dọc mỗi cảnh một hàng |
| Gộp metadata bị ghi đè | Khi update thì merge với metadata hiện có |
| Media giữa canvas và danh sách không khớp | Thống nhất đi qua `storyboardMedia.js` + API images/videos |
| Chế độ toàn năng lỡ kích hoạt tạo ảnh | Phân cảnh toàn năng ẩn tạo ảnh; các mục tích của quy trình do người dùng tự cân nhắc |
| Khoanh vùng không có tác dụng | Phải kéo ở vùng trống; hoặc Ctrl nhấp để chọn nhiều |
| Kích thước gói Vue Flow | Route canvas tải theo nhu cầu |

---

## Việc có thể làm sau / TODO

### Canvas và quy trình

- [ ] Trau chuốt / chỉnh sửa dạng luồng prompt toàn năng ngay trong canvas ở chế độ toàn năng
- [ ] Kéo thả trực quan để chỉnh thứ tự phân cảnh trong nhóm quy trình
- [ ] Ảo hoá nút khi hiển thị nhiều tập cùng lúc (chỉ render trong khung nhìn)
- [ ] Tạo ảnh khung đầu cuối riêng trong canvas (qua module frame-prompt, đủ năng lực như chế độ danh sách)
- [ ] Thêm tooltip trợ giúp ngắn cho khu quy trình trên thanh trên

### Bối cảnh và tài nguyên

- [ ] **Ảnh bối cảnh → ảnh toàn cảnh**: dựa trên ảnh tham chiếu/ảnh nền bối cảnh sẵn có, AI mở rộng hoặc tạo ảnh siêu rộng/toàn cảnh 360°; dùng để trưng bày trong thư viện bối cảnh, tham chiếu chuyển động máy cỡ cảnh rộng, và ảnh môi trường cho `@ảnhN` ở chế độ toàn năng; cần đánh giá cách nối với bảng `scenes`, `generateImage` / quy trình bốn góc nhìn hiện có

### Khác

- [ ] Tải lên tự do ảnh tham chiếu phân cảnh (chế độ danh sách đã có một phần, cần lối vào thống nhất phía canvas)
- [ ] Tự do chọn ảnh tham chiếu (chỉ định thủ công nhân vật/bối cảnh tham chiếu khi tạo ảnh phân cảnh)
