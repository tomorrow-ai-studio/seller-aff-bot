# Thiết kế: Việt hoá toàn bộ LocalMiniDrama

## Mục đích
Người dùng tiếng Việt dùng và đọc được toàn bộ dự án: giao diện, thông báo, nội dung AI tạo ra, tài liệu, comment.
Khối lượng: khoảng 290 file, 144.000 chữ Hán (frontweb 33k, backend 65k, docs 27k, còn lại 19k).

## Cách tiếp cận
- **Thay thẳng (đã chọn):** sửa chữ Trung thành tiếng Việt tại chỗ. Nhanh, ít đổi cấu trúc; khó gộp cập nhật từ tác giả gốc.
- **vue-i18n:** chuyển đổi được Trung/Việt nhưng phải tái cấu trúc hơn 70 file.

## Phạm vi
1. Giao diện `frontweb/` (gồm locale Element Plus sang `vi`, `<html lang>`, định dạng ngày giờ).
2. Thông báo API, log, lỗi của backend.
3. Prompt gửi cho LLM văn bản: dịch nhánh `zh` sang tiếng Việt, yêu cầu trả lời bằng tiếng Việt.
4. README, docs, CHANGELOG, file cộng đồng, `.github`, `openclaw-skill`, `desktop/`, script `.bat`/`.ps1`, comment trong mã.

## Quy tắc (đề xuất của Claude)
- **Không đổi:** khoá JSON, giá trị lưu trong database, tên tham số API của nhà cung cấp, tên model, tên file và thư mục (kể cả tên tiếng Trung).
- **Mã đọc chữ Trung** (vd. nhận từ khoá phân cảnh, góc máy, tách chương): chỉ nhận tiếng Việt; dữ liệu cũ được chuyển đổi (cập nhật theo yêu cầu bỏ hoàn toàn tiếng Trung).
- **Mã so khớp nội dung thông báo lỗi** (vd. `message.includes('chưa cấu hình')`): đổi cả hai phía cùng lúc.
- **Prompt vẽ ảnh/video:** phần mô tả phong cách gửi cho model tạo ảnh/video dùng bản tiếng Anh (`promptEn`) có sẵn, vì nhiều model hiểu tiếng Việt kém. Tên phong cách trên giao diện là tiếng Việt.
- **Lời thoại và lời dẫn:** tiếng Việt. Giọng đọc (TTS) phụ thuộc nhà cung cấp; nhà cung cấp chỉ có giọng Trung thì giữ nguyên và ghi rõ.
- **Giữ nguyên:** tên thương hiệu, ảnh chụp màn hình, ảnh QR, dự án mẫu trong `example_drama/`, migration SQL đã chạy (chỉ dịch comment).

## Không làm
Không thêm chuyển đổi ngôn ngữ, không sửa lỗi hay nâng thư viện ngoài việc Việt hoá.

## An toàn và kiểm tra
- Thư mục chưa phải git repo: tạo `git init` và một commit gốc trước khi sửa, để xem diff và hoàn tác được.
- Mốc hiện tại: backend 205/205 test pass, frontend 32/32 pass. Sau khi sửa phải giữ nguyên.
- Quét lại chữ Hán còn sót; chỗ giữ lại phải thuộc quy tắc trên.
- `npm run build`, rồi mở từng màn hình để soát chữ tràn và lỗi console.
- Chưa có API key nên **không kiểm chứng được** chất lượng nội dung AI tạo ra.

## Thứ tự làm
Giao diện → backend (thông báo) → prompt và bộ đọc kết quả → tài liệu và comment.
