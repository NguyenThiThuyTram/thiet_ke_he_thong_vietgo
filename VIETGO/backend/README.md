# VietGo Database Foundation

PostgreSQL cho VietGo giai đoạn 2. Nguồn đối chiếu là [DBML final](../docs/D03-data/schema.dbml) tại commit `6aa1a00` của bản sao local. Schema triển khai 18 bảng, 27 khóa ngoại và 7 ràng buộc CHECK đã khai báo trong D03. Initial migration cũng tạo partial unique index cho mỗi shipment có tối đa một booking attempt ở trạng thái `PENDING` hoặc `UNKNOWN`, theo ghi chú trong DBML.

## Chuẩn bị trên Windows

Các giá trị thử nghiệm chờ nhóm xác nhận gồm PostgreSQL 16 Alpine, Prisma 7.10.1, database `vietgo`, container `vietgo-postgres` và cổng host `5433`. Cần Node.js 24, npm và Docker Desktop chạy Linux containers.

Toàn bộ lệnh bên dưới chạy từ `VIETGO/backend`. Kiểm tra Docker Desktop đang dùng vị trí lưu trữ đã cấu hình trên ổ D. Compose dùng named volume riêng `vietgo-foundation_postgres_data`. Volume nằm trong vùng lưu trữ của Docker Desktop.

```powershell
docker context show
docker ps -a --format '{{.Names}} {{.Status}} {{.Ports}}'
Get-NetTCPConnection -LocalPort 5433 -State Listen -ErrorAction SilentlyContinue
```

Nếu tên container đã tồn tại, xác minh nhãn `com.docker.compose.project` thuộc `vietgo-foundation` trước khi dùng lại. Nếu dịch vụ khác đang chiếm cổng, chọn một cổng còn trống và cập nhật cả `POSTGRES_PORT` và `DATABASE_URL`. Giữ Docker Desktop ở context local.

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Đặt mật khẩu local trong `.env` và cập nhật mật khẩu tương ứng trong `DATABASE_URL`. Nếu mật khẩu chứa ký tự đặc biệt, percent-encode phần mật khẩu trong URL. Git bỏ qua `.env` và chỉ theo dõi `.env.example`.

## Chạy và xác minh

```powershell
docker compose config --quiet
docker compose up -d --wait postgres
docker compose ps
npm ci --cache D:\npm-cache
npm run db:validate
npm run db:deploy
npm run db:status
npm run db:generate
npm run db:seed
npm run db:seed
npm run db:smoke
```

Dùng `npm ci` để cài đúng phiên bản trong `package-lock.json`. npm override ghim `effect@3.22.1` dưới `@prisma/config` để áp dụng bản vá GHSA-7589-6fvf-x4pw. Chạy seed trên database phát triển VietGo. Seed dùng dữ liệu tổng hợp, không gọi hãng vận chuyển, và tái sử dụng khóa cố định khi chạy lại. Smoke test đối chiếu số bảng, FK, CHECK, đọc quan hệ shipment–rate và thử ghi, đọc, cập nhật trong giao dịch được rollback.

Để dừng riêng database VietGo và giữ dữ liệu, dùng `docker compose stop postgres` từ thư mục này.

## Tích hợp Prisma

Prisma 7 đọc cấu hình kết nối từ `prisma.config.ts`. Client sinh vào `generated/prisma`. Điểm khởi tạo cho môi trường local nằm ở `prisma/client.ts` và dùng `@prisma/adapter-pg`. Khi tích hợp backend, dùng chung một Prisma Client trong vòng đời tiến trình. ID và số tiền kiểu PostgreSQL `bigint` được trả về dưới dạng JavaScript `bigint`. Khi cần chuyển dữ liệu sang JSON, chọn cách tuần tự hóa phù hợp ở tầng tích hợp.

Migration SQL giữ các CHECK và partial unique index của D03. Khi tạo migration tiếp theo, rà soát SQL sinh ra để bảo toàn các ràng buộc này. Khóa UNIQUE bổ sung trên `shipments(rate_id, carrier_id)` giúp Prisma biểu diễn khóa ngoại ghép dưới dạng quan hệ một-một. D03 đã UNIQUE trên `shipments(rate_id)`, nên khóa ghép bổ sung không thắt chặt điều kiện dữ liệu hiện có. Các quan hệ dùng `NO ACTION` cho cập nhật và xóa theo mặc định của PostgreSQL khi DBML không chỉ định hành vi.

Đã kiểm thử trên Windows với PostgreSQL 16 Alpine và Prisma 7.10.1. Initial migration áp dụng thành công, Prisma Client được tạo, seed chạy hai lần và smoke test đọc/ghi đạt. File migration là SQL viết trực tiếp từ DBML.
