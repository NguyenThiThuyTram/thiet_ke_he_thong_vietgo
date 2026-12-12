# Bàn giao cuối — Quotes live integration, 12/12/2026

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
