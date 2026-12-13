# VietGo — báo cáo tổng hợp và hướng dẫn chạy local

**Chốt ngày 13/12/2026.** Tài liệu này là điểm đọc chính cho bản local hiện tại. Các ghi chú trong thư mục module và `reports/submissions` là lịch sử triển khai, không thay thế trạng thái dưới đây.

## 1. Dự án làm gì

VietGo là ứng dụng trung gian để shop nhập thông tin kiện hàng, xem báo giá vận chuyển, quản lý vận đơn và các quy trình theo dõi, RepeatBox, khiếu nại. Frontend dùng React/Vite; backend dùng NestJS/Prisma; dữ liệu nằm trong PostgreSQL. Git đang ở nhánh `main`, commit `5135ae8` khi lập báo cáo này.

## 2. Cấu hình local đã chốt

| Thành phần | Cấu hình đang dùng | Ý nghĩa |
| --- | --- | --- |
| GHN | Sandbox, `dev-online-gateway.ghn.vn` | Gọi API GHN thử nghiệm để tính phí; Shop ID và token nằm trong `.env.local`. |
| GHTK | Production, `services.giaohangtietkiem.vn` | Gọi API GHTK thật để tính phí; token nằm trong `.env.local`. |
| Backend + frontend | Chỉ dùng API hãng theo host đã cấu hình | Không còn công tắc chuyển sang mô phỏng trong bản chạy local. |
| Booking | Tạm chưa khả dụng | Backend từ chối trước khi tạo yêu cầu; giao diện hiển thị trạng thái cố định đến khi adapter GHN sandbox hoàn thành. |
| PostgreSQL | Localhost cổng `5434`, database `vietgo_demo` | Database phát triển đang hoạt động; có thể chứa dữ liệu demo cũ. |

**Một file cấu hình đang dùng:** [`.env.local`](./.env.local) ở thư mục gốc, được Git bỏ qua. Hai file `backend/.env.example` và `frontend/.env.example` chỉ là mẫu công khai, không chứa cấu hình đang dùng. Không chép token vào frontend, báo cáo, ảnh hoặc Git.

Catalog backend hiện là `backend/.env.hybrid-catalog.json` (file dữ liệu local, Git bỏ qua). Giao diện đọc `frontend/public/verified-addresses-hybrid.json`, chỉ gồm tên/mã khu vực công khai. Có **một** khu vực GHN sandbox được xác minh trong catalog: Phường Linh Trung, TP.HCM, mã GHN huyện 3695/phường 90737. Có **ba** khu vực GHTK production từ catalog cũ. Chưa có tuyến gửi–nhận chung được xác minh cho **cả hai hãng** trong cấu hình trộn này; không dùng số liệu ở hai tuyến khác nhau để kết luận so sánh giá.

Danh sách này không phải địa chỉ toàn quốc hay danh sách địa chỉ người dùng từng nhập. Chọn khu vực chỉ cung cấp mã hành chính cho adapter; người dùng vẫn phải nhập số nhà/đường ở ô địa chỉ chi tiết. Phản hồi báo giá không xác nhận kho, địa chỉ lấy hàng hay khả năng tạo đơn.

## 3. Mức độ hoàn thành cần báo cáo trung thực

| Chức năng | Trạng thái |
| --- | --- |
| Đăng ký/đăng nhập, lưu và xem báo giá | Đã có luồng ứng dụng và database. |
| GHN sandbox tính phí | Adapter có lệnh gọi HTTP; catalog local mới chỉ có một khu vực. Phiên cấu hình này chưa được chứng minh bằng kết quả báo giá GHN thành công. |
| GHTK production tính phí | Adapter có lệnh gọi HTTP; bằng chứng dự án trước đây có báo giá production trên tuyến được xác minh. Không suy ra mọi tuyến đều khả dụng. |
| So sánh hai giá trên cùng tuyến toàn quốc | **Chưa đạt**: thiếu danh mục địa chỉ/crosswalk đã xác minh cho cả hai hãng. |
| Tạo vận đơn hãng, tracking/COD/hủy thật | **Chưa đạt**: `createBooking`, tra cứu booking và tracking trong adapter live vẫn chưa triển khai. UI nghiệm thu đang khóa thao tác tạo đơn. |

Việc hoàn thiện địa chỉ toàn quốc cần nguồn danh mục cập nhật, ánh xạ độc lập GHN sandbox và GHTK production, kiểm chứng từng cặp mã/tuyến và xử lý khi hãng không phục vụ. Không gắn mã GHN production vào sandbox chỉ vì tên khu vực giống nhau.

## 4. Mở bản local để nghiệm thu

Máy cần Node.js 24.14.1–24.x, npm và PostgreSQL local. Mở PowerShell tại thư mục `VIETGO`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 status
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 db-status
```

Chỉ khi PostgreSQL chưa chạy, mở Docker Desktop rồi dùng `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database`. Máy hiện đã có database local ở cổng 5434; không cần tạo lại.

Mở thêm hai PowerShell và giữ chúng chạy:

```powershell
# Cửa sổ 1, tại VIETGO
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
```

```powershell
# Cửa sổ 2, tại VIETGO
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
```

Kiểm tra backend tại <http://127.0.0.1:3000/api/v1/health>, mở giao diện tại <http://127.0.0.1:5173/>. Vào `/dang-nhap` hoặc `/dang-ky`, sau đó `/app/tao-van-don`. Để thử GHN sandbox với catalog hiện tại, chọn Phường Linh Trung cho cả hai đầu và điền địa chỉ chi tiết; các khu vực còn lại chỉ có ánh xạ GHTK production. Trạng thái một hãng thất bại trong kết quả hiện tại thường là thiếu ánh xạ của hãng đó cho khu vực được chọn; ảnh giao diện một mình chưa đủ xác định lỗi token/API.

Khi thay `.env.local` hoặc catalog, dừng và chạy lại backend/frontend. Dừng mỗi cửa sổ bằng `Ctrl+C`. Nếu cổng 3000 hoặc 5173 đã được dùng bởi bản chạy cũ, dừng bản cũ trước để tránh xem cấu hình cũ trong bộ nhớ.

### Kiểm tra kỹ thuật không gọi hãng

```powershell
# Tại VIETGO: typecheck/build/backend DB status và lint/test/build frontend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 check
```

Các lệnh trên kiểm tra code/database hoặc test dùng dữ liệu kiểm thử; chúng không phải bằng chứng API hãng trả giá trong phiên hiện tại. Để nghiệm thu API thật, lưu riêng thời điểm, đầu vào đã che thông tin cá nhân, trạng thái từng hãng, giá, mã quote/rate và bằng chứng database; không ghi token.

## 5. Cây thư mục cần biết

```text
VIETGO/
├─ .env.local                         # Một cấu hình local đang dùng; Git bỏ qua
├─ BAO_CAO_DU_AN.md                   # Báo cáo + hướng dẫn chính
├─ README.md                          # Điểm vào ngắn
├─ scripts/local.ps1                  # Nạp cấu hình và chạy database/backend/frontend
├─ backend/
│  ├─ src/config/env.service.ts       # Đọc và kiểm tra biến môi trường
│  ├─ src/integrations/carriers/      # Adapter GHN, GHTK và catalog
│  ├─ src/modules/                    # Auth, quotes, shipments, tracking, repeatbox, complaints, admin
│  ├─ prisma/                         # Schema, migration, seed
│  ├─ compose.yaml                    # PostgreSQL Docker
│  └─ .env.hybrid-catalog.json        # Ánh xạ địa chỉ local; Git bỏ qua
├─ frontend/
│  ├─ src/routes/router.tsx           # Route của ứng dụng
│  ├─ src/features/                   # Màn hình theo nghiệp vụ
│  ├─ src/services/api-client.ts      # HTTP client
│  └─ public/verified-addresses-hybrid.json # Danh sách chọn khu vực local
├─ docs/                              # D01–D08: đặc tả nghiệp vụ, dữ liệu và API
├─ references/                        # Tài liệu tham chiếu
├─ tests/                             # Kịch bản kiểm tra ngoài module
└─ reports/                           # Bằng chứng, ảnh và lịch sử nộp bài
```

Các file `HANDOVER`, `ACCEPTANCE`, `NI_*`, `LIVE_*` trong module Quotes ghi lịch sử từng nhánh/lần thử. Giữ chúng để truy vết bằng chứng và liên kết cũ; **không dùng chúng làm hướng dẫn chạy bản local hiện hành**. Những lệnh cũ dựa vào `CARRIER_MODE`, `VITE_API_MODE` hoặc script `next/handoff.mts` đã ngừng hỗ trợ sau đợt dọn dẹp này. `TEAM_HANDOVER.md` là phân công nhóm, còn D01–D08 là đặc tả thiết kế, nên không gộp vào báo cáo vận hành này.

## 6. Việc còn lại trước khi chốt nghiệm thu toàn quốc

1. Xây danh mục địa chỉ toàn quốc có nguồn và phiên bản rõ ràng.
2. Xác minh mã khu vực, kho gửi và dịch vụ cho GHN sandbox; xác minh ánh xạ GHTK production tương ứng trên cùng tuyến.
3. Bổ sung ràng buộc môi trường của quote/rate để không dùng giá production tạo đơn sandbox.
4. Triển khai và nghiệm thu adapter tạo đơn GHN sandbox; xác minh mã đơn, idempotency, timeout/UNKNOWN, tracking/COD/hủy theo quyền API thật.

Cho tới khi các mục này hoàn thành, báo cáo chỉ nên kết luận **hệ thống đã kết nối luồng báo giá giới hạn**, chưa kết luận hỗ trợ địa chỉ toàn quốc hoặc tạo vận đơn hãng.
