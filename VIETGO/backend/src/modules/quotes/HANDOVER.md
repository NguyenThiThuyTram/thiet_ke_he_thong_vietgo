> UC01 close: [latest scope/results](./FINAL_REVIEW.md).87/87 affected backend,61/61 affected frontend; quote1291892ms, GHN Sandbox20900VND. Earlier full-suite results below are historical.

> Current PR #11 final implementation (2026-12-14): [FINAL_REVIEW.md](./FINAL_REVIEW.md). Backend98/98, frontend73/73;21 production quote records matched. GHTK3->6 static mappings plus approved runtime resolver. Booking remains2pass8fail2cancelled. Four approved shared integration files changed; all older notes below are historical.

> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

> **B?n giao cu?i 12/12/2026:** xem [FINAL_HANDOVER.md](./FINAL_HANDOVER.md) cho tr?ng th?i hi?n h?nh, ma tr?n to?n b? UC-01, file d?ng chung, k?t qu? 70/70 backend +23/23 frontend +16/16 Chrome mock v? b?ng ch?ng production quote4 (GHN21001/GHTK23210). C?c ph?n ph?a d??i gi? nguy?n l?ch s?; kh?ng d?ng c?c m?c ch?a c? credential/ch?a t?ch h?p l?m tr?ng th?i hi?n t?i. Nh?nh b?n giao `feature/quotes-live-integration`; PR6 gi? nguy?n, ch?a m? PR t?ch h?p, ch?a merge.

# Bàn giao Shipment Input & Quotes — UC-01

## Hai rate live đã so sánh — 12/12/2026

Trạng thái mới nhất: [GHTK_LIVE_VERIFICATION.md](./GHTK_LIVE_VERIFICATION.md). Tuyến công khai VõVănNgân→ĐặngVănBi/ThủĐức: GHN21001VND, GHTK23210VND, quoteId3/rateId3+4, cả haiSUCCESS/khả dụng, DB/GET/UI khớp, chọn từng hãng qua callback không tạoBooking. TổngGHTK lấy trực tiếp fee.fee theo shape có ship_fee_only trong Prodocs chính thức, không cộng phụ phí. CodeGHN giữ nguyên trong lượt này. 20/20 targeted backend,23/23frontend, typecheck/buildbackend/lint đạt; chưa commit/push/đổiPR6. Các trạng thái partial/missingtotal bên dưới là lịch sử trước khi tìm được tài liệu/shape và tuyến hợp lệ; AuthE2E/BookingFlow và mappingTrấnBiên vẫn chưa hoàn chỉnh.

## Production live đã chạy — 12/12/2026

Mới nhất có tên đường Đồng Khởi: quoteId2/rateId2, GET/DB/UI khớp31501VND, GHTKNO_SERVICE; callback chọnGHN, chưa tạo Booking. Localhost5181 có phiên USER kiểm thử được người dùng cấp quyền, hết hạn11:41:59 ngày12/12; giữ tokenmemory và dọn tự động. Xem [PRODUCTION_LIVE_RUN.md](./PRODUCTION_LIVE_RUN.md).

[PRODUCTION_LIVE_RUN.md](./PRODUCTION_LIVE_RUN.md) là trạng thái mới nhất: token hai hãng hoạt động; main route/API thật/PostgreSQL đã chạy với phiên USER kiểm thử cục bộ15 phút, giữ guards/ownership. Tuyến Thủ Đức→Trấn Biên: GHN31501VND, GHTKdelivery=false→NO_SERVICE. quoteId1/rateId1 lưu DB và chọn qua UI, không tạo Booking. Chưa có hai rate hợp lệ, chưa xác minh kho tương đương hoặc Auth E2E. Credential không còn là blocker; các mục “thiếu credential” bên dưới là lịch sử. Chưa commit/push.

## Branch tích hợp đã triển khai — 12/12/2026

Người dùng đã cấp quyền sửa shared code UC-01. Branch local `feature/quotes-live-integration` từ8fdc9b7; origin/main đã fetch, không có commit mới. Hai getRates, config/catalog, AppModule và router chính đã nối; không sửa schema/contract hoặc Booking/tracking/complaint. Chưa commit/push, PR6 giữ nguyên. Hướng dẫn: [LIVE_SETUP.md](./LIVE_SETUP.md); kết quả cuối: [ACCEPTANCE.md](./ACCEPTANCE.md).

Backend60/60 + readiness5/5, frontend19/19, browser16 mock +4 main-route/HTTP401 thật; typecheck/build hai phía và lint feature/router đạt trên Node24.24.0 portable. Không còn blocker phiên bản Node cho lượt này; Node hệ thống vẫn24.13.0. Chưa có credential/catalog thực tế, Auth session hoặc Booking wrapper, chưa nghiệm thu live. Các đoạn khảo sát/hạn chế quyền sửa và kết quả45/18/16 bên dưới thuộc lịch sử trước cấp quyền, không thay log cũ.

## Cập nhật hiện tại — 12/12/2026

Commit `8fdc9b7401f2d75cbbdfc5e386cbb4e10aae73e5` đã push; [PR #6](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/6) đang mở, chưa merge. Các ghi chú “chưa mở PR” bên dưới là trạng thái lịch sử ngày 11/12, giữ nguyên để truy vết.

Khảo sát và chuẩn bị live tại [LIVE_INTEGRATION.md](./LIVE_INTEGRATION.md). Harness readiness mới chạy 5/5 test đạt; credential hai hãng đều thiếu, Node24.13.0 chưa đạt README. Chưa chạy lại bộ45/18/16 của module; chưa có API carrier thật hoặc E2E đăng nhập/main route. Chờ xác nhận quyền sửa shared code, mapping địa chỉ/dịch vụ, Auth và wrapper Booking. Chỉ bổ sung tài liệu/harness/patch đề xuất trong Quotes, chưa áp dụng patch hoặc commit/push lần này. Log lịch sử không thay đổi.

Ngày thực hiện: 11/12/2026 (Asia/Saigon). Nhánh: `feature/quotes`.
Kết quả từng tiêu chí và liên kết bằng chứng: [ACCEPTANCE.md](./ACCEPTANCE.md).
Nguồn nền tảng: `main` tại `b665bc4`, clone trực tiếp repository chính thức.
Trạng thái: commit cơ sở `0f8ab612a583829aecc4421e8acb1969b4bbc6f4` đã push lên `origin/feature/quotes` và được review trên GitHub. Feedback được xử lý bổ sung trên cùng branch; chưa mở PR, chưa merge. Không thay Router/AppModule hoặc carrier adapter thật.
Repository local: `C:\Users\Yen Nhi\frappe-crm\hasaki_integration\VIETGO`; mã ứng dụng nằm trong thư mục con `VIETGO/` của repository.

## Phạm vi và trạng thái

Đã triển khai `POST /api/v1/quotes` (201) và `GET /api/v1/quotes/{quoteId}` (200), form nhập thông tin, so sánh và callback cho Booking. Chưa đăng ký vào AppModule/router dùng chung, theo phạm vi được giao. Không gọi hoặc triển khai API booking. Không chỉnh schema, migration, adapter, package/lockfile, CSS hoặc file nền tảng.

Đây là module có thể review và kiểm thử độc lập; chưa phải luồng vận hành với carrier thật. GHN/GHTK adapter của foundation hiện ném `CarrierOperationUnavailableError`. Kết nối thật sẽ lưu hai attempt FAILED rồi trả 503; không trả thành công giả. Danh mục carriers cần có GHN và GHTK (seed foundation đã có); thiếu danh mục trả 503 trước khi tạo request vì không thể thỏa FK của attempt.

## File và trách nhiệm

Backend, tại `src/modules/quotes/`:

- `quote-input.dto.ts`: validation nested, whitelist qua global pipe.
- `quote-rules.ts`: giới hạn bigint, kiểm tra phản hồi hãng, trạng thái dữ liệu phí, thời hạn, canonical draft.
- `quotes.service.ts`: lưu yêu cầu/parcel/items/attempts, RepeatBox, điều phối hãng độc lập, lưu rates và đọc lại có ownership.
- `quotes.controller.ts`: hai API, USER role, userId từ CurrentUser.
- `quotes.module.ts`: DI với CarrierIntegrationModule và PrismaService global.
- `quotes.test.ts`: unit tests với persistence/carrier doubles.
- `quotes-http.test.ts`: HTTP qua Nest với JWT/RBAC thật; application service và user lookup dùng double.
- `quotes-postgres.test.ts`: application service/controller/JWT/user lookup/Prisma/PostgreSQL thật; carrier doubles có ghi rõ; kiểm tra persistence, FK/unique, RepeatBox và tranh chấp khóa.
- `evidence/backend-results.txt`, `evidence/environment-results.txt`: kết quả chạy thực tế, không có token/mật khẩu.
- `HANDOVER.md`, `PR_DESCRIPTION.md`: bàn giao và nội dung PR đề xuất.

Frontend, tại `src/features/quotes/`:

- `schema.ts`: Zod input/result, type và điều kiện chọn rate, định dạng VND bằng BigInt.
- `service.ts`: apiClient, mock rõ nhãn; không fallback API sang mock; POST timeout 25 giây.
- `useQuotes.ts`: mutation POST và query GET, không retry.
- `QuotesPage.tsx`: React Hook Form, items động, field errors, trạng thái kết quả/expiry/partial/error và Booking callback.
- `quotes.test.tsx`, `service.test.ts`: component/form/service tests.
- `preview.html`, `preview.tsx`: entry review độc lập, dùng CSS/UI có sẵn; không thay router và không thực hiện booking.
- `browser.acceptance.mjs`, `evidence/`: Chrome acceptance script, kết quả JSON và 12 ảnh thật; không thêm Playwright vào package/lockfile dự án.
- `HANDOVER.md`: hướng dẫn phía frontend.

## Truy vết yêu cầu → API → code → kiểm thử

| Nguồn | Yêu cầu | Thành phần | Kiểm thử thực tế |
| --- | --- | --- | --- |
| D01 SI-02, UR-02, FR-01, AC-01; D02 UC-01 E1; D04-DR-02 | Nhập/validate sender, receiver, parcel/items, payer, COD | POST, DTO, schema, QuotesPage | DTO nested/unknown fields; form validation; bigint |
| D01 SI-03, FR-02, AC-02/08, NFR-01/03; D02 A1/E2; D05 WF-01; D07 SEQ01 | Hai hãng độc lập, timeout ≤10 giây, partial success | QuotesService.call/create | Cả hai thành công; lỗi GHN/GHTK riêng; cả hai lỗi; hai timeout thực 10 giây |
| D01 SI-04/05, FR-03, AC-03/04; D02 A2/A3/E3; D04-DR-05 | Không suy diễn phí/ETA | quote-rules, mapper GET, UI | Invalid response; giữ phí null, ETA null; feeStatus; formatMoney |
| D02 UC-01 A4/A5; D04-DR-06; D08 C02 | Không dịch vụ; rate hợp lệ, tối đa 15 phút | normalization, expiry, canSelect | NO_SERVICE; expiry cap/shorter/legacy null; UI hết hạn và disabled |
| D03 schema.dbml, dictionary, Prisma; D04-DR-03/04 | FK carrier/attempt/service, bigint, lưu request/attempt/rate | Transactions và nested writes | PostgreSQL 16.16: sáu bảng đúng, tiền 9007199254740993 giữ nguyên; FK P2003 và unique P2002 được kiểm chứng |
| D01 NFR-02; D04-DR-01; D08 C13, x-roles USER | JWT, USER, ownership | Global guards, controller, GET | HTTP không JWT/token sai →401; ADMIN→403; body userId→400; ownership→403 |
| D08 QuoteInput/QuoteResult/API v1.0.0 | DTO/status/endpoint/string ID | Controller, service, runtime Zod | HTTP POST 201; API path/payload; response sai định dạng bị từ chối; ID âm/overflow |
| D01 FR-10; D02 UC-05; D08 occurrenceId | Ownership/draft/booking conflict/liên kết | Serializable transaction + FOR UPDATE | PostgreSQL/HTTP: 404/403/422; booking PENDING/UNKNOWN/SUCCESS→409; hai lock waiters thực→201/409; liên kết đúng winner |
| D04-DR-06; D08 Booking integration | Handoff quoteId + rateId, không tự book | onSelectRate | Callback payload; không chọn rate unavailable/hết hạn/thiếu total; sửa input phải quote lại |
| TEAM_HANDOVER, D08 integration/architecture | Tái sử dụng nền tảng, mock minh bạch | Feature service và module DI | Mock label/session reload; API lỗi không fallback; lint/typecheck/build |

## Cách vận hành backend

Trong `VIETGO/backend` của repository:

```powershell
npm.cmd ci
npm.cmd run db:generate
npm.cmd run typecheck
npm.cmd run build
node --test dist/src/modules/quotes/quotes.test.js dist/src/modules/quotes/quotes-http.test.js
# PostgreSQL integration (cần quyền tạo database trong DB phát triển):
$env:QUOTES_INTEGRATION='1'
node --test dist/src/modules/quotes/quotes-postgres.test.js
Remove-Item Env:QUOTES_INTEGRATION
```

Backend không có script test/lint sẵn. Dùng node:test và TypeScript compiler hiện có, không thêm dependency. Chạy HTTP test từ bản compile để có `emitDecoratorMetadata` cho ValidationPipe; không chạy HTTP test trực tiếp bằng tsx vì esbuild không emit metadata kiểu tham số.

Docker Desktop đã được khởi động. PostgreSQL 16 chạy theo compose hiện có, cổng 127.0.0.1:5433, database phát triển `vietgo`. `.env` local bị Git ignore đã được tạo với password/JWT_SECRET ngẫu nhiên, không có carrier credential. Đã chạy `docker compose up -d --wait postgres`, `npm.cmd run db:deploy`, `npm.cmd run db:seed`, `npm.cmd run db:smoke` thành công. Không ghi token/password vào tài liệu hoặc log. Sau tích hợp, dùng `npm.cmd run start:dev` theo README.

Integration suite không dùng/truncate bảng demo của database `vietgo`. Mỗi lần chạy tạo database mới `quotes_test_<timestamp>`, áp dụng migration hiện có, tạo fixture synthetic, kiểm tra qua HTTP/SQL rồi drop đúng database đó trong finally. Không chạy trên database production. Không đặt QUOTES_INTEGRATION thì suite được skip có chủ đích; bản kết quả nghiệm thu có skipped=0.

Nhóm trưởng thêm import `QuotesModule` từ `./modules/quotes/quotes.module.js` và thêm vào `imports` trong `src/app.module.ts`. Giữ nguyên DatabaseModule/global guards/filter/ValidationPipe hiện có. Chỉ import module độc lập trong harness thì phải tự cung cấp cùng guard/pipe như HTTP test; QuotesModule dựa trên guard toàn cục của ứng dụng.

## Transaction, dữ liệu và RepeatBox

1. Validate input và khả năng lưu chính xác D03. Tiền parse bằng BigInt; không cast tiền sang Number. Int quá lớn hoặc kích thước vượt Decimal(8,2) bị từ chối 422 thay vì làm tròn âm thầm.
2. Transaction ngắn Serializable tạo request + parcel/items + hai PENDING attempts; nếu có occurrenceId, khóa row trước, đọc ownership/draft/status, kiểm tra booking, rồi cập nhật rate_request_id atomically. Serialization conflict P2034 hoặc P2010 với SQLSTATE 40001/40P01 trả 409, không tự retry. So sánh contact theo dữ liệu thay vì prototype của DTO/JSONB.
3. Ngoài transaction, gọi hai adapter song song, mỗi hãng có timer 10 giây. CarrierHttpClient dùng chung cũng có timeout; port hiện không nhận AbortSignal nên timer service không hủy được promise tùy ý từ adapter. Kết quả về trễ không được ghi lại lần hai.
4. Mỗi carrier lưu rates và cập nhật attempt trong transaction riêng. Exception carrier/timeout vẫn lưu FAILED/TIMEOUT. Không giữ transaction chờ mạng. Lỗi database được trả thành lỗi server; không báo thành công khi không lưu được.
   Quotes chỉ đọc carriers/carrier_services, không upsert danh mục của nhóm trưởng. ServiceCode chưa cấu hình bị loại và attempt ghi INVALID_RESPONSE; không âm thầm tạo catalog mới. Carrier adapter và chủ tích hợp cần cung cấp mapping dịch vụ đã xác minh.
5. Giá thiếu giữ null; không cộng total. COMPLETE khi đủ cả bốn khoản phí, PARTIAL khi có ít nhất một khoản, UNAVAILABLE khi tất cả thiếu. Rate thiếu total không khả dụng; thiếu ETA vẫn có thể chọn. Loại bỏ row carrier sai định dạng; nếu còn row hợp lệ vẫn giữ và ghi errorCode INVALID_RESPONSE.
6. GET không gia hạn quote: cắt expiry theo quoted_at + 15 phút, kể cả row seed cũ expires_at null; kiểm tra carrier/service active và total_fee. Không cập nhật DB chỉ để đọc.

RepeatBox kiểm tra cả shipment_id đã liên kết và booking qua rate_request_id hiện tại, vì PENDING/UNKNOWN có thể tồn tại trước khi shipment_id được liên kết. Đã kiểm chứng trên PostgreSQL cả ba trạng thái và hai request quote đồng thời: quan sát hai waiters trong pg_stat_activity, nhận 201/409, kỳ chỉ trỏ vào winner. Module Booking và thao tác sửa draft phải dùng cùng khóa row occurrence và transaction để tránh TOCTOU. Kiểm thử đồng thời xuyên module Booking/RepeatBox vẫn cần Giang/Tường tích hợp; test hiện tại không chứng minh code chưa được viết của các module đó.

Port adapter hiện không truyền item price/code (chỉ name/quantity) và không có isMock/nguồn mock. Quotes vẫn lưu đủ price/code từ API vào DB; snapshot gửi adapter theo đúng port dùng chung. `description` tùy chọn ở OpenAPI nhưng bắt buộc string trong port: thiếu được chuyển thành chuỗi rỗng chỉ ở adapter request, không suy diễn nội dung. Không sửa port; nếu mock adapter server được bổ sung, nhóm trưởng phải thống nhất nguồn isMock trước khi sử dụng; hiện backend chỉ inject hai adapter thật/fail-closed và lưu is_mock=false.

## Kết quả nghiệm thu lịch sử tại commit 0f8ab61

- Dependencies frontend/backend cài bằng lockfile thành công, không đổi package/lockfile.
- Prisma generate thành công; cần truy cập binaries.prisma.sh khi máy chưa có engine.
- Backend typecheck/build đạt; **40/40 test đạt, 0 skip** theo node:test (gồm parent integration): 20 unit, 1 HTTP guard smoke dùng service double, 18 PostgreSQL/HTTP subtest và 1 parent. [Log thực tế](./evidence/backend-results.txt). Timeout song song qua HTTP + DB: khoảng 10.1 giây bao gồm persistence/HTTP overhead; hai carrier được chặn độc lập ở 10 giây.
- Frontend 11 test đạt; ESLint riêng feature đạt; typecheck/build đạt. Build ứng dụng chung hiện vẫn render placeholder vì chưa tích hợp router; preview/test import trực tiếp feature.
- Vite dev đã chạy tại cổng 5178; HTTP smoke preview.html, preview.tsx và QuotesPage.tsx đều trả 200. Preview đang mở để người dùng review tại `http://127.0.0.1:5178/src/features/quotes/preview.html`; đây không phải kiểm tra trực quan trình duyệt.
- Backend không có lint script; không tuyên bố backend lint pass.
- PostgreSQL **16.16**, Docker Engine **29.4.1**: compose healthy, migration `20261208000000_initial` applied, seed và Prisma read/write smoke đạt. Integration kiểm tra request/parcel/item/attempt/rate, RepeatBox, BigInt, null fees/ETA, FK/unique và concurrency thực.
- GHN/GHTK API thật: CHƯA CHẠY; adapter chưa triển khai và không có credential được cung cấp.
- Chrome **158.0.8127.108**, headless Chromium thực: **12/12 scenario đạt**, không pageerror; 375/768/1440px không tràn ngang; validation/focus, loading/disabled, partial success, dữ liệu thiếu, hết hạn/quote lại, service unavailable và Booking callback. Đã xem ảnh mobile/desktop/expired; có 12 PNG nguyên bản trong frontend `evidence/`. Xem [chỉ mục bằng chứng](../../../../frontend/src/features/quotes/evidence/README.md).
- Node hiện 24.13.0, npm 11.6.2. Backend engines chấp nhận ^24, frontend/README yêu cầu >=24.14.1 <25. Các check đã chạy đạt trên phiên bản hiện có nhưng cần chạy lại với phiên bản được chốt; không tự cài runtime hệ thống.

## Mâu thuẫn tài liệu và việc cần nhóm trưởng

- SEQ01 ghi “phiên nếu có”, D02 UC-01 precondition chưa nêu JWT; D08 C13 và TEAM_HANDOVER bắt buộc JWT. Triển khai theo D08; không sửa tài liệu dùng chung.
- D04 mô tả List<Rate> ở mức thiết kế, D08 response là QuoteResult có id/attempts/rates/createdAt. Public API theo D08.
- README/frontend engine yêu cầu Node cao hơn backend engine. Cần thống nhất Node >=24.14.1 <25 trên máy nhóm.
- Google Docs phân công không đọc được qua công cụ; dùng TEAM_HANDOVER và prompt như được cho phép.
- Nhóm trưởng đăng ký module/route, hoàn thiện carrier adapter và nguồn isMock khi cần, cung cấp danh mục serviceCode đã xác minh (Quotes chỉ đọc), bổ sung nguồn mã địa chỉ dùng chung. UI hiện cho nhập mã đã xác minh, không tự bịa danh mục/API địa chỉ.
- Khải cung cấp đăng nhập/token provider thực tế. Giang tiếp nhận callback và kiểm tra lại rate/owner/expiry/snapshot ở backend Booking; mock selection không được tạo vận đơn thật.
- PostgreSQL/FK/unique/concurrent quote đã đạt. Cần chạy nghiệm thu xuyên module khi Booking/RepeatBox/adapter được tích hợp, xác nhận schema fixture và port contract vẫn tương thích.
- Cài Node 24.x đáp ứng >=24.14.1 <25 bằng bộ cài Windows chính thức do người dùng quản lý, mở terminal mới và kiểm tra `node --version`, `npm.cmd --version`. Dùng npm.cmd để tránh PowerShell execution policy; không cần đổi policy toàn hệ thống.

## Git và review

Yến Nhi đã review và cho phép commit/push `feature/quotes` để review trên GitHub; chưa cho phép mở PR hoặc merge. Chỉ các file thuộc hai thư mục Quotes được thêm. Xem `git status --short` và `git diff -- VIETGO/backend/src/modules/quotes VIETGO/frontend/src/features/quotes` trước khi commit. File `.env`, generated Prisma, node_modules, dist bị ignore. Các thay đổi Hasaki tồn tại trước khi clone được giữ nguyên.

Nội dung PR đề xuất ở `PR_DESCRIPTION.md`; chỉ push branch theo quyền đã cấp, chưa mở PR. Blocker về Carrier Adapter thật và tích hợp Router/AppModule vẫn còn hiệu lực.

## Đánh giá chất lượng kiểm thử và lỗi đã sửa trong đợt xác minh

Unit/persistence doubles trước đây chỉ chứng minh orchestration và ánh xạ, không chứng minh Prisma query, JSONB/DTO prototype, SQLSTATE, FK/unique hay locks. HTTP smoke cũ dùng service double chỉ kiểm tra guard/controller transport. Vì vậy bổ sung suite PostgreSQL dùng QuotesService thật thay vì stub return kết quả mong muốn; gọi hai API bằng fetch, đối chiếu trực tiếp dữ liệu DB, quan sát lock waiters và assert lỗi constraint thực.

Đợt này sửa ba vấn đề trong phạm vi Quotes: (1) draft giống nhau nhưng khác prototype bị từ chối 422; (2) lỗi serialization của raw FOR UPDATE bị trả 500 thay vì 409; (3) upsert carrier_services trái quyền sở hữu catalog trong TEAM_HANDOVER, đã đổi thành read-only và reject dịch vụ lạ. Regression tests bao phủ cả ba.

Test carrier doubles chỉ kiểm soát mạng ngoài để tái tạo success/failure/timeout; không thay persistence/application/controller. Trường is_mock=false trong DB integration là nhánh service production, không phải bằng chứng carrier thật; fixture nằm trong database quotes_test_* rồi được xóa. Riêng test foundation adapter gọi đúng GhnAdapter/GhtkAdapter có sẵn, nhận 503 và hai FAILED attempts, không có thành công giả. Browser scenario thay service module **chỉ trong page mock-mode của test**, luôn có nhãn bằng chứng và Mock/Demo; không sửa apiClient hoặc thêm fallback production.

Đã đạt nghiệp vụ Quotes trong phạm vi adapter contract và harness độc lập. Chưa đạt nghiệm thu carrier live/end-to-end toàn hệ thống vì adapter thực, login UI, danh mục địa chỉ và tích hợp module/router chưa hoàn thành. Chưa kiểm tra screen reader hoặc đa trình duyệt; browser acceptance hiện chỉ Chrome.

## Sau review GitHub: validation, lỗi carrier và thông báo

`normalizeResult` không ghi đè errorCode bằng status. Chỉ giữ bốn mã ứng dụng đã xét an toàn: CARRIER_TIMEOUT, CARRIER_ERROR, INVALID_RESPONSE, CARRIER_INACTIVE. Mã thiếu/khác allowlist được thay bằng CARRIER_TIMEOUT cho TIMEOUT, INVALID_RESPONSE cho INVALID_RESPONSE, CARRIER_ERROR cho FAILED. Không dùng regex để coi một token bất kỳ là mã an toàn. Regression kiểm tra POST response, GET response và quote_attempts.error_code trong PostgreSQL thật; timeout do timer cũng được kiểm tra qua GET sau HTTP 503.

Các trường bắt buộc contact và item.name dùng cùng điều kiện `/\S/u` ở class-validator và Zod. Không trim, không thay body hoặc cấu trúc JSON snapshot: chuỗi có nội dung với khoảng trắng đầu/cuối giữ nguyên và phải khớp draft chính xác. Test HTTP/DB chứng minh padded text được lưu nguyên, input bỏ khoảng trắng không khớp draft trả 422. Draft cũ chỉ có khoảng trắng không tự migrate; chủ module RepeatBox cần cho người dùng sửa trước khi quote.

`presentation.ts` chỉ ánh xạ enum sang tiếng Việt và tạo thông báo theo attempts/rate khả dụng. Rate hợp lệ vẫn dùng canSelect (isAvailable, totalFee, expiresAt≤quotedAt+15 phút); dữ liệu form đổi, request pending hoặc chưa nối callback thì không mời chọn. FAILED+NO_SERVICE không bị thông báo sai rằng cả hai hãng không hỗ trợ. Enum/DTO/status HTTP giữ nguyên.

Kết quả mới đã chạy: backend typecheck/build đạt; **45/45 test, 0 skip**, gồm 21 PostgreSQL/HTTP subtest + parent, 22 unit và 1 HTTP smoke. Frontend **18/18 test**, lint feature, typecheck/build đạt. [Log backend mới](./evidence/review-feedback-backend-results.txt), [JSON frontend mới](../../../../frontend/src/features/quotes/evidence/review-feedback/frontend-results.json). Log/ảnh gốc của commit cơ sở không bị sửa.
Chrome thực sau review: **16/16 scenario đạt**, không pageerror. Đã xem ảnh FAILED+NO_SERVICE xác nhận nhãn tiếng Việt và không mời chọn khi không có rate; ảnh mới và các tổ hợp còn lại tại [evidence/review-feedback](../../../../frontend/src/features/quotes/evidence/review-feedback/README.md). Browser fixture vẫn chỉ chạy ở mock mode, không đại diện carrier live.

Các test expiry/legacy expiry, giới hạn deadline hãng, BigInt, ownership/JWT/USER, RepeatBox locking/booking conflict và callback Booking đều đã chạy lại. Carrier live và tích hợp toàn hệ thống vẫn chưa đạt do dependency chưa sẵn sàng.

Runtime đã kiểm tra: chỉ tìm thấy Node 24.13.0 tại `D:\Program Files\nodejs\node.exe`, thấp hơn `>=24.14.1 <25`; không tự cài Node, không đổi engines/package/lockfile. Người dùng cần tải bản Windows Node 24.x thỏa yêu cầu từ nguồn chính thức Node.js (MSI hoặc ZIP). Với ZIP, giải nén vào thư mục cá nhân, đưa thư mục chứa node.exe mới lên trước đường dẫn Node cũ trong PATH của terminal, mở terminal mới và chạy `Get-Command node -All`, `node --version`, `npm.cmd --version`. Xác nhận major=24 và phiên bản≥24.14.1 trước khi chạy lại các lệnh kiểm thử. Không chọn Node 25 hoặc đổi engines để né yêu cầu. Kết quả hiện tại chỉ xác nhận trên runtime 24.13.0, chưa chứng nhận runtime README.
