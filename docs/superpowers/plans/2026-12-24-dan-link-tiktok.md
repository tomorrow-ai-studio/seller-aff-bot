# Dán link TikTok Shop và duyệt sản phẩm

**Mục tiêu:** dán nhiều link, nhận về sản phẩm có ảnh và thông tin, duyệt xong thành dự án để làm video.

**Thiết kế gốc:** `docs/2026-12-24-thiet-ke.md` mục 4.1, 4.2.

**Cách làm:** máy chủ giữ hàng chờ trong SQLite và gọi một tiến trình Electron nhỏ (`cua-so-tiktok/`) để mở trang thật. Tiến trình đó chỉ trả JSON của trang; mọi việc tách dữ liệu, tải ảnh, lưu trữ nằm ở máy chủ.

## Quy định chung
- Mỗi lúc một trang, nghỉ 5–10 giây giữa hai trang.
- Không tự giải xác minh, không giả làm trình duyệt khác. Gặp xác minh: hiện cửa sổ, dừng hàng chờ.
- AI chỉ chạy khi người dùng bấm. AI không gọi được thì vẫn duyệt tay được.
- Thông tin mâu thuẫn hoặc không tìm thấy câu gốc: mặc định không dùng.

## Các phần
| Phần | Tệp | Hàm chính |
|---|---|---|
| Đọc link, tách JSON | `backend-node/src/services/tiktokProduct.js` | `parseLinks(text)`, `productIdFromUrl(url)`, `parseProduct(raw)` |
| Cửa sổ TikTok | `cua-so-tiktok/main.js`, `backend-node/src/services/tiktokWindow.js` | `createTiktokWindow({ log, profileDir })` → `read(url, onVerify)`, `show()`, `close()` |
| Tải ảnh | `backend-node/src/services/productImages.js` | `downloadImages(images, dir)`, `saveUpload(buffer, dir)`, `contactSheets(files)` |
| AI xem ảnh, rút thông tin | `backend-node/src/services/productAnalysis.js` | `analyzeProduct({ ... })` |
| Hàng chờ, lưu, duyệt | `backend-node/src/services/productService.js`, `migrations/26_products.sql` | `add`, `list`, `get`, `update`, `retry`, `remove`, `analyze`, `approve`, `resume` |
| Đường API | `backend-node/src/routes/products.js` | `/products…` |
| Giao diện | `frontweb/src/components/ProductImport.vue`, `frontweb/src/views/ProductReview.vue` | |

Trạng thái: `queued → reading → (verify) → review → approved`, hoặc `error`. Hàng chờ đứng khi có sản phẩm ở `verify`.

## Trường hợp dễ hỏng, mỗi dòng có kiểm thử
1. Dán cả đoạn chữ chia sẻ có kèm link, link lặp, link rút gọn ra cùng một sản phẩm.
2. App đóng giữa chừng: mục đang đọc quay lại hàng chờ, không mất, không nhân đôi.
3. Một ảnh hoặc một sản phẩm lỗi: phần còn lại vẫn chạy.
4. Trang trả về sản phẩm khác với link đã dán: báo lỗi, không lưu nhầm.
5. AI bịa câu gốc hoặc hai số liệu trái nhau: không tự đánh dấu dùng.
