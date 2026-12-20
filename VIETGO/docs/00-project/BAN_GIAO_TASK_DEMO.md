# VietGo — Tài liệu Bàn giao Task & Hướng dẫn Chạy Demo (15/12/2026)

Tài liệu này tổng hợp tình trạng mã nguồn hiện tại, hướng dẫn cài đặt/chạy local trên máy mới, và bảng phân chia công việc chi tiết cho **5 thành viên** để hoàn thiện bản Demo theo đúng phạm vi đã chốt (**GHN Sandbox + GHTK Production cho báo giá; GHN Sandbox cho Booking/Tracking/COD/RepeatBox/Khiếu nại**).

---

## 1. Tiến độ dự án & Tình trạng code hiện tại

| Phân hệ / Nghiệp vụ | Trạng thái hiện tại | Chi tiết kỹ thuật đã có & phần còn thiếu |
| --- | --- | --- |
| **Nền tảng, Auth & Điều hướng** | **Đã hoàn thiện** | - PostgreSQL 16 (`vietgo_demo`, cổng `5434`), Prisma schema + migration + seed.<br>- Auth JWT thật (`/dang-nhap`, `/dang-ky`, phân quyền `USER` / `ADMIN`).<br>- Đã cập nhật Menu USER (nút CTA *Tạo vận đơn*, *Tổng quan*, nhóm *Vận chuyển*, nhóm *Gửi định kỳ*, nhóm *Hỗ trợ*, *Tài khoản*, *Đăng xuất*), Menu ADMIN (*Tổng quan*, *Vận đơn*, *Tích hợp hãng*, *Khiếu nại*, *Đăng xuất*), sửa breadcrumb route con và dọn file thừa. |
| **UC-01 Báo giá (`quotes`)** | **Đã chạy thật** | - **GHN Sandbox:** Đã có script sync toàn quốc 34 tỉnh/3.321 phường mới + 63 tỉnh/724 huyện/11.981 phường cũ (`sync-sandbox.mjs`, tổng 15.302 phường).<br>- **GHTK Production:** Hỗ trợ runtime resolver (`/open/api/v1/address/parse-address`) + mapping tĩnh.<br>- Backend & Frontend đã lấy và so sánh được giá thật từ cả 2 hãng. |
| **UC-02 Booking (`shipments`)** | **Đang khóa (`503`)** | - Đã có đầy đủ schema DB, `ShipmentsModule` (idempotency `bookingKey`, `PENDING/SUCCESS/FAILED`), `BookingFlow.tsx` và `ShipmentDetailPage.tsx`.<br>- **Còn thiếu:** `GhnAdapter` chưa triển khai `createBooking()` và `findBooking()`; `shipments.service.ts` đang chặn trả `503 BOOKING_UNAVAILABLE`; UI đang khóa nút tạo đơn. |
| **UC-03 Tracking & UC-04 COD (`tracking`)** | **Chưa nối live** | - Đã có `TrackingModule` (endpoint `/tracking`, `/tracking/events`, `/tracking/refresh`, `/cod`) và `TrackingPage.tsx`, `ShipmentDetailPage.tsx`.<br>- **Còn thiếu:** Nối API lấy trạng thái/lịch sử và COD từ **GHN Sandbox** vào `GhnAdapter` để refresh dữ liệu thật theo vận đơn đã book. |
| **UC-05 RepeatBox (`repeatbox`)** | **Khung đã có, chờ nối Booking** | - Đã có `RepeatBoxModule` (templates, plans, occurrences) và `RepeatBoxPage.tsx` kèm luồng chuyển sang `/app/tao-van-don?occurrenceId=...`.<br>- **Còn thiếu:** Hoàn thiện UX 3 tab (*Kỳ gửi hàng, Kế hoạch, Mẫu gửi hàng*), rà soát chặn tạo đơn trùng khi kỳ đang `PENDING/UNKNOWN/SUCCESS`, và test đầu cuối sau khi Booking GHN Sandbox mở khóa. |
| **UC-06 Khiếu nại & Admin (`complaints`, `admin`)** | **Khung đã có, cần nối & kiểm chứng** | - Đã có `ComplaintsModule`, `AdminDashboardModule`, `AdminMonitoringModule` và các màn hình `ComplaintsPage`, `AdminComplaintsPage`, `AdminShipmentsPage`, `AdminIntegrationPage`, `AdminDashboardPage`.<br>- **Còn thiếu:** Kiểm chứng/nối GHN Ticket API (hoặc chuyển thủ công có căn cứ khi thiếu quyền), rà luồng `Chi tiết vận đơn → Tạo ticket → Upload chứng từ → Admin xử lý`, và chức năng Admin xác minh booking `UNKNOWN`. |

---

## 2. Hướng dẫn mở và chạy hệ thống trên máy mới

### Yêu cầu môi trường
- **Node.js** `>= 24.14.1 < 25` và `npm`
- **Docker Desktop** (hoặc PostgreSQL 16 local chạy cổng `5434`)

### Các bước cài đặt & khởi chạy (tại thư mục `VIETGO/`)

1. **Tạo file cấu hình `.env.local`:**
   - Nhận file cấu hình riêng tư (`.env.handover.local`) từ nhóm trưởng và copy vào `VIETGO/.env.local` *(tuyệt đối không đưa `.env.local` lên Git)*.
   - Nếu tự cấu hình từ đầu: copy `VIETGO/.env.example` thành `VIETGO/.env.local` và điền `POSTGRES_PASSWORD`, `JWT_SECRET`, `GHN_TOKEN` (Sandbox), `GHN_SHOP_ID` (Sandbox), `GHTK_TOKEN` (Production).

2. **Cài dependencies, bật Database & đồng bộ danh mục GHN Sandbox:**
   ```powershell
   # Cài package
   cd backend; npm ci; cd ..
   cd frontend; npm ci; cd ..

   # Bật PostgreSQL container (cổng 5434) và chạy migration + seed
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database
   cd backend; npm run db:deploy; npm run db:seed; cd ..

   # Nếu đã nhận catalog hybrid đúng phiên bản thì bỏ qua bước này.
   # Đồng bộ danh mục 34 tỉnh mới + 63 tỉnh cũ từ GHN Sandbox (tạo backend/.env.hybrid-catalog.json)
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 sync-sandbox
   # Chỉ dùng khi DB phát triển mới đã seed và cần thêm dịch vụ báo giá
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 quote-services
   ```

3. **Chạy Backend và Frontend (mở 2 cửa sổ PowerShell tại `VIETGO/`):**
   ```powershell
   # Cửa sổ 1: Backend (http://127.0.0.1:3000/api/v1)
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
   ```
   ```powershell
   # Cửa sổ 2: Frontend (http://127.0.0.1:5173/)
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
   ```

4. **Kiểm tra nhanh:**
   - Health check backend: `http://127.0.0.1:3000/api/v1/health` → `{"status":"ok","database":"up"}`
   - Giao diện web: `http://127.0.0.1:5173/` (`/dang-nhap` hoặc `/dang-ky` → `/app/tao-van-don`)
   - Kiểm tra kỹ thuật không gọi hãng: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 check`

---

## 3. Phân chia task chi tiết cho 5 thành viên

> **Quy tắc phối hợp chung:**
> - Mỗi người làm trên một nhánh riêng (vd: `feat/booking-ghn`, `feat/tracking-cod`, `feat/repeatbox`, `feat/complaints-admin`), **không sửa chéo** file layout/menu chung (`navigation.ts`, `PortalLayout.tsx`, `router.tsx`) nếu chưa thống nhất với nhóm trưởng.
> - **Thứ tự ưu tiên:** Thành viên 2 mở khóa được **Booking GHN Sandbox** trước để Thành viên 3, 4, 5 có mã vận đơn GHN Sandbox thật để test đầu cuối.

---

### Thành viên 1 (Nhóm trưởng): UC-01 Báo giá, Tích hợp chung & Review ghép code
- **Nhánh đề xuất:** `main` / `chore/quotes-integration`
- **Code đã có:**
  - Backend: `backend/src/modules/quotes/`, `backend/src/integrations/carriers/ghn/ghn.adapter.ts`, `ghtk/`, `backend/src/modules/quotes/catalog/sync-sandbox.mjs`
  - Frontend: `frontend/src/features/quotes/` (`QuotesPage.tsx`, `AddressSelector.tsx`, `QuoteComparison.tsx`, `address-catalog.ts` qua API /address-catalog/{level})
- **Công việc cần làm:**
  - **Backend:** Giữ ổn định `GhnAdapter.getRates`, `GhtkAdapter`, `sync-sandbox.mjs`; hỗ trợ thành viên khi dùng chung `GhnAdapter`.
  - **Frontend:** Rà soát UI-04/UI-05 (hiển thị lệch giá/hết hạn 15 phút, validation SĐT VN `0/+84`, xử lý trường hợp 1 hãng lỗi / 2 hãng lỗi / mixed lỗi + không có dịch vụ, ẩn/cảnh báo rõ GHTK chỉ dùng để báo giá trong demo).
  - **Quản lý chung:** Review PR của 4 thành viên còn lại, kiểm tra không rò rỉ token/secret trước khi merge.
- **Tiêu chí nghiệm thu:**
  - `POST /api/v1/quotes` trả giá thật từ GHN Sandbox trên cả hệ Mới (34 tỉnh) và hệ Cũ (63 tỉnh); tuyến có hỗ trợ (vd: Phường Thủ Đức → Phường Ba Đình) trả về giá cả 2 hãng.
  - Sửa input sau khi báo giá tự động hủy chọn rate cũ; rate quá 15 phút bị chặn chọn booking.
  - Toàn bộ unit test `quotes` backend & frontend đạt 100%.

---

### Thành viên 2: UC-02 Booking (Tạo vận đơn trên GHN Sandbox)
- **Nhánh đề xuất:** `feat/booking-ghn-sandbox`
- **Code đã có:**
  - Backend: `backend/src/modules/shipments/` (`shipments.service.ts`, `shipments.repository.ts`, `shipments.controller.ts`), `backend/src/integrations/carriers/ghn/ghn.adapter.ts`
  - Frontend: `frontend/src/features/shipments/` (`BookingFlow.tsx`, `ShipmentRoutes.tsx`, `booking-confirmation.ts`)
- **Công việc cần làm:**
  - **Backend:**
    - Triển khai `createBooking()` và `findBooking()` trong `GhnAdapter` gọi API tạo đơn / tra cứu đơn của **GHN Sandbox** (`dev-online-gateway.ghn.vn`), hỗ trợ cả địa chỉ mới (`v3` / `is_new_*_address`) lẫn địa chỉ cũ (`districtId`/`wardCode`).
    - Mở điều kiện chặn `BOOKING_UNAVAILABLE` trong `shipments.service.ts` cho GHN Sandbox (chỉ chặn GHTK hoặc khi adapter thực sự không khả dụng).
    - Đảm bảo `bookingKey` (UUID) giữ nguyên tính idempotent: gửi lại cùng `bookingKey` trả về đơn hiện hữu, không tạo trùng đơn trên GHN Sandbox.
  - **Frontend:**
    - Mở khóa nút xác nhận đặt đơn trong `BookingFlow.tsx` cho các rate GHN Sandbox hợp lệ (giữ khóa với rate GHTK hoặc rate hết hạn).
    - Hoàn thiện 3 trạng thái kết quả UI-06: `SUCCESS` (hiện mã VietGo + mã vận đơn GHN, nút *Xem chi tiết* / *Tạo đơn mới*), `FAILED` (hiển thị lý do, cho quay lại sửa/chọn lại), `PENDING/UNKNOWN` (hướng dẫn kiểm tra trạng thái, không tự retry).
- **Tiêu chí nghiệm thu:**
  - Chọn rate GHN Sandbox → xác nhận tạo đơn thành công (`HTTP 201`), nhận được `carrierTrackingCode` thật từ GHN Sandbox và lưu vào bảng `shipments` trong PostgreSQL.
  - F5/bấm xác nhận lại với cùng `bookingKey` không tạo đơn thứ 2 trên GHN.
  - Rate GHTK hoặc rate hết hạn bị từ chối trước khi gọi `createBooking`.

---

### Thành viên 3: UC-03 Tracking & UC-04 COD (GHN Sandbox)
- **Nhánh đề xuất:** `feat/tracking-cod-ghn`
- **Code đã có:**
  - Backend: `backend/src/modules/tracking/`, `backend/src/integrations/carriers/ghn/ghn.adapter.ts`
  - Frontend: `frontend/src/features/shipments/` (`ShipmentsPage.tsx`, `ShipmentDetailPage.tsx`), `frontend/src/features/tracking/TrackingPage.tsx`
- **Công việc cần làm:**
  - **Backend:**
    - Triển khai hàm lấy chi tiết/trạng thái đơn và lịch sử sự kiện từ GHN Sandbox (`/shiip/public-api/v2/shipping-order/detail`) vào `GhnAdapter` để phục vụ `/tracking` và `/tracking/refresh`.
    - Chuẩn hóa mapping trạng thái vận đơn theo state machine D06 (`WAITING_PICKUP → PICKED_UP → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED` và các trạng thái ngoại lệ), đảm bảo terminal state không tự đảo ngược và khi refresh lỗi phải giữ nguyên dữ liệu cũ.
    - Trả dữ liệu COD (`/cod`) phân biệt rõ `dataStatus` (`NOT_APPLICABLE`, `PENDING`, `AVAILABLE`, `UNSUPPORTED`, `ERROR`), không suy diễn đã thu COD chỉ từ trạng thái `DELIVERED`.
  - **Frontend:**
    - Rà lại UI-07..09 (*Danh sách vận đơn* có tìm mã/lọc trạng thái/phân trang, *Chi tiết vận đơn*, *Theo dõi*, *COD*).
    - Đảm bảo khi mở *Theo dõi* hoặc *COD* từ *Chi tiết vận đơn*, route tự nhận `shipmentId` và tải luôn dữ liệu, không bắt người dùng chọn lại.
- **Tiêu chí nghiệm thu:**
  - Với một đơn vừa tạo từ GHN Sandbox, bấm **Làm mới tracking** cập nhật được trạng thái thật từ GHN Sandbox (hiển thị nguồn và mốc thời gian cập nhật); nếu tắt mạng/lỗi API vẫn giữ nguyên lịch sử cũ.
  - Mở từ *Chi tiết vận đơn* sang *Theo dõi* / *COD* hiển thị đúng đơn đang xem.

---

### Thành viên 4: UC-05 RepeatBox (Gửi định kỳ)
- **Nhánh đề xuất:** `feat/repeatbox`
- **Code đã có:**
  - Backend: `backend/src/modules/repeatbox/` (`repeatbox.service.ts`, `repeatbox.dto.ts`, `repeatbox-calendar.ts`)
  - Frontend: `frontend/src/features/repeatbox/` (`RepeatBoxPage.tsx`, `repeatbox.service.ts`), `frontend/src/features/shipments/ShipmentRoutes.tsx` (`OccurrenceShipmentFlow`)
- **Công việc cần làm:**
  - **Backend:**
    - Kiểm tra logic sinh bản nháp kỳ đến hạn (`DRAFT_READY`) cho lịch `WEEKLY` / `MONTHLY` (theo múi giờ `Asia/Ho_Chi_Minh`, tháng thiếu ngày dùng ngày cuối).
    - Kiểm tra ràng buộc: kỳ có booking `PENDING/UNKNOWN/SUCCESS` không được tạo booking mới hoặc ghi đè `shipmentId`; chỉ liên kết `SHIPMENT_CREATED` khi booking `SUCCESS`.
  - **Frontend:**
    - Hoàn thiện 3 tab trên `RepeatBoxPage.tsx`: **Kỳ gửi hàng**, **Kế hoạch**, **Mẫu gửi hàng**; kiểm tra các nút *Bỏ qua kỳ*, *Tạm dừng / Tiếp tục kế hoạch*, *Sửa bản nháp*.
    - Kiểm tra nút chuyển từ bản nháp đến hạn sang `/app/tao-van-don?occurrenceId=...` → Báo giá mới → Booking GHN Sandbox → tự cập nhật trạng thái kỳ thành `SHIPMENT_CREATED` và có link tới *Chi tiết vận đơn*.
- **Tiêu chí nghiệm thu:**
  - Tạo được Mẫu gửi hàng → Tạo Kế hoạch định kỳ → Sinh kỳ `DRAFT_READY` → Mở sang Tạo vận đơn (tự điền sẵn thông tin từ bản nháp) → Lấy báo giá & tạo đơn GHN Sandbox thành công → Kỳ chuyển sang `SHIPMENT_CREATED`.
  - Sửa mẫu/lịch không làm hỏng các kỳ đã phát sinh trước đó; kỳ đang `PENDING/UNKNOWN` bị chặn tạo đơn mới.

---

### Thành viên 5: UC-06 Khiếu nại & Cổng Quản trị (Admin)
- **Nhánh đề xuất:** `feat/complaints-admin`
- **Code đã có:**
  - Backend: `backend/src/modules/complaints/`, `backend/src/modules/admin-dashboard/`, `backend/src/modules/admin-monitoring/`
  - Frontend: `frontend/src/features/complaints/ComplaintsPage.tsx`, `frontend/src/features/admin/` (`AdminDashboardPage.tsx`, `AdminShipmentsPage.tsx`, `AdminIntegrationPage.tsx`, `AdminComplaintsPage.tsx`)
- **Công việc cần làm:**
  - **Backend:**
    - Kiểm tra quyền/API tạo ticket của GHN Sandbox (`/shiip/public-api/v2/ticket/create` hoặc tương đương); nếu có quyền thì nối vào `GhnAdapter`, nếu tài khoản Sandbox không cấp quyền thì ghi nhận chuyển thủ công (`MANUAL`) kèm kênh, thời gian, căn cứ theo đúng spec.
    - Kiểm chứng luồng upload chứng từ (`PDF/JPG/JPEG/PNG`, tối đa 5.000.000 byte/file, 5 file/ticket), tải chứng từ qua API có kiểm tra quyền (không dùng URL công khai), và các bước chuyển trạng thái Admin (`OPEN → IN_REVIEW → WAITING_CARRIER / WAITING_CUSTOMER → RESOLVED/REJECTED → CLOSED`).
    - Kiểm tra API Admin xác minh booking `UNKNOWN` (chỉ tra cứu hoặc ghi bằng chứng, không gọi `createBooking`) và thống kê thật trên `AdminDashboardModule`.
  - **Frontend:**
    - Kiểm tra luồng Shop: từ *Chi tiết vận đơn* bấm tạo khiếu nại → tự điền vận đơn → tạo ticket (với `Idempotency-Key` ổn định) → upload chứng từ (nếu upload lỗi vẫn giữ ticket đã tạo và cho upload lại).
    - Hoàn thiện 4 màn Admin: *Tổng quan* (số liệu thật từ DB, ghi nhãn nếu có dữ liệu mock), *Vận đơn* (lọc & xác minh `UNKNOWN`), *Tích hợp hãng* (xem tình trạng API/lỗi), *Khiếu nại* (chỉ bật nút hành động hợp lệ theo trạng thái ticket và `ForwardingStatus`).
- **Tiêu chí nghiệm thu:**
  - Shop tạo được ticket khiếu nại từ chi tiết một vận đơn GHN Sandbox, upload file chứng từ thành công và xem lại được file qua API có xác thực.
  - Admin đăng nhập vào `/admin` xử lý được ticket qua các bước hợp lệ, xem được tình trạng API/lỗi tích hợp và xác minh được một ca booking `UNKNOWN` mà không tạo đơn trùng.

