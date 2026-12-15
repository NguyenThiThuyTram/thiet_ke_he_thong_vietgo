> Current PR #11 final implementation (2026-12-14): [FINAL_REVIEW.md](./FINAL_REVIEW.md). Backend98/98, frontend73/73;21 production quote records matched. GHTK3->6 static mappings plus approved runtime resolver. Booking remains2pass8fail2cancelled. Four approved shared integration files changed; all older notes below are historical.

> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

> **Quyết định hiện hành của Trâm:** Production GHN/GHTK chỉ báo giá; Booking/tracking/COD/hủy chỉ GHN Sandbox khi đủ điều kiện. GHTK Sandbox ngoài phạm vi, không còn blocker nghiệm thu. [Ma trận hiện hành](./NI_HANDOVER.md), [đề xuất cần duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md), [runbook](./NI_DEMO_RUNBOOK.md). Quote11/rates19–20 Production POST/GET/DB/UI21001/23210; GHTK UI khóa, GHN chờ Sandbox hợp lệ. Backend local harness từ chối Booking cả hai rate403; guard hệ thống chung chưa tích hợp. Booking Sandbox/mã vận đơn/tracking/COD/hủy NOT_TESTED. Các phần bên dưới giữ làm lịch sử, không phải toàn bộ điều kiện nghiệm thu mới đã PASS.

# Bàn giao cuối — Quotes live integration, 12/12/2026

## Giai đoạn NI01–NI07 sau khi nhóm trưởng tích hợp main

Trạng thái hiện hành xem [NI_HANDOVER.md](./NI_HANDOVER.md) và [NI_PLAN.md](./NI_PLAN.md). Fetch12/12 cho thấy PR6/7 và Booking PR5 đã được nhóm trưởng merge; main có Auth và wrapper Booking. Không viết lại Quotes. Đã kiểm chứng Auth→Quotes→Booking→PostgreSQL/UI trên DB cô lập với carrier Demo, chưa phải carrier Sandbox: người dùng chưa có tài khoản Sandbox, createBooking thật của Giang còn chờ. Credential production không được dùng tạo đơn thử. Các mốc PR mở/Auth/Booking chưa nối bên dưới là nhật ký lịch sử.

## Hiện hành: xử lý review R01–R04

Tiếp nối production commit `8f610daaaf7cad4c05d4d41d962931b3cd71b892` trên `feature/quotes-live-integration`. Commit hardening: `fix(quotes): harden live quote selection and local test session`. Không sửa logic GHN/GHTK, schema/migration/OpenAPI hoặc nghiệp vụ khác. PR6 giữ nguyên, chưa mở PR tích hợp, chưa merge. Đề xuất nhóm trưởng review với **base `feature/quotes`, head `feature/quotes-live-integration`**; chưa tự mở PR.

- **R01:** QuotesPage báo invalidation khi thông tin gửi hàng đổi hoặc bắt đầu submit (kể cả validation không qua); QuotesRoute xóa lựa chọn. Deadline của rate, capped15phút, tự xóa lựa chọn khi đến hạn. Không khôi phục lựa chọn khi đổi dữ liệu rồi đổi lại, khi quote mới pending/thất bại. Regression dùng Route + Page thật và double duy nhất ở response service; test expiry chạy timer có kiểm tra callback không bị gọi thêm.
- **R02:** Broker/policy chuyển sang `.mts`, nằm ngoài compiler inputs/emit production, không import từ AppModule. Đã dọn đúng 2 artifact broker cũ và kiểm tra dist sau build. Bắt buộc NODE_ENV development + opt-in + QUOTES_LOCAL_USER_ID, lookup đúng ID và role; không chọn USER đầu tiên. Phiên browser lần này chỉ định đúng tài khoản seed phát triển, không tạo user mới. Chặn API ngoài localhost trước fetch broker; provider ràng buộc origin và từ chối redirect. [Vận hành công cụ nguồn](./DEV_SESSION.md).
- **R03:** API client bổ sung registration có quyền sở hữu: local test chỉ chiếm slot trống; cleanup chỉ thu hồi registration của mình. Auth đã tồn tại không bị ghi đè; Auth cài sau không bị xóa lúc unmount/expiry. Parse initialInput trước khi cài provider, rollback lỗi và chặn late completion sau unmount. Có test tất cả các trường hợp này, gồm API client thật kiểm tra header outgoing (token fixture, không credential thật).
- **R04:** Catalog phát triển chỉ có **Phường Thủ Đức/Hồ Chí Minh, Phường Ba Đình/Hà Nội, Phường Trấn Biên/Đồng Nai**. Đây là các bản ghi mapping cụ thể, không bao phủ cả tỉnh/thành và không bảo đảm delivery cho mỗi hãng. Hai street công khai GHTK đã kiểm chứng ở Thủ Đức là Võ Văn Ngân/Đặng Văn Bi; tuyến live hai hãng đã nghiệm thu tại đây. Trấn Biên có lịch sử GHTK delivery=false, giữ NO_SERVICE. Không thêm mapping/giá giả hoặc tuyên bố hỗ trợ toàn quốc. UI nay nhắc rõ giới hạn catalog; các tên/mã synthetic chỉ tồn tại trong test double.

Kết quả đã chạy sau sửa:

- **72/72 backend**, fail0/skip0: toàn bộ Quotes + Carrier Adapter + readiness và2 test policy/artifact mới. [Log](./evidence/review-hardening-backend.txt).
- **45/45 frontend/API client**, gồm35 test Quotes và10 test API client; [log cuối](../../../../frontend/src/features/quotes/evidence/review-hardening-frontend-final.txt). Lần đầu có1 test fake timer timeout; đã sửa cách điều khiển clock của test và chạy lại đạt. Một lỗi typecheck nullable mock-call đã sửa; không giấu log lần đầu.
- Typecheck/build hai phía, typecheck công cụ `.mts` riêng và lint Quotes/router/API client đạt trên Node24.24.0 portable. Backend vẫn không có lint được cấu hình. Vite còn cảnh báo bundle lớn như trước.
- Chrome production quote **6**: GHN rate9 **21001 VND**, GHTK rate10 **23210 VND**; cả hai SUCCESS/isMock=false. [DB/GET proof](./evidence/review-hardening-postgres.json), [browser/callback proof](../../../../frontend/src/features/quotes/evidence/review-hardening/live/browser-result.json), [ảnh](../../../../frontend/src/features/quotes/evidence/review-hardening/live/selected-ghtk-live.png). Giữ nguyên totalFee từ hãng, ETA null, shipments0. Không mock trong bài production; test double/mode mock giữ riêng. **16/16 Chrome mock đạt** trên Vite riêng khởi động mới; [JSON cuối](../../../../frontend/src/features/quotes/evidence/review-hardening/mock-final/browser-results.json). Lượt chạy server mock cũ timeout ở thông báo503; giữ JSON lỗi trong thư mục mock, không ghi thành pass.
- **R01 Chrome thực tế đạt:** quote7→8 qua main route/API production, sửa địa chỉ xóa lựa chọn, đổi lại không tự phục hồi, lấy quote mới xóa lựa chọn trong khi chờ; không request Booking. [Bằng chứng](../../../../frontend/src/features/quotes/evidence/review-hardening/selection/browser-result.json). Hết hạn được kiểm bằng controlled timer regression riêng, không giả mạo thời gian/response của hãng trong bài live.
- Phiên localhost hiện tại hết **13:03:28 ngày12/12/2026 UTC+7**; đây là USER kiểm thử, không Auth E2E. Broker chạy từ source `.mts`, không dist; backend/Vite localhost giữ hoạt động.

File dùng chung thay đổi trong lượt này chỉ **frontend/src/services/api-client.ts** và test tương ứng, nhằm quản lý quyền provider và chặn token thử nghiệm rời loopback. Không sửa Auth module hoặc các adapter carrier. Các blocker kho GHN metadata rỗng, Auth E2E, BookingFlow, catalog toàn hệ thống và hàng nặng giữ nguyên. Bằng chứng/nhật ký trước được giữ bên dưới và trong Git, không thay bằng kết quả mới.

[Quét bảo mật trước commit](./evidence/review-hardening-security.json): 242 file toàn nhánh/untracked, không khớp credential hiện hành, JWT literal/private key hoặc dữ liệu kho riêng; không có .env/build output/node_modules được đưa vào phạm vi commit. Fetch origin: main không có commit mới cần merge; feature/quotes vẫn là ancestor phù hợp cho base đề xuất. Diff source không có lỗi whitespace; raw log của lượt lỗi được giữ nguyên. Kết quả compiler/build/lint và kiểm tra artifact nằm trong [validation JSON](./evidence/review-hardening-validation.json).

## Nhật ký trước hardening (giữ nguyên)

Nhánh `feature/quotes-live-integration`; nền Quotes đã review `8fdc9b7401f2d75cbbdfc5e386cbb4e10aae73e5`. Commit bàn giao có message `feat(quotes): integrate live GHN and GHTK shipping rate comparison`. SHA cuối xem lịch sử nhánh (không chèn SHA tự tham chiếu vào commit). PR #6 giữ nguyên; chưa mở PR tích hợp mới, chưa merge. Nhóm trưởng cần review source và chọn base trước khi mở PR.

## Kết quả production mới nhất

Hai hãng nhận cùng điểm gửi **Đường Võ Văn Ngân**, điểm nhận **Đường Đặng Văn Bi**, cùng Phường Thủ Đức, Hồ Chí Minh. Quần áo 500g, 20×15×10cm, khai giá 200000 VND, COD 0, SHOP trả phí. Đây là đường công khai đã đối chiếu catalog hãng, không phải địa chỉ nhà riêng. Tên/điện thoại trên ảnh là dữ liệu synthetic.

- Browser thật → route chính → Backend thật → production GHN/GHTK → PostgreSQL: POST 201 **quote 4**, GHN rate 5 **21001 VND**, GHTK rate 6 **23210 VND**. GET 200 và DB khớp UI; hai attempts SUCCESS/isMock=false. [Trace adapter](./evidence/final-production-comparison.txt), [DB/GET proof](./evidence/final-postgres-proof.json), [browser proof](../../../../frontend/src/features/quotes/evidence/production-live/final/browser-result.json).
- GHTK `fee.fee=23210` là tổng theo [tài liệu Pro §3.2](https://pro-docs.ghtk.vn/3-shipping_api/#32-calculate-shipping-fee-api); `ship_fee_only=22000`, insurance 0, extFees short_exp 1210 ở lần xác minh trước. Parser lấy trực tiếp tổng, không cộng phụ phí lần nữa. Lần chạy cuối xác nhận lại tổng qua adapter/API/DB/UI; không lưu raw response chứa thông tin tài khoản. ETA null cho cả hai do chưa có ETA hợp lệ; không suy diễn.
- Đã bấm chọn lần lượt GHN/GHTK, callback truyền quoteId/rateId, không gọi Booking. DB có **0 shipment** cho các rate của quote 4. Đây là kiểm chứng callback, chưa phải Booking E2E.
- [Tuyến công khai đảo chiều](./evidence/final-alternate-route.json) tạo quote 5 qua HTTP thật, hai hãng SUCCESS, không mock. Route/giá không cố định trong adapter; UI cho sửa địa chỉ, kiện hàng và chọn khu vực đã xác minh. Catalog thử nghiệm hiện chỉ có một số khu vực, không tuyên bố bao phủ cả nước.
- [Kiểm tra kho cuối](./evidence/final-warehouse-verification.json): Shop GHN cấu hình đúng, active, nhưng address/address_v2 vẫn rỗng, district_id=0, ward_id_v2=0. GHTK đọc được 1 kho. **Chưa đủ metadata để kết luận hai kho đăng ký tương đương.** Báo giá dùng cùng explicit pickup/delivery, không dùng địa chỉ kho rỗng làm điểm gửi và không chuyển địa chỉ kho riêng GHTK sang GHN. Chủ tài khoản/GHN cần hoàn thiện hoặc giải thích dữ liệu kho trước nghiệp vụ lấy hàng/Booking thực tế.

## Đối chiếu toàn bộ tiêu chí UC-01

PL = production live; DB/HTTP = PostgreSQL 16 và HTTP thật, carrier test double có ghi nhãn; UI-M = Chrome mock mode; USER-L = phiên USER localhost ngắn hạn, không phải Auth login E2E.

| Tiêu chí | Bằng chứng đã chạy | Kết luận và giới hạn |
| --- | --- | --- |
| Nhập sender/receiver, parcel/items, COD, payer | PL quote 4, DB proof; frontend regression | Đạt; dữ liệu synthetic, cùng kiện cho hai hãng |
| Validation tên/phone/địa chỉ/mã vùng/item, whitespace | Backend DTO + DB/HTTP, frontend + UI-M validation | Đạt, không trim hoặc đổi format RepeatBox snapshot |
| POST /api/v1/quotes và GET /api/v1/quotes/:quoteId | PL POST201/GET200; DB/HTTP status/error suite | Đạt, không thay OpenAPI v1.0.0 |
| Lưu request, parcels, parcel_items, attempts, rates | PL DB proof; DB/HTTP kiểm tra quan hệ/FK/unique | Đạt; RepeatBox linkage kiểm riêng bằng fixture |
| GHN/GHTK cùng tuyến, cùng dữ liệu kiện | PL hai rate quote 4; tuyến đảo chiều quote 5 | Đạt cho explicit public route; tương đương kho đăng ký chưa xác minh được |
| Phí có căn cứ, GHTK không cộng trùng | PL trace/DB/UI; adapter pro/legacy/missing-fee tests | Đạt; total lấy fee.fee khi response pro shape; thiếu căn cứ giữ null |
| ETA chỉ khi hãng cung cấp hợp lệ | PL hiển thị thiếu ETA; unit/adapter invalid ETA | Đạt; chưa có ETA production hợp lệ để nghiệm thu hiển thị ngày thật |
| Deadline tối đa 10 giây mỗi hãng, song song | DB/HTTP pending calls thật ~10s; adapter deadline ≤9500ms | Đạt bằng test double treo có đồng hồ thật, không gây timeout lên hãng production |
| Partial success | DB/HTTP từng hãng lỗi; UI-M partial/missing data | Đạt; lịch sử PL GHN thành công/GHTK NO_SERVICE được giữ |
| Cả hai lỗi trả 503 | DB/HTTP và HTTP regression, UI-M 503 | Đạt bằng test double; không cố gây sự cố production |
| Không dịch vụ → rates rỗng | Adapter delivery=false; DB/HTTP NO_SERVICE; UI-M | Đạt; không sửa delivery=false thành true |
| Success+error/NO_SERVICE, error+NO_SERVICE, cả hai NO_SERVICE | Frontend presentation tests và 16 UI-M scenarios | Đạt, chỉ gợi ý chọn khi có rate thực sự khả dụng |
| Rate thiếu total/unavailable/hết hạn không được chọn | Backend, frontend, UI-M expiry theo thời gian thật | Đạt; dữ liệu thiếu giữ null |
| Báo giá tối đa 15 phút; GET không gia hạn | PL DB proof; backend shorter/legacy expiry | Đạt; quote 4 hết hạn khoảng 12:27 ngày 12/12 giờ VN |
| JWT, role USER, ownership | PL USER-L + DB owner; DB/HTTP 401/403/foreign quote | Đạt guard; chưa phải đăng nhập qua module Auth chính thức |
| BigInt, tiền và ID string | DB/HTTP giá 9007199254740993, FK, overflow; PL GET/DB | Đạt; không đổi schema, không ép tiền lớn thành Number |
| RepeatBox occurrenceId, snapshot, ownership, trạng thái Booking | DB/HTTP linkage/forbidden/draft/status regression | Đạt trong Quotes bằng fixture; chưa live E2E qua UI RepeatBox |
| Đồng thời, transaction, không giữ lock khi gọi hãng | DB/HTTP hai giao dịch thật 201/409, row lock, FK/unique | Đạt trong Quotes; phối hợp đồng thời xuyên Booking/RepeatBox còn chờ tích hợp |
| Callback bàn giao Booking | PL bấm cả hai rate; frontend + UI-M callback payload | Đạt callback; chưa ghép BookingFlow, không tạo vận đơn thật |
| Responsive, validation, loading, missing data, hết hạn | 16/16 Chrome UI-M 375/768/1440; PL desktop + mobile390 | Đạt trong các viewport đã chạy; shared layout còn nhãn prototype lịch sử |
| Nhập tuyến khác, mapping có nguồn | PL quote 5 đảo chiều; frontend đổi khu vực/snapshot | Đạt trong catalog đã xác minh; không tự đoán khu vực ngoài catalog |
| Không fallback mock/hardcode giá/tạo shipment | Main route api-only, actual adapter tests; PL isMock=false, DB shipments0 | Đạt; mock preview giữ riêng phục vụ regression |
| Runtime, typecheck, build, lint | Node24.24.0 portable; logs cuối | Đạt compiler/build hai phía và lint frontend; backend không cấu hình lint |
| Không lộ secret/PII, không thay contract/schema | Diff + final-security-audit.json; ảnh đã xem | Đạt theo phạm vi scan; .env/local catalog/JWT không đưa vào Git |

## Toàn bộ regression cuối

- **70/70 backend**, fail0/skip0: 22 Quotes unit, 1 HTTP smoke, 19 Carrier Adapter/transport/catalog, 23 PostgreSQL/HTTP (22 subtests + parent), 5 readiness. [Log nguyên bản lần cuối](./evidence/final-backend-regression.txt). Đây không phải 70 lần gọi carrier live; suite chủ động dùng double để kiểm thử lỗi/timeout an toàn, DB/HTTP vẫn thật.
- **23/23 frontend**, [log](../../../../frontend/src/features/quotes/evidence/final-frontend-regression.txt).
- **16/16 Chrome mock scenarios**, [JSON](../../../../frontend/src/features/quotes/evidence/final-mock-browser/browser-results.json), độc lập với bài browser production quote 4.
- Typecheck backend/frontend, backend build bằng `tsc -p tsconfig.json`, Vite build và ESLint `src/features/quotes src/routes/router.tsx --max-warnings 0`: exit0. [Tổng hợp check](./evidence/final-validation.json), [Vite log](../../../../frontend/src/features/quotes/evidence/final-build.txt). Backend không có lint script/dependency; không ghi backend lint đạt. Lệnh thử `tsconfig.build.json` ban đầu thất bại vì file không tồn tại, đã chạy lại đúng tsconfig.json và đạt; không sửa package/config để né lỗi.
- Node **24.24.0** portable đáp ứng README >=24.14.1 <25; SHA256 archive đã đối chiếu nguồn chính thức. Node hệ thống vẫn24.13.0, cần nhóm dùng runtime phù hợp; không đổi engines/package.json. Vite còn cảnh báo bundle >500kB, không chặn build.

## File dùng chung cần nhóm trưởng review riêng

Đường dẫn tính từ repo root, ngoài hai thư mục Quotes (được người dùng cho phép trên nhánh tích hợp):

1. `VIETGO/backend/.env.example`: chỉ tên biến/config công khai, không có token.
2. `VIETGO/backend/src/app.module.ts`: đăng ký QuotesModule, giữ global guards.
3. `VIETGO/backend/src/config/env.service.ts`: đọc catalog path/partner code tùy chọn.
4. `VIETGO/backend/src/integrations/carriers/carrier-http.client.ts`: từ chối redirect, phân loại abort timeout.
5. `VIETGO/backend/src/integrations/carriers/carrier-integration.module.ts`: DI catalog.
6. `VIETGO/backend/src/integrations/carriers/ghn/ghn.adapter.ts`: getRates production; không triển khai tạo đơn.
7. `VIETGO/backend/src/integrations/carriers/ghtk/ghtk.adapter.ts`: getRates production, total/street/exact pickup mapping.
8. `VIETGO/backend/src/integrations/carriers/quote-catalog.ts`: catalog có nguồn, không tự sửa danh mục DB.
9. `VIETGO/backend/src/integrations/carriers/quote-transport.ts`: chuẩn hóa an toàn/null/error.
10. `VIETGO/backend/src/integrations/carriers/quotes-live.test.ts`: regression dùng transport double rõ ràng.
11. `VIETGO/frontend/.env.example`: API mode, URL công khai; không carrier token.
12. `VIETGO/frontend/src/routes/router.tsx`: gắn QuotesRoute, không đổi các route nghiệp vụ khác.

Không sửa Auth, Prisma schema/migration, OpenAPI/API Contract, Booking, Tracking, Complaint hoặc nghiệp vụ RepeatBox. File đầy đủ gồm cả untracked sẽ được lưu tại `evidence/final-changed-files.txt`. `register-module.proposed.patch` chỉ là phương án lịch sử, thay đổi AppModule đã có trong source; **không apply lại**.

Quét 187 file thay đổi toàn nhánh so với main và untracked: không khớp credential hiện hành, JWT literal, private key hoặc dữ liệu kho riêng; 136 staged blobs được quét thêm theo UTF8/UTF16LE, không khớp credential. Không stage .env, node_modules, dist/build hoặc file schema/contract/package. `git diff --check` toàn bộ có cảnh báo whitespace trong raw console log lịch sử và dòng context trống của patch đề xuất cũ; giữ nguyên bằng chứng. Kiểm tra source loại riêng hai nhóm artifact lịch sử này đạt, không che lỗi source nghiệp vụ.

## Vận hành và điểm bàn giao còn mở

Frontend **http://127.0.0.1:5181/app/tao-van-don**, backend127.0.0.1:3022, session broker127.0.0.1:3031. Phiên hiện tại hết **12:26:24 ngày12/12/2026 (UTC+7)**; tải lại trang để nạp phiên hiện tại. Sau hết hạn, UI chặn thao tác đến khi cấp lại phiên theo hướng dẫn LIVE_SETUP, không tự fallback. Giữ Vite/backend chạy; broker tự đóng sau15phút.

Phiên kiểm thử chỉ là CLI opt-in trên loopback, dùng USER phát triển sẵn có, JWT15phút, không lưu token ra file/browser storage, vẫn JWT/RolesGuard/ownership. CLI từ chối NODE_ENV=production và DB ngoài localhost; frontend chỉ nạp khi Vite DEV. Không có login shortcut trong AppModule/Auth. Khi xong demo, dừng broker và đóng/reload tab để xóa token trong bộ nhớ; JWT tự hết hạn, không đổi JWT_SECRET dùng chung.

Blocker còn lại: metadata kho GHN; Auth login E2E; ghép callback vào BookingFlow và kiểm thử xuyên module; thống nhất catalog địa chỉ/dịch vụ toàn hệ thống; GHN hàng nặng>=20kg cần item metrics mà snapshot hiện chưa có. Hai carrier production đã kiểm chứng được tuyến nêu trên, nhưng không suy thành mọi tuyến/dịch vụ hoặc vận đơn production đã nghiệm thu.

`origin/main` đã fetch, vẫn là ancestor (nhánh có2 commit Quotes trước thay đổi tích hợp), không có commit main mới cần merge tại thời điểm kiểm tra. Không thực hiện merge tự động/force push. Nhật ký thất bại và kết quả cũ bên dưới các tài liệu được giữ nguyên làm lịch sử; mục cuối này là trạng thái nghiệm thu hiện hành.
