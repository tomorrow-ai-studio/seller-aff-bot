# Chính sách bảo mật / Security Policy

## Phiên bản được hỗ trợ / Supported Versions

Chúng tôi chỉ vá lỗi bảo mật cho phiên bản phát hành mới nhất.  
Security fixes are only provided for the latest release.

| Phiên bản / Version | Hỗ trợ / Support |
|---------------|-------------------|
| Mới nhất / Latest | ✅ Có / Supported |
| Cũ hơn / Older  | ❌ Không / Not supported |

## Báo cáo lỗ hổng / Reporting a Vulnerability

**Vui lòng không báo lỗ hổng bảo mật qua Issue công khai.**  
**Please do NOT report security vulnerabilities via public Issues.**

### Liên hệ / Contact

Nếu phát hiện lỗ hổng bảo mật, hãy liên hệ riêng với chúng tôi:  
If you discover a security vulnerability, please contact us privately:

- **GitHub Security Advisory**: mở thẻ [Security](../../security/advisories/new) trên trang kho → Report a vulnerability
- **GitHub**: https://github.com/mrbipss

### Quy trình phản hồi / Response Process

1. Sau khi nhận báo cáo, chúng tôi xác nhận trong vòng **3 ngày làm việc**
2. Đánh giá mức độ nghiêm trọng và lập kế hoạch vá
3. Vá xong sẽ phát hành phiên bản mới, ghi chú trong Changelog (không tiết lộ chi tiết)
4. Cảm ơn người báo cáo (nếu bạn đồng ý, sẽ được ghi nhận trong Changelog)

### Lưu ý / Notes

Đây là **ứng dụng desktop chạy cục bộ, ngoại tuyến**, không có truyền dữ liệu phía máy chủ. API Key AI và dữ liệu dự án của người dùng đều lưu tại máy, không đi qua máy chủ bên thứ ba nào. Rủi ro bảo mật chủ yếu nằm ở:

- Quyền đọc ghi tệp cục bộ
- Yêu cầu mạng khi gọi API AI của bên thứ ba
- Lỗ hổng đã biết trong các thư viện phụ thuộc

This is a **local desktop application**. No user data or API keys are transmitted through any third-party server. Security risks are mainly related to local file access, outbound AI API requests, and known dependency vulnerabilities.
