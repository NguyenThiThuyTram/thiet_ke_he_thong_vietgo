# feat(quotes): implement and verify UC-01 with PostgreSQL and browser acceptance

## Phạm vi

- POST /api/v1/quotes (201), GET /api/v1/quotes/{quoteId} (200), USER/JWT/ownership.
- Persist request/parcel/items/attempts/rates qua PrismaService; carrier isolation và timeout 10 giây; partial success; hai lỗi trả 503. Chỉ đọc danh mục carrier/service.
- RepeatBox ownership, draft match, occurrence row lock, booking conflict và serializable conflict.
- React Hook Form/Zod, TanStack Query, apiClient, phí null/BigInt/ETA/expiry, mock rõ nhãn và callback quoteId/rateId cho Booking.
- Chỉ thay file trong hai thư mục Quotes; không sửa contract/schema/shared foundation.

## Validation

[Bảng nghiệm thu từng tiêu chí](./ACCEPTANCE.md).

- Docker Engine 29.4.1, PostgreSQL 16.16 theo compose hiện có: healthy; migration/seed/smoke đạt.
- Backend typecheck/build; **40/40 test, 0 skip**: 20 unit, 1 HTTP guard smoke, 18 PostgreSQL/HTTP subtest + 1 parent integration. [Log](./evidence/backend-results.txt), [môi trường](./evidence/environment-results.txt).
- Frontend 11 tests, ESLint feature, typecheck/build: đạt.
- Real HTTP + DB kiểm tra sáu bảng, BigInt > MAX_SAFE_INTEGER, fees/ETA null, FK/unique, ownership/JWT/USER và RepeatBox. Timeout đôi khoảng 10.1 giây có HTTP/DB overhead; hai TIMEOUT attempts persisted.
- Real concurrency: quan sát hai PostgreSQL lock waiters, kết quả 201/409, occurrence chỉ liên kết committed winner.
- Carrier API thật: chưa chạy, adapter foundation chưa triển khai.
- Chrome thực: 12/12 scenario đạt, 0 pageerror; 375/768/1440px, validation, loading, partial/missing data, expiry/requote, chọn dịch vụ và Booking callback. [12 ảnh và chỉ mục](../../../../frontend/src/features/quotes/evidence/README.md).
- Node 24.13.0 thấp hơn minimum frontend; cần chạy lại trên >=24.14.1 <25.

## File thay đổi

Backend `src/modules/quotes/`: quote-input.dto.ts, quote-rules.ts, quotes.controller.ts, quotes.service.ts, quotes.module.ts; quotes.test.ts, quotes-http.test.ts, quotes-postgres.test.ts; HANDOVER.md, PR_DESCRIPTION.md và evidence/.

Frontend `src/features/quotes/`: QuotesPage.tsx, schema.ts, service.ts, useQuotes.ts; quotes.test.tsx, service.test.ts; preview.html, preview.tsx, browser.acceptance.mjs; HANDOVER.md và evidence/ (12 ảnh, JSON kết quả, README).

[Danh sách từng file](./evidence/changed-files.txt). Không thay Router, AppModule, Carrier Adapter, Prisma Schema/migration, API Contract, Design System hoặc package/lockfile. `.env`, token/password, node_modules, generated và dist không có trong diff. Chưa commit/push/mở PR.

## Các lỗi tìm được và đã sửa

- RepeatBox draft giống nhau bị 422 do so sánh prototype của DTO instance với JSONB object; đã canonicalize dữ liệu và test qua ValidationPipe/DB thật.
- Raw SELECT FOR UPDATE conflict từ Prisma adapter-pg trả P2010/SQLSTATE 40001, trước đó thành 500; nay trả 409. Test đồng thời thực chứng minh mapping.
- Ghi carrier_services bằng upsert vượt trách nhiệm catalog trong TEAM_HANDOVER; đổi read-only, reject unknown service, test xác nhận không thêm catalog.

## Phân biệt test và live

PostgreSQL/controller/service/JWT của integration là thật; phản hồi mạng carrier được kiểm soát bằng double để tái tạo lỗi/timeout. Fixture nằm trong database quotes_test_* riêng và được drop sau suite. Browser scenarios chỉ mock service trong page mock-mode, nhãn kiểm thử xuất hiện trên ảnh; không thay production API fallback. Case foundation adapters gọi đúng adapter chưa triển khai và nhận HTTP 503/two FAILED, không có success giả.

## Tích hợp và blocker

Nhóm trưởng import QuotesModule vào AppModule và thay placeholder route /app/tao-van-don bằng QuotesPage; nối onSelectRate với Booking. Hoàn thiện carrier adapter, danh mục serviceCode, đăng nhập/token provider, nguồn mã địa chỉ và mock-source metadata nếu dùng server mock. Booking/draft mutations phải dùng cùng khóa occurrence. Chưa kiểm chứng concurrency xuyên module chưa tích hợp hoặc live carrier. Xem HANDOVER.md để chạy lại và review các khác biệt D02/D07 so với D08 C13.

Yến Nhi đã cho phép commit/push `feature/quotes` để review. Chưa mở Pull Request; không push main, không force push hoặc tự merge. Các blocker Carrier Adapter thật và tích hợp Router/AppModule giữ nguyên.
