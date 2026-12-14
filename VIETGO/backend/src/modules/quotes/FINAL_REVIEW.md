# PR #11 — final review, 14/12/2026

Tiếp tục a58be0c trên feature/quotes-nationwide-goship, base main17236cd. Không viết lại module, không thay schema/migration/OpenAPI/shared adapter/Router/AppModule/Auth/Booking. Tài liệu này cập nhật trạng thái; log trước đó giữ nguyên.

## Đối chiếu ba ảnh Goship trong yêu cầu review

Đã xem trực tiếp cả ba ảnh và ảnh Chrome VietGo sau sửa. Giữ màu, sidebar, font và components VietGo; không sao chép tên/địa chỉ cá nhân trong ảnh tham chiếu vào fixture.

| Ảnh tham chiếu | Áp dụng cho VietGo | Giới hạn theo UC-01 |
| --- | --- | --- |
| 1: người gửi/nhận, label trái/input phải, section thu gọn | Hai card dọc, tiêu đề chính/phụ, divider, spacing20px, label/input thẳng hàng từ640px; mobile xếp dọc. [Ảnh đối chiếu contact](../../../../frontend/src/features/quotes/evidence/final-review/goship-1-contact-live.png). | Không thêm parser thông tin dán, danh bạ hoặc dữ liệu người gửi cố định. Selector mới/cũ và tìm kiếm vẫn dùng catalog có căn cứ. |
| 2: loại hàng, mô tả, trọng lượng, COD/khai giá, người trả | Nhóm loại hàng riêng; mô tả toàn chiều rộng; kiện/tiền/người trả có nhãn và khoảng cách nhất quán. [Ảnh đối chiếu hàng gửi](../../../../frontend/src/features/quotes/evidence/final-review/goship-2-parcel-live.png). | Không thêm hẹn lấy hàng, giao một phần, ghi chú Booking hoặc điều khoản bồi thường chưa có contract. Người trả vẫn select với SHOP/RECEIVER; không thêm giá trị enum. |
| 3: bảng so sánh hãng/dịch vụ/phí | [Bảng Chrome live](../../../../frontend/src/features/quotes/evidence/final-review/comparison-desktop-live.png) có phí vận chuyển, khai giá, phụ phí, tổng và ETA; [mobile375](../../../../frontend/src/features/quotes/evidence/final-review/live-375.png) dùng card. | Không giả logo/tỷ lệ giao thành công, nhãn đề xuất/giá rẻ nhất; không thêm nút gửi Production. Phí/ETA thiếu giữ nguyên chưa có dữ liệu. |

Chrome: responsive375/768/1440 không tràn ngang, không pageerror; input thay đổi loại kết quả muộn; [loading](../../../../frontend/src/features/quotes/evidence/final-review/api-double-loading.png) và [HTTP503](../../../../frontend/src/features/quotes/evidence/final-review/api-double-error.png) có trạng thái riêng; expiry/timeout/thiếu phí/ETA dùng API double ghi nhãn, không phải carrier live. [Kết quả](../../../../frontend/src/features/quotes/evidence/final-review/ui-results.json):2 ca live +9 kiểm tra, gồm cả hai chiều một hãng timeout/hãng kia có rate. Đổi tỉnh reset phường được kiểm tra trong hàm chọn địa chỉ; không giữ rate cũ cho input khác.

## GHTK: quyền truy cập có, crosswalk toàn quốc chưa có

Đọc lại [fee API](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/) và [địa chỉ đặc biệt](https://api.ghtk.vn/docs/submit-order/api-get-specific-addresses/). Fee nhận tên province/district/ward/street, không cung cấp master-data. API getAddressLevel4 trả địa chỉ cấp4 của một khu vực, không trả crosswalk hành chính mới/cũ hoặc danh sách province/ward chuẩn hóa toàn quốc.

Chạy `catalog/review-ghtk.mts`: đúng8 GET tuần tự,500ms giữa request, timeout9.5s, không retry/crawl. Bốn entry legacy được chọn rõ bằng GHN official ID: Linh Chiểu/TP Thủ Đức, Tân Mai/Biên Hòa, Đội Cấn/Ba Đình, Hải Châu I/Hải Châu. Không dùng fuzzy join, không địa chỉ cá nhân, không tạo đơn. Level4 HTTP200/success=true, số entry lần lượt220/147/169/353; không lưu danh sách địa chỉ raw. Fee cùng sender Thủ Đức đã kiểm chứng, receiver ward-only đều HTTP200/success=true/delivery=false. Các số tiền trả kèm KHÔNG được chuyển thành rate. Đây chưa chứng minh toàn khu vực không giao được; có thể payload thiếu street/địa chỉ hoặc khác tên chuẩn carrier.

[Log đã lọc](./evidence/final-review-ghtk.json). **Mở rộng0 mapping**. Vẫn3/15301 (~0,0196%) mapping có căn cứ cũ; không dùng data cấp4 như bằng chứng nhận diện province/ward hay tự gán mã Chính phủ=carrier. Không có nguồn crosswalk đáng tin cậy mới trong tài liệu đã đọc, nên không phát sinh hàng nghìn fee requests.

Trâm/chủ tài khoản cần yêu cầu GHTK: bộ province/district/ward mới và legacy có version, nguồn crosswalk chính thức, API/address resolver được cấp quyền (endpoint/schema/quota), cách chuẩn hóa bốn payload trả delivery=false dù Level4 có data, quy tắc street/address và X-Client-Source theo tài khoản. Không cần gửi token qua chat. Khi có dữ liệu, import theo ID nguồn + parent + provenance và validator hiện có; kiểm tra đại diện theo khu vực, không bắt buộc request từng địa chỉ. Tên hành chính chính thức là dữ liệu đầu vào, không tự chứng minh carrier chấp nhận.

## Booking baseline cô lập

Main17236cd được export vào TEMP, không sửa checkout làm việc; dùng lockfile/schema/test gốc, generate Prisma7.10.1. Cùng Node24.24.0 và bộ booking-rules.test.ts + shipments.integration.test.ts, cùng PostgreSQL16-alpine image và cấu hình test của Giang, mỗi lượt DB mới migrate đầy đủ, carrier tokens rỗng. Test app tự inject EnvService/JWT ngẫu nhiên, mock carrier methods; không phụ thuộc .env Production. Container tự dọn. Database tương đương độc lập, không dùng chung dữ liệu giữa hai lượt.

| Source | pass | fail | cancelled | Kết luận |
| --- | --- | --- | --- | --- |
| main17236cd | 2 | 8 | 2 | BOOKING_UNAVAILABLE503, parent timeout90000ms |
| PR11 a58be0c (trước sửa UI/profile) | 2 | 8 | 2 | Cùng lỗi, cùng tên test thất bại |

[Baseline log](./evidence/final-review-booking-main.txt), [branch log](./evidence/final-review-booking-branch.txt), [hash nguồn và so sánh](./evidence/final-review-baseline.json). Checkout baseline ban đầu chưa generate Prisma nên lượt chuẩn bị lỗi MODULE_NOT_FOUND; đã generate rồi mới ghi kết quả baseline ở trên. Không dùng lỗi setup để kết luận regression.

ShipmentsService kiểm tra adapter instanceof UnavailableCarrierAdapter trước repository.prepare; test chỉ gán lại createBooking/findBooking trên instance vẫn thuộc class đó. Source module/guard/adapters/tests/schema/lock không khác main. **Đây là lỗi baseline main**, chưa có bằng chứng PR11 gây ra. Giang/Trâm cần thống nhất binding carrier test doubles phù hợp guard; không sửa guard, assertion hoặc timeout trong PR này.

## Catalog v2 và profile

Đã sửa hai điểm fail-closed: Sandbox không thừa hưởng alias/ghtk của Production overlay dù số ID trùng; expected host GHTK phân biệt Production/Sandbox. Regression kiểm tra cả hai chiều host sai cho mỗi carrier, và alias không lọt vào Sandbox. Không gọi carrier bằng token test trong regression.

| Profile muốn chạy | Catalog và điều kiện | Hành vi hiện tại |
| --- | --- | --- |
| GHN/GHTK Production quote-only | v2 environment=PRODUCTION, GHN official Production IDs, GHTK reviewed mapping, đúng host/service | Demo3036/5187 hoạt động, Booking bị backend chặn403 |
| GHN/GHTK Sandbox | Snapshot SANDBOX độc lập lấy bằng tài khoản Sandbox; GHTK phải có quyền Sandbox, map/service đúng profile | Chưa có national Sandbox snapshot; không copy Production IDs hoặc alias. Không tuyên bố đã kiểm chứng live |
| Main hybrid GHN Sandbox/GHTK Production với catalog Production | Không đủ để phục vụ GHN Sandbox | GHN CARRIER_CONFIG_ERROR trước network; GHTK chỉ chạy nếu có mapping. Không sửa main env |
| Main hybrid muốn cả hai chạy | Cần Trâm duyệt per-carrier profile/catalog mapping hoặc catalog phân profile; frontend/backend cùng version và ID nghiệp vụ ổn định | Chưa triển khai shared architecture/contract thay đổi trong PR; không gắn nhãn SANDBOX cho dữ liệu Production để bypass |

Trình tự tích hợp: chốt profile → cấp dữ liệu đúng môi trường → validate duplicate/orphan/parent/provenance → kiểm tra backend/public generatedAt khớp → cấu hình CARRIER_QUOTE_CATALOG_PATH và VITE_QUOTE_ADDRESS_CATALOG_URL trên profile riêng → chạy regression mismatch + quote/GET/DB representative → nhóm trưởng mới áp cấu hình chung. Frontend URL phải cùng origin, không query/credential; old array bị từ chối thay vì đoán v2. Giữ last-known-good khi tải/publish lỗi; dừng reader trước sync cặp file. Không tự đổi schema/API Contract.

## Cleanup / kiểm thử cuối / demo

Rà references AddressSelector/QuoteComparison/QuotesPage, import và nhánh dùng lại. Cả ba còn được dùng; không xóa file. Helper Auth token-provider nằm shared API client, còn tests bảo vệ nên không xóa ngoài phạm vi. Không có import thừa được typecheck/lint báo. Dead JWT broker đã bỏ ở commit trước, không phục hồi.

- Backend Quotes/Carrier/HTTP/PostgreSQL/RepeatBox/catalog: **87/87**, fail0/skip0. [Log](./evidence/final-review-backend.txt).
- Frontend Quotes/Booking/RepeatBox/API client: **64/64**. [Log](../../../../frontend/src/features/quotes/evidence/final-review-frontend.txt).
- Typecheck/build backend + tools, frontend tsc/build; lint frontend Quotes đều exit0, Node24.24.0. Backend chưa có lint script; Vite cảnh báo bundle lớn giữ nguyên. [Build log](../../../../frontend/src/features/quotes/evidence/final-review-build.txt).
- Chrome live quote27: GHN21001/GHTK23210; quote28: GHN15501/GHTK missing mapping. POST201/GET200, fee trace/DB/UI khớp. [PostgreSQL](./evidence/final-review-postgres.json), [response lọc](./evidence/final-review-carrier-responses.json). Proof gồm7 profile lịch sử +2 live mới, không coi thành9 tuyến. Thời hạn tối đa15phút, shipments của rates=0. Không giả ETA, không cộng extFees trùng.
- Safety direct Booking hai hãng403; mock/timeout/expiry chỉ API double ghi nhãn; không token broker, không đơn Production.

Demo [đăng ký](http://127.0.0.1:5187/dang-ky), [Quotes](http://127.0.0.1:5187/app/tao-van-don), API3036; Auth thật, JWT theo Auth, backend TTL120phút. [Runbook restart](./NATIONWIDE_RUNBOOK.md). Môi trường demo Production riêng; không đổi profile hybrid main. Tự đăng ký tài khoản localhost, không chia sẻ JWT/token. GHTK mapping, Booking baseline và cấu hình hybrid là blocker nghiệm thu tích hợp đầy đủ; không tuyên bố hoàn thành toàn quốc.
