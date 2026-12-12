# G01 — Phân tích và kế hoạch triển khai Shipment & Booking

**VietGo · EC312 · Trà Giang · 11/12/2026**

**Nhánh** `feature/shipments-uc02` · **Baseline** `b665bc4` · **Mức ưu tiên** P0

**Cập nhật sau duyệt G01/G02.** Nhóm trưởng Thùy Trâm đã phê duyệt ba quyết định áp dụng trong G03 về lưu bằng chứng UNKNOWN, phục hồi PENDING và HTTP khi phát lại booking. Mục 5 và mục 9 ghi phương án đã duyệt. Kịch bản kiểm thử tương ứng, giới hạn một instance và hướng dẫn tích hợp nằm trong [HANDOVER Shipment](../../backend/src/modules/shipments/HANDOVER.md).

**Cập nhật G05.** Đã đối chiếu đủ năm API và 26 tình huống G03, chạy lại backend, frontend và 20 tình huống Full-stack QA sau hai chỉnh sửa luồng biên. Việc đăng ký module/router chung và xác minh năng lực GHN/GHTK là các bước còn lại của nhóm trưởng. [Báo cáo final review và bản nháp PR](./G05-Tra-Giang.md) · [Ma trận kiểm thử](../../backend/src/modules/shipments/qa/G04-COVERAGE.md)

## 1. Hiện trạng repository và môi trường

| Hạng mục | Kết quả đối chiếu |
| --- | --- |
| Git | Đúng nhánh `feature/shipments-uc02`, tại commit merge PR #3 bàn giao foundation (`b665bc4`). Working tree sạch trước khi viết báo cáo. Ref có sẵn của Hân là `origin/feature/complaints-admin` tại `4a8b281`. Đọc ref bằng Git ở chế độ chỉ đọc. |
| Runtime | `node --version` trả `v24.22.3`. Docker báo `vietgo-postgres` dùng `postgres:16-alpine`, trạng thái `healthy`, ánh xạ `127.0.0.1:5433 → 5432/tcp`. Migration, seed và smoke đã đạt theo thông tin thiết lập. G01 đọc nguồn các script và xác nhận kết nối bằng health check, chưa chạy lại script DB. |
| Backend | `GET /api/v1/health` trả `{"status":"ok","database":"up"}`. `/api-docs` trả HTTP 200 và phục vụ tài liệu OpenAPI tĩnh v1.0.0. `AppModule` đăng ký Config, Database, Auth Foundation, Carrier Integration và `HealthController`. Năm operation Shipment đã có trong contract, chưa có controller nghiệp vụ tại baseline. |
| Frontend | `/`, `/app`, `/design-system`, `/app/tao-van-don` và `/app/van-don` đều trả HTTP 200 từ Vite ở cổng 5173. Đây là kiểm tra phục vụ HTTP. Mã nguồn xác nhận router đang gắn placeholder cho tạo/quản lý vận đơn, và chưa có route chi tiết. |
| PR #4 | Đã đọc Draft PR #4 qua GitHub và HANDOVER từ ref của Hân. PR đang mở ở trạng thái draft, base `main`, head `4a8b281`. Hân báo cáo 12/14 API và 5 màn hình của mình. Kết quả test của PR là kết quả do Hân báo cáo. Hai API Admin chi tiết và xác minh vẫn chờ backend của Giang. |

### Backend Foundation

- Kiến trúc client–server, Modular Monolith theo lớp presentation → application → domain → infrastructure. NestJS 11 dùng `PrismaService` global và Prisma 7.10.1. Giữ transaction tại application/repository. Controller nhận DTO, principal và trả DTO D08. [Kiến trúc D08](../../docs/D08-architecture-api/architecture-description.md) · [AppModule](../../backend/src/app.module.ts) · [DatabaseModule](../../backend/src/database/database.module.ts)
- `JwtAuthGuard` xác minh bearer JWT theo issuer `vietgo`, audience `vietgo-api`, TTL tối đa một giờ và tra tài khoản/role trong DB. `RolesGuard` áp dụng `@Roles`, `@CurrentUser` lấy principal từ guard, `@Public` dành cho route công khai và `assertOwnedByUser` kiểm tra chủ sở hữu chính xác. Global `ValidationPipe` bật transform, whitelist và từ chối trường ngoài DTO. `ApiExceptionFilter` chuẩn hóa envelope và request ID. `BigIntSerializerInterceptor` tuần tự hóa BigInt thành chuỗi. [Guards](../../backend/src/common/guards) · [Decorators](../../backend/src/common/decorators) · [Khởi tạo Nest](../../backend/src/main.ts)
- Initial migration tạo khóa unique cho `shipments.booking_key`, `rate_id`, mã VietGo và `(carrier_id, carrier_tracking_code)`. FK ghép ép Shipment → Rate → QuoteAttempt/CarrierService nhất quán về hãng. `booking_attempts` unique `(shipment_id, attempt_no)` và có partial unique index cho `PENDING`/`UNKNOWN` trên mỗi shipment, thể hiện trực tiếp trong SQL. Seed có ID âm, khóa booking cũ dạng chuỗi, Rate mock với dịch vụ demo và snapshot kiện dạng snake_case. Cần giữ khả năng đọc dữ liệu cũ, đồng thời dùng fixture mới cho luồng tạo trong test cô lập. [Prisma Schema](../../backend/prisma/schema.prisma) · [Initial migration](../../backend/prisma/migrations/20261208000000_initial/migration.sql) · [Seed](../../backend/prisma/seed.ts) · [Smoke](../../backend/prisma/smoke.ts)
- `CarrierIntegrationModule` xuất `GhnAdapter`, `GhtkAdapter` và `CarrierHttpClient`. Port có `createBooking` và `findBooking`. Adapter hiện báo `CarrierOperationUnavailableError` với `requestSent = false`. HTTP client có giới hạn thời gian phía carrier và thực hiện một lần gọi. Khả năng lookup và idempotency đối với tài khoản GHN/GHTK của nhóm còn chờ kiểm chứng. [Carrier port](../../backend/src/integrations/carriers/interfaces/carrier-adapter.ts) · [Carrier stub](../../backend/src/integrations/carriers/unavailable-carrier.adapter.ts) · [Hợp đồng tích hợp](../../docs/D08-architecture-api/integration-contract.md)

### Frontend Foundation

- React 19, Vite 8, Tailwind 4, React Router và TanStack Query đã có. `App` tắt retry mặc định cho query/mutation. `app/access.ts` hiện là metadata portal, nên quyền API phải kiểm tra bằng backend. Preview sẽ dùng `PortalLayout` của Shop, `PageHeader` và CSS tokens chung. [Router](../../frontend/src/routes/router.tsx) · [App](../../frontend/src/app/App.tsx) · [Access metadata](../../frontend/src/app/access.ts) · [Design System](../../frontend/src/features/showcase/DesignSystemPage.tsx)
- `apiClient.request<T>` hỗ trợ bearer qua `setAuthTokenProvider`, `AbortSignal`, timeout mặc định 10 giây và `ApiError` với status/details khi HTTP lỗi. Kết quả 2xx trả body đã parse, nên trang kết quả đọc `bookingStatus`. Service trong feature sẽ chọn mock hoặc API theo `env.apiMode`. Chế độ `api` hiển thị lỗi thực. Ví dụ M03 cho thấy cách nối Query → service → fixture. [API client](../../frontend/src/services/api-client.ts) · [Cấu hình mode](../../frontend/src/config/env.ts) · [Ví dụ M03](../../frontend/src/features/integration-demo/service.ts)

### Nguồn và cách đối chiếu

| Nguồn | Phần dùng trong G01 |
| --- | --- |
| [README](../../README.md) và [TEAM_HANDOVER](../../TEAM_HANDOVER.md) | Kiến trúc hiện có, quyền sở hữu API, route, kiểm thử, file dùng chung và quy trình tích hợp. |
| D01 · [Requirements](../../docs/D01-requirements/requirements.md) · [Scope và AC](../../docs/D01-requirements/scope.md) · [Traceability Matrix](../../docs/D01-requirements/traceability.xlsx) | FR-04/05 là trọng tâm. Đối chiếu cả sheet mapping và ghi chú để giữ đúng hệ mã và khoảng trống nghiệm thu. |
| D02 · [Use Case Specifications](../../docs/D02-use-cases/usecase-specifications.md) | UC-02 và UC-03 chính. UC-01, UC-04 và UC-05 cho các biên dữ liệu Quote, COD, RepeatBox. UC-06 cho giao điểm với Hân. |
| D03 · [ERD](../../docs/D03-data/VietGo_ERD.drawio) · [Data Dictionary](../../docs/D03-data/VietGo_Data_Dictionary.md) · [DBML](../../docs/D03-data/schema.dbml) | Quan hệ Rate–Shipment 1:0..1, booking attempts, snapshot, khóa và đường liên kết RepeatBox. Đối chiếu Prisma và SQL đang triển khai. |
| D04 · [Class Diagram](../../docs/D04-class-diagram/domain-class.puml) · [Domain Rules](../../docs/D04-class-diagram/domain-rules.md) | DR-06–12 cho chọn Rate, đặt đơn và quyền đọc. DR-13–18 cho trạng thái, raw data, COD. DR-23–25 cho booking từ kỳ gửi. |
| D05 · [WF-02 BPMN](../../docs/D05-business-processes/WF02-create-shipment.bpmn) · [Process Description](../../docs/D05-business-processes/process-spec%20.md) | Chọn Rate, xác nhận, PENDING, phát lại, từ chối, xác minh và nhánh retry an toàn có điều kiện. |
| D06 · [State Machine](../../docs/D06-state-machine/vietgo-state-machine.puml) · [Transition Rules](../../docs/D06-state-machine/transition-rules.md) · [Status Mapping](../../docs/D06-state-machine/API_Mapping_GHN_GHTK_VietGo_with_Status_Mapping.xlsx) | TR-01 khởi tạo `WAITING_PICKUP` sau SUCCESS. Tracking của Nghi chịu trách nhiệm các chuyển trạng thái tiếp theo. Workbook là căn cứ mapping thiết kế. |
| D07 · [SEQ-02](../../docs/D07-sequence-diagrams/SEQ02-booking.puml) | Hai transaction ngắn và một lời gọi carrier giữa chúng, đọc lại khi commit cuối chưa rõ. |
| D08 · [Architecture Description](../../docs/D08-architecture-api/architecture-description.md) · [OpenAPI v1.0.0](../../docs/D08-architecture-api/openapi.yaml) · [Integration Contract](../../docs/D08-architecture-api/integration-contract.md) | C01–C03, C07–C09, C11, C13 cùng năm operation, DTO, quyền, trạng thái HTTP, lỗi và hợp đồng nội bộ carrier. |
| [HANDOVER của Hân](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/blob/4a8b281afbb06cf713e4edc9313bd5d7da343abf/VIETGO/backend/src/modules/complaints/HANDOVER.md) · [Draft PR #4](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/4) | Điểm nối Admin, danh sách USER cho luồng khiếu nại và điều kiện Auth/route/module. |
| [Template EC312](https://github.com/trinhtin/ec312/blob/main/project-template.md) | Báo cáo nối yêu cầu, đặc tả UC, BPMN, class, sequence, state, kiến trúc và dữ liệu. Sai khác về số thành viên được ghi ở mục 9. |

## 2. Phạm vi của Giang

- **Backend** thực hiện đúng năm operation trong mục 3. Chịu trách nhiệm ghi `shipments`, `booking_attempts` và hoàn tất liên kết kỳ gửi sau SUCCESS theo giao điểm đã chốt với Tường. Phần UC-03 của Giang là danh sách và chi tiết, gồm dữ liệu tracking/COD đã lưu để hiển thị.
- **Frontend Shop** nhận dữ liệu Quote của Nhi tại `/app/tao-van-don`, phụ trách chọn dịch vụ, xác nhận, kết quả booking và quản lý vận đơn tại `/app/van-don`. Chi tiết vận đơn có route đề xuất trong mục 7. Hân sở hữu màn hình Admin giám sát và xác minh UNKNOWN cùng các API Admin list, integration issues, dashboard. Nghi sở hữu tracking, lịch sử, refresh và COD. Khải sở hữu Auth/User. Tường sở hữu scheduler, plan và draft RepeatBox. Nhóm trưởng sở hữu Carrier Adapter, router, `AppModule` và các thành phần dùng chung.
- Hai operation Admin của Giang có `x-priority: P0` ở D08 để hỗ trợ UC-02. Admin monitoring tổng thể ở D01 `SI-10` và RepeatBox `SI-13` là P1. Việc xử lý `occurrenceId` trong booking vẫn nằm trong operation P0 đã đặc tả.

## 3. Ma trận năm API

Đường dẫn đầy đủ lấy prefix `/api/v1`. Cột HTTP và mã lỗi ghi theo D08 v1.0.0. Bảng chi tiết status khi phát lại đã được Thùy Trâm phê duyệt tại mục 5.2. Các khác biệt còn lại giữa hành vi foundation và danh sách response được ghi ở mục 9. Lỗi dùng `ApiError` với `error.code`, `message`, `details`, `requestId`. Tất cả operation dùng bearer JWT. [OpenAPI](../../docs/D08-architecture-api/openapi.yaml)

| API · Operation ID | Requirement · UC · Role | Request DTO | Response DTO · HTTP | HTTP · Error code | Quy tắc chính | Bảng DB | Module phụ thuộc |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `POST /api/v1/shipments/bookings` · `createBooking` | `FR-04`, `FR-08`, `NFR-01–05` · UC-02 P0 · `FR-10` giao điểm UC-05 · `USER` | `BookingInput` JSON, bắt buộc `rateId: DbId`, `bookingKey: UUID` (tối đa 100 ký tự theo schema). Tùy chọn `occurrenceId: DbId` | `ShipmentDetail` · `200` từ chối rõ hoặc phát lại cùng key · `201` carrier xác nhận thành công · `202` đang xử lý hoặc chưa xác định | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 BOOKING_KEY_CONFLICT` hoặc `CONFLICT` khi kỳ đã có booking, `422 RATE_NOT_BOOKABLE` hoặc `QUOTE_EXPIRED` | Kiểm tra owner, Rate khả dụng, đúng hãng và còn hạn. Giữ UUID ổn định. Tiến trình commit PENDING được quyền gọi hãng. Giữ UNKNOWN để xác minh. Khóa kỳ nếu có. | Ghi `shipments`, `booking_attempts`. Đọc `rate_requests`, `quote_attempts`, `rates`, `carriers`, `carrier_services`, `parcels`, `parcel_items`, `users`, `shipment_statuses`. Đọc `repeat_plans`, đọc/ghi `repeat_occurrences` theo nhánh RepeatBox. | Auth, Quote, Carrier Adapter, Prisma và RepeatBox theo input. Dùng quy ước khởi tạo Tracking/COD. |
| `GET /api/v1/shipments` · `listShipments` | `FR-05`, `NFR-01/02` · UC-03 P0 · `USER` | Query `page` mặc định 1, tối thiểu 1. `pageSize` mặc định 20, trong 1–100. Tùy chọn `carrier: CarrierCode`, `shipmentStatus: ShipmentStatus` | `200 PageShipments` gồm `items: Shipment[]`, `page`, `pageSize`, `total` | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED` | Lọc theo owner, hãng và trạng thái vận chuyển đã lưu. `items` và `total` cùng scope/filter. | Đọc `shipments`, `rates`/`carriers` để lấy mã hãng, `users` qua guard. | Auth, Prisma, dữ liệu Shipment. |
| `GET /api/v1/shipments/{shipmentId}` · `getShipment` | `FR-05`, `FR-04`, `NFR-02/04` · UC-02 và UC-03 P0. Hiển thị dữ liệu `FR-06/07` · `USER` | Path `shipmentId: DbId`, bắt buộc | `200 ShipmentDetail` | `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND` | Kiểm tra owner. Trả bản chụp lúc đặt, booking attempts và summary đã lưu. Trạng thái vận chuyển có thể null. | Đọc `shipments`, `rates`, `quote_attempts`, `rate_requests`, `carriers`, `carrier_services`, `booking_attempts`. Lấy parcel từ `parcel_snapshot` và tra `users` qua guard. | Auth, Prisma, dữ liệu Quote và summary Tracking/COD. |
| `GET /api/v1/admin/shipments/{shipmentId}` · `adminGetShipment` | `SI-10`, `UR-10`, `FR-08`, `NFR-02` · UC-02 và UC-03 P0 theo D08 · `ADMIN` | Path `shipmentId: DbId`, bắt buộc | `200 ShipmentDetail` | `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND` | ADMIN đọc để giám sát/xác minh, gồm UNKNOWN. Cùng DTO chi tiết và cùng quy tắc lọc trường nhạy cảm. | Cùng nhóm bảng chi tiết USER. `users` qua guard ADMIN. | Auth/RBAC, Prisma, mapper Shipment và giao diện Admin của Hân. |
| `POST /api/v1/admin/shipments/{shipmentId}/booking-verifications` · `verifyUnknownBooking` | `SI-10`, `FR-04`, `FR-08`, `NFR-02/03/04` · UC-02 P0 · `ADMIN` | Path `shipmentId: DbId`, body `BookingVerificationInput` với `method` bắt buộc. `MANUAL_EVIDENCE` yêu cầu `confirmedOutcome: SUCCESS/FAILED` và `evidenceNote`. `SUCCESS` cần `carrierTrackingCode` hợp lệ. `carrierReference` tùy chọn. Hai trường mã tối đa 100 ký tự. | `200 BookingVerificationResult` khi `CONFIRMED_CREATED` hoặc `CONFIRMED_NOT_CREATED`. `202` cùng DTO khi `UNRESOLVED`. | `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 BOOKING_VERIFICATION_NOT_ALLOWED`, `422 BOOKING_EVIDENCE_REQUIRED` | Chỉ xác minh UNKNOWN. Tra cứu `findBooking` theo capability hoặc ghi căn cứ hãng. Chốt đúng một lần trên shipment/attempt hiện hữu và giữ UNKNOWN nếu chưa đủ căn cứ. | Ghi `shipments`, `booking_attempts`. Chốt `repeat_occurrences` nếu booking thành công thuộc kỳ. Đọc nhóm bảng chi tiết, `shipment_statuses`, `users` và dữ liệu kỳ liên quan. | Auth/RBAC, Prisma, Carrier Adapter lookup, RepeatBox khi có kỳ, giao diện Admin của Hân. |

**Hình dạng dữ liệu chính**

- `Shipment` gồm `id`, mã VietGo, mã carrier có thể null, `carrier`, `rateId`, `bookingKey`, hai trạng thái, hai phí đã xác nhận, `codAmount`, `statusUpdatedAt`, `createdAt`. `ShipmentDetail` thêm `ownerUserId`, `quoteRequestId`, `sender`, `receiver`, `parcel`, `payer`, `selectedRate`, `cod`, `tracking`, `bookingAttempts`, `updatedAt`. `BookingAttemptSummary` chỉ gồm `id`, `attemptNo`, `status`, `carrierReference`, `errorCode`, `attemptedAt`, `completedAt`.
- `BookingVerificationResult` gồm `verificationStatus`, `method`, `shipment: ShipmentDetail`, `verifiedAt`, `evidenceReference` có thể null và `message`. Với `CARRIER_LOOKUP`, backend tự kết luận từ phản hồi của hãng. Các field bằng chứng có điều kiện thực hiện theo mô tả schema và mã `422`.
- `DbId` là chuỗi số thập phân theo `^-?[0-9]+$` và phải nằm trong miền PostgreSQL `bigint` trước khi query. Tiền VND là chuỗi số nguyên không âm, ngày giờ ISO 8601 có timezone. Các trường tùy chọn chưa có căn cứ giữ `null` theo schema. Key UUID là định dạng ghi mới. Response đọc giữ nguyên key đã lưu, kể cả seed cũ.

## 4. Ma trận truy vết Requirement – Use Case – API – Database – UI

Các dòng Tracking/COD và RepeatBox chỉ truy vết giao điểm dữ liệu với Shipment. Dùng mã tổng hợp của D01. `AC-09` xác nhận phân quyền cho danh sách/chi tiết. Workbook ghi thiếu AC bao phủ đầy đủ thao tác lọc của FR-05 và thiếu AC riêng cho Admin. Các case bổ sung ở mục 8 là đề xuất kiểm thử của nhóm. [D01 Traceability](../../docs/D01-requirements/traceability.xlsx) · [D02](../../docs/D02-use-cases/usecase-specifications.md)

| Requirement và AC | Use Case / thiết kế | Operation ID | Database | UI kiểm chứng |
| --- | --- | --- | --- | --- |
| `BR-03`, `SI-06`, `UR-02/05`, `FR-01/04`, `NFR-01–04`, `AC-01/05/09` | UC-02 bước 1–8, WF-02, SEQ-02, DR-06–11, D08 C01–C03 | `createBooking` | `rate_requests` → `quote_attempts` → `rates` · `parcels`, `parcel_items` · `shipments`, `booking_attempts` | Chọn Rate, kiểm tra bản tóm tắt, gửi và xem kết quả. |
| `BR-06`, `UR-09`, `FR-08`, `NFR-03/05`, `AC-05` cho kết quả booking. `AC-08` ở D01 gắn partial success của Quote. | UC-02 A4, E1–E3 · WF-02 · D08 §4.3 | `createBooking`, `getShipment`, `verifyUnknownBooking` | `shipments.booking_status`, `booking_attempts` | Phân biệt đang xử lý, từ chối, đang xác minh. Admin ghi kết quả qua màn hình Hân. |
| `BR-01/04`, `SI-07/09`, `UR-06`, `FR-05`, `NFR-01/02`, `AC-09` | UC-03 bước 1–4, E1–E2, DR-12 | `listShipments`, `getShipment` | `shipments.user_id`, `carrier_id`, `shipment_status`, `rates`, `carriers`, `booking_attempts` | Vận đơn của tôi, lọc theo hãng/trạng thái, phân trang, chi tiết thuộc tài khoản. |
| `BR-04/05`, `SI-07/08`, `UR-07/08`, `FR-06/07`, `NFR-04`, `AC-06/07` | UC-03 bước 4–6, A1–A4, UC-04, D06 TR-01 và D08 C07 | `getShipment`, `adminGetShipment` cung cấp summary. Các operation tracking/COD do Nghi phụ trách | `shipments` và `shipment_statuses`. `tracking_events` thuộc Nghi | Trạng thái gần nhất, COD có căn cứ. Lịch sử tải theo thao tác người dùng. |
| `BR-07`, `SI-10`, `UR-10`, `FR-08`, `NFR-02/05` | D08 gắn UC-02/03 cho chi tiết và UC-02 cho xác minh. D02 chưa có UC Admin riêng | `adminGetShipment`, `verifyUnknownBooking` | `users.role`, `shipments`, `booking_attempts` | Giám sát và xác minh tại `/admin/van-don` của Hân. |
| `BR-08`, `SI-13`, `UR-14`, `FR-10/04`, `NFR-02–04`, `AC-14/16` | UC-05 bước 7–8 → UC-02, DR-23–25, D08 C08 | `createBooking`, `verifyUnknownBooking` khi xác minh thành công của kỳ | `repeat_plans`, `repeat_occurrences`, `rate_requests`, `quote_attempts`, `rates`, `shipments`, `booking_attempts` | Từ draft lấy báo giá mới, xác nhận ở luồng Shop, về kỳ đã liên kết sau SUCCESS. |

## 5. Quy tắc nghiệp vụ và phương án triển khai

### 5.1. Rate và idempotency

1. Xác thực `USER`, validate `BookingInput`, đối chiếu chủ sở hữu qua `Rate → QuoteAttempt → RateRequest.user_id`. `rateId` là đầu vào chọn dịch vụ. Backend lấy carrier, service, thông tin người gửi/nhận, kiện, payer, COD từ dữ liệu Quote rồi kiểm tra Rate khả dụng, nhất quán carrier và đủ dữ liệu cần thiết theo DR-06. Dùng phí/ETA được xác nhận. Thiếu ETA vẫn chọn được khi Rate đủ điều kiện.
2. Với booking mới, hiệu lực tới mốc sớm hơn giữa `quotedAt + 15 phút` và `expiresAt` của hãng. Row cũ có `expires_at = null` dùng trần `quotedAt + 15 phút` theo schema `Rate`. Rate hết hạn trả `422 QUOTE_EXPIRED`. Rate không đáp ứng điều kiện trả `422 RATE_NOT_BOOKABLE`. Cách ánh xạ va chạm với một Rate đã dùng được đưa ra ở mục 9.
3. Giữ một UUID cho mỗi lần xác nhận có chủ đích, tái dùng nguyên bộ `rateId`, `occurrenceId` nếu có và `bookingKey` khi bấm lặp, reload hoặc mất phản hồi. Sau xác thực và kiểm tra owner, nhận diện booking đã lưu trước cổng hết hạn của **yêu cầu mới** để phát lại được kết quả cũ. Cùng key và payload trả row hiện hữu. Cùng key khác payload trả `409 BOOKING_KEY_CONFLICT` trong phạm vi được phép. Việc so `occurrenceId` khi chưa có liên kết trực tiếp cần quyết định ở mục 9. Key toàn cục không cấp quyền đọc tài nguyên của chủ khác.
4. Transaction đầu kiểm tra lại điều kiện ngay trước ghi, khóa kỳ nếu có và chèn `Shipment(PENDING)` + `BookingAttempt #1(PENDING)` cùng lúc. Chỉ tiến trình commit thành công giành quyền gửi một lần sang adapter tương ứng. Có thể khóa các row nghiệp vụ cần thiết bằng SQL tham số hóa trong repository. Với race lúc key chưa tồn tại, unique index là hàng rào ở DB. Sau lỗi unique, rollback rồi đọc lại trong transaction mới để phân biệt phát lại cùng yêu cầu, xung đột key, Rate đã dùng và xung đột kỳ. Không map mọi lỗi unique thành `BOOKING_KEY_CONFLICT`.
5. Gọi carrier sau commit, ngoài transaction, tối đa 10 giây theo NFR-01 và chuyển reference ổn định nếu hãng hỗ trợ. Transaction thứ hai khóa lại hoặc cập nhật có điều kiện theo shipment/attempt còn tương ứng, chốt cả hai cùng lúc. Nếu commit đầu chưa rõ, đọc lại để xác định trạng thái. Chỉ gửi khi có căn cứ xác định quyền gửi duy nhất. Nếu commit sau chưa rõ, đọc lại trước khi phản hồi và đưa vào phục hồi khi cần. Chỉ công bố SUCCESS khi xác nhận được commit.

Nguồn nghiệp vụ cho các bước này là UC-02 A2/A4/E1–E3, WF-02, D04-DR-06–11, D08 C01–C03 và trình tự ghi trong [SEQ-02](../../docs/D07-sequence-diagrams/SEQ02-booking.puml).

### 5.2. Vòng đời booking và xử lý gián đoạn

| Trạng thái | Điều kiện lưu và hành vi |
| --- | --- |
| `PENDING` | Đã lưu shipment nội bộ và attempt trước lời gọi. Phát lại chỉ đọc trạng thái hiện có. Carrier chưa xác nhận nên mã carrier, `shipmentStatus` và phí chưa xác nhận để null. |
| `SUCCESS` | Carrier xác nhận hợp lệ và có mã đơn. Cập nhật cùng shipment/attempt, giữ key/snapshot, ghi phí đã xác nhận nếu có và khởi tạo `WAITING_PICKUP` theo D06 TR-01. Hoàn tất liên kết RepeatBox trong cùng transaction nếu có. |
| `FAILED` | Carrier từ chối rõ hoặc xác minh có bằng chứng chưa tạo. Lưu lỗi/căn cứ đã lọc và không có trạng thái vận chuyển. Replay trả kết quả đã lưu. D02 cho người dùng sửa/chọn lại và chủ động xác nhận yêu cầu mới. Unique `rate_id` vẫn áp dụng. |
| `UNKNOWN` | Timeout, mất kết nối, phản hồi mơ hồ/mã đơn không đủ căn cứ, hoặc tiến trình gián đoạn chưa thể đối chiếu. Giữ key và attempt. Hiện “Đang xác minh kết quả tạo vận đơn”. Mọi nhánh recovery hoặc verification đều gọi 0 lần `createBooking`. |

- **PENDING sau gián đoạn.** Thùy Trâm phê duyệt ngưỡng quá 30 giây và bộ theo dõi quyền xử lý trong bộ nhớ cho demo một NestJS instance. Đăng ký quyền trước commit PENDING, giữ đến khi chốt kết quả hoặc xử lý xong lỗi và giải phóng trong `finally`. Khi gọi chi tiết hoặc phát lại, recovery khóa row rồi kiểm tra trạng thái DB, độ tuổi của shipment/attempt và quyền xử lý còn sống. Chỉ cập nhật đồng thời shipment và attempt sang UNKNOWN khi cả ba điều kiện đều thỏa. Sau khi backend khởi động lại, lượt đọc hoặc phát lại đủ điều kiện sẽ kích hoạt recovery. Bộ theo dõi này có phạm vi một tiến trình. Kiểm thử trạng thái dưới ngưỡng, trên ngưỡng còn chạy, trên ngưỡng đã dừng, restart, tranh chấp với tiến trình chốt và số lần gọi carrier/attempt bất biến.
- **Vòng đời vận chuyển.** C01 giải quyết khác biệt ngôn từ giữa D06 và D03. Row PENDING là hồ sơ nội bộ. Trạng thái vận chuyển được khởi tạo khi booking thành công. Tracking tiếp theo qua D06 và module Nghi. Event vận chuyển và xác nhận COD cần dữ liệu từ hãng. [D06 Transition Rules](../../docs/D06-state-machine/transition-rules.md) · [D08 C01 và C07](../../docs/D08-architecture-api/integration-contract.md)

| Kết quả `POST /shipments/bookings` | HTTP đã duyệt |
| --- | --- |
| Yêu cầu mới SUCCESS | `201` |
| Yêu cầu mới bị hãng từ chối rõ ràng | `200` |
| Yêu cầu mới PENDING hoặc UNKNOWN | `202` |
| Phát lại cùng payload khi PENDING hoặc UNKNOWN | `202` |
| Phát lại cùng payload khi SUCCESS hoặc FAILED | `200` |
| Cùng UUID nhưng khác payload | `409 BOOKING_KEY_CONFLICT` |

Phát lại hợp lệ đọc tài nguyên hiện hữu cả sau khi Rate hết hạn. Nhánh replay không gọi carrier và dùng lại attempt đã có. Phân quyền vẫn áp dụng trước khi trả kết quả.

### 5.3. Xác minh UNKNOWN

- ADMIN gửi một trong hai phương thức. `CARRIER_LOOKUP` chỉ tra cứu đúng carrier theo reference đã lưu hoặc reference tương thích đã được nhóm trưởng xác nhận. `findBooking` trả `null`, không hỗ trợ, timeout hay lỗi kỹ thuật → `202 UNRESOLVED`, giữ UNKNOWN. Chỉ dùng kết luận chưa tạo khi carrier cung cấp bằng chứng khẳng định, kể cả khi API hãng trả lỗi HTTP. `MANUAL_EVIDENCE` cần outcome và ghi chú có căn cứ từ hãng. Outcome SUCCESS cần mã carrier hợp lệ. Thiếu trường bằng chứng theo điều kiện → `422 BOOKING_EVIDENCE_REQUIRED`.
- Chỉ chốt khi shipment và attempt hiện hữu vẫn UNKNOWN. Lookup chạy ngoài transaction và bước ghi khóa row, kiểm tra lại attempt trước khi chốt. `CONFIRMED_CREATED` → SUCCESS với mã carrier hợp lệ và unique theo hãng. `CONFIRMED_NOT_CREATED` → FAILED khi có căn cứ. Lần xác minh tới sau khi đã chốt nhận `409 BOOKING_VERIFICATION_NOT_ALLOWED`.
- Thùy Trâm phê duyệt lưu JSON trong `booking_attempts.error_message`. Giữ nguyên lỗi gốc, kể cả text cũ hoặc null. Bổ sung lịch sử phương thức, ADMIN, thời gian, nguồn, nội dung bằng chứng, tham chiếu và kết quả của từng lần. `carrier_reference` giữ tham chiếu hãng phù hợp. Các lần UNRESOLVED bổ sung lịch sử trên cùng attempt. Kết luận SUCCESS/FAILED cập nhật shipment và attempt trong một transaction. DTO giữ projection D08. Kiểm thử nhiều lần UNRESOLVED trước cả hai kết luận, kể cả xác minh đồng thời và dữ liệu cũ.
- WF-02 và D02 E2 có nhánh retry có kiểm soát với cùng key sau xác minh chưa tạo và có bảo đảm an toàn từ hãng. D08 `verifyUnknownBooking` chỉ xác minh. `createBooking` hiện mô tả replay cùng payload và chưa có thao tác yêu cầu retry đã xác minh. Quyết định về cơ chế này cần nhóm trưởng. G02–G05 chỉ plan xác minh, recovery và phát lại có sẵn trong hợp đồng. [WF-02](../../docs/D05-business-processes/WF02-create-shipment.bpmn) · [D08 verification](../../docs/D08-architecture-api/openapi.yaml#L4507)

### 5.4. RepeatBox, snapshot và dữ liệu trả về

- **Kỳ gửi.** Khi có `occurrenceId`, giành khóa row kỳ, đọc owner từ kế hoạch và đối chiếu `RateRequest` với `repeat_occurrences.rate_request_id`. So nội dung quote với `draft_snapshot` hiện tại, kiểm tra dữ liệu kỳ còn hợp lệ và điều kiện từ RepeatBox. Theo `rate_request_id → quote_attempts → rates → shipments` và liên kết `shipment_id` để phát hiện booking đang PENDING/UNKNOWN/SUCCESS, kể cả khi hai yêu cầu mang Rate khác nhau của cùng kỳ. Cùng key/payload trả kết quả đã có nếu đúng quyền, key mới trả `409 CONFLICT`. Nhi và Tường cần khóa cùng row khi đổi quote, sửa hoặc bỏ qua draft để tránh race, và giữ đường truy hồi khi booking chưa kết luận. Khi SUCCESS trực tiếp hoặc qua Admin, nối `shipment_id` và cập nhật `SHIPMENT_CREATED` trong transaction chốt. FAILED/UNKNOWN giữ draft chưa liên kết. Scheduler chỉ tạo nháp theo cặp unique `(repeat_plan_id, scheduled_for)`.
- **Bản chụp lúc xác nhận.** Lưu người gửi/nhận, payer, kiện và item, COD yêu cầu theo dữ liệu đã xác nhận từ Quote. Dùng `parcel_snapshot` làm nguồn đọc kiện ưu tiên, ánh xạ cả định dạng cũ của seed, kể cả `weight_grams`, `item_name`. Giữ `selectedRate` từ Rate được chọn. Các trường giá đã báo và phí đã được carrier xác nhận hiển thị riêng. `confirmedShippingFee` và `confirmedTotalFee` giữ null khi thiếu. Không cộng đoán phí, thay null thành 0 hoặc dùng Number để lưu ID/tiền.
- **COD và tracking.** `codAmount` là số tiền yêu cầu thu hộ. `CodInfo` dùng `dataStatus` theo hợp đồng và giữ null ở trạng thái hãng, raw code, nguồn và thời điểm nếu chưa có căn cứ. Thống nhất với Nghi mapping `NOT_APPLICABLE`/`PENDING` lúc khởi tạo. `TrackingSummary` chỉ chiếu dữ liệu đã lưu trên shipment. `tracking_sync_status` và lần check không tự thành SUCCESS từ kết quả booking. Giữ ghi nhận carrier có căn cứ, lọc token, raw payload nhạy cảm và lỗi nội bộ trước khi phản hồi. Dữ liệu mà port hoặc DB thiếu chỗ biểu diễn nằm ở mục 9.
- **Danh sách/chi tiết.** Scope owner trước filter và count, dùng cùng điều kiện cho `total` và `items`. Đề xuất thứ tự ổn định `created_at DESC, shipment_id DESC` để trang nhất quán khi trùng thời gian. D08 công bố bộ lọc carrier và `shipmentStatus`. Cách hiển thị các row booking nội bộ trên danh sách chờ xác nhận. Detail USER dùng principal `@CurrentUser()` và kiểm tra owner theo helper. Detail ADMIN dùng guard theo role. Hai GET chi tiết đọc DB với projection đủ DTO và không gọi hãng hay tải timeline. Theo dõi thời gian đáp ứng danh sách trong giới hạn 3 giây ở tải bình thường như NFR-01.

## 6. Cấu trúc file dự kiến

Tên dưới đây là đề xuất cho G02–G05. Tách lớp theo D08, chỉ tạo tệp khi có trách nhiệm tương ứng.

```text
VIETGO/backend/src/modules/shipments/
  shipments.module.ts
  presentation/
    shipments.controller.ts            # 3 operation USER
    admin-shipments.controller.ts      # 2 operation ADMIN của Giang
    shipment.dto.ts
    shipment.mapper.ts
  application/
    shipment-booking.service.ts        # book, phục hồi, xác minh
    shipment-query.service.ts          # list và detail
  infrastructure/
    shipment.repository.ts            # Prisma, khóa và transaction
  tests/
    shipment-booking.test.ts
    shipments.integration.test.ts

VIETGO/frontend/src/features/shipments/
  BookingFlow.tsx                      # chọn dịch vụ, xác nhận, kết quả
  ShipmentsPage.tsx
  ShipmentDetailPage.tsx
  shipment.types.ts
  shipment.service.ts
  shipment.queries.ts
  booking-confirmation.ts              # lưu key của lần xác nhận theo phiên/tài khoản
  preview.html
  preview.tsx
  shipment.fixtures.ts
  shipments.test.tsx
```

Nhóm trưởng đăng ký `ShipmentsModule` vào `AppModule` và route Shop vào router sau khi review. Test module riêng sẽ đăng ký cả controllers và guards phù hợp trong Nest test app. Controller Admin của Giang phụ trách hai route ở mục 3. `AdminMonitoringModule` của Hân giữ route danh sách và giám sát riêng. [Quy tắc tích hợp](../../TEAM_HANDOVER.md#8-quy-trình-git-và-quy-tắc-tích-hợp-chính-thức)

## 7. Màn hình và preview để duyệt

| Màn hình / bước | Nội dung và tương tác | Tái sử dụng |
| --- | --- | --- |
| 1. Chọn dịch vụ · `/app/tao-van-don` | Sau khi Nhi trả `QuoteResult`, hiển thị hãng, dịch vụ, cước/phụ phí/tổng, ETA, hiệu lực và kết quả từng hãng. Một hãng lỗi vẫn chọn được Rate hợp lệ của hãng còn lại. Hết hạn hướng về Quote để tra lại. | `PortalLayout`, `PageHeader`, `CarrierBadge`, `Card`, `Alert`, `Button`. `CarrierComparisonCard` cần lớp hiển thị tiền an toàn như bên dưới. |
| 2. Kiểm tra và xác nhận · cùng route | Người gửi/nhận, địa chỉ, kiện và item, payer, COD, Rate/phí và hạn. Quay lại Quote khi sửa dữ liệu ảnh hưởng báo giá. Nhấn xác nhận rõ ràng, khóa nút trong lúc gửi. Dùng cùng UUID của lần xác nhận khi reload hoặc mất phản hồi. | `AddressDisplay`, `PackageInformationCard`, `Card`, `Button`, `Alert` v? `Dialog` nếu phù hợp kết quả review. |
| 3. Kết quả · cùng luồng | SUCCESS có mã và nút xem chi tiết. PENDING hiện đang xử lý. UNKNOWN hiện đang xác minh và cho xem/tải lại trạng thái bằng GET. FAILED hiển thị lý do an toàn nếu có, hướng người dùng sửa hoặc chọn Rate mới. Nếu client timeout hoặc mất kết nối, giữ key và hiển thị chưa nhận được phản hồi, tránh biến lỗi client thành FAILED. | `BookingStatusBadge`, `Alert`, `Button`, `Spinner`. Phân biệt hai badge trạng thái. |
| 4. Vận đơn của tôi · `/app/van-don` | Mã VietGo, mã carrier khi có, hãng, trạng thái booking/vận chuyển, ngày tạo. Lọc hãng và trạng thái vận chuyển theo D08, phân trang và quay về trang 1 khi đổi filter. Có loading, lỗi, chưa có vận đơn và lọc ra rỗng. | `PageHeader`, `DataTable`, `Select`, `Button`, `ShipmentStatusBadge`, `BookingStatusBadge`, `EmptyState`. |
| 5. Chi tiết · đề xuất `/app/van-don/:shipmentId` | Tổng quan, bản chụp địa chỉ và kiện, Rate và phí xác nhận, COD, trạng thái gần nhất và lịch sử attempt đã lược trường nhạy cảm. Nút “Xem lịch sử vận chuyển” mới mở/tải timeline do Nghi cung cấp. Nguồn trạng thái hiển thị khi nguồn Tracking cung cấp. Thống nhất link khiếu nại với Hân theo `/app/khieu-nai?shipmentId=<DbId>`. | `AddressDisplay`, `PackageInformationCard`, badges, `Tabs` hoặc phần mở theo thao tác, `TrackingTimeline` từ dữ liệu Nghi. |

- **Tích hợp service.** Dùng TanStack Query, `apiClient.request<T>` và `AbortSignal`. Phân vùng cache theo mode, phiên và người dùng do Auth cung cấp, đồng thời theo filter/page hoặc shipment ID. Khi booking trả kết quả, cập nhật chi tiết và làm mới danh sách liên quan. Lấy `error.code` từ `ApiError.details` để dẫn lại Quote hoặc báo lỗi xác minh phù hợp. Giữ mutation retry tắt. Vì timeout client mặc định 10 giây và carrier có thể dùng hết 10 giây trước khi backend chốt DB, cân nhắc timeout riêng cho request booking qua `timeoutMs`, theo số đo tích hợp. Khi đã có `shipmentId`, trạng thái đọc lại qua GET. Khi client mất phản hồi trước khi có ID, dùng cùng payload và key nếu người dùng chủ động gửi lại. Chỉ duy trì UUID và định danh tối thiểu của lần xác nhận qua reload theo phiên/tài khoản.
- **Tiền và trạng thái.** Một số component chung (`ShippingFeeBreakdown`, `CarrierComparisonCard`, `CODInformationCard`) nhận `number | null`, trong khi D08 dùng chuỗi. Đề xuất dựng phần hiển thị bằng primitive chung hoặc lớp hiển thị trong feature định dạng `BigInt`/chuỗi chính xác, giữ `null` và `0` khác nhau. Tái dùng badges, layout và spacing hiện có. Component trạng thái không nhận null sẽ đi cùng nhãn “Chưa có dữ liệu”. Kiểm tra focus, keyboard, nhãn và responsive 375/768/1440 px.
- **Preview riêng ở G04.** Dùng Vite dev đang có với URL đề xuất `http://localhost:5173/src/features/shipments/preview.html?screen=confirm`. `preview.tsx` gắn `PortalLayout` qua router trong bộ nhớ riêng, `QueryClientProvider` và CSS hiện có. Cho chọn các màn `select`, `confirm`, `result`, `list`, `detail` và fixture từng trạng thái tại preview. Gắn nhãn “Dữ liệu minh họa”, dùng fixture tổng hợp và giữ entry tách khỏi build chính. Sau khi Giang duyệt bố cục và trạng thái, nhóm trưởng mới nối route chung. Preview này chưa được tạo trong G01. Màn hình Admin xác minh do Hân phụ trách.

## 8. Kế hoạch kiểm thử

| Tầng | Ca kiểm thử G02–G05 | Điều kiện đạt |
| --- | --- | --- |
| Unit · Rate và DTO | UUID hợp lệ/sai, DbId âm và vượt miền bigint, Rate owner khác, carrier/service không nhất quán, thiếu ETA, hết hạn theo hạn hãng/trần 15 phút, row `expires_at = null`, snapshot cũ và tiền vượt `Number.MAX_SAFE_INTEGER`. | Phân loại đúng, giữ đầy đủ dữ liệu và giá trị null. Rate hết hạn không phát sinh lời gọi carrier. |
| HTTP + Postgres · quyền và đọc | JWT thiếu/hết hạn, USER khác owner, USER gọi Admin, ADMIN vào endpoint chỉ cho USER, ID không tồn tại/sai định dạng, query ngoài biên, trang rỗng, hai filter kết hợp, count scoped, dãy nhiều trang và seed cũ. | Envelope theo D08 và guard, không lộ dữ liệu. Phân trang ổn định. Theo dõi mốc 3 giây với dữ liệu thử đại diện. |
| HTTP + Postgres · đồng thời | Nhiều request cùng key/payload, cùng key khác Rate hoặc occurrence, cùng Rate khác key, cùng kỳ khác Rate, cùng key khác owner, hai shipment trùng mã carrier. Giữ test double chờ ở lời gọi hãng để tạo race. | Một lời gọi và một booking cho cùng lần xác nhận. Trả đúng loại xung đột. Transaction không để lại row/attempt nửa chừng. Kiểm tra partial unique index có hiệu lực. |
| Unit + integration · phân loại và recovery | `201 SUCCESS`, `200 FAILED` do hãng từ chối rõ, `202 UNKNOWN` khi timeout/network/response mơ hồ, replay sau hết hạn và mất phản hồi sau commit. Mô phỏng không chốt được DB sau carrier, commit đầu/cuối chưa rõ, crash trước/sau dispatch và PENDING vẫn có worker sống. | `Shipment` và attempt đã PENDING trước khi được phép dispatch. SUCCESS chỉ sau commit. Recovery idempotent, guard không chuyển nhầm PENDING đang chạy, số lần resend bằng 0. |
| HTTP + Postgres · Admin | Lookup xác nhận có đơn/có bằng chứng chưa tạo/`null`/unsupported/timeout. Manual thiếu note/thiếu mã khi SUCCESS, shipment không UNKNOWN, hai xác minh cạnh tranh, kiểm tra dữ liệu audit và mã hãng trùng. | D08 `200/202/409/422`. Ghi đúng attempt hiện hữu, một kết quả chốt, 0 lượt tạo đơn. |
| HTTP + Postgres · RepeatBox | Sai owner/kỳ, Rate từ quote khác, draft khác snapshot, skip/đổi quote đồng thời với booking, xảy ra UNKNOWN rồi Admin xác nhận, kỳ đã có SUCCESS. | Chặn booking sai kỳ/trùng kỳ. Chỉ link shipment và đổi trạng thái kỳ khi transaction SUCCESS commit. |
| Vitest + Testing Library · UI/service | Chọn Rate khả dụng, review, các trạng thái, giữ key qua reload và timeout, filter/page, null/0 và tiền lớn, chuỗi ID, token phiên khác, mock/API request, lỗi API không fallback. | Quan sát đúng trạng thái, payload đúng D08, fixture chỉ chạy ở preview/mock. |
| Browser · nghiệm thu cô lập | Vite preview → các case mobile/desktop, bàn phím, focus, lỗi/rỗng/tải lại. E2E API mode qua Nest test app + PostgreSQL riêng, thử mất response khi server đã commit, nối DTO qua UI Hân nếu dùng harness tích hợp. | Có minh chứng UI và số lần carrier test double được gọi, dữ liệu sạch giữa các lần chạy. |

Backend dự kiến dùng `node --import tsx --test` cho test feature, `npm.cmd run typecheck` và `npm.cmd run build`. Frontend dùng Vitest cho feature, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`. G01 chỉ xác minh môi trường và lập kế hoạch, nên chưa có kết quả test nghiệp vụ G02–G05.

## 9. Phụ thuộc, blocker và điểm cần xác nhận

### Giao điểm và phương án cô lập

| Chủ trì | Cần phối hợp | Test double / fixture trung gian |
| --- | --- | --- |
| Khải · Authentication & User | Bearer JWT theo foundation và phiên FE. Giao diện Auth cung cấp principal/token provider và định danh phiên cho cache. Login thật chưa có tại baseline. | JWT ký bằng khóa test trong bộ nhớ của harness với user/role ghi trên PostgreSQL test. Unit có principal fixture. Browser preview dùng phiên minh họa, không thêm đường đăng nhập test vào app chính. |
| Nhi · Quote | `QuoteResult`, `rateId`, hạn/capability, thông tin đã quote, snapshot và cờ `CarrierAttempt.isMock`. Thống nhất điểm chuyển bước tại `/app/tao-van-don` và quote theo occurrence. | Quote DTO tổng hợp ở FE, quan hệ `rate_requests` → `quote_attempts` → `rates` kèm parcel/items trên DB test. Fixtures có hạn chủ động theo từng case. |
| Nghi · Tracking & COD | Handoff sau `WAITING_PICKUP`, các cột summary và thời điểm/nguồn. Chi tiết kết hợp lịch sử chỉ khi người dùng mở. | Cấy summary và COD có/thiếu trong fixture, dùng stub UI để kiểm tra vùng ghép. Assert phần booking không tự phát event. |
| Tường · RepeatBox | Shared row lock khi edit/skip/quote/book. Chuẩn so snapshot, bảo toàn liên kết RateRequest tới vận đơn unresolved và hợp đồng cập nhật `SHIPMENT_CREATED`. | Fixture plan/occurrence + RateRequest trên DB test, dùng transactions thực cho race và chốt qua Admin. |
| Hân · Complaint & Admin | `AdminShipmentsPage` dùng hai admin operation của Giang, đồng thời Complaint USER dùng `GET /shipments` hoặc `shipmentId` trên link. Dashboard/giám sát đọc trạng thái đã lưu. Hân đang chờ đăng ký module/router và Auth chung. Vấn đề Blob, kho chứng từ và Complaint forwarding của PR #4 thuộc tích hợp Complaint. | Đối chiếu `ShipmentDetail`, `BookingVerificationResult`, HTTP `202` và lỗi `409/422` dùng fixture chung theo D08. Mock Hân hiện thêm một entry khi xác minh thủ công, trong khi D08 yêu cầu ghi vào attempt hiện hữu. Thống nhất fixture và test contract với Hân trước tích hợp. [Draft PR #4](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/4) |
| Nhóm trưởng · Carrier Adapter và tích hợp | Capability và quyền tài khoản, mapping/chuẩn reference, cách ghi căn cứ, policy recovery, nối module/router/access. Adapter thật hiện là blocker cho nghiệm thu tạo đơn hãng. | Test app thay provider `GhnAdapter`/`GhtkAdapter` bằng double có kiểm đếm, mô phỏng từ chối, thành công, timeout, lookup chưa hỗ trợ và phản hồi mơ hồ. Tách database test và cổng test. Preview có nhãn mock. API mode của app tích hợp chỉ sử dụng kết quả backend/adapter thật. |

### Quyết định cần nhóm trưởng xác nhận

| Mã | Bằng chứng / khoảng trống | Quyết định cần chốt và tác động |
| --- | --- | --- |
| Q1 · Ghi bằng chứng | **Thùy Trâm đã duyệt.** JSON có cấu trúc trong `booking_attempts.error_message` và tham chiếu trong `carrier_reference`. | Dùng attempt hiện hữu, giữ lỗi gốc và lịch sử, hỗ trợ text/null cũ, cập nhật kết luận trong transaction. Schema và DTO D08 giữ nguyên. |
| Q2 · Recovery PENDING | **Thùy Trâm đã duyệt.** Quá 30 giây, DB vẫn PENDING và tiến trình không còn quyền xử lý sống. | Registry trong bộ nhớ cho demo một instance, đăng ký trước commit và chỉ giải phóng sau bước chốt. Recovery khóa row và có thể chạy khi đọc/phát lại. Phạm vi nhiều instance cần thiết kế riêng. |
| Q3 · Retry sau xác minh | D02 E2 và WF-02 có retry an toàn với cùng key. D08 nói phát lại cùng payload trả row cũ, Admin verification chỉ xác minh và có thể chốt FAILED. | Chốt có đưa retry có kiểm soát vào mốc này hay hoãn cho tới khi có thao tác và capability chính thức. Với năm API hiện tại, xác minh và replay không gửi lại createBooking. |
| Q4 · Nhận diện occurrence | `BookingInput.occurrenceId` là tùy chọn, nhưng khi có thì là thành phần payload. `shipments` thiếu FK occurrence trực tiếp, `repeat_occurrences.rate_request_id` chưa unique, link shipment chỉ sau SUCCESS. Có nguy cơ mất đường truy hồi nếu sửa/đổi quote, hoặc booking Rate từ kỳ bằng request thiếu `occurrenceId`. | Nhi, Tường và nhóm trưởng chốt liên kết bất biến/đủ phân biệt payload trước SUCCESS, cách nhận diện Rate của kỳ và cách xử lý omission/mismatch. Chốt side effect atomic khi Admin xác minh SUCCESS. |
| Q5 · HTTP và phát lại booking | **Thùy Trâm đã duyệt** toàn bộ status trong bảng mục 5.2, gồm replay sau khi Rate hết hạn và `409 BOOKING_KEY_CONFLICT` khi khác payload. | Với Rate đã dùng ngoài RepeatBox, implementation dùng `422 RATE_NOT_BOOKABLE`. USER list áp dụng `403` của guard khi role sai. Hai GET detail áp dụng `400` của validation khi `DbId` sai. Các trường hợp foundation này được ghi tại HANDOVER để nhóm đối chiếu contract. |
| Q6 · Adapter thật và lỗi chưa gửi | Stub báo `requestSent=false`, D08 booking chưa có response riêng cho adapter chưa triển khai. `CarrierBookingResult` thiếu dữ liệu COD, lý do/bằng chứng cấu trúc và `findBooking(reference)` trả kiểu nullable. Port snapshot chưa mang đủ item metadata mà Quote có thể nhận, một số field null có kiểu khác DTO. | Nhóm trưởng xác nhận carrier nào hỗ trợ create/reference, lookup và chứng minh chưa tạo, mapping lỗi khi xác định chưa dispatch, và trường source/fee/COD có thật. Giữ dữ liệu nguồn trong VietGo. Thống nhất mapping cần thiết trước nghiệm thu. |
| Q7 · Danh sách và nguồn tracking | D08 USER list chỉ công bố `carrier` và `shipmentStatus`, DTO có cả hai vòng đời. C01 có row nội bộ trước SUCCESS. UC-03 yêu cầu hiển thị nguồn trạng thái, nhưng `TrackingSummary` không có trường `source`. | Chốt danh sách USER gồm những record nội bộ nào hay chỉ SUCCESS. Phối hợp nguồn với Nghi và dùng trường đã có của endpoint Tracking nếu có. Chi tiết booking hiển thị summary hiện hữu và không đoán nguồn. |
| Q8 · Tiêu chí và template | D01 Traceability thiếu AC riêng cho Admin và AC bao phủ đầy đủ FR-05. Template công khai nêu nhóm tối đa 6, README và HANDOVER ghi 7 thành viên. | Nhóm trưởng xác nhận tiêu chí nghiệm thu nội bộ và cách trình bày số thành viên trong hồ sơ EC312. Giữ phân công hiện hành trong G01. [Template EC312](https://github.com/trinhtin/ec312/blob/main/project-template.md) |

## 10. Kế hoạch G02–G05

| Giai đoạn | Công việc dự kiến | Điểm bàn giao |
| --- | --- | --- |
| **G02 · Shop frontend và preview** | G02 đã chuyển phần giao diện Shop và preview riêng lên trước backend theo yêu cầu review. | [Bàn giao G02](../../frontend/src/features/shipments/REVIEW.md). |
| **G03 · Backend năm operation** | Áp dụng ba quyết định đã duyệt cho `createBooking`, `listShipments`, `getShipment`, `adminGetShipment`, `verifyUnknownBooking`. Kiểm thử PostgreSQL thật với carrier double, RBAC, chống trùng, restart, audit và liên kết RepeatBox khi SUCCESS. | [HANDOVER Shipment](../../backend/src/modules/shipments/HANDOVER.md). |
| **G04 · Full-stack QA** | Nối giao diện Shop với các API Shipment qua NestJS và PostgreSQL cô lập. Dùng carrier test double trong QA. | 20 tình huống Full-stack đã đạt và luồng chính được duyệt trên trình duyệt. |
| **G05 · Final Review và bàn giao** | Rà soát source, kiểm thử lại trong QA cô lập, kiểm kê Git và chuẩn bị bản nháp PR. | Năm API và giao diện Shop sẵn sàng để review tích hợp. Nhóm trưởng phụ trách đăng ký module/router và xác minh carrier thật. |

**Trạng thái bàn giao** · G01 ghi phạm vi và quyết định làm cơ sở cho triển khai. Kết quả cuối của module và bản nháp PR nằm trong báo cáo G05.
