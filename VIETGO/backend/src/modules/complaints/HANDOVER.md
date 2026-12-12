# Bàn giao Complaint & Admin/CSKH

Nhánh `feature/complaints-admin` · OpenAPI v1.0.0. Phạm vi Backend gồm `complaints`, `admin` và `dashboard`. Phạm vi Frontend gồm `features/complaints` và `features/admin`.

## Truy vết nghiệp vụ

| Yêu cầu | Căn cứ | Triển khai và kiểm tra |
|---|---|---|
| SI-14, FR-11, AC-17–19 | UC-06 bước 1–5, D04-DR-26–29, D08 tạo ticket | Kiểm tra chủ vận đơn, unique key, ticket và lịch sử `CREATED` cùng giao dịch. HTTP kiểm tra rollback và tranh chấp. E2E thử lại sau khi mất phản hồi `201`. |
| FR-12, AC-17/19/22 | UC-06 A1/A4/E10, D04-DR-37/38/42, D08 updates/evidence | Danh sách, chi tiết, bổ sung và chứng từ có quyền sở hữu. HTTP kiểm tra giới hạn đồng thời và rollback. E2E kiểm tra lịch sử và tải lại đúng byte. |
| FR-13, AC-22 | UC-06 bước 6/10/11, D04-DR-30/31/38/40, WF-03, SEQ-03 | ADMIN tiếp nhận, yêu cầu bổ sung, phân công theo ID, ghi căn cứ kết quả và đóng. Khóa ticket trước cập nhật. Dùng fixture đã xác nhận chuyển tiếp trong test. |
| FR-14, AC-20/21/23 | UC-06 A2/A3/E4–E8, D04-DR-32–36/39/41, D08 | Ghi phản hồi đã xác minh và chống trùng theo ticket. Policy forwarding đã có. Hai endpoint chuyển tiếp chờ các quyết định bên dưới. |
| SI-10, FR-08 | D01 Scope, D08 `admin/shipments`, `integration-issues`, `dashboard` | Giám sát và đếm từ PostgreSQL. Booking `UNKNOWN` được tách riêng. HTTP và E2E kiểm tra dữ liệu thật và DTO đã lọc. |
| Xác minh booking `UNKNOWN` | UC-02/03, D08 `booking-verifications`, TEAM_HANDOVER | Frontend đã nối hai operation của Giang. Test giao diện và request dùng mock. Hai operation không thuộc Backend trong PR này. |

## Trạng thái 14 API

Các đường dẫn dùng prefix `/api/v1`. `HTTP` là Nest test app với guard thật và PostgreSQL 16 riêng. `E2E` là Edge chạy các page API mode qua Vite và cùng loại Nest test app trên database riêng. Hai tầng test độc lập.

| Operation | Backend | Frontend / phạm vi nghiệm thu |
|---|---|---|
| `POST /complaints` | Xong | UI tạo ticket và retry có cùng key. HTTP và E2E. |
| `GET /complaints` | Xong | Danh sách USER, phân trang, cách ly owner. HTTP và E2E. |
| `GET /complaints/{id}` | Xong | Chi tiết, lịch sử, metadata chứng từ. HTTP và E2E. |
| `POST /complaints/{id}/updates` | Xong | Bổ sung khi `WAITING_CUSTOMER`. HTTP và E2E. |
| `POST /complaints/{id}/evidence` | Xong | Multipart, giới hạn dung lượng/số lượng, storage riêng. HTTP và E2E. |
| `GET /complaints/{id}/evidence/{evidenceId}` | Xong | HTTP và E2E tải được file bằng adapter thử nghiệm. App chính cần Blob client dùng chung. |
| `GET /admin/complaints` | Xong | Lọc `status`, phân trang, ADMIN. HTTP và E2E. |
| `POST /admin/complaints/{id}/actions` | Xong | HTTP kiểm tra phân công theo ID ADMIN và chuyển trạng thái. E2E kiểm tra tiếp nhận, yêu cầu bổ sung, giải quyết và đóng. UI phân công chờ danh sách ADMIN. |
| `POST /admin/complaints/{id}/forward` | Pending | Chưa đăng ký route. Cần capability, quyền thật và triển khai `CarrierSupportGateway` cho GHN. |
| `POST /admin/complaints/{id}/manual-forward` | Pending | Chưa đăng ký route. `ManualForwardInput` thiếu cách phân loại kết quả và `recordManualForward()` trả `void`. |
| `POST /admin/complaints/{id}/carrier-updates` | Xong | HTTP kiểm tra chống trùng, E2E ghi nhận và dùng phản hồi hợp lệ làm căn cứ. |
| `GET /admin/shipments` | Xong | Danh sách và phân trang theo OpenAPI. HTTP và E2E. |
| `GET /admin/integration-issues` | Xong | Báo giá, booking, tracking và complaint có lỗi ghi nhận. HTTP và E2E. |
| `GET /admin/dashboard` | Xong | Bốn KPI toàn thời gian từ DB. HTTP và E2E. |

## Năm màn hình và tích hợp

| Route | Export | Điểm tích hợp |
|---|---|---|
| `/app/khieu-nai` | `features/complaints/ComplaintsPage.tsx` → `ComplaintsPage` | Đọc `?shipmentId=<DbId>` từ màn hình vận đơn hoặc dùng `GET /shipments` khi module Shipment được đăng ký. E2E dùng `shipmentId` từ liên kết và vận đơn thật trong fixture. |
| `/admin/khieu-nai` | `features/admin/AdminComplaintsPage.tsx` → `AdminComplaintsPage` | Cần nguồn danh sách ADMIN cho bộ chọn. Chức năng chuyển tiếp hiển thị pending. |
| `/admin` | `features/admin/AdminDashboardPage.tsx` → `AdminDashboardPage` | Dùng `GET /admin/dashboard`. |
| `/admin/van-don` | `features/admin/AdminShipmentsPage.tsx` → `AdminShipmentsPage` | Chi tiết và xác minh phụ thuộc `GET /admin/shipments/{id}` và `POST /admin/shipments/{id}/booking-verifications` của Giang. |
| `/admin/tich-hop` | `features/admin/AdminIntegrationPage.tsx` → `AdminIntegrationPage` | Chỉ có `page` và `pageSize` theo contract. Tracking chỉ phản ánh lỗi còn trong bản ghi hiện tại. |

1. Nhóm trưởng đăng ký `ComplaintsModule`, `AdminMonitoringModule` và `AdminDashboardModule` vào `imports` của `backend/src/app.module.ts`. Giữ prefix, global guards, validation, exception filter và serializer chung.
2. Thay các route placeholder tương ứng trong `frontend/src/routes/router.tsx`. Giữ `PortalLayout` và `QueryClientProvider` chung. Điều chỉnh nhãn demo của layout khi bật ứng dụng thật.
3. Auth cung cấp `session={{ userId, sessionKey }}` và kết nối bearer token qua `setAuthTokenProvider`. `sessionKey` là định danh phiên đổi theo đăng nhập, không chứa token. Feature phân vùng query theo mode, phiên và người dùng. Bản ghi idempotency theo tài khoản và tab chỉ lưu key cùng fingerprint, không lưu nguyên văn mô tả.
4. HTTP client chung cần thêm phương thức Blob dùng cùng base URL, bearer, timeout, abort và xử lý lỗi với JSON client. Truyền callback đó dưới tên `downloadBlob` vào `ComplaintsPage` và `AdminComplaintsPage`. Multipart hiện dùng `FormData` và để browser sinh boundary. Adapter Blob trong `preview.html` chỉ bật cho E2E dev localhost.
5. Đặt `COMPLAINT_EVIDENCE_DIR` thành đường dẫn tuyệt đối ngoài repository. Chỉ tài khoản backend được quyền đọc ghi và thư mục không được phục vụ công khai. File lưu theo UUID do server sinh. Giao dịch thất bại trước commit sẽ dọn file. Nếu mất kết nối quanh thời điểm commit, cần đối chiếu các file mồ côi với `complaint_evidence.storage_key` trước khi dọn.

Với API mode, cấu hình `VITE_API_BASE_URL` và cho phép origin thực của Frontend trong `CORS_ORIGINS` của Backend. Dùng dữ liệu phân quyền thật cho nghiệm thu sau khi tích hợp.

## Chạy kiểm thử

Dùng Node.js 24, dependency đã cài sẵn và một PostgreSQL 16 tạm liên kết loopback. Tạo các database thử nghiệm **trống và riêng** cho từng suite, tên `complaint_test_http` và `complaint_test_e2e`, vai trò test `complaint_test`. Mỗi lần chạy lại dùng database trống mới. Harness từ chối kết nối ngoài `127.0.0.1`, sai tên database hoặc database đã có người dùng. Dùng mật khẩu được tạo riêng cho container thử, không sử dụng `.env` dự án.

Trong `VIETGO/backend`, với PowerShell trên Windows:

```powershell
$env:DOTENV_CONFIG_PATH = 'NUL'
$env:COMPLAINT_TEST_DATABASE_URL = '<URL database thử nghiệm complaint_test_http>'
$env:DATABASE_URL = $env:COMPLAINT_TEST_DATABASE_URL
npm.cmd run db:deploy
node --import tsx --test src/modules/complaints/tests/*.test.ts src/modules/admin/tests/*.test.ts
npm.cmd run typecheck
npm.cmd run build
```

Đổi sang URL database thử nghiệm `complaint_test_e2e`, cập nhật lại `DATABASE_URL`, rồi chạy `npm.cmd run db:deploy` và:

```powershell
node --import tsx src/modules/complaints/tests/complaint.browser.mjs
```

Runner khởi tạo Nest trên cổng động và Vite tại `127.0.0.1:5187`. Mặc định sử dụng Microsoft Edge cài sẵn trên Windows. Có thể đặt `COMPLAINT_TEST_BROWSER` trỏ tới Chromium tương thích. Harness ký token ngắn hạn bằng khóa sinh riêng trong bộ nhớ và truyền phiên qua DevTools. Không tạo route đăng nhập test, không gọi carrier và không in token. E2E mô phỏng mất phản hồi ở trình duyệt sau khi Backend trả `201`, sau đó kiểm tra lần gửi lại trả `200` và DB chỉ còn một ticket. Trạng thái đã chuyển tiếp để thử chốt kết quả là fixture được ghi riêng trong DB thử nghiệm.

Trong `VIETGO/frontend`, chạy `npm.cmd test`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build`. Preview mock trên Vite dev tại `/src/features/admin/preview.html?screen=shop`. Dùng `complaints`, `dashboard`, `shipments` hoặc `integration` cho các màn hình còn lại. Build ứng dụng chính hiện vẫn dùng router chung, cho đến khi nhóm trưởng đăng ký các page.

Kết quả đợt review trên Node.js 24.24.0 và PostgreSQL 16:

| Bộ kiểm tra | Kết quả |
|---|---|
| Backend unit | 33 pass, 0 fail |
| HTTP / PostgreSQL | 9 pass, 0 fail theo Node Test Runner, gồm suite cha và 8 kịch bản |
| Frontend Vitest / Testing Library | 36 pass, 0 fail, gồm test UI mock và test request contract |
| Browser E2E / Nest / PostgreSQL | 6 kịch bản pass, 0 fail |
| Frontend lint, typecheck, build | Pass |
| Backend typecheck, build | Pass. Backend hiện không khai báo lệnh lint riêng. |

## Quyết định còn mở

- Xác minh quyền và payload GHN trước khi cung cấp gateway thật. Lệnh gửi phải có quyền giành nguyên tử, lưu `PENDING` trước lời gọi hãng và xác minh `UNKNOWN` trước khi thử lại.
- Chốt cách biểu diễn bằng chứng thủ công để phân biệt `SENT`, `FAILED` và `UNKNOWN`. Mã tham chiếu hoặc lời gọi `recordManualForward()` hoàn tất chưa xác nhận hãng đã tiếp nhận.
- Chốt cách phục hồi `WAITING_CARRIER` cho ticket đã `SENT` sau vòng bổ sung. Quy trình phục hồi cần dùng bằng chứng lần gửi cũ để tránh gửi trùng.
- D08 `/forward` minh họa `OPEN + UNKNOWN` cho HTTP `202`, trong khi WF-03/SEQ-03 giữ `IN_REVIEW`. Mẫu `/updates` có `toStatus: OPEN` dù bổ sung thông tin không đổi trạng thái. Application hiện lưu lịch sử bổ sung với `fromStatus` và `toStatus` là `null` theo D03.

## Nội dung PR dự thảo

**Tiêu đề** `feat(complaints-admin): triển khai khiếu nại, giám sát và kiểm thử full-stack`

- Thêm 12/14 API Complaint và Admin, cùng năm màn hình theo D08. Tách lưu ticket và chứng từ, áp dụng idempotency theo owner, khóa ticket khi ghi và lọc phản hồi theo contract.
- Bổ sung kiểm thử unit, HTTP với PostgreSQL và E2E Edge qua Nest và PostgreSQL. Kiểm tra retry mất phản hồi, phân quyền, chứng từ, lịch sử, trạng thái và thống kê.
- Thay đổi giới hạn trong các thư mục Complaint, Admin và Dashboard được giao. Hai endpoint chuyển tiếp chờ contract/capability. Đề nghị nhóm trưởng tích hợp AppModule, router, Auth, Blob client và cấu hình kho chứng từ theo các bước ở trên.
- Danh sách PR dự kiến có 44 file nguồn và tài liệu trong năm thư mục được giao. Git chưa stage file nào. Kiểm tra đường dẫn và mẫu credential không phát hiện `.env`, dependency, output build, Prisma generated code hoặc file chứng từ. Fixture dùng dữ liệu tổng hợp.
