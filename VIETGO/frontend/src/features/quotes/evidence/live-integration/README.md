# Bằng chứng branch quotes-live-integration — 12/12/2026

- `browser-results.json`:4 kiểm tra Chrome tại route chính, API mode, Backend thật trên localhost. POST không JWT trả401; không có request carrier hoặc báo giá live. Không mock network trong script này.
- `main-validation-desktop.png`: form validation không gửi HTTP khi thiếu dữ liệu.
- `main-api-auth-required.png`: nhập dữ liệu synthetic và nhận401 từ Backend thật; không hiện rate fallback.
- `main-mobile.png`: route chính390px, không tràn ngang sau khi responsive layout ổn định. Banner/footer prototype của layout foundation giữ nguyên; không coi đây là hệ thống tích hợp hoàn chỉnh.
- `mock-regression/`:16 browser scenario trên preview mock riêng (375/768/1440px, loading, partial, thiếu dữ liệu, hết hạn, chọn rate,503, whitespace và thông báo). Các giá/ảnh trong thư mục này là fixture, **không phải GHN/GHTK live**.

Node dùng24.24.0 portable. Không có ảnh giá hãng thật, DB nguồn hãng hoặc callback Booking sau báo giá live. Xem backend LIVE_SETUP.md và ACCEPTANCE.md để biết dependency còn mở.
