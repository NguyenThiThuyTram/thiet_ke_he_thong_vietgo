# Tracking UC-03

Mapping trạng thái theo `docs/D06-state-machine`. GHN dùng API chi tiết Sandbox. GHTK dùng API tra cứu trạng thái đơn và đối chiếu mã `label_id` trả về. Mã tài chính và thông báo riêng của shipper GHTK được lưu dưới dạng sự kiện, không chuyển trạng thái vận đơn.

## Đồng bộ

Gọi `POST /api/v1/shipments/:shipmentId/tracking/refresh` với tài khoản sở hữu vận đơn. Backend kiểm tra mã đơn, mapping, thứ tự và quy tắc chuyển trạng thái trước khi cập nhật. Trạng thái lạ, sự kiện cũ và chuyển trạng thái không hợp lệ được giữ trong lịch sử với lý do cần xác minh.

Để bật đồng bộ định kỳ trên một tiến trình backend, đặt `TRACKING_POLLING_ENABLED=true` và `TRACKING_POLLING_SECONDS=300` trong `backend/.env`. Mỗi lượt xử lý tối đa 20 đơn chưa kết thúc. Đơn mẫu và đơn cập nhật thủ công được bỏ qua. Cần cấu hình token và môi trường hãng tương ứng. Khi chạy nhiều tiến trình backend, cần bổ sung cơ chế khóa phân tán trước khi bật đồng bộ.

## Xác minh

Quản trị viên xem sự kiện chưa xác minh qua `GET /api/v1/admin/tracking/reviews`. Gọi `PATCH /api/v1/admin/tracking/reviews/:eventId` để đánh dấu đã xem. Thao tác này không thay đổi trạng thái vận đơn. Việc điều chỉnh trạng thái cần đối chiếu bằng chứng từ hãng.

API GHTK chỉ lấy trạng thái hiện tại qua polling, không cung cấp toàn bộ lịch sử từ một lần tra cứu. Kết nối thật cần được kiểm thử bằng tài khoản và vận đơn hợp lệ của hãng.
