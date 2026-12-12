# VietGo

VietGo là nền tảng trung gian giúp shop và người gửi tại Việt Nam so sánh, tạo và theo dõi vận đơn của GHN và GHTK tại một nơi. VietGo không trực tiếp vận chuyển hàng hoặc thực hiện đối soát, chuyển tiền COD.

**Nền tảng ban đầu:** M01–M03 đã có frontend foundation, Design System và HTTP client. Database Foundation đã có PostgreSQL 16, Prisma 7.10.1, migration, seed và smoke test. M04 bổ sung NestJS Backend Foundation và health endpoint. M05 chốt phân công module, chủ sở hữu API và quy trình Git trong [TEAM_HANDOVER.md](./TEAM_HANDOVER.md); chưa triển khai thêm nghiệp vụ. Xem hướng dẫn bản tích hợp ở phần chạy demo bên dưới.

## Chạy bản demo tích hợp

Dùng cơ sở dữ liệu phát triển riêng. Bản demo lưu tài khoản, vận đơn, lịch sử tracking, lịch gửi RepeatBox và ticket vào PostgreSQL. Chế độ demo mô phỏng phản hồi của hai hãng. Backend không chuyển sang mô phỏng khi tích hợp thật gặp lỗi.

1. Trong `backend/`, tạo `.env` từ `.env.example`. Điền `DATABASE_URL`, `JWT_SECRET` và `CORS_ORIGINS=http://127.0.0.1:5173`. Đặt `CARRIER_MODE=demo`. Để đính kèm chứng từ, đặt `COMPLAINT_EVIDENCE_DIR` bằng một đường dẫn tuyệt đối nằm ngoài thư mục repo.
2. Nếu cần trình bày màn hình CSKH, đặt thêm `DEMO_ADMIN_EMAIL` với đuôi `@example.invalid` và `DEMO_ADMIN_PASSWORD` dài ít nhất 12 ký tự trong `.env`. Lệnh seed chỉ tạo hoặc cập nhật tài khoản ADMIN demo và không nâng quyền tài khoản Shop.
3. Khởi động PostgreSQL, cài package và chuẩn bị dữ liệu trong `backend/`.

   ```sh
   docker compose up -d --wait postgres
   npm ci
   npm run db:generate
   npm run db:deploy
   npm run db:seed
   npm run db:seed:demo
   npm run build
   npm start
   ```

4. Trong `frontend/`, tạo `.env` từ `.env.example` với `VITE_API_MODE=api`, `VITE_CARRIER_DEMO=1` và `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`. Chạy `npm ci` và `npm run dev`. Mở <http://127.0.0.1:5173/>, đăng ký một tài khoản Shop và đăng nhập.

### Kịch bản trình bày

- **Shop.** Tạo vận đơn bằng dữ liệu minh họa điền sẵn, lấy hai báo giá, chọn dịch vụ và xác nhận. Xem danh sách hoặc chi tiết vận đơn. Trong lịch sử vận chuyển, nút **Mô phỏng cập nhật tiếp theo** phát từng sự kiện. Sau khi đã giao, một lần cập nhật riêng phát sự kiện COD demo.
- **RepeatBox.** Lưu mẫu gửi, chọn lịch trùng ngày demo và mở danh sách kỳ gửi. Hệ thống tạo một bản nháp cho kỳ đến hạn. Shop lấy báo giá và xác nhận tạo vận đơn từ bản nháp. Có thể sửa bản nháp, bỏ qua kỳ hoặc tạm dừng lịch.
- **Khiếu nại.** Shop mở ticket từ chi tiết vận đơn và thêm chứng từ thử nghiệm. CSKH đăng nhập ở một cửa sổ khác, tiếp nhận ticket, ghi nhận chuyển tiếp thủ công và cập nhật phản hồi. Với kịch bản demo, ghi rõ kênh và phản hồi là mô phỏng.

Chế độ tích hợp hãng dùng `CARRIER_MODE=live` và `VITE_CARRIER_DEMO=0`. Báo giá thật cần cấu hình tài khoản, kho, dịch vụ và mã địa chỉ đã kiểm chứng của từng hãng theo bàn giao UC-01. Tạo vận đơn, truy vấn tracking/COD và GHN Ticket API thật vẫn chờ quyền, thông tin tài khoản và kiểm thử với hãng.

## Công nghệ

- **Frontend hiện có:** React 19, TypeScript 5.9, Vite 8, Tailwind CSS 4, shadcn/ui convention, React Router, TanStack Query, React Hook Form, Zod và Lucide React. Phiên bản chính xác có trong [package.json](./frontend/package.json) và [package-lock.json](./frontend/package-lock.json).
- **Backend Foundation:** NestJS 11, TypeScript 5.9, PostgreSQL 16, Prisma 7.10.1, REST API `/api/v1` và Swagger UI đọc trực tiếp OpenAPI Contract v1.0.0; Modular Monolith, Layered Architecture và Carrier Adapter.

## Cài đặt và chạy frontend

Yêu cầu: Node.js `>=24.14.1 <25` theo cấu hình dự án; môi trường đã kiểm tra dùng Node 24.14.1 và npm 11.11.0.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Mở <http://127.0.0.1:5173/>. Trên macOS/Linux hoặc shell hỗ trợ, dùng `npm` thay cho `npm.cmd`. Nếu cổng 5173 đang được dùng: `npm.cmd run dev -- --port 5174`. Dừng bằng `Ctrl+C`.

Mặc định ứng dụng chạy ở chế độ mock, không cần tạo file môi trường. Khi cần cấu hình, sao chép [frontend/.env.example](./frontend/.env.example) thành `frontend/.env`:

```dotenv
VITE_API_MODE=mock
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Đổi `VITE_API_MODE=api` khi backend và contract đã sẵn sàng, rồi khởi động lại Vite. API lỗi sẽ được báo lỗi, không tự chuyển sang mock. Ví dụ tại `/design-system` hiện chỉ có dữ liệu mock: ở API mode, nó báo contract chưa được xác nhận. Các biến `VITE_*` là public và có thể xuất hiện trong bundle: **không đặt token, mật khẩu hoặc secret vào đó**. Cách dùng service/client được giải thích trong [TEAM_HANDOVER.md](./TEAM_HANDOVER.md).

Các lệnh kiểm tra, chạy trong `frontend/`:

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Preview production mặc định tại <http://127.0.0.1:4173/>. Khi triển khai SPA trên hosting, cấu hình rewrite về `index.html` cho route giao diện và tách `/api` cho backend.

## Cài đặt và chạy backend local

Yêu cầu Node.js 24, npm và Docker Desktop. Chạy các lệnh sau trong `backend/` (PowerShell):

```powershell
cd backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up -d --wait postgres
npm.cmd ci
npm.cmd run db:generate
npm.cmd run db:deploy
npm.cmd run start:dev
```

Trong `.env`, giữ `POSTGRES_USER`, `POSTGRES_DB`, `POSTGRES_PORT`, `POSTGRES_PASSWORD`, `DATABASE_URL` nhất quán; thay `JWT_SECRET` bằng chuỗi ngẫu nhiên ít nhất 32 byte. `JWT_ACCESS_TTL=1h` theo D08. `CORS_ORIGINS` là danh sách origin frontend, cách nhau bằng dấu phẩy. GHN/GHTK token và URL có thể để trống tới khi tài khoản hãng được xác minh; không đặt secret vào frontend hoặc Git. Docker Compose dùng [compose.yaml](./backend/compose.yaml) hiện có và cổng PostgreSQL local mặc định `127.0.0.1:5433`.

Kiểm tra <http://127.0.0.1:3000/api/v1/health> để xác nhận backend và database. Trong môi trường phát triển, <http://127.0.0.1:3000/api-docs> hiển thị **contract v1.0.0**, gồm cả endpoint nghiệp vụ chưa triển khai. Các lệnh tối thiểu khác:

```powershell
npm.cmd run typecheck
npm.cmd run build
npm.cmd start
npm.cmd run db:status
npm.cmd run db:smoke
```

`npm.cmd start` chạy bản build ở `dist/src/main.js`; dừng server bằng `Ctrl+C`. Seed chỉ cần chạy trên database phát triển khi muốn dữ liệu mẫu: `npm.cmd run db:seed`. Không chạy seed trên dữ liệu thật. M04 chỉ có endpoint `/health`; Swagger không sinh hoặc ghi đè [openapi.yaml](./docs/D08-architecture-api/openapi.yaml).

## Bắt đầu làm việc nhóm

Đọc [bảng phân công và 42 API có chủ trì](./TEAM_HANDOVER.md#5-phân-công-chính-thức-theo-module), D01/D02 và [D08 OpenAPI v1.0.0](./docs/D08-architecture-api/openapi.yaml) trước khi triển khai. Nhóm trưởng quản lý kiến trúc, Carrier Adapter, contract, file dùng chung và nghiệm thu. Khải làm Auth/User; Nhi làm Quotes; Giang làm Booking/Shipment; Nghi làm Tracking/COD; Tường làm RepeatBox; Hân làm Complaint/Admin. Giang triển khai backend xác minh booking UNKNOWN, Hân làm giao diện Admin. Nhóm hiện có bảy người theo phân công này.

`main` là nhánh tích hợp. Mỗi thành viên cập nhật `main`, tạo `feature/<module>-<viec>`, làm trong thư mục module được giao rồi mở Pull Request để nhóm trưởng review và merge; không push trực tiếp lên `main`. Những thay đổi D08, Prisma Schema/migration, Design System, router, app module, package và lockfile phải thống nhất với nhóm trưởng trước. Xem [quy trình và file dùng chung](./TEAM_HANDOVER.md#8-quy-trình-git-và-quy-tắc-tích-hợp-chính-thức) để bắt đầu; không commit `.env`, secret, `node_modules` hoặc output build/generated.

## Tài liệu

- [TEAM_HANDOVER.md](./TEAM_HANDOVER.md): kiến trúc, Design System, route, phân chia module, truy vết và việc cần làm.
- [D01 — Requirements](./docs/D01-requirements/requirements.md) · [Scope và mức ưu tiên](./docs/D01-requirements/scope.md) · [D02 — Use cases](./docs/D02-use-cases/usecase-specifications.md)
- [D03 — Schema](./docs/D03-data/schema.dbml) · [D03 — Data dictionary](./docs/D03-data/VietGo_Data_Dictionary.md) · [D04 — Domain rules](./docs/D04-class-diagram/domain-rules.md)
- [D05 — Business process](./docs/D05-business-processes/process-spec%20.md) · [D06 — Transition rules](./docs/D06-state-machine/transition-rules.md) · [D07 — Sequence diagrams](./docs/D07-sequence-diagrams/)
- D08 đã chốt: [architecture-description.md](./docs/D08-architecture-api/architecture-description.md), [architecture.puml](./docs/D08-architecture-api/architecture.puml), [integration-contract.md](./docs/D08-architecture-api/integration-contract.md), [openapi.yaml](./docs/D08-architecture-api/openapi.yaml).

D01/D02 là nguồn đặc tả nghiệp vụ chính thức; D01–D08 và API Contract v1.0.0 đã được nhóm trưởng nghiệm thu. Khả năng API và quyền truy cập của tài khoản GHN/GHTK vẫn cần kiểm chứng trước khi hiện thực adapter. Goship chỉ là nguồn tham khảo trải nghiệm.
