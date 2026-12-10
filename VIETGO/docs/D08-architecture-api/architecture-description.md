# 4.1. Kiến trúc hệ thống VietGo (D08)

**Phiên bản contract:** v1.0.0. D01/D02 là chuẩn nghiệp vụ; quyết định C01–C13 của nhóm trưởng được chốt trong [integration-contract.md](./integration-contract.md) và phản ánh ở [openapi.yaml](./openapi.yaml). Sơ đồ nguồn hiện hành: [architecture.puml](./architecture.puml) và [VietGo_architecture.drawio](./VietGo_architecture.drawio); ảnh PNG có thể xuất lại từ file `.drawio`. Năng lực thực tế của tài khoản GHN/GHTK vẫn cần kiểm chứng riêng.

## 4.1.1. Mô hình kiến trúc và công nghệ
VietGo được thiết kế theo mô hình **Modular Monolith**, phân tầng theo **Layered Architecture** và tích hợp hãng vận chuyển theo **Carrier Adapter Pattern**. Toàn bộ module nghiệp vụ nằm trong một ứng dụng Backend duy nhất và được tách ranh giới theo chức năng.

| Thành phần | Công nghệ | Trách nhiệm |
|---|---|---|
| Frontend (Presentation) | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query | Giao diện cho USER và ADMIN |
| API Layer | NestJS REST, tiền tố `/api/v1`, OpenAPI 3.0.3 | Controllers, JWT Guard, RBAC, Exception Filter; Webhook Receiver P1 tạm hoãn trong demo |
| Application Layer | NestJS, TypeScript | Xử lý nghiệp vụ theo module |
| Carrier Integration Layer | `CarrierAdapter`, `GHNAdapter`, `GHTKAdapter`, `CarrierSupportGateway` | Chuẩn hóa giao tiếp với GHN, GHTK |
| Persistence Layer | Prisma ORM | Truy cập dữ liệu |
| Database | PostgreSQL | 18 bảng: 12 bảng P0, 3 bảng RepeatBox, 3 bảng Complaint |
| External Systems | GHN API, GHTK API | Báo giá, vận đơn, trạng thái; Ticket API của GHN |

MVP không tích hợp cổng thanh toán trực tuyến (SO-07) nên sơ đồ không có Payment Gateway.

## 4.1.2. Xác thực và phân quyền
Người dùng đăng nhập và gọi API bằng JWT access token hiệu lực **1 giờ**, chưa có refresh token. Backend kiểm tra vai trò (RBAC) và quyền sở hữu dữ liệu. CORS theo cấu hình môi trường. Hệ thống chỉ có hai vai trò:

- **USER (chủ shop / người gửi):** đăng ký, đăng nhập trước khi báo giá; nhập địa chỉ gửi/nhận; so sánh báo giá; xác nhận tạo và quản lý vận đơn của mình; xem tracking và COD; quản lý RepeatBox; tạo khiếu nại, bổ sung chứng từ và theo dõi ticket. Chức năng chủ động yêu cầu hủy tạm hoãn trong demo.
- **ADMIN (quản trị viên kiêm CSKH):** giám sát vận đơn, trạng thái tích hợp và lỗi API; xác minh booking `UNKNOWN` bằng tra cứu hoặc bằng chứng carrier; tiếp nhận, kiểm tra, chuyển tiếp khiếu nại và cập nhật kết quả. `/users/me` và `/auth/logout` dùng được cho cả USER lẫn ADMIN.

Webhook Receiver chỉ kích hoạt sau khi xác minh cơ chế xác thực/payload của hãng; nó không dùng JWT người dùng. Trong demo ưu tiên tracking chủ động qua API. Khóa API hãng chỉ lưu ở Backend.

## 4.1.3. Phân chia module và quan hệ phụ thuộc

| Module | Mức | Trách nhiệm | Phụ thuộc |
|---|---|---|---|
| Auth & User | P0 | Đăng ký, đăng nhập, JWT 1 giờ, tài khoản, vai trò | Persistence |
| Quote | P0 | Lấy, chuẩn hóa, so sánh cước và ETA | CarrierAdapter, Persistence |
| Shipment & Booking | P0 | Row nội bộ PENDING, booking UUID, chi tiết vận đơn, ADMIN xác minh UNKNOWN | Quote, CarrierAdapter, Persistence |
| Tracking | P0 | Trạng thái và lịch sử vận chuyển | CarrierAdapter, Persistence |
| COD | P0 | Hiển thị số tiền và trạng thái COD do hãng cung cấp | Persistence |
| Admin & Dashboard | P1 | Giám sát đơn, tích hợp, lỗi API, thống kê toàn thời gian từ bảng hiện có | Persistence |
| Cancellation | P1 tạm hoãn demo | Không cung cấp API USER chủ động hủy; vẫn nhận `CANCELLED` do hãng xác nhận | Tracking, Persistence |
| Webhook Sync | P1 tạm hoãn demo | Chỉ bật sau khi xác minh nguồn, payload và quyền carrier | Tracking, Complaint, Persistence |
| Complaint | P1 | Ticket, chứng từ, lịch sử xử lý | Shipment (kiểm tra quyền sở hữu), CarrierSupportGateway, Persistence |
| RepeatBox | P1 | Mẫu gửi hàng, kế hoạch tuần/tháng, bản nháp | Persistence |
| Scheduler | P1 | Kích hoạt bản nháp theo `Asia/Ho_Chi_Minh`; tháng thiếu ngày 29–31 dùng ngày cuối | RepeatBox |

Để sơ đồ dễ đọc, phụ thuộc vào Persistence được vẽ bằng một mũi tên chung từ Application Layer, còn phụ thuộc Complaint → Shipment chỉ mô tả trong bảng này.

**RepeatBox chỉ tạo bản nháp, không tự đặt vận đơn.** Khi muốn gửi, USER lấy báo giá mới (UC-01) gắn `occurrenceId`, chọn dịch vụ và xác nhận tạo vận đơn (UC-02). Mỗi cặp (`repeat_plan_id`, `scheduled_for`) chỉ có một bản nháp; kỳ còn hiệu lực bị lỗi được xử lý lại trên cùng cặp khóa. Trước booking, khóa kỳ và kiểm tra quyền sở hữu, rate thuộc `rate_request_id` của kỳ, dữ liệu báo giá khớp bản nháp hiện tại; kỳ đã có booking `PENDING`, `UNKNOWN` hoặc `SUCCESS` không tạo booking khác. Liên kết `shipment_id` sau `SUCCESS` theo D03.

## 4.1.4. Luồng giao tiếp
- **Yêu cầu người dùng:** Web App → REST Controllers → module nghiệp vụ → Prisma → PostgreSQL.
- **Outbound demo:** Quote, Shipment, Tracking → CarrierAdapter → GHNAdapter / GHTKAdapter → API hãng. ADMIN xác minh booking UNKNOWN chỉ tra cứu hoặc ghi bằng chứng, không gọi tạo vận đơn mới.
- **Inbound P1 tạm hoãn:** GHN/GHTK → Webhook Receiver → Webhook Sync → Tracking hoặc Complaint; chưa công bố endpoint callback thật khi chưa xác minh cơ chế xác thực và payload. Khi carrier xác nhận trạng thái hủy qua nguồn tin cậy, cập nhật `CANCELLED` theo D06.
- **Khiếu nại:** Complaint → CarrierSupportGateway. Với GHN, gọi Ticket API khi được cấp quyền. Với GHTK, hoặc GHN khi không có quyền API, ADMIN liên hệ kênh hỗ trợ chính thức rồi nhập kết quả vào VietGo. VietGo không tự tạo API khiếu nại cho GHTK.

## 4.1.5. Đồng bộ trạng thái và xử lý lỗi
- **Hiệu lực báo giá:** rate khả dụng tối đa 15 phút từ `quoted_at`, hoặc ngắn hơn theo hãng; hết hạn phải báo giá lại. Thiếu ETA vẫn được chọn nếu dữ liệu cần thiết khác hợp lệ.
- **Chống tạo trùng:** mỗi lần xác nhận tạo vận đơn có một `booking_key` UUID duy nhất, dùng lại khi bấm lặp hoặc retry. Lưu row `shipments` nội bộ `PENDING` trước khi gọi carrier; chỉ công nhận vận đơn carrier khi `SUCCESS`.
- **Khôi phục PENDING bị gián đoạn:** nếu không còn xử lý đang chạy và không xác định được kết quả carrier, chuyển booking sang `UNKNOWN`, giữ nguyên key/attempt để ADMIN xác minh; không tự gửi lại hoặc suy thành `FAILED`.
- **Trạng thái booking:** `PENDING`, `SUCCESS`, `FAILED`, `UNKNOWN`, tách biệt với trạng thái vận chuyển.
- **Timeout:** tối đa 10 giây cho mỗi yêu cầu đến hãng. Khi tạo đơn bị timeout, ghi `UNKNOWN`, không tự retry. `POST /api/v1/admin/shipments/{shipmentId}/booking-verifications` cho ADMIN xác minh theo nguồn carrier; chưa đủ bằng chứng thì giữ UNKNOWN, không tạo đơn thứ hai.
- **Lỗi một hãng khi báo giá:** vẫn hiển thị kết quả của hãng còn lại.
- **Webhook khi được bật:** kiểm tra `event_fingerprint` = Hash(carrier + tracking_code + raw_status + timestamp); sự kiện đã có thì ACK và không xử lý lại. Trong demo ưu tiên tracking API chủ động.
- **Trạng thái chưa nhận diện:** giữ trạng thái đã xác minh gần nhất và ghi lỗi mapping.
- **COD:** chỉ hiển thị dữ liệu có căn cứ; chưa xác định để null. `DELIVERED` không tự đồng nghĩa đã thu COD.
- **RepeatBox:** `Asia/Ho_Chi_Minh`, tháng thiếu ngày đã chọn dùng ngày cuối tháng; một bản nháp mỗi kỳ.
- **Khiếu nại:** `OPEN`, `IN_REVIEW`, `WAITING_CUSTOMER`, `WAITING_CARRIER`, `RESOLVED`, `REJECTED`, `CLOSED`, độc lập với trạng thái vận đơn và COD. `forwardingMethod` là phương thức dự kiến; kênh thực tế ghi trong `complaint_history.event_metadata.actual_forwarding_channel`. GHN timeout thì không tự gửi lại ticket. PDF/JPG/JPEG/PNG tối đa 5 MB/file, 5 file/ticket; ticket và file qua hai API, đều kiểm tra quyền. Upload lỗi không xóa ticket đã tạo hợp lệ.
