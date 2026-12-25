# Kế hoạch triển khai Seedance2 giá rẻ

Ngày: 2026-10-02  
Đặc tả: `docs/superpowers/specs/2026-10-02-cheap-seedance2-video-provider-design.md`

## Nhiệm vụ

1. **Cấu hình sẵn ở frontend** — `AIConfigContent.vue`: mục nhà cung cấp, giao thức, Base URL, khi chọn thì xoá endpoint (dùng mặc định của Sora)
2. **Endpoint mặc định ở backend** — `aiConfigService.js`: `cheap_seedance2` → `/v1/videos` + `/v1/videos/{taskId}`
3. **Ánh xạ thời lượng/độ phân giải** — `videoClient.js`: export hàm ánh xạ; `callSoraVideoApi` dùng khi provider là `cheap_seedance2`
4. **Ghép URL content khi hoàn tất mà không có URL** — polling Sora: khi `cheap_seedance2` ở trạng thái completed mà không có `video_url`, ghép `{base}/v1/videos/{id}/content`; `video_url` dạng đường dẫn tương đối thì ghép vào origin của Base
5. **Tải về có xác thực** — `videoService.js`: `downloadVideoToLocal` nhận Bearer tuỳ chọn; `finalizeSuccessfulVideo` yêu cầu tải về máy thành công với nhà cung cấp này, nếu không thì coi là thất bại
6. **Unit test** — `test/cheapSeedance2Video.test.js` cho phần ánh xạ và URL content

## Nghiệm thu

- Người dùng chỉ cần điền Key là gửi được tác vụ
- Thời lượng được quy về 5/10/15
- Video thành phẩm lưu được vào `/static` và phát được
