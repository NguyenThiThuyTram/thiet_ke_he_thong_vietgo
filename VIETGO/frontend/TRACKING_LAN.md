# Mở công cụ Tracking trên mạng nội bộ

Máy chủ chạy backend và PostgreSQL như bình thường. Vite chuyển tiếp các yêu cầu `/api` đến backend ở `127.0.0.1:3000`.

Trong `frontend/.env.local`, đặt `VITE_USE_SAME_ORIGIN_API=true` rồi khởi động lại Vite:

```powershell
npm run dev -- --host 0.0.0.0
```

Trên máy chủ, dùng `ipconfig` để lấy IPv4 của Wi-Fi. Bạn cùng mạng mở `http://<IPv4-máy-chủ>:5173/tracking-control.html`. Nếu Windows Firewall hỏi, chỉ cho phép trên mạng riêng đáng tin cậy.

Mỗi người đăng nhập tài khoản VietGo của mình. Công cụ chỉ cập nhật đơn thuộc tài khoản đó. Backend cần chạy ở môi trường phát triển với `TRACKING_MANUAL_ENABLED=true`. Thay đổi thủ công có thể tác động đơn thật trong database VietGo, hãy dùng đơn mẫu khi demo.

Khi xong, dừng Vite đang mở mạng và xóa cấu hình LAN trong `.env.local` nếu muốn dùng lại API localhost. Không đưa máy chủ phát triển trực tiếp ra Internet. Với bạn ở ngoài mạng, dùng VPN riêng được cấp quyền hoặc triển khai môi trường demo có HTTPS và kiểm soát truy cập.
