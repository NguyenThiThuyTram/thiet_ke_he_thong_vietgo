# VietGo — Bàn giao nhóm

Tài liệu bàn giao cho **7 thành viên** (nhóm trưởng, Khải, Nhi, Giang, Nghi, Tường, Hân). [README](./README.md) hướng dẫn cài đặt và liên kết tài liệu. D01/D02 là đặc tả nghiệp vụ chính thức; D08 API Contract v1.0.0 và Database Foundation là chuẩn triển khai. Goship chỉ tham khảo UI/UX.

## 1. Trạng thái

- **M01–M02:** đã xây dựng frontend foundation, Design System, Public/Shop/Admin layout, landing và dashboard với dữ liệu minh họa. Các trang nghiệp vụ là placeholder; chưa có xác thực hay phân quyền thực tế.
- **M03:** nền tảng tích hợp frontend gồm cấu hình mock/api, HTTP client và một ví dụ React Query → service → mock phi nghiệp vụ; chưa có module nghiệp vụ hoàn chỉnh.
- **Database Foundation:** PostgreSQL 16, Prisma 7.10.1, migration, seed và smoke test đã có. **M04:** NestJS Backend Foundation, PrismaService chung, JWT/RBAC, validation/lỗi chung, health endpoint và carrier port đã có. **M05:** chốt phân công, quy trình Git và danh mục bàn giao trong tài liệu này; không triển khai nghiệp vụ. Chưa có API nghiệp vụ, kết nối carrier hoặc webhook thật.
- Kiểm thử lịch sử đã báo cáo: M01 4/4 test; M02 12/12 test, lint, typecheck và build đạt. Đây là kết quả của lần kiểm tra trước, không phải kết quả chạy lại trong đợt gộp tài liệu này.

## 2. Kiến trúc và mã nguồn

Kiến trúc là **client–server, Modular Monolith và Layered Architecture**; không triển khai microservices. Frontend gọi VietGo Backend REST API `/api/v1`. Backend chia presentation → application → domain → infrastructure và dùng `CarrierAdapter` riêng cho GHN/GHTK. Database Foundation đã có schema thực thi; API Contract v1.0.0 nằm ở [openapi.yaml](./docs/D08-architecture-api/openapi.yaml). Webhook thật tạm hoãn theo C06.

```text
VIETGO/
├── README.md · TEAM_HANDOVER.md
├── docs/D01-requirements … D08-architecture-api/   # tài liệu gốc
├── frontend/
│   ├── public/brand/                 # logo gốc
│   └── src/
│       ├── app/                      # providers, metadata quyền
│       ├── config/ · services/       # môi trường, HTTP client dùng chung
│       ├── routes/                   # route tree
│       ├── components/ui/            # UI dùng chung
│       ├── components/domain/        # component hiển thị nghiệp vụ
│       ├── components/layout/        # Public và Portal shell
│       ├── components/common/        # logo, page header, breadcrumb
│       ├── features/preview/         # landing/dashboard/placeholder
│       ├── features/showcase/        # trang kiểm tra Design System
│       ├── features/foundation/      # foundation M01 và trạng thái lỗi
│       ├── features/integration-demo/ # ví dụ React Query → service → mock
│       ├── styles/                   # CSS variables và Tailwind tokens
│       ├── test/ · utils/
│       └── main.tsx
├── backend/                          # NestJS foundation + Prisma hiện có
│   ├── src/common/                  # decorators, guards, filter, serializer, ownership
│   ├── src/config/ · src/database/  # môi trường, PrismaService dùng chung
│   ├── src/integrations/carriers/   # port, HTTP client, adapter fail-closed
│   ├── src/modules/auth/            # JWT foundation; chưa có auth nghiệp vụ
│   ├── src/app.module.ts · src/main.ts · src/health.controller.ts
│   ├── prisma/ · generated/ · compose.yaml
│   └── .env.example · package.json · tsconfig.json
├── references/                       # tài liệu và mapping nguồn
├── tests/                            # nơi dành cho kiểm thử chung
└── reports/                          # ảnh nghiệm thu được giữ lại
```

`frontend/src/app/access.ts` chỉ là cấu hình `USER`/`ADMIN`; menu và route hiện công khai, không bảo vệ dữ liệu. Query/mutation retry đang tắt; đó không phải cơ chế idempotency. PostgreSQL local chạy qua Docker Compose; Backend đã dùng một `PrismaService` chung. Trong từng module tương lai, chỉ tạo service, type và component khi cần; tách UI khỏi gọi backend, không thêm wrapper hoặc interface không có mục đích.

## 2.1. Dùng nền tảng tích hợp frontend

- Cấu hình ở [env.ts](./frontend/src/config/env.ts): `VITE_API_MODE=mock` là mặc định; `api` chọn nhánh API trong service, `VITE_API_BASE_URL` mặc định `http://localhost:3000/api/v1`. Chế độ hoặc URL không hợp lệ sẽ báo lỗi cấu hình, không tự fallback. Sửa `.env` rồi khởi động lại Vite.
- Ví dụ thực tế: [IntegrationDemo.tsx](./frontend/src/features/integration-demo/IntegrationDemo.tsx) → [useIntegrationDemo.ts](./frontend/src/features/integration-demo/useIntegrationDemo.ts) → [service.ts](./frontend/src/features/integration-demo/service.ts) → dữ liệu mock. Tại `/design-system`, mock hiển thị dữ liệu phi nghiệp vụ. Ví dụ M03 chưa kết nối API nghiệp vụ; contract D08 đã chốt nhưng endpoint nghiệp vụ thuộc các module sau.
- Với feature mới, đặt UI, query hook và service liên quan cùng feature. Hook dùng TanStack Query; service chọn `env.apiMode`, gọi dữ liệu mock hoặc `apiClient.request<T>(path, options)` từ [api-client.ts](./frontend/src/services/api-client.ts) theo endpoint/DTO của D08 v1.0.0. Đặt path trong service, không hardcode trong UI. Chỉ tạo interface/service hay file mock riêng khi thật sự cần.
- Client dùng native `fetch`, mặc định timeout 10 giây và không retry. Có thể truyền `timeoutMs`, `signal`, method, headers và body qua `RequestInit`; khi gửi JSON, service tự `JSON.stringify` và đặt `Content-Type: application/json`. Response JSON được parse; response rỗng trả `undefined`, nên dùng `request<void>` cho endpoint không có nội dung. Generic TypeScript không xác thực JSON runtime: kiểm tra dữ liệu theo contract đã thống nhất khi cần.
- Lỗi `ApiError` có `kind`: `http` (kèm `status`, `details` nếu parse được), `network`, `timeout`, `aborted` hoặc `invalid_response`. Dùng trạng thái loading/error của React Query và component hiện có. Không tự retry request thay đổi dữ liệu, nhất là booking; lỗi API không kích hoạt fallback mock.
- `setAuthTokenProvider` nhận một hàm đồng bộ trả token hoặc `null`; frontend hiện chưa có đăng nhập thật. Auth backend mới có JWT/RBAC foundation, chưa có API đăng nhập. Không đưa secret vào `.env` frontend. ID ở biên API dùng string; không tự tạo business enum ngoài D08.

## 2.2. Dùng nền tảng Backend M04

- Chạy PostgreSQL bằng `docker compose up -d --wait postgres` trong `backend/`; cấu hình `.env` từ `.env.example`, đặt `JWT_SECRET` ngẫu nhiên ít nhất 32 byte. `npm.cmd ci`, `npm.cmd run db:generate`, `npm.cmd run db:deploy`, `npm.cmd run start:dev` để chạy. `GET /api/v1/health` là endpoint duy nhất của M04 và truy vấn database thật; `/api-docs` phục vụ OpenAPI v1.0.0 trong môi trường phát triển, không chứng minh các endpoint nghiệp vụ đã triển khai.
- Import `PrismaService` từ `src/database/prisma.service.ts` trong service của module. `DatabaseModule` là global, quản lý một Prisma Client theo lifecycle NestJS; không tự tạo client mới hoặc dùng `prisma/client.ts` của script seed trong HTTP server. `BigIntSerializerInterceptor` đổi BigInt sang chuỗi ở biên JSON.
- JWT chỉ dùng access token hiệu lực 1 giờ. `JwtAuthGuard` và `RolesGuard` được áp dụng toàn cục; route công khai như đăng ký/đăng nhập sau này phải đánh dấu `@Public()`. Route giới hạn quyền dùng `@Roles('USER')` hoặc `@Roles('ADMIN')`; dùng `@CurrentUser()` và `assertOwnedByUser()` để kiểm tra chủ sở hữu. Guard xác minh JWT, đọc tài khoản hiện có từ DB và chỉ chấp nhận `USER`/`ADMIN`; không có role CSKH riêng. Auth module nghiệp vụ sẽ cấp token theo contract, chưa có login giả.
- Global `ValidationPipe` bật transform, whitelist và từ chối field ngoài DTO; DTO module dùng `class-validator`. `ApiException`/`ApiExceptionFilter` trả `{ error: { code, message, details, requestId } }`; header `x-request-id` được trả trên mỗi request. Log chỉ ghi method, path không có query, status, thời gian và requestId; không log body, token hay secret.
- `CarrierAdapter` và `CarrierSupportGateway` ở `src/integrations/carriers/interfaces/` là port theo D08. `CarrierHttpClient` giới hạn tối đa 10 giây, không retry. `GhnAdapter`/`GhtkAdapter` hiện cố ý báo chưa triển khai; thành viên phải kiểm chứng account/payload trước khi viết logic và không tự retry booking/ticket kết quả `UNKNOWN`. Credentials chỉ đọc từ `.env` backend.
- Module nghiệp vụ đặt trong `src/modules/<module>/` khi bắt đầu công việc; import provider chung thay vì sao chép. Không tạo controller, DTO, repository hoặc service rỗng cho các module chưa làm. M04 không thay đổi frontend hoặc Prisma Schema.

## 3. Design System

Xem trực tiếp `/design-system`. Nguồn token duy nhất là [globals.css](./frontend/src/styles/globals.css), ánh xạ sang Tailwind v4; font Be Vietnam Pro được đóng gói cục bộ, fallback Inter/sans-serif. `--brand` là Tiffany `#0ABAB5`; nút chữ trắng dùng `--primary`/Tiffany Dark `#066B68`, hover `#07817E`, active navigation dùng `#E0F7F6`. Nền `#F8FAFC`, surface trắng, viền `#E2E8F0`, text chính `#0F172A`, muted `#64748B`. Dùng semantic tokens, nhãn văn bản và kiểm tra contrast/focus; không tạo bảng màu trùng lặp.

- Import UI qua `@/components/ui`: Button, Input, Label, Select, Checkbox, Tabs, Card, DataTable, Alert, Dialog, Drawer, Toast và các primitive khác. Dùng `Label` gắn `htmlFor`/`id`; icon button cần tên truy cập; dialog nhận `open`, `onOpenChange`, `title`.
- [components/domain](./frontend/src/components/domain/) có badge booking/shipment/complaint, carrier, bảng phí, tracking timeline, COD, địa chỉ và kiện hàng. Các component chỉ nhận props, không tự fetch hoặc chuyển trạng thái; dữ liệu thiếu giữ `null`.
- Tái sử dụng [layout](./frontend/src/components/layout/), [BrandLogo](./frontend/src/components/common/BrandLogo.tsx), `Breadcrumb` và `PageHeader`. Giữ skip link, focus rõ ràng, label, nội dung trạng thái bằng chữ, reduced motion, responsive 375/768/1440 px; bảng được cuộn trong vùng riêng.
- Combobox dùng `datalist` native; dropdown dùng `details/summary` với Tab/Escape, chưa có điều hướng phím mũi tên theo mẫu ARIA menu. Cần kiểm tra screen reader và trình duyệt khác khi mở rộng.
- Logo PNG gốc được dùng nguyên hình, không sửa file. Ảnh có nền trắng và màu lấy mẫu gần nhưng không trùng `#0ABAB5`; cần chủ sở hữu xác nhận trước khi chỉnh màu, tạo nền trong suốt, biểu tượng thu gọn hoặc favicon. Logo GHN/GHTK chưa có asset chính thức; component dùng biểu tượng trung tính hoặc asset được cung cấp qua props.

## 4. Route và màn hình hiện tại

Đường dẫn chính xác nằm ở [router.tsx](./frontend/src/routes/router.tsx). Các route chỉ là điều hướng prototype, không phải endpoint API; tất cả vẫn công khai.

| Khu vực | Route | Trạng thái |
|---|---|---|
| Public | `/` | Landing giới thiệu |
| Public | `/gioi-thieu`, `/tinh-nang` | Nội dung nền/placeholder |
| Public | `/dang-nhap`, `/dang-ky` | Placeholder; auth pending |
| Shop | `/app` | Dashboard preview, số liệu Demo |
| Shop | `/app/tao-van-don`, `/app/van-don`, `/app/theo-doi`, `/app/cod` | Placeholder P0 |
| Shop | `/app/repeatbox`, `/app/khieu-nai` | Placeholder P1 |
| Shop | `/app/cai-dat` | Placeholder; chức năng chi tiết chờ đặc tả |
| Admin/CSKH | `/admin` | Dashboard preview, số liệu Demo |
| Admin/CSKH | `/admin/van-don`, `/admin/tich-hop`, `/admin/khieu-nai` | Placeholder P1 |
| Nội bộ | `/design-system` | Showcase component |
| Chung | Đường dẫn khác | 404; route lỗi có fallback |

Route chi tiết vận đơn, xác nhận booking và các bước nghiệp vụ chưa có trong frontend; triển khai theo D08 v1.0.0 và D01–D07. API tài khoản đã được đặc tả, nhưng chưa có trang/logic đăng nhập thực.

## 5. Phân công chính thức theo module

Mỗi API bên dưới có đúng một người chịu trách nhiệm triển khai backend chính. Prefix của mọi endpoint là `/api/v1`. Route frontend trong bảng là màn hình hiện có hoặc vị trí sẽ phát triển, không phải lời khẳng định chức năng đã chạy. Thư mục `features/` mới chỉ được tạo khi triển khai module. Quyền sửa file dùng chung ở mục 8.

| Người / mảng | Chức năng, frontend route và thư mục được phát triển | Backend module | Bảng dữ liệu sử dụng | Phụ thuộc | Nghiệm thu tối thiểu |
|---|---|---|---|---|---|
| Nhóm trưởng | Kiến trúc, D08, GHN/GHTK adapter, tích hợp, review; các route/layout dùng chung; `frontend/src/app/`, `routes/`, `components/ui/`, `components/layout/`, `services/api-client.ts` | `src/integrations/carriers/`, `src/common/`, `src/config/`, `src/database/`, `src/app.module.ts`; không nhận API nghiệp vụ D08 | `carriers`, `carrier_services` và các bảng liên quan chỉ theo contract; quản lý thay đổi schema | Tất cả module, quyền/payload carrier thực tế | Contract v1.0.0 giữ nhất quán; adapter không giả thành công; PR tích hợp qua review, không phá nền tảng |
| Khải — Authentication & User | `/dang-nhap`, `/dang-ky`, `/app/cai-dat`; `frontend/src/features/auth/`, `features/account/` | `src/modules/auth/`, `src/modules/users/` | `users` | Guard và JWT foundation; mọi module cần danh tính | Đăng ký/đăng nhập, `/users/me`, logout đúng contract; JWT 1 giờ; USER/ADMIN và lỗi/validation được kiểm tra |
| Nhi — Shipment Input & Quotes, UC-01 | `/app/tao-van-don` phần nhập đơn/báo giá; `frontend/src/features/quotes/` | `src/modules/quotes/` | `rate_requests`, `parcels`, `parcel_items`, `quote_attempts`, `rates`; đọc `carriers`, `carrier_services` | Auth của Khải; carrier adapter nhóm trưởng; Rate cho Giang/Tường | Quote của từng hãng độc lập, partial success, hạn 15 phút hoặc ngắn hơn theo hãng; thiếu ETA vẫn chọn được khi rate hợp lệ |
| Giang — Booking & Shipment Management, UC-02 | `/app/tao-van-don` phần chọn/xác nhận, `/app/van-don`; `frontend/src/features/shipments/` | `src/modules/shipments/` | `shipments`, `booking_attempts`; đọc `rates`, `repeat_occurrences`, `users`, `shipment_statuses` | Quote của Nhi; auth của Khải; carrier adapter; RepeatBox của Tường; Tracking/COD của Nghi | PENDING lưu trước khi gọi hãng; cùng `booking_key` UUID cho một lần xác nhận; UNKNOWN được xác minh, không tự retry/trùng đơn; danh sách/chi tiết đúng DTO |
| Nghi — Tracking & COD, UC-03/UC-04 | `/app/theo-doi`, `/app/cod`, phần tracking/COD trong chi tiết `/app/van-don`; `frontend/src/features/tracking/`, `features/cod/` | `src/modules/tracking/`, `src/modules/cod/` | `tracking_events`, `shipment_statuses`, `shipments` (trường COD) | Shipment của Giang; carrier adapter và mapping D06 | Đồng bộ trạng thái hợp lệ, giữ lịch sử, không bỏ qua trạng thái; COD chỉ có dữ liệu carrier chứng thực, chưa rõ để `null` |
| Tường — RepeatBox, UC-05 | `/app/repeatbox`; `frontend/src/features/repeatbox/` | `src/modules/repeatbox/` | `shipment_templates`, `repeat_plans`, `repeat_occurrences`; đọc `rate_requests`, `shipments` | Auth Khải, Quote Nhi, Booking Giang | Mỗi kỳ tối đa một nháp, lịch theo `Asia/Ho_Chi_Minh`; chủ sở hữu/rate/bản nháp đúng kỳ; không tự booking |
| Hân — Complaint & Admin/CSKH, UC-06 | `/app/khieu-nai`, `/admin`, `/admin/van-don`, `/admin/tich-hop`, `/admin/khieu-nai`; `frontend/src/features/complaints/`, `features/admin/`; **giao diện xác minh UNKNOWN** | `src/modules/complaints/`, `src/modules/admin/`, `src/modules/dashboard/` trừ hai API Admin shipment do Giang sở hữu | `complaint_tickets`, `complaint_evidence`, `complaint_history`; đọc `shipments`, `users`, `carriers`, `booking_attempts` | Auth Khải; shipment/UNKNOWN của Giang; carrier support gateway nhóm trưởng | Ticket và chứng từ qua hai API; upload lỗi vẫn giữ ticket; ADMIN kiểm tra quyền; kênh chuyển tiếp thực ghi trong history; dashboard từ DB hiện có |

CSKH dùng role `ADMIN`, không tạo role riêng. **Giang chịu trách nhiệm backend** `GET /admin/shipments/{shipmentId}` và `POST /admin/shipments/{shipmentId}/booking-verifications`; **Hân chịu trách nhiệm giao diện Admin** gọi hai API này. Nghi chịu trách nhiệm riêng bốn API Tracking & COD; mỗi API D08 vẫn có một người triển khai chính.

### 5.1. Chủ sở hữu từng API trong D08 v1.0.0

| Chủ trì backend | Method và path sau `/api/v1` | Nhóm |
|---|---|---|
| Khải | `POST /auth/register`, `POST /auth/login`, `POST /auth/logout`, `GET /users/me` | Authentication & User |
| Nhi | `POST /quotes`, `GET /quotes/{quoteId}` | Quote |
| Giang | `POST /shipments/bookings`, `GET /shipments`, `GET /shipments/{shipmentId}`, `GET /admin/shipments/{shipmentId}`, `POST /admin/shipments/{shipmentId}/booking-verifications` | Booking & Shipment |
| Nghi | `GET /shipments/{shipmentId}/tracking`, `GET /shipments/{shipmentId}/tracking/events`, `POST /shipments/{shipmentId}/tracking/refresh`, `GET /shipments/{shipmentId}/cod` | Tracking & COD |
| Tường | `POST /repeatbox/templates`, `GET /repeatbox/templates`, `GET /repeatbox/templates/{templateId}`, `PUT /repeatbox/templates/{templateId}`, `POST /repeatbox/plans`, `GET /repeatbox/plans`, `GET /repeatbox/plans/{planId}`, `PUT /repeatbox/plans/{planId}`, `PATCH /repeatbox/plans/{planId}/status`, `GET /repeatbox/plans/{planId}/occurrences`, `GET /repeatbox/occurrences/{occurrenceId}`, `PUT /repeatbox/occurrences/{occurrenceId}/draft`, `POST /repeatbox/occurrences/{occurrenceId}/skip` | RepeatBox |
| Hân | `POST /complaints`, `GET /complaints`, `GET /complaints/{complaintId}`, `POST /complaints/{complaintId}/updates`, `POST /complaints/{complaintId}/evidence`, `GET /complaints/{complaintId}/evidence/{evidenceId}` | Complaint |
| Hân | `GET /admin/shipments`, `GET /admin/integration-issues`, `GET /admin/complaints`, `POST /admin/complaints/{complaintId}/actions`, `POST /admin/complaints/{complaintId}/forward`, `POST /admin/complaints/{complaintId}/manual-forward`, `POST /admin/complaints/{complaintId}/carrier-updates`, `GET /admin/dashboard` | Admin & Dashboard |

`GET /api/v1/health` là endpoint foundation đã có, do nhóm trưởng duy trì; nó không nằm trong 42 operation của D08. Việc triển khai API ở bảng phải theo DTO, status, lỗi, validation, quyền và UC ID ngay trong [openapi.yaml](./docs/D08-architecture-api/openapi.yaml).

## 6. Luồng nghiệp vụ và truy vết

**P0:** đăng nhập → nhập người gửi/nhận và kiện hàng → so sánh báo giá độc lập → chọn dịch vụ → kiểm tra và xác nhận booking → xem vận đơn, trạng thái, lịch sử khi người dùng yêu cầu và thông tin COD. Một hãng lỗi không chặn báo giá hợp lệ của hãng còn lại. Không suy diễn phí, ETA, trạng thái hoặc COD.

**P1:** RepeatBox chỉ tạo tối đa một nháp nội bộ cho mỗi kế hoạch/kỳ; người gửi kiểm tra, lấy báo giá mới và chủ động xác nhận booking. Complaint gắn vận đơn thuộc quyền sở hữu; CSKH theo dõi lịch sử và chuyển GHN qua Ticket API nếu được cấp quyền, nếu không qua kênh thủ công; GHTK qua kênh thủ công. `forwardingMethod` là phương thức dự kiến, kênh đã dùng được ghi trong `complaint_history`. Không tự hứa kết quả bồi thường.

Bảng dùng **Requirement ID + UC ID + nguồn** như đã thống nhất. Module/service trong cột cuối là trách nhiệm triển khai, chưa chứng minh có mã hoặc API thật. ID lấy từ [D01 requirements](./docs/D01-requirements/requirements.md), [D01 scope](./docs/D01-requirements/scope.md) và [D02](./docs/D02-use-cases/usecase-specifications.md).

| Requirement ID | Use case | Màn hình | Module / service dự kiến | Ưu tiên |
|---|---|---|---|---|
| SI-01, UR-01, FR-01, NFR-02 | D02 chưa có UC tài khoản riêng; UC-02 cần đăng nhập | `/dang-nhap`, `/dang-ky` | 1 — AuthService | P0 |
| SI-02–SI-05, UR-02–UR-04, FR-01–FR-03, AC-01–AC-04, AC-08 | UC-01 | Nhập đơn, so sánh báo giá | 2 — QuoteService | P0 |
| SI-06, UR-05, UR-09, FR-04, AC-05 | UC-02 | Chọn dịch vụ, xác nhận booking | 3 — ShipmentService | P0 |
| SI-07, SI-09, UR-06, UR-07, FR-05, FR-06, AC-06 | UC-03 | Danh sách, chi tiết, tracking | 3–4 — ShipmentService, TrackingService | P0 |
| SI-08, UR-08, FR-07, AC-07 | UC-04 | COD | 4 — CODService | P0 |
| SI-13, UR-11–UR-14, FR-09, FR-10, AC-10–AC-16 | UC-05 | RepeatBox | 5 — RepeatBoxService; dùng Quote/Shipment | P1 |
| SI-14, UR-15–UR-17, FR-11–FR-14, AC-17–AC-23 | UC-06 | Khiếu nại Shop/Admin | 6 — ComplaintService | P1 |
| SI-10, UR-10, FR-08, BR-07 | D02 chưa có UC quản trị chi tiết | Admin: đơn, tích hợp, lỗi | 6 + chủ tích hợp — Admin | P1 |
| NFR-02, NFR-05, AC-09 | Áp dụng UC-01–UC-06 khi phù hợp | Các màn hình liên quan | Các module; quyền thực thi tại backend | Chung |

Không gán UC giả cho landing, dashboard hay Design System. Theo C10, tạm hoãn chủ động yêu cầu hủy vận đơn trong demo; vẫn ghi `CANCELLED` khi hãng xác nhận. Theo C06, ưu tiên polling tracking và chưa triển khai webhook thật khi chưa xác minh xác thực/payload. **UC-06 sử dụng WF-03** trong D02; truy vết bằng requirement + UC + nguồn. Workbook D01 còn nhắc hai hệ mã tổng hợp/chi tiết; không trộn chúng.

## 7. API Contract và quy tắc bắt buộc

- [D08 API Contract v1.0.0](./docs/D08-architecture-api/openapi.yaml) là chuẩn endpoint, DTO, HTTP status, error code, validation, role và use case. M04 chỉ phục vụ chính tài liệu này trên `/api-docs`, không sinh contract mới từ các controller chưa hoàn chỉnh.
- Frontend dùng string cho ID tại biên, không sửa kiểu ID trong D03. Một parcel cho mỗi yêu cầu theo database hiện tại; trọng lượng gram, kích thước cm và tiền VND. Conversion theo carrier thuộc backend adapter.
- Giữ `null` khi thiếu phí hoặc ETA; không tự thay bằng 0 hoặc dự đoán. Không gọi API hãng trực tiếp từ browser; token/secret carrier nằm ở server.
- Tách `booking_status` (`PENDING`, `SUCCESS`, `FAILED`, `UNKNOWN`) khỏi `shipment_status`. Lưu bản ghi `PENDING` trước khi gọi hãng; dùng UUID `booking_key` và tái dùng cho cùng lần xác nhận kể cả reload. Nếu `PENDING` bị gián đoạn mà chưa xác định được kết quả carrier, chuyển `UNKNOWN` để Admin xác minh qua API do Giang triển khai; không tự retry. Chỉ công nhận vận đơn khi carrier xác nhận `SUCCESS`. Frontend mock không thay được idempotency, transaction và kiểm soát đồng thời của backend.
- Chỉ áp dụng trạng thái/chuyển tiếp đã có trong [D06](./docs/D06-state-machine/transition-rules.md), gồm `REDELIVERY` và `NEEDS_ATTENTION`; không bỏ qua trạng thái trung gian hoặc sửa trạng thái kết thúc khi chưa xác minh. Mã lạ hay transition sai không ghi đè trạng thái hiện tại. Backend phải xử lý raw event, thứ tự/trùng sự kiện và quyền truy cập.
- COD là P0, chỉ hiển thị số tiền/trạng thái có căn cứ do hãng cung cấp; chưa xác định để `null`, không suy ra đã thu tiền từ trạng thái giao thành công. Không thêm ví, thanh toán, chuyển tiền hoặc đối soát. RepeatBox theo `Asia/Ho_Chi_Minh`; ngày 29–31 không có trong tháng được chuyển về ngày cuối tháng. Chỉ tạo một nháp/kỳ và có thể xử lý lại kỳ còn hiệu lực bị lỗi. Kiểm tra chủ sở hữu, rate thuộc đúng kỳ và nháp hiện tại, không booking mới nếu kỳ đang có booking `PENDING`, `UNKNOWN` hoặc `SUCCESS`.
- Complaint là P1. Tạo ticket và upload chứng từ qua hai API; upload lỗi không xóa ticket hợp lệ. PDF/JPG/JPEG/PNG, tối đa 5 MB/file và 5 file/ticket; kiểm tra quyền khi upload/download. `forwardingMethod` chỉ là dự kiến, kênh xử lý thực tế ghi trong `complaint_history`. Ticket có trạng thái riêng, không tự đổi shipment/COD.
- Báo giá cần đăng nhập; rate hiệu lực tối đa 15 phút hoặc ngắn hơn nếu hãng quy định. JWT access token 1 giờ, chưa có refresh token; `/users/me` và `/auth/logout` cho cả `USER`/`ADMIN`. Phân trang mặc định 20, tối đa 100; lỗi chung theo D08, CORS theo môi trường. Dashboard tính toàn thời gian từ DB hiện có, không thêm bảng thống kê.
- Trước tích hợp carrier thật phải xác minh sandbox/quyền truy cập và payload GHN/GHTK; frontend prototype, ẩn menu và route guard không phải authorization phía server.

## 8. Quy trình Git và quy tắc tích hợp chính thức

- `main` là nhánh tích hợp chung. Mỗi người tạo branch từ `main` đã cập nhật theo module, ví dụ Khải `feature/auth-login`, Nhi `feature/quotes-uc01`, Giang `feature/shipments-uc02`, Nghi `feature/tracking-cod`, Tường `feature/repeatbox-uc05`, Hân `feature/complaints-admin`. Không push trực tiếp lên `main`; mở Pull Request để nhóm trưởng review và merge. PR ghi phạm vi, các API/UC liên quan, phụ thuộc, dữ liệu mock, ảnh hoặc bước kiểm tra phù hợp và thay đổi file dùng chung nếu có.
- Thành viên chỉ sửa thư mục feature/module được phân công. **Nhóm trưởng là người sửa và tích hợp file dùng chung:** `frontend/src/routes/router.tsx`, `frontend/src/app/`, `frontend/src/components/ui/`, `frontend/src/components/layout/`, `frontend/src/services/api-client.ts`, `frontend/src/styles/globals.css`, `backend/src/app.module.ts`, `backend/src/main.ts`, `backend/src/common/`, `backend/src/database/`, `backend/src/integrations/carriers/`, `frontend/package.json` + `frontend/package-lock.json`, `backend/package.json` + `backend/package-lock.json`, `.gitignore` và hai `.env.example`. Thành viên nêu yêu cầu nối route/module/dependency trong PR; nhóm trưởng áp dụng khi tích hợp, hoặc giao sửa có kiểm soát ngay trong PR sau khi thống nhất.
- Không tự thay D08, Prisma Schema, migration, Design System hoặc thành phần dùng chung. Nếu contract hay database cần đổi, trao đổi và được nhóm trưởng thống nhất trước khi sửa; giữ D01/D02 và D08 v1.0.0 làm chuẩn. Không thêm endpoint, DTO, role hoặc nghiệp vụ ngoài MVP P0/P1. Chỉ có `USER` và `ADMIN`; CSKH dùng `ADMIN`.
- Frontend dùng service theo feature, `apiClient`, TanStack Query và Design System hiện tại; backend dùng `PrismaService`, JWT Guard, RolesGuard, validation, exception filter và carrier interface M04. ID ở biên API là string. Dùng mock rõ nhãn trong thời gian chờ phụ thuộc; ở `VITE_API_MODE=api`, lỗi API được hiển thị và **không tự fallback sang mock**. Không giả lập carrier thành công trong chế độ tích hợp thật.
- Trước PR chỉ chạy kiểm tra liên quan phần thay đổi, báo rõ kết quả và giới hạn. Không chạy lại toàn bộ bộ kiểm thử M01–M04 theo mặc định. Truy vết theo UC và operation trong D08; ghi pending nếu phụ thuộc chưa sẵn sàng. Không dùng dữ liệu cá nhân thật trong fixture.

### Bắt đầu một module

1. Đọc D01/D02, mục 5 của tài liệu này, D08 [openapi.yaml](./docs/D08-architecture-api/openapi.yaml), [integration-contract.md](./docs/D08-architecture-api/integration-contract.md) và bảng D03/Prisma liên quan. Xác nhận API mình sở hữu, DTO, quyền và module phụ thuộc trước khi code.
2. Cập nhật `main` rồi tạo branch: `git switch main`, `git pull --ff-only origin main`, `git switch -c feature/<module>-<viec>`. Cài phụ thuộc bằng `npm.cmd ci` trong `frontend/` hoặc `backend/`; dùng `.env.example` để tạo `.env` cục bộ, không commit `.env`.
3. Phát triển trong thư mục đã phân công. Khi cần router, `app.module.ts`, package/lockfile hoặc contract/schema, nêu thay đổi cho nhóm trưởng trong PR; không tự sửa file chung. Tích hợp mock chỉ khi ghi rõ là mock và không dùng fallback khi API thật lỗi.
4. Chạy kiểm tra phù hợp module; mở PR vào `main` để nhóm trưởng review/merge. Sau merge, cập nhật branch đang làm từ `main` và xử lý xung đột trong phạm vi module của mình.

## 9. Kiểm kê Git trước khi đưa nền tảng lên GitHub

`git status --short --untracked-files=all` tại M05 cho thấy nhiều file nền tảng **chưa được Git theo dõi**. Nhóm trưởng cần rà và đưa vào commit bàn giao; M05 không tự stage, commit, push hoặc merge.

| Cần có trong commit bàn giao | Trạng thái/ghi chú |
|---|---|
| `README.md`, `TEAM_HANDOVER.md`, `.gitignore` | Hai tài liệu đang untracked; `.gitignore` đã modified. |
| `frontend/.env.example`, `frontend/package.json`, `frontend/package-lock.json`, `frontend/components.json`, `frontend/index.html`, `frontend/eslint.config.js`, `frontend/tsconfig*.json`, `frontend/vite.config.ts`, `frontend/public/brand/`, `frontend/src/` | Frontend M01–M03 hầu hết đang untracked; đưa cả source, asset, cấu hình và lockfile. |
| `backend/.env.example`, `backend/compose.yaml`, `backend/package.json`, `backend/package-lock.json`, `backend/tsconfig.json`, `backend/prisma.config.ts`, `backend/prisma/`, `backend/src/` | Source M04 và `tsconfig.json` đang untracked; migration/seed/schema đã tracked; package và env mẫu đã modified. |
| `docs/D01-requirements/` đến `docs/D08-architecture-api/`, đặc biệt D02 đã đồng bộ UC-06 và bốn file D08 `architecture.puml`, `architecture-description.md`, `integration-contract.md`, `openapi.yaml` cùng sơ đồ draw.io/PNG | Tài liệu nguồn phần lớn tracked nhưng nhiều bản cập nhật D02/D08 modified hoặc untracked; đưa đúng phiên bản đã chốt. |
| `references/api-mapping/` nếu nhóm tiếp tục dùng mapping nguồn | Đang tracked; giữ cùng tài liệu tham chiếu. |

`.gitignore` hiện chặn `.env`, `.env.*` (ngoại lệ `.env.example`), `node_modules/`, `backend/generated/prisma/`, `dist/`, `coverage/`, log và output kiểm thử. Kiểm tra bằng `git check-ignore` đã xác nhận `.env`, `node_modules`, Prisma generated và `dist` bị bỏ qua. Không đưa secret, token, `.env`, `node_modules`, output build/generated lên Git. `.vscode/tasks.json` và ảnh trong `reports/` đang untracked, chỉ đưa lên nếu nhóm trưởng muốn chia sẻ cấu hình editor hoặc bằng chứng nghiệm thu; chúng không cần để build/chạy hệ thống. Trước commit, xem lại `git diff` và `git status` để bảo đảm không vô tình thêm dữ liệu nhạy cảm.
