# Nhận credential riêng

GitHub metadata lúc bàn giao: repository `NguyenThiThuyTram/thiet_ke_he_thong_vietgo` **public**; tài khoản kết nối `push=true`, `admin=false`, `maintain=false`. Không tự thay visibility hoặc quyền repo. Chưa thiết lập GitHub Secrets vì không có quyền quản trị; không phát token qua issue/PR/comment/attachment/source.

Bộ cấu hình thật được chuẩn bị local ngoài Git, chỉ cho chủ phiên Windows đọc. Chỉ gồm token GHN Sandbox Shop246323 và GHTK Production cần cho UC-01, kèm mật khẩu DB mới cho máy người nhận; không phát GHN Production token, mật khẩu DB cũ hoặc JWT máy Nhi. Người dùng chuyển trực tiếp cho Trâm qua kênh riêng; chưa có xác nhận đã gửi/nhận nếu chưa chốt kênh.

Trâm đặt `.env` và `.env.sandbox.local` vào `VIETGO/backend/`, không upload chúng lên GitHub. `prepare` tạo `.env.quotes-hybrid.local` với JWT riêng/đường dẫn đúng máy, deadline9500ms. Nếu dùng database đã tồn tại, chỉnh password/URL theo database đó. Không copy `.env.quotes-hybrid.local` của máy cũ.

Nếu chủ repo muốn quản lý credential trong Actions, cấu hình tên riêng `GHN_SANDBOX_TOKEN`, `GHTK_PRODUCTION_TOKEN` trong Settings → Secrets and variables → Actions. Không tạo workflow carrier live hoặc tạo vận đơn trong lượt này. Secrets này không được gửi xuống máy Trâm khi git pull; chạy local vẫn cần hai file riêng hoặc secret manager do nhóm kiểm soát. Không dùng chung token Sandbox/Production, không xuất token ra log.
