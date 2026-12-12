# fix(quotes): address review feedback and improve validation

## Trạng thái review

Module đã commit/push tại `0f8ab612a583829aecc4421e8acb1969b4bbc6f4`. Đợt này là commit bổ sung trên `feature/quotes` theo feedback GitHub; không mở PR, không merge và không thay main. Carrier live và tích hợp Router/AppModule vẫn là blocker.

- Giữ errorCode đã chuẩn hóa qua allowlist `CARRIER_TIMEOUT`, `CARRIER_ERROR`, `INVALID_RESPONSE`, `CARRIER_INACTIVE`; thiếu/không an toàn dùng fallback theo status. Không hiển thị raw lỗi hoặc secret.
- Frontend/Backend chặn whitespace-only cho tên, điện thoại, địa chỉ, mã tỉnh/phường và tên mặt hàng; không trim hoặc đổi format snapshot RepeatBox.
- Thông báo phân biệt SUCCESS/FAILED, SUCCESS/NO_SERVICE, FAILED/NO_SERVICE, rate không khả dụng và cả hai NO_SERVICE; chỉ mời chọn khi có rate hợp lệ và callback khả dụng.
- Việt hóa carrier status/feeDataStatus ở presentation; enum, DTO và HTTP status không đổi.

## Phạm vi

- POST /api/v1/quotes (201), GET /api/v1/quotes/{quoteId} (200), USER/JWT/ownership.
- Persist request/parcel/items/attempts/rates qua PrismaService; carrier isolation và timeout 10 giây; partial success; hai lỗi trả 503. Chỉ đọc danh mục carrier/service.
- RepeatBox ownership, draft match, occurrence row lock, booking conflict và serializable conflict.
- React Hook Form/Zod, TanStack Query, apiClient, phí null/BigInt/ETA/expiry, mock rõ nhãn và callback quoteId/rateId cho Booking.
- Chỉ thay file trong hai thư mục Quotes; không sửa contract/schema/shared foundation.

## Validation

[Bảng nghiệm thu từng tiêu chí](./ACCEPTANCE.md).

- Docker Engine 29.4.1, PostgreSQL 16.16 theo compose hiện có: healthy; migration/seed/smoke đạt.
- Backend typecheck/build; **45/45 test, 0 skip**: 22 unit, 1 HTTP guard smoke, 21 PostgreSQL/HTTP subtest + 1 parent integration. [Log review mới](./evidence/review-feedback-backend-results.txt). [Log 40 test lịch sử](./evidence/backend-results.txt) giữ nguyên.
- Frontend **18/18 test**, ESLint feature, typecheck/build: đạt. [JSON review mới](../../../../frontend/src/features/quotes/evidence/review-feedback/frontend-results.json).
- Real HTTP + DB kiểm tra sáu bảng, BigInt > MAX_SAFE_INTEGER, fees/ETA null, FK/unique, ownership/JWT/USER và RepeatBox. Timeout đôi khoảng 10.1 giây có HTTP/DB overhead; hai TIMEOUT attempts persisted.
- Real concurrency: quan sát hai PostgreSQL lock waiters, kết quả 201/409, occurrence chỉ liên kết committed winner.
- Carrier API thật: chưa chạy, adapter foundation chưa triển khai.
- Chrome thực sau review: **16/16 scenario đạt**, 0 pageerror; 375/768/1440px, whitespace validation, loading, các tổ hợp SUCCESS/FAILED/NO_SERVICE, rate unavailable, expiry/requote và Booking callback. [16 ảnh mới và kết quả](../../../../frontend/src/features/quotes/evidence/review-feedback/README.md). 12 ảnh/log gốc giữ nguyên.
- Node 24.13.0 thấp hơn minimum frontend; cần chạy lại trên >=24.14.1 <25.

## File thay đổi

Backend `src/modules/quotes/`: quote-input.dto.ts, quote-rules.ts, quotes.controller.ts, quotes.service.ts, quotes.module.ts; quotes.test.ts, quotes-http.test.ts, quotes-postgres.test.ts; HANDOVER.md, PR_DESCRIPTION.md và evidence/.

Frontend `src/features/quotes/`: QuotesPage.tsx, schema.ts, presentation.ts, service.ts, useQuotes.ts; quotes.test.tsx, service.test.ts; preview.html, preview.tsx, browser.acceptance.mjs; HANDOVER.md và evidence/. Ảnh/log gốc giữ nguyên, ảnh/log review nằm trong evidence/review-feedback/.

[Danh sách file commit cơ sở](./evidence/changed-files.txt). Không thay Router, AppModule, Carrier Adapter, Prisma Schema/migration, API Contract, Design System hoặc package/lockfile. `.env`, token/password, node_modules, generated và dist không có trong diff. Commit cơ sở đã push; chưa mở PR hoặc merge.

## Các lỗi tìm được và đã sửa

- RepeatBox draft giống nhau bị 422 do so sánh prototype của DTO instance với JSONB object; đã canonicalize dữ liệu và test qua ValidationPipe/DB thật.
- Raw SELECT FOR UPDATE conflict từ Prisma adapter-pg trả P2010/SQLSTATE 40001, trước đó thành 500; nay trả 409. Test đồng thời thực chứng minh mapping.
- Ghi carrier_services bằng upsert vượt trách nhiệm catalog trong TEAM_HANDOVER; đổi read-only, reject unknown service, test xác nhận không thêm catalog.

## Phân biệt test và live

PostgreSQL/controller/service/JWT của integration là thật; phản hồi mạng carrier được kiểm soát bằng double để tái tạo lỗi/timeout. Fixture nằm trong database quotes_test_* riêng và được drop sau suite. Browser scenarios chỉ mock service trong page mock-mode, nhãn kiểm thử xuất hiện trên ảnh; không thay production API fallback. Case foundation adapters gọi đúng adapter chưa triển khai và nhận HTTP 503/two FAILED, không có success giả.

## Tích hợp và blocker

Nhóm trưởng import QuotesModule vào AppModule và thay placeholder route /app/tao-van-don bằng QuotesPage; nối onSelectRate với Booking. Hoàn thiện carrier adapter, danh mục serviceCode, đăng nhập/token provider, nguồn mã địa chỉ và mock-source metadata nếu dùng server mock. Booking/draft mutations phải dùng cùng khóa occurrence. Chưa kiểm chứng concurrency xuyên module chưa tích hợp hoặc live carrier. Xem HANDOVER.md để chạy lại và review các khác biệt D02/D07 so với D08 C13.

Yến Nhi đã cho phép commit/push `feature/quotes` để review. Chưa mở Pull Request; không push main, không force push hoặc tự merge. Các blocker Carrier Adapter thật và tích hợp Router/AppModule giữ nguyên.
