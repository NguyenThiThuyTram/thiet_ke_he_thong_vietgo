# VietGo — System Architecture & Carrier Integration Contract

**Trạng thái:** API Contract **v1.0.0**, áp dụng quyết định C01–C13 do nhóm trưởng chốt. [OpenAPI 3.0.3](./openapi.yaml) mô tả giao diện frontend–backend; tài liệu này mô tả kiến trúc và hợp đồng nội bộ GHN/GHTK. D01–D02 là chuẩn nghiệp vụ chính thức, D03/Prisma là nền tảng dữ liệu hiện tại. Khả năng thực tế của tài khoản carrier được ghi riêng là **CHƯA XÁC MINH**. Chưa triển khai API nghiệp vụ NestJS.

## 1. Nguồn và phạm vi

| Nguồn | Vai trò |
|---|---|
| [D01 requirements](../D01-requirements/requirements.md), [scope](../D01-requirements/scope.md) | Phạm vi P0/P1, NFR và acceptance criteria |
| [D02 use cases](../D02-use-cases/usecase-specifications.md) | UC-01 đến UC-06; các nhánh lỗi |
| [D03 DBML](../D03-data/schema.dbml), [data dictionary](../D03-data/VietGo_Data_Dictionary.md), [Prisma schema](../../backend/prisma/schema.prisma) | 18 bảng, cột, khóa và ràng buộc hiện có |
| [D04 domain rules](../D04-class-diagram/domain-rules.md), [D05 process](../D05-business-processes/process-spec%20.md), [D06 transitions](../D06-state-machine/transition-rules.md), [D06 mapping workbook](../D06-state-machine/API_Mapping_GHN_GHTK_VietGo_with_Status_Mapping.xlsx), [D07 sequences](../D07-sequence-diagrams/), [D08 architecture](./architecture-description.md) | Adapter, luồng, trạng thái và kiến trúc |
| [README](../../README.md), [TEAM_HANDOVER](../../TEAM_HANDOVER.md), [frontend](../../frontend/src/) | Nền tảng UI M01–M03 và quy ước tích hợp |

D03 hiện đã đồng bộ enum Complaint theo D02: `OPEN`, `IN_REVIEW`, `WAITING_CUSTOMER`, `WAITING_CARRIER`, `RESOLVED`, `REJECTED`, `CLOSED`; category là `DELAYED`, `LOST`, `DAMAGED`, `OTHER`. Ghi chú cũ trong `TEAM_HANDOVER.md` về bất đồng enum không còn phản ánh checkout hiện tại. Complaint là **P1**; COD là **P0**. Theo C10, chức năng USER chủ động yêu cầu hủy tạm hoãn trong demo; vẫn ghi `CANCELLED` sau xác nhận từ hãng. Theo C06, ưu tiên tracking chủ động qua API; webhook thật tạm hoãn tới khi xác minh nguồn và payload.

## 2. Sơ đồ kiến trúc tổng thể

```mermaid
flowchart LR
  U[USER / ADMIN] --> FE[React + TypeScript + Vite<br/>Tailwind / shadcn/ui / TanStack Query]
  FE -->|HTTPS REST /api/v1 + JWT| API[NestJS Modular Monolith<br/>Controllers + Guards + Filters]
  API --> APP[Application services<br/>Auth · Quote · Shipment · Tracking · COD<br/>RepeatBox · Complaint · Admin]
  APP --> DOM[Domain rules / DTO mapping]
  APP --> PRISMA[Prisma repositories]
  PRISMA --> DB[(PostgreSQL 18 bảng)]
  APP --> PORT[CarrierAdapter / CarrierSupportGateway]
  PORT --> GHN[GHN API]
  PORT --> GHTK[GHTK API]
  GHN -. webhook P1 tạm hoãn .-> API
  GHTK -. webhook P1 tạm hoãn .-> API
  APP --> SCHED[Scheduler nội bộ P1]
  SCHED -->|chỉ tạo draft| DB
```

Một backend NestJS chứa tất cả module; không tách microservice. `Presentation → Application → Domain → Infrastructure/Persistence`. Controllers xác thực, validate và chuyển DTO; service điều phối nghiệp vụ; domain giữ quy tắc; adapter che khác biệt API hãng; repository Prisma giao dịch với PostgreSQL. Carrier credentials chỉ có ở backend. Frontend không truy cập PostgreSQL hoặc carrier trực tiếp.

### 2.1. Frontend và hợp đồng API

Frontend hiện mặc định `VITE_API_MODE=mock`; `VITE_API_BASE_URL` mặc định `http://localhost:3000/api/v1`. Các route M01–M03 phần lớn là placeholder và không phải endpoint REST. Theo [handover](../../TEAM_HANDOVER.md), mỗi feature đặt UI, React Query hook và service cùng nhau; service dùng `apiClient.request<T>` và ánh xạ DTO OpenAPI sang props hiển thị. `apiClient` mặc định timeout 10 giây, không retry; token bearer được cung cấp qua token provider. Route guard/ẩn menu chỉ phục vụ UX; **backend phải kiểm tra JWT, role và quyền sở hữu trên từng request**. Các trường tiền `bigint` ở API là chuỗi số nguyên VND, ID là chuỗi; service frontend chỉ chuyển thành `number` nếu kiểm tra an toàn.

### 2.2. Module, phụ thuộc và bảng

| Module | Mức | Phụ thuộc nghiệp vụ | Bảng chính |
|---|---|---|---|
| Auth & User | P0 | Không có | `users` |
| Quote | P0 | CarrierAdapter | `rate_requests`, `parcels`, `parcel_items`, `carriers`, `carrier_services`, `quote_attempts`, `rates` |
| Shipment & Booking; ADMIN xác minh UNKNOWN | P0 | Quote, CarrierAdapter; tra cứu hoặc bằng chứng thủ công | `shipments`, `booking_attempts` |
| Tracking | P0 | Shipment, CarrierAdapter | `shipment_statuses`, `tracking_events`, `shipments` |
| COD | P0 | Shipment, Tracking/carrier data | trường COD trong `shipments` |
| RepeatBox + Scheduler | P1 | Quote, Shipment khi USER xác nhận | `shipment_templates`, `repeat_plans`, `repeat_occurrences` |
| Complaint / CSKH | P1 | Shipment ownership, CarrierSupportGateway | `complaint_tickets`, `complaint_evidence`, `complaint_history` |
| Admin / Dashboard | P1 | các module đọc dữ liệu | bảng hiện có; không có bảng dashboard riêng |
| Webhook Sync (tạm hoãn demo) | P1 | Tracking, Complaint | tracking/complaint và nhật ký lỗi phù hợp |

Module không đọc/ghi bảng module khác trực tiếp từ controller. Service gọi public application port hoặc repository chuyên trách để giữ quy tắc liên module. Scheduler chỉ tạo `repeat_occurrences` với unique `(repeat_plan_id, scheduled_for)`; không gọi `createBooking`.

### 2.3. Luồng chính

1. **UC-01 Quote:** USER phải đăng nhập (C13), gửi sender/receiver, một parcel, payer và COD. Quote tạo rate request/parcel/quote attempts, gọi GHN và GHTK độc lập, lưu từng kết quả. Một hãng lỗi vẫn trả hãng còn lại; hai hãng đều lỗi trả `503 CARRIERS_UNAVAILABLE`; cả hai phản hồi hợp lệ nhưng không có dịch vụ thì `rates: []`. Báo giá khả dụng hết hạn tối đa **15 phút từ `quotedAt`**, hoặc sớm hơn theo hãng; thiếu ETA vẫn có thể chọn nếu báo giá hợp lệ (C02).
2. **UC-02 Booking:** USER chọn rate còn hiệu lực và xác nhận bằng `bookingKey` **UUID** ổn định (C03). Backend khóa cùng key, kiểm tra owner/rate/carrier/hiệu lực, lưu row `shipments` nội bộ `PENDING` cùng attempt **trước** khi gọi carrier (C01). Chỉ `SUCCESS` có mã carrier hợp lệ mới là vận đơn carrier đã tạo. Nếu tiến trình bị gián đoạn khi còn `PENDING` và không xác định được kết quả hãng, chuyển `UNKNOWN` để ADMIN xác minh; không tự retry hoặc coi là `FAILED`. ADMIN dùng endpoint xác minh UNKNOWN, không gọi tạo vận đơn mới. Một rate chỉ gắn tối đa một shipment theo D03.
3. **UC-03 Tracking:** đọc trạng thái xác minh gần nhất; lịch sử chỉ tải khi USER mở. Làm mới từ carrier có thể thất bại mà không làm mất trạng thái cũ. Raw event luôn được lưu; mapping và transition được kiểm tra trước khi đổi `shipment_status`.
4. **UC-04 COD:** đọc `cod_amount`, `cod_data_status`, raw/normalized status và nguồn/thời điểm nếu có. `DELIVERED` không chứng minh COD đã thu/đối soát. VietGo không chuyển tiền hoặc đối soát.
5. **UC-05 RepeatBox:** lịch chạy theo `Asia/Ho_Chi_Minh`; tháng thiếu ngày 29–31 đã chọn thì dùng ngày cuối tháng. Scheduler tạo đúng một draft mỗi `(repeat_plan_id, scheduled_for)`; kỳ còn hiệu lực bị lỗi có thể xử lý lại **cùng kỳ**, không tạo draft thứ hai. USER sửa draft, lấy **báo giá mới** gắn `occurrenceId`, chọn dịch vụ và xác nhận qua UC-02. Khi quote, kiểm tra quyền sở hữu và snapshot bản nháp, rồi gắn `repeat_occurrences.rate_request_id`; khi booking, khóa row kỳ, kiểm tra lại quyền sở hữu, rate thuộc `rate_request_id` của kỳ và snapshot báo giá khớp bản nháp hiện tại. Truy theo `rate_request_id → quote_attempts → rates → shipments` và `shipment_id`: nếu kỳ đã có booking `PENDING`, `UNKNOWN` hoặc `SUCCESS`, trả tài nguyên hiện có cho cùng `bookingKey` hoặc từ chối booking mới; không thay `rate_request_id`/sửa draft khi booking còn chưa kết luận. Chỉ gắn `repeat_occurrences.shipment_id` sau `SUCCESS` như D03 (C08).
6. **UC-06 Complaint:** USER tạo ticket cho shipment của mình; ticket và history khởi tạo cùng transaction. Chứng từ tải qua API riêng: PDF/JPG/JPEG/PNG, tối đa **5 MB (5.000.000 byte) mỗi file và 5 file/ticket**, kiểm tra quyền ở cả upload/download; upload thất bại không xóa ticket đã tạo hợp lệ (C05). `forwardingMethod` là phương thức dự kiến; kênh chuyển tiếp thực tế ghi trong `complaint_history.event_metadata.actual_forwarding_channel`. ADMIN/CSKH tiếp nhận, yêu cầu bổ sung, chuyển GHN qua Ticket API nếu có quyền hoặc ghi nhận kênh thủ công; GHTK xử lý thủ công. Complaint, forwarding, shipment, booking và COD có trạng thái độc lập (C04/C07).

**Quyết định C01:** D03 đặt `booking_status`, `booking_key` trên `shipments` và `booking_attempts.shipment_id` NOT NULL, nên row `shipments` nội bộ được tạo ở `PENDING` trước khi gọi carrier. Câu “chỉ tạo shipment sau SUCCESS” trong D06 được hiểu là **chỉ công nhận vận đơn carrier thành công** sau xác nhận; `shipmentStatus` vẫn null ở PENDING/UNKNOWN. Không đổi ERD hoặc Prisma Schema.

## 3. Quy chuẩn REST, xác thực và lỗi

- Prefix `/api/v1`; JSON UTF-8; ngày giờ ISO 8601 có timezone, ngày RepeatBox `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`. ID PostgreSQL `bigint` và tiền VND là chuỗi thập phân; thiếu dữ liệu là `null`, không phải `0`. Danh sách có `page`, `pageSize`, `total`; mặc định trang 1, kích thước 20, tối đa 100 (C09).
- JWT bearer hiệu lực **1 giờ**, chưa có refresh token; đăng ký/đăng nhập không cần token. Chỉ hai role `USER` và `ADMIN`; CSKH thuộc `ADMIN`. `/users/me` và `/auth/logout` cho **cả hai role**. USER chỉ truy cập dữ liệu mình sở hữu; ADMIN truy cập `/admin/*` và tài nguyên phục vụ xử lý được cấp. `401` khi chưa xác thực, `403` khi thiếu quyền. CORS theo cấu hình môi trường, không gắn origin cố định (C09).
- Lỗi thống nhất `{ "error": { "code": "...", "message": "...", "details": [{"field":"...","reason":"..."}], "requestId":"..." } }`. Các mã chung: `VALIDATION_ERROR` (400), `UNAUTHENTICATED`/`INVALID_CREDENTIALS` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `BUSINESS_RULE_VIOLATION` (422), `CARRIER_ERROR` (502), `CARRIERS_UNAVAILABLE` (503), `CARRIER_TIMEOUT` (504). Mã cụ thể theo API được khai báo trong OpenAPI, gồm `BOOKING_KEY_CONFLICT`, `RATE_NOT_BOOKABLE`, `IDEMPOTENCY_KEY_CONFLICT`, `INVALID_PLAN_SCHEDULE`, `INVALID_PLAN_STATUS`, `INVALID_DRAFT_STATE`, `INVALID_COMPLAINT_TRANSITION`, `FORWARDING_ALREADY_IN_PROGRESS`, `FORWARDING_NOT_ALLOWED`. Không trả token, payload carrier chứa bí mật hoặc stack trace.
- `bookingKey` trong body tạo booking là UUID và `Idempotency-Key` trên header tạo complaint phải ổn định cho cùng yêu cầu, kể cả reload/network retry. Key cũ + cùng payload trả tài nguyên cũ; key cũ + payload khác trả `409`. Backend dùng unique index + transaction/khóa đồng thời, không dựa vào việc React Query tắt retry.
- `POST /auth/logout` yêu cầu frontend xóa access token; vì chưa có refresh token hoặc danh sách thu hồi, token đã cấp vẫn có thể được server chấp nhận cho tới khi hết hạn 1 giờ. Đây là giới hạn bảo mật đã xác định của contract demo, không diễn đạt logout như thu hồi JWT tức thì.

## 4. Carrier Adapter Contract (nội bộ Backend)

Các chữ ký dưới đây mô tả port ứng dụng; không phải URL/API public của hãng. `getRates`, `createBooking`, `findBooking`, `getTracking` theo D04. Kết quả bao gồm nguồn, raw status và bằng chứng để không suy diễn giá/ETA/trạng thái.

```ts
interface CarrierAdapter {
  readonly carrier: 'GHN' | 'GHTK';
  getRates(input: NormalizedRateRequest): Promise<CarrierRateResult>;
  createBooking(input: NormalizedBookingRequest): Promise<CarrierBookingResult>;
  findBooking(reference: string): Promise<CarrierBookingResult | null>;
  getTracking(carrierTrackingCode: string): Promise<CarrierTrackingResult>;
}
interface CarrierSupportGateway {
  submitGHNTicket(input: NormalizedComplaint): Promise<SupportResult>;
  getGHNTicketDetail(carrierTicketId: string): Promise<SupportResult | null>;
  recordManualForward(input: ManualForwardRecord): Promise<void>;
  syncSupportResult(input: VerifiedSupportEvent): Promise<void>;
}
```

`NormalizedRateRequest` chứa address codes, liên hệ, một parcel (gram/cm), declared value, payer và COD. `CarrierRateResult` chứa service identity, phí thành phần/total (VND hoặc null), ETA (hoặc null), availability, raw reference và nguồn. `NormalizedBookingRequest` chứa snapshot đã xác nhận, rate/service, `bookingKey` và mã tham chiếu carrier nếu hỗ trợ. `CarrierBookingResult` chứa `PENDING|SUCCESS|FAILED|UNKNOWN`, mã carrier chỉ khi xác minh, mã lỗi và raw reference. `CarrierTrackingResult` chứa raw status, event time nếu có, received time, nguồn và metadata tối thiểu. Adapter chịu trách nhiệm đổi đơn vị/field, kiểm tra phản hồi và che token; application service chịu trách nhiệm transaction, quyền và chuyển trạng thái.

### 4.1. Khả năng tích hợp

| Chức năng | GHN | GHTK | Quy tắc VietGo |
|---|---|---|---|
| Báo giá, tạo đơn | API hãng; cần token/shop và thông số phù hợp | API hãng; cần token/tài khoản | Chỉ dùng dữ liệu hợp lệ; không tự tính giá |
| Tra cứu tracking | API/webhook khi cấu hình | API/webhook khi cấu hình | Chỉ cập nhật trạng thái có mapping và transition hợp lệ |
| COD | Dữ liệu nếu hãng cung cấp | Dữ liệu nếu hãng cung cấp | Chỉ hiển thị thông tin; không đối soát/chuyển tiền |
| Hủy đơn P1 | Tạm hoãn chức năng USER yêu cầu hủy trong demo | Tạm hoãn chức năng USER yêu cầu hủy trong demo | Vẫn ghi `CANCELLED` khi carrier xác nhận qua tracking đáng tin |
| Khiếu nại P1 | Ticket API nếu có quyền; thiếu quyền xử lý qua hỗ trợ thủ công | Chỉ kênh hỗ trợ thủ công trong phạm vi đã xác minh | Không tạo API GHTK giả; không tự bồi thường |

Tài liệu public hiện có: [GHN Create Order](https://developer.ghn.vn/en/docs/order/create), [GHN Order Callback](https://developer.ghn.vn/en/docs/webhook/callback-order-status), [GHN Ticket](https://developer.ghn.vn/en/docs/ticket/create), [GHTK order API](https://api.ghtk.vn/en/docs/submit-order/submit-order-express/), [GHTK Webhook](https://api.ghtk.vn/en/docs/submit-order/webhook/). Quyền API, payload thực tế, sandbox và giới hạn của **tài khoản nhóm** phải được kiểm tra trước khi hiện thực adapter. Workbook D06 là mapping đề xuất, chưa phải bằng chứng API của tài khoản hiện tại.

### 4.2. Chuẩn hóa trạng thái vận đơn

| Carrier/raw từ workbook D06 | ShipmentStatus đề xuất | Điều kiện |
|---|---|---|
| GHN `ready_to_pick`, `picking`, `money_collect_picking` | `WAITING_PICKUP` | Chỉ sau booking SUCCESS |
| GHN `picked` | `PICKED_UP` | Hãng xác nhận lấy |
| GHN `storing`, `transporting`, `sorting` | `IN_TRANSIT` | Giữ raw code |
| GHN `delivering`, `money_collect_delivering` | `OUT_FOR_DELIVERY` | Không suy ra COD đã thu |
| GHN `delivered`, `delivery_fail` | `DELIVERED`, `DELIVERY_FAILED` | Trạng thái hãng có căn cứ |
| GHN `waiting_to_return`, `return`, `return_transporting`, `return_sorting`, `returning`, `return_fail`, `returned` | `RETURNING` cho các mã chưa hoàn tất; `RETURNED` chỉ `returned` | `return_fail` không là hoàn tất |
| GHN `cancel` | `CANCELLED` | Chỉ carrier xác nhận |
| GHN `exception`, `lost`, `damage` | `NEEDS_ATTENTION` | Chỉ cập nhật khi transition D06 hợp lệ; raw mapping cần kiểm tra trên account thật |
| GHTK `status_id` 1, 2, 8, 12 / 3 / 4 / 5 | `WAITING_PICKUP` / `PICKED_UP` / `OUT_FOR_DELIVERY` / `DELIVERED` | Giữ raw code và reason |
| GHTK `status_id` 9 / 10 / 20 / 21 / -1 | `DELIVERY_FAILED` / `IN_TRANSIT` / `RETURNING` / `RETURNED` / `CANCELLED` | Theo mã trạng thái đơn chính thức |
| GHTK `status_id` 7, 13 | `NEEDS_ATTENTION` | Chỉ cập nhật khi transition D06 hợp lệ; raw mapping cần kiểm tra trên account thật |
| GHTK `status_id` 6, 11 | **Không map** | Sự kiện tài chính/đối soát; không đổi shipmentStatus |
| GHTK `status_id` 123, 127, 128, 45, 49, 410 | **Không map** | Thông tin shipper; chưa phải trạng thái đơn chính thức |

`REDELIVERY` và `NEEDS_ATTENTION` được giữ trong danh mục trạng thái VietGo theo C11/D06; `REDELIVERY` chưa có raw carrier mặc định. GHN callback public dùng trường `Status` viết hoa; workbook D06 dùng tên logic `status`. Adapter phải kiểm tra payload thực, không phụ thuộc chữ hoa/thường đoán mò. Mã chưa nhận diện, sự kiện trễ, bước trung gian bị bỏ qua hoặc chuyển trạng thái không hợp lệ: giữ trạng thái xác minh cũ, lưu raw event/lỗi mapping và chuyển kiểm tra. `DELIVERED`, `RETURNED`, `CANCELLED` là terminal; không tự sửa terminal khi chưa xác minh. Ánh xạ raw cụ thể trong workbook vẫn cần thử trên account carrier thực.

### 4.3. Partial success, timeout và chống trùng

- **Quote:** USER đã đăng nhập gửi tới hai adapter độc lập, mỗi yêu cầu carrier tối đa 10 giây (D01 NFR-01). Lưu `quote_attempts` với trạng thái `PENDING/SUCCESS/NO_SERVICE/FAILED/TIMEOUT/INVALID_RESPONSE`. Một hãng lỗi không xóa rate hãng kia; `isMock` phải hiển thị nếu dùng dữ liệu thử. `feeDataStatus=PARTIAL` và trường tiền null giữ đúng nghĩa thiếu, không tự cộng thành total. Rate khả dụng hết hạn ở mốc sớm hơn giữa `quotedAt + 15 phút` và thời hạn carrier; nếu thiếu ETA vẫn được chọn khi các dữ liệu cần thiết khác hợp lệ. Hết hạn trả `QUOTE_EXPIRED` và bắt buộc báo giá lại.
- **Booking:** `bookingKey` là UUID UNIQUE, giữ attempt `PENDING/UNKNOWN`; không cho hai worker gửi cùng key đồng thời. Nếu carrier trả mã đơn hợp lệ, commit `SUCCESS`, mã carrier, snapshot và phí xác nhận. Carrier từ chối rõ thì `FAILED`. Timeout/đứt kết nối/phản hồi mơ hồ thành `UNKNOWN` và không báo thành công. Khi khôi phục một attempt `PENDING` bị gián đoạn mà không còn xử lý đang chạy hoặc phản hồi carrier đáng tin, không gửi lại lệnh tạo đơn: chuyển `UNKNOWN`, giữ key/attempt và đưa ADMIN xác minh. Admin API `POST /api/v1/admin/shipments/{shipmentId}/booking-verifications` chỉ tra cứu hoặc ghi bằng chứng từ hãng: xác nhận đã tạo → `SUCCESS` đúng một lần, xác nhận chưa tạo → `FAILED`, chưa đủ căn cứ → giữ `UNKNOWN`. Endpoint **không gọi createBooking** và không tạo shipment mới; mọi lần retry tạo đơn về sau phải theo UC-02 với cùng logical key và chứng minh an toàn.
- **Tracking:** demo ưu tiên tra cứu chủ động qua `getTracking`; lỗi giữ trạng thái xác minh gần nhất. Webhook P1 chỉ bật sau khi xác minh cơ chế xác thực và payload của account carrier. Khi được bật: map carrier reference với shipment, deduplicate bằng carrier event ID hoặc fingerprint, lưu raw event, kiểm tra thứ tự/transition trong transaction, ACK sự kiện trùng mà không cập nhật lần hai. Không công bố callback thật trong OpenAPI hiện tại.
- **COD:** cập nhật `cod_data_status`/`cod_status` chỉ từ nguồn đáng tin cậy; chưa xác định để null. `DELIVERED` không tự chứng minh đã thu COD. Mã đối soát tài chính GHTK không map sang shipment; không thêm payout.
- **Complaint:** tạo ticket với `Idempotency-Key`; chứng từ qua API riêng, tối đa 5 MB/file và 5 file/ticket; upload lỗi không rollback ticket đã commit. `forwarding_method` trên ticket là phương thức **dự kiến** (`GHN_API` hoặc `GHTK_MANUAL`), không phải bằng chứng đã chuyển qua kênh đó. Ghi kênh thực tế vào `complaint_history.event_metadata.actual_forwarding_channel`, cùng tham chiếu và thời điểm trong history khi chuyển tiếp. `forwarding_status=UNKNOWN` khi GHN timeout, giữ ticket VietGo và không gửi lại tự động. Chỉ `SENT` sau bằng chứng chuyển tiếp đáng tin; `WAITING_CARRIER` chỉ sau khi chuyển hợp lệ. GHTK và GHN thiếu quyền API dùng ADMIN ghi nhận kênh thủ công, giữ nguyên schema D03. Callback GHN lặp không thêm history; không sửa COD/shipment chỉ vì ticket giải quyết.

## 5. Quyết định C01–C13 đã chốt và năng lực carrier cần kiểm chứng

| ID | Quyết định chính thức | Áp dụng trong contract |
|---|---|---|
| C01 | Row shipment nội bộ PENDING trước carrier; chỉ công nhận thành công sau SUCCESS | Giữ D03 `shipments` + `booking_attempts`, tách bookingStatus/shipmentStatus. |
| C02 | Báo giá tối đa 15 phút hoặc ngắn hơn theo hãng; thiếu ETA vẫn chọn được nếu hợp lệ | `expiresAt` của rate khả dụng có hạn; hết hạn bắt buộc báo giá lại. |
| C03 | UUID `booking_key`; tái dùng cho cùng xác nhận; không retry UNKNOWN khi chưa xác minh | UUID ở API; unique và khóa đồng thời ở backend. |
| C04 | GHN Ticket API khi có quyền, nếu không thủ công; GHTK thủ công | Giữ schema D03; `forwardingMethod` là dự kiến, kênh thực tế ghi trong `complaint_history`. |
| C05 | PDF/JPG/JPEG/PNG; 5 MB/file; 5 file/ticket; hai API; phân quyền upload/download | Áp dụng validation ở backend, không mở storage URL công khai. |
| C06 | Ưu tiên tracking API; webhook thật tạm hoãn | Không công bố callback endpoint trong contract hiện tại. |
| C07 | COD chỉ từ nguồn hãng; không xác định để null | Không suy diễn từ `DELIVERED`, không đối soát. |
| C08 | `Asia/Ho_Chi_Minh`; tháng ngắn dùng ngày cuối; retry kỳ còn hiệu lực | Duy nhất một draft cho mỗi `(plan,date)`. |
| C09 | JWT 1 giờ, không refresh; pageSize 20/100; lỗi chung; CORS theo môi trường | `/users/me`, `/auth/logout` cho USER và ADMIN. |
| C10 | Tạm hoãn USER chủ động yêu cầu hủy trong demo | Vẫn ghi `CANCELLED` từ hãng xác nhận hợp lệ. |
| C11 | Theo D06, giữ `REDELIVERY`/`NEEDS_ATTENTION`; không bỏ qua bước hoặc sửa terminal mù | Raw event giữ để đối chiếu; transition phải hợp lệ. |
| C12 | Dashboard toàn thời gian từ bảng hiện có | Không thêm bảng thống kê. |
| C13 | Phải đăng nhập trước báo giá | JWT cho `/quotes`; phù hợp `rate_requests.user_id` NOT NULL. |

**CHƯA XÁC MINH trên tài khoản carrier thực:** quyền GHN Ticket API; khả năng tra cứu booking theo reference của GHN/GHTK; cơ chế idempotency phía carrier; trường/mã trạng thái, dữ liệu COD và khả năng tracking lookup; xác thực/payload callback. Các quyết định nội bộ C01–C13 vẫn có hiệu lực. Trước khi bật tích hợp thật, chủ tích hợp thử sandbox/account tương ứng và cập nhật adapter mapping; không tự coi tài liệu public hoặc workbook D06 là quyền được cấp.

**Giới hạn của Database Foundation hiện tại:** seed demo dùng ID âm, `booking_key` cố định không phải UUID và có rate `expires_at = null`. API v1 vẫn trả ID dưới dạng string; quy tắc UUID áp dụng cho booking mới. Với rate cũ thiếu `expires_at`, backend tính thời hạn tối đa từ `quoted_at` và không cho booking khi đã quá 15 phút; không coi `is_available = true` là bằng chứng còn hiệu lực. D03 không có bảng audit xác minh booking riêng; khi ADMIN xác minh UNKNOWN, backend phải giữ nguồn, tham chiếu và kết quả trong `booking_attempts` hiện có, tránh ghi đè bằng chứng raw ban đầu trong log vận hành. Nếu yêu cầu kiểm toán chi tiết hơn ở production, nhóm phải đặc tả riêng trước khi thay schema. Không có mâu thuẫn nghiệp vụ P0/P1 nghiêm trọng buộc thiết kế lại ERD/Prisma cho phạm vi demo.
