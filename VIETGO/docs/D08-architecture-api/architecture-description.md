# 4.1. Kiến trúc hệ thống VietGo (D08)

## 4.1.1. Mô hình kiến trúc và công nghệ
VietGo được thiết kế theo mô hình **Modular Monolith**, phân tầng theo **Layered Architecture** và tích hợp hãng vận chuyển theo **Carrier Adapter Pattern**. Toàn bộ module nghiệp vụ nằm trong một ứng dụng Backend duy nhất và được tách ranh giới theo chức năng.

| Thành phần | Công nghệ | Trách nhiệm |
|---|---|---|
| Frontend (Presentation) | React, TypeScript, Vite, Tailwind CSS, shadcn/ui, TanStack Query | Giao diện cho USER và ADMIN |
| API Layer | NestJS REST, tiền tố `/api/v1`, OpenAPI 3.x | Controllers, JWT Guard, RBAC, Exception Filter, Webhook Receiver |
| Application Layer | NestJS, TypeScript | Xử lý nghiệp vụ theo module |
| Carrier Integration Layer | `CarrierAdapter`, `GHNAdapter`, `GHTKAdapter`, `CarrierSupportGateway` | Chuẩn hóa giao tiếp với GHN, GHTK |
| Persistence Layer | Prisma ORM | Truy cập dữ liệu |
| Database | PostgreSQL | 18 bảng: 12 bảng P0, 3 bảng RepeatBox, 3 bảng Complaint |
| External Systems | GHN API, GHTK API | Báo giá, vận đơn, trạng thái; Ticket API của GHN |

MVP không tích hợp cổng thanh toán trực tuyến (SO-07) nên sơ đồ không có Payment Gateway.

## 4.1.2. Xác thực và phân quyền
Người dùng đăng nhập và gọi API bằng JWT; Backend kiểm tra vai trò (RBAC) và quyền sở hữu dữ liệu. Hệ thống chỉ có hai vai trò:

- **USER (chủ shop / người gửi):** đăng ký, đăng nhập; nhập địa chỉ gửi/nhận; so sánh báo giá; tạo và quản lý vận đơn của mình; yêu cầu hủy đơn; xem tracking và COD; quản lý RepeatBox; tạo khiếu nại, bổ sung chứng từ và theo dõi ticket.
- **ADMIN (quản trị viên kiêm CSKH):** giám sát vận đơn, trạng thái tích hợp và lỗi API; quản lý cấu hình hãng; xử lý hủy đơn; tiếp nhận, kiểm tra, chuyển tiếp khiếu nại và cập nhật kết quả.

Webhook Receiver không dùng JWT người dùng mà xác thực riêng yêu cầu từ hãng. Khóa API của hãng chỉ lưu ở Backend.

## 4.1.3. Phân chia module và quan hệ phụ thuộc

| Module | Mức | Trách nhiệm | Phụ thuộc |
|---|---|---|---|
| Auth & User | P0 | Đăng ký, đăng nhập, tài khoản, vai trò | Persistence |
| Quote | P0 | Lấy, chuẩn hóa, so sánh cước và ETA | CarrierAdapter, Persistence |
| Shipment & Booking | P0 | Xác nhận, tạo và quản lý vận đơn | CarrierAdapter, Persistence |
| Tracking | P0 | Trạng thái và lịch sử vận chuyển | CarrierAdapter, Persistence |
| COD | P0 | Hiển thị số tiền và trạng thái COD do hãng cung cấp | Persistence |
| Admin & Dashboard | P1 | Giám sát đơn, tích hợp, lỗi API, thống kê | Persistence |
| Cancellation | P1 | Yêu cầu hủy đơn theo điều kiện của hãng | CarrierAdapter, Persistence |
| Webhook Sync | P1 | Xử lý sự kiện từ hãng | Tracking, Complaint, Persistence |
| Complaint | P1 | Ticket, chứng từ, lịch sử xử lý | Shipment (kiểm tra quyền sở hữu), CarrierSupportGateway, Persistence |
| RepeatBox | P1 | Mẫu gửi hàng, kế hoạch tuần/tháng, bản nháp | Persistence |
| Scheduler | P1 | Kích hoạt tạo bản nháp khi đến kỳ | RepeatBox |

Để sơ đồ dễ đọc, phụ thuộc vào Persistence được vẽ bằng một mũi tên chung từ Application Layer, còn phụ thuộc Complaint → Shipment chỉ mô tả trong bảng này.

**RepeatBox chỉ tạo bản nháp, không tự đặt vận đơn.** Khi muốn gửi, USER lấy báo giá mới (UC-01), chọn dịch vụ và xác nhận tạo vận đơn (UC-02). Mỗi cặp (`repeat_plan_id`, `scheduled_for`) chỉ có một bản nháp.

## 4.1.4. Luồng giao tiếp
- **Yêu cầu người dùng:** Web App → REST Controllers → module nghiệp vụ → Prisma → PostgreSQL.
- **Outbound:** Quote, Shipment, Tracking, Cancellation → CarrierAdapter → GHNAdapter / GHTKAdapter → API hãng.
- **Inbound:** GHN/GHTK → `/api/v1/webhooks/:carrier` → Webhook Receiver → Webhook Sync → Tracking hoặc Complaint. Callback ticket chỉ áp dụng cho GHN.
- **Khiếu nại:** Complaint → CarrierSupportGateway. Với GHN, gọi Ticket API khi được cấp quyền. Với GHTK, hoặc GHN khi không có quyền API, ADMIN liên hệ kênh hỗ trợ chính thức rồi nhập kết quả vào VietGo. VietGo không tự tạo API khiếu nại cho GHTK.

## 4.1.5. Đồng bộ trạng thái và xử lý lỗi
- **Chống tạo trùng:** mỗi lần xác nhận tạo vận đơn có một `booking_key` duy nhất, được dùng lại khi bấm lặp hoặc retry.
- **Trạng thái booking:** `PENDING`, `SUCCESS`, `FAILED`, `UNKNOWN`, tách biệt với trạng thái vận chuyển.
- **Timeout:** tối đa 10 giây cho mỗi yêu cầu đến hãng. Khi tạo đơn bị timeout, ghi `UNKNOWN`, không tự retry; phải xác minh với hãng trước, chưa xác minh được thì chuyển xử lý thủ công.
- **Lỗi một hãng khi báo giá:** vẫn hiển thị kết quả của hãng còn lại.
- **Webhook trùng:** kiểm tra `event_fingerprint` = Hash(carrier + tracking_code + raw_status + timestamp); sự kiện đã có thì trả HTTP 200 và không xử lý lại. Phản hồi khiếu nại trùng cũng không được ghi lịch sử lần nữa.
- **Trạng thái chưa nhận diện:** giữ trạng thái đã xác minh gần nhất và ghi lỗi mapping.
- **Khiếu nại:** `OPEN`, `IN_REVIEW`, `WAITING_CUSTOMER`, `WAITING_CARRIER`, `RESOLVED`, `REJECTED`, `CLOSED`, độc lập với trạng thái vận đơn và COD. GHN timeout thì không tự gửi lại ticket.
