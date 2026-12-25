# Thiết kế phong cách hình ảnh tuỳ chỉnh (Custom Drama Style)

Ngày: 2026-08-06  
Trạng thái: đã xác nhận

## Bối cảnh

Hiện «phong cách hình ảnh» của phim ngắn chỉ chọn được từ danh sách cấu hình sẵn. `mergeCfgStyleWithDrama` ở backend đã hỗ trợ văn bản ngoài cấu hình sẵn, nhưng StylePicker / DramaDetail ở frontend không có chỗ tự nhập; trang chi tiết và trang danh sách còn dùng các tuỳ chọn viết cứng đã lỗi thời; cấu hình sẵn ở backend ít hơn frontend 7 mục.

Yêu cầu này chỉ bao gồm **phong cách hình ảnh** (ảnh hưởng tới ảnh nhân vật/bối cảnh/đạo cụ/phân cảnh và prompt video), không đổi phong cách câu chuyện (`story_style`) hay loại kịch bản (`genre`).

## Mục tiêu

1. Người dùng nhập được một đoạn mô tả phong cách hình ảnh bằng tiếng Việt cho dự án hiện tại và mô tả đó có hiệu lực.
2. Trang sáng tác và trang chi tiết có cùng lối vào, dùng chung một danh sách cấu hình sẵn.
3. Thống nhất value cấu hình sẵn giữa frontend và backend, tránh trường hợp chỉ lưu khoá `style` thì backend không triển khai được.

## Ngoài phạm vi

- Thư viện phong cách dùng chung giữa các dự án / mục yêu thích cục bộ
- Nhập riêng tiếng Trung và tiếng Anh
- Cột mới trong database
- Tuỳ chỉnh phong cách câu chuyện

## Quy ước dữ liệu

| Trường | Chọn cấu hình sẵn | Chọn tuỳ chỉnh |
|------|--------|----------|
| `dramas.style` | value cấu hình sẵn (vd. `realistic`) | mã ngắn cố định `custom` |
| `metadata.style_prompt_zh` | văn bản dài tiếng Việt của cấu hình sẵn | mô tả tiếng Việt của người dùng |
| `metadata.style_prompt_en` | văn bản dài tiếng Anh của cấu hình sẵn | **giống** zh |

- Hằng số: `CUSTOM_STYLE_VALUE = 'custom'` (frontend `styleOptions.js`).
- Xoá phong cách: xoá cả `style` lẫn hai trường prompt.
- Backend không thêm `custom` vào `generationStylePresets`; chuỗi tạo nội dung ưu tiên đọc `style_prompt_*`, logic sẵn có là đủ.
- Khi tải dự án: nếu `style === 'custom'`, điền lại ô soạn thảo bằng `metadata.style_prompt_zh`.

## UI

### StylePickerButton (lối vào chính ở trang sáng tác)

- Thêm thẻ «Tuỳ chỉnh» vào cuối lưới trong hộp thoại (không có ảnh thu nhỏ, dùng khối màu giữ chỗ + «Tuỳ chỉnh»).
- Bấm vào thì mở ra/bật lên textarea, ví dụ gợi ý: «Mô tả phong cách hình ảnh, ví dụ: thuỷ mặc cyberpunk, ánh đèn neon hắt lên giấy Tuyên…».
- Xác nhận: `modelValue = 'custom'`, đồng bộ `customPrompt`; đóng hộp thoại; nút kích hoạt hiển thị «Tuỳ chỉnh».
- Khi đã là tuỳ chỉnh, mở lại thì sửa được mô tả hiện có.
- Mục «Đã chọn» ở vùng tìm kiếm hiển thị «Tuỳ chỉnh» khi là custom, không còn bị trống do không tìm thấy option.

### DramaDetail

- Xoá danh sách `el-option` viết cứng.
- Đổi sang `StylePickerButton` + `generationStyleOptions`, cùng một quy trình tuỳ chỉnh với trang sáng tác.
- Khi lưu vẫn đi theo `saveInfo` → API outline, metadata dùng `stylePromptMetadataForSave` đã mở rộng.

### FilmList

- `formatStyle`: `custom` → «Tuỳ chỉnh»; có thể đổi sang dựa trên `findStyleOption` / bảng nhãn dùng chung, tránh để value phong cách quốc mạn mới hiện thành khoá tiếng Anh (ít nhất phải phủ `custom` và 7 mục còn thiếu).

## Thay đổi mã

### Frontend

1. **`frontweb/src/constants/styleOptions.js`**
   - Export `CUSTOM_STYLE_VALUE`.
   - `stylePromptMetadataForSave(styleValue, customPrompt?)`:
     - value rỗng → prompt rỗng.
     - `custom` → zh/en đều là `trim(customPrompt)` (nếu rỗng thì là chuỗi rỗng).
     - Khớp cấu hình sẵn → dùng prompt / promptEn của cấu hình đó.
     - Chuỗi khác ngoài cấu hình sẵn (tương thích dữ liệu cũ) → zh/en đều là chuỗi đó (giữ hành vi hiện tại).

2. **`frontweb/src/components/StylePickerButton.vue`**
   - Props: `customPrompt` (String).
   - Emits: `update:modelValue`, `update:customPrompt`, `change` (payload của change có thể là value, component cha dùng v-model là đủ).
   - Nhúng sẵn giao diện nhập tuỳ chỉnh; khi chọn cấu hình sẵn thì xoá hoặc bỏ qua customPrompt (component cha lưu theo value).

3. **`frontweb/src/views/FilmCreate.vue`**
   - Duy trì `customStylePrompt`; điền lại khi tải drama.
   - `projectStylePromptMetadata()` / lưu outline: truyền custom prompt vào.
   - StylePicker liên kết hai chiều style + customPrompt.

4. **`frontweb/src/views/DramaDetail.vue`**
   - Đổi sang StylePicker; khi lưu truyền custom prompt vào.

5. **`frontweb/src/composables/useStoryGeneration.js`**
   - `stylePromptMetadataForSave(generationStyle, customPrompt)`, tránh ghi chuỗi nguyên văn `custom` vào prompt.

6. **`frontweb/src/views/FilmList.vue`**
   - `formatStyle` hỗ trợ `custom` và nhãn khớp với `styleOptions`.

### Backend

Bổ sung vào `backend-node/src/constants/generationStylePresets.js` 7 mục khớp với frontend:

- `2d gufeng`
- `xianxia 3d`
- `gufeng 3d`
- `neo chinese guochao`
- `neo gufeng`
- `urban romance comic`
- `korean romance webtoon`

Sao chép nguyên văn `prompt` / `promptEn` tương ứng trong `styleOptions.js`.

## Luồng dữ liệu

```
Người dùng chọn «Tuỳ chỉnh» và nhập mô tả
  → style=custom, style_prompt_zh=en=mô tả
  → PUT outline / create drama metadata
  → Các lần tạo sau: mergeCfgStyleWithDrama đọc style_prompt_*
  → Prompt [PHONG CÁCH HÌNH ẢNH — ƯU TIÊN CAO NHẤT] chèn mô tả của người dùng
```

## Lỗi và trường hợp biên

- Chọn tuỳ chỉnh nhưng mô tả trống: khi xác nhận thì báo «Vui lòng nhập mô tả phong cách hình ảnh», không ghi.
- Đổi từ tuỳ chỉnh về cấu hình sẵn: ghi đè `style_prompt_*` theo cấu hình sẵn (đúng như hành vi saveOutline hiện tại).
- Dự án cũ: chỉ có văn bản dài ngoài cấu hình sẵn trong trường `style`, không có metadata thì backend vẫn coi giá trị cũ là cả đoạn văn bản như logic hiện tại; đợt này không ép chuyển sang `custom`.

## Kiểm thử

- Frontend: assert `stylePromptMetadataForSave` với preset / custom / rỗng / chuỗi lạ (bổ sung test case trong `frontweb/test/`).
- Backend: `resolveStylePreset` phủ 7 value mới; các case tuỳ chỉnh hiện có của `dramaStyleMerge` vẫn pass.
- Thủ công: chọn tuỳ chỉnh ở trang sáng tác → lưu rồi tải lại vẫn hiện «Tuỳ chỉnh» và còn mô tả → prompt tạo nhân vật/phân cảnh chứa mô tả đó; đổi phong cách ở trang chi tiết được đồng bộ.

## Tiêu chí nghiệm thu

- [ ] Trang sáng tác chọn được tuỳ chỉnh và lưu vào dự án hiện tại
- [ ] Tải lại vẫn là tuỳ chỉnh và sửa lại được mô tả
- [ ] Trang chi tiết và trang sáng tác có tuỳ chọn giống nhau và tuỳ chỉnh được
- [ ] Danh sách hiển thị «Tuỳ chỉnh» với `custom`
- [ ] Backend resolve được 7 cấu hình sẵn quốc mạn/ngôn tình hiện đại nói trên
- [ ] Chuỗi tạo nội dung dùng mô tả của người dùng thay vì chuỗi nguyên văn `custom`
