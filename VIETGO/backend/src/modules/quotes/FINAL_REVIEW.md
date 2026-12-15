# PR #11 — final implementation, 14/12/2026

## Chốt UC-01 — tối ưu timeout Quote123 (22:00 ngày14/12)

- Quote123 lịch sử: GHN622ms, GHTK TIMEOUT9633ms. Không có stage timing trước instrumentation nên không suy đoán chính xác resolver hay fee đã chậm; không sửa record lịch sử.
- Sửa GhtkAdapter resolve sender/receiver bằng Promise.all, vẫn một deadline9,5s; CarrierQuoteCatalog cache JSON đã validate theo path/mtime/size, invalidate khi đổi/xóa file; WeakMap memoize revision theo catalog object, chỉ hash scope một lần mỗi quote. Không đổi guard/schema/HTTP contract.
- Regression mới chứng minh cả hai resolver đã bắt đầu trước khi một bên hoàn tất; cache reuse/invalidation/removal được kiểm tra. Không tăng timeout hoặc retry carrier.
- UI→carrier→POST/GET→DB→UI: quote128 Thủ Đức21001/23210; quote129 cùng tuyến/kiện của123 (Long Hưng→Thủ Đức500g20×50×20) bằng đường công khai carrier nhận diện: **46503/31650**, UI request1892ms, resolver457ms, fee1296ms; quote130 GHN15501/GHTKNO_SERVICE. Quote129 có một resolver cache hit từ lượt kiểm tra trước; test barrier riêng chứng minh cold parallel. Không coi đây là replay nguyên văn địa chỉ cá nhân của123 hoặc cam kết carrier luôn phản hồi dưới deadline.
- Lượt126 với địa chỉ công khai188-190NguyễnVănTỏ được carrier parse success nhưng thiếu detail: giữ UNVERIFIED, không gọi fee. Không sửa thành công giả. Địa chỉ công khai hợp lệ không đồng nghĩa dữ liệu hãng đã nhận diện đầy đủ.
- **GHN Sandbox PASS quote-only:** Shop246323 active, district3695/ward90737 được lấy và kiểm chứng riêng từ Sandbox; service53320/type2 từ available-services Sandbox;500g20×15×10 fee **20900VND**. [Response đã lọc](./evidence/uc01-close-sandbox.json). Không ghi vào rate/service Production, không dùng token/mã Production, không tạo vận đơn. Sandbox DB/Booking không được tuyên bố PASS.
- **Kiểm tra bị ảnh hưởng:87/87 backend**, gồm Quotes/Carrier/PostgreSQL HTTP/ownership/expiry/partial success/validation/catalog/resolver/RepeatBox; **61/61 frontend Quotes/RepeatBox/API client**. Typecheck/build backend/frontend+tools và lint Quotes đạt. Đây là scope hẹp theo yêu cầu, không gọi là chạy lại toàn repository. [Backend](./evidence/uc01-close-tests.txt), [frontend](../../../../frontend/src/features/quotes/evidence/uc01-close-tests.txt).
- Chrome3 live +10 checks: form/COD/payer, responsive375/768/1440, loading, timeout đúng tiếng Việt, stale/expiry/new-request503, partial success và Booking denial. Callback Booking vẫn bị chặn khi chưa sẵn sàng; DTO selection/RepeatBox giữ contract, không triển khai module khác. [UI](../../../../frontend/src/features/quotes/evidence/uc01-close/ui-results.json), [timing](./evidence/uc01-close-timing.json), [DB](./evidence/uc01-close-postgres.json).
- Production quote-only vẫn ở API3036/FE5187, khởi động21:58, TTL120phút (~23:58 giờ Việt Nam). Main cần fetch kiểm tra trước push, không tự merge. Booking baseline2/8/2 là lịch sử bàn giao Giang/Trâm, không chạy lại Booking trong lượt UC01 này. GHTK còn giới hạn nhận diện địa chỉ/legacy crosswalk và khả năng phục vụ theo chiều; không nghiệm thu toàn quốc.

---

## Trạng thái hiện tại — thay thế kết luận giới hạn3 mapping bên dưới

Đã xử lý giao diện sản phẩm và nguyên nhân GHTK bị chặn bởi thiết kế mapping tĩnh. Người dùng xác nhận Trâm duyệt tích hợp resolver vào shared adapter trong phiên làm việc này. Giữ GhtkAdapter hiện có, không thêm adapter song song; không sửa schema/migration/OpenAPI/Router/AppModule/Auth/Booking hoặc cấu hình hybrid của nhóm. Hai API UC-01 vẫn POST `/api/v1/quotes` và GET `/api/v1/quotes/{quoteId}`, JWT/role USER/ownership và RepeatBox snapshot giữ nguyên.

### GHTK: giải quyết nguyên nhân, không chỉ đổi thông báo

- Đọc lại tài liệu fee legacy/pro, kho và Level4; tìm thấy **[API parse-address chính thức, mục4.9](https://pro-docs.ghtk.vn/4_api_services/#49-api-get-parse-address)**. Tài khoản Production hiện tại gọi được, không cần giả X-Client-Source khi không được cấp.
- Preflight trước đây chặn mọi ward chưa có `.ghtk`; adapter cũng bắt buộc mapping. Nay preflight vẫn kiểm tra hierarchy/profile nhưng giao việc phân giải tên/địa chỉ cho adapter. Không dùng mã GHN làm mã GHTK.
- Resolver gửi địa chỉ chi tiết + ward/province được chọn từ catalog có version. Chỉ chấp nhận tỉnh/phường khớp chính xác sau NFC/whitespace và alias tiền tố tỉnh/thành, có chi tiết Level4 được carrier nhận diện. Không fuzzy-match. `success=true` nhưng thiếu hamlet vẫn UNVERIFIED; khác locality là INVALID_ADDRESS. Legacy được hãng chuyển sang hệ hai cấp nhưng chưa có crosswalk tin cậy giữ UNVERIFIED, không gọi địa chỉ đó sai.
- Với response hai cấp đã thử, district fee dùng tên ward bỏ tiền tố Phường/Xã. Đây là chuẩn hóa cú pháp có probe, không tự chọn huyện cũ. Không chuyển đổi ngược ward mới thành một ward cũ tùy ý. Còn hạn chế tương thích tên hệ cũ/mới giữa resolver và fee của hãng.
- Cache memory tối đa500 entry, key hash địa chỉ + tài khoản/token/partner + host + revision catalog + parent IDs; positive24h, negative60s. Không lưu raw địa chỉ/credential ra cache disk. Dedupe request đang chạy, không cache transport error; mapping thay đổi hoặc credential/profile đổi tự tách cache.
- Một deadline9,5giây bao gồm resolver gửi/nhận và fee; shared transport giữ timeout, không retry. GHTK401/403 thành CARRIER_CONFIG_ERROR an toàn. Không bypass Booking guard.
- **Mapping tĩnh có provenance:3→6**, thêm Long Hưng, Biên Hòa, Hải Châu. Đây là6/15301 inventory (~0,0392%), không phải tỷ lệ hỗ trợ giao hàng. Quan trọng hơn, **địa phương ngoài6 mapping nay được thử resolver on demand**: Dĩ An và Sài Gòn đã đi tới fee; Sài Gòn→Thủ Đức có giá thật. Không cần làm hàng nghìn probe hoặc mapping thủ công trước khi người dùng báo giá.
- Phân biệt rõ: resolver không nhận diện đủ chi tiết→chưa xác minh; resolver và locality không khớp→yêu cầu kiểm tra địa chỉ; fee `delivery=false`→NO_SERVICE, không công bố rate từ số tiền đi kèm. Không coi một chiều thành công là hãng phục vụ cả hai chiều.

[Probe đầy đủ](./evidence/implementation-ghtk-resolver.json), [tên carrier đầy đủ](./evidence/implementation-ghtk-resolved-fees.json), [chuẩn hóa cú pháp](./evidence/implementation-ghtk-normalized-fees.json), [hai chiều](./evidence/implementation-ghtk-directional.json), [Dĩ An/Sài Gòn](./evidence/implementation-candidates.json), [runtime resolver trace đã lọc](./evidence/implementation-runtime-resolutions.json). Các script là công cụ kiểm thử riêng, không hardcode tuyến/giá vào runtime.

Nguồn địa chỉ: [trụ sở công theo QĐ2166 Đồng Nai](https://cdn.thuvienphapluat.vn/uploads/Hoidapphapluat/2025/NTKL/09082025/dia-chi-dong-nai.pdf), [Long Hưng chính thức](https://longhung.dongnai.gov.vn/vi/news/hoat-dong-chinh-quyen-nha-nuoc/cong-khai-thu-tuc-hanh-chinh-118.html), [HĐND TP.HCM —86 Lê Thánh Tôn](https://hdnd.hochiminhcity.gov.vn/lien-he), [NQ1685 chính thức về các phường mới](https://tphcm.chinhphu.vn/danh-sach-chinh-thuc-168-phuong-xa-cua-tphcm-sau-sap-xep-101250617000144317.htm), [địa chỉ legacy trường ĐH](https://olp.hcmute.edu.vn/ArticleId/944e3f2e-66c9-4251-9952-e69a073c4181/contact). Không gửi địa chỉ cá nhân ngẫu nhiên. Đặng Văn Bi không được dùng làm bằng chứng tuyến Long Hưng thành công: control này không có hamlet, GHTK không gọi fee. Không tuyên bố xác minh số nhà/vị trí vật lý hoặc khả năng lấy hàng thực tế.

### Giao diện sản phẩm và phí

Giữ bốn section theo ảnh Goship và DS VietGo. Bỏ banner Production/Sandbox, thống kê/version/namespace, ghi chú mapping, card hãng lặp và nút Booking vô ích. **Hai hãng luôn có hàng**, từ chưa báo giá/loading tới lỗi/no-service; không bịa tên dịch vụ khi chưa có rate. Giá thiếu dùng “—”, số0 chỉ hiện khi hãng thực sự cung cấp. Trạng thái tiếng Việt ngắn gọn, mã lỗi chi tiết vẫn ở backend. Dữ liệu API double còn badge Mock/Demo; API thật không có badge này. Booking giới hạn còn một dòng ngắn, backend và callback vẫn chặn.

`extFees.amount` hợp lệ được tổng hợp vào surchargeFee chỉ để trình bày breakdown; tổng phí GHTK luôn giữ `fee.fee` pro-shape, không cộng phụ phí lần nữa. Ví dụ Thủ Đức22000+0+1210=23210, Long Hưng30000+0+1650=31650 theo response thật. Không gộp tùy tiện insurance GHN vào serviceFee: adapter GHN giữ nguyên, cột chưa có trường chuẩn hóa vẫn “—”; nếu muốn thêm trường insurance riêng thì Trâm chốt DTO/contract trước. Không suy diễn ETA. Không gắn nhãn rẻ nhất vì fee GHTK không nhận cùng bộ kích thước/COD/payer như GHN.

Phần “Chi tiết giá” thu gọn chứa lưu ý cơ sở so sánh và [khối lượng quy đổi GHN theo nguồn chính thức](https://ghn.vn/blogs/thong-tin-giao-hang/cach-tinh-khoi-luong-hang-hoa). 20×50×20cm tương đương4kg tham khảo theo divisor5000, không phải số cân hãng xác nhận và không dùng để tự tính giá. GHTK có policy khác theo khách hàng/dịch vụ ([biểu phí chính thức](https://s.giaohangtietkiem.vn/files/templates/Bieuphi_Giaohangtietkiem.pdf)); chưa có cùng tham số/account evidence nên không hiển thị khối lượng tính cước GHTK suy đoán.

Thêm ref chống submit trùng, giữ stale-generation/fingerprint, request mới thất bại không tái sử dụng rate cũ. Catalog refresh đồng thời dùng chung một request.55 ward khóa GHN vẫn chọn được để thử GHTK độc lập;3 huyện không có data không được bịa ward. Unknown street không làm mất quote hãng khác. Không có file source được xóa vì chưa chứng minh không còn reference; đã bỏ helper notice/card/banner lặp, helper resolver đặt đúng integration layer, không import feature từ adapter.

### Kết quả cuối và bằng chứng

- **98/98 backend**, fail0/skip0: Quotes, Carrier, PostgreSQL/HTTP thật với transport double, resolver/cache/deadline/profile/validation, RepeatBox. Thêm regression INVALID_ADDRESS đi qua adapter→API→error_code DB. [Log](./evidence/implementation-backend.txt).
- **73/73 frontend/API client/Booking/RepeatBox**, typecheck/build hai phía và tools, lint frontend Quotes exit0, Node24.24.0. Backend không có lint script; Vite còn cảnh báo bundle lớn. [Frontend log](../../../../frontend/src/features/quotes/evidence/implementation-frontend.txt), [build](../../../../frontend/src/features/quotes/evidence/implementation-build.txt).
- **18 profile live** ở [live-results](../../../../frontend/src/features/quotes/evidence/implementation/live-results.json): GHN17SUCCESS/1unsupported; GHTK12SUCCESS/3NO_SERVICE/3unverified. Thêm3 lượt live chụp UI, **21 bản ghi** khớp response→POST→GET→PostgreSQL→UI, gồm surchargeFee và cap15phút. [DB](./evidence/implementation-postgres.json), [fee response lọc](./evidence/implementation-carrier-responses.json). Đây không phải21 tuyến độc lập.
- Chrome responsive375/768/1440, reset ward, thay đổi input, duplicate guard, hết hạn, response muộn, request mới503, hai chiều timeout và không Booking. [UI report](../../../../frontend/src/features/quotes/evidence/implementation/ui-results.json) tách3 live và10 checks; lỗi/expiry dùng API double có nhãn, không giả carrier live.
- **Long Hưng→Thủ Đức**, Giày dép500g20×50×20cm, COD0/SHOP, địa chỉ Nguyễn Văn Tỏ: quote119, GHN rate194=46503, GHTK rate195=31650. [Ảnh toàn trang](../../../../frontend/src/features/quotes/evidence/implementation/long-hung-live.png), [bảng hai hãng](../../../../frontend/src/features/quotes/evidence/implementation/long-hung-comparison-live.png). Không dùng Đặng Văn Bi ở đầu Long Hưng.
- [Desktop sạch](../../../../frontend/src/features/quotes/evidence/implementation/desktop-live.png), [mobile375](../../../../frontend/src/features/quotes/evidence/implementation/live-375.png), [tablet768](../../../../frontend/src/features/quotes/evidence/implementation/live-768.png), [no-service](../../../../frontend/src/features/quotes/evidence/implementation/central-partial-live.png). Ba ảnh Goship được dùng đối chiếu contact/parcel/table; không thêm parser UI/đặt lịch/giao một phần ngoài contract.
- Booking branch chạy lại sau adapter integration: **2pass/8fail/2cancelled**, giống baseline main17236cd, guard/test/90s không đổi. [Log mới](./evidence/implementation-booking.txt); baseline và lý giải bên dưới vẫn áp dụng. Main không đổi nên không tạo baseline thứ hai không cần thiết. Không đánh Booking PASS bằng Quotes tests.

| Tuyến/profile đại diện | Quote | GHN VND | GHTK VND/kết quả |
| --- | --- | --- | --- |
| Thủ Đức nội tỉnh500g | 100 | 21001 | 23210 |
| Ba Đình nội tỉnh500g | 101 | 21001 | 23210 |
| Thủ Đức→Ba Đình | 103 | 34000 | 28485 |
| Long Hưng→Thủ Đức20×50×20 | 107/119 | 46503 | 31650 |
| Trấn Biên/Võ Thị Sáu→Thủ Đức | 108 | 46503 | 31650 |
| Hải Châu/2Trần Phú→Thủ Đức | 109 | 63997 | 28485 |
| Thủ Đức→Biên Hòa | 110 | 46503 | 31650 |
| 5kg | 111 | 51504 | 55387 |
| 1kg/COD100000/khai500000/RECEIVER | 112 | 46503 | 34287 |
| 20kg | 105 | unsupported do thiếu item metrics | 112885 |
| Thủ Đức→Dĩ An/455Trần Hưng Đạo | 115 | 46503 | NO_SERVICE từ fee, đã resolve |
| Thủ Đức→Sài Gòn/86LêThánhTôn | 116 | 26001 | NO_SERVICE từ fee, đã resolve |
| Sài Gòn→Thủ Đức, không static mapping | 117 | 26001 | 23210 qua resolver |
| Legacy Linh Chiểu | 114 | 26001 | UNVERIFIED vì carrier chuyển sang hệ mới, chưa có crosswalk |
| Đặng Văn Bi gắn Long Hưng | 113 | 46503 nhưng KHÔNG dùng làm bằng chứng địa chỉ hợp lệ | UNVERIFIED, không fee |

Không ép Dĩ An/Sài Gòn inbound phải SUCCESS: lượt harness trước kỳ vọng đó đã fail, đọc response xác định NO_SERVICE hợp lệ rồi đổi tiêu chí sang kiểm tra resolver→fee và nghiệp vụ thật. Frontend có lượt fail do query test trùng hai ô cùng giá và type option của Testing Library; đã sửa query, giữ assertions nghiệp vụ. Log lỗi trước vẫn lưu riêng, không dùng làm log pass.

### File dùng chung và an toàn tích hợp

Trâm review4 file dùng chung được duyệt: `ghtk/ghtk.adapter.ts` (resolver/deadline/breakdown), `ghtk/ghtk-address-resolver.ts` (mới, validation/cache), `quote-catalog.ts` (districtName optional, không đổi HTTP DTO), `quotes-live.test.ts` (assert auth401/403 và surcharge chính xác). Phần còn lại trong hai thư mục Quotes; [inventory đầy đủ](./NATIONWIDE_FILES.md). Không sửa GHN Adapter, shared transport, env/config, Auth, Booking, schema hoặc OpenAPI.

Không còn chặn tất cả địa chỉ mới bằng danh sách3 mapping, nhưng **chưa nghiệm thu toàn quốc**: phụ thuộc khả năng resolver/fee nhận diện từng địa chỉ và dữ liệu carrier, legacy crosswalk chưa đầy đủ, các chiều fee vẫn có thể NO_SERVICE. Chưa xác minh national Sandbox; không dùng Production IDs/aliases cho Sandbox. Chưa tích hợp Booking/Tracking/COD/hủy Sandbox hoàn chỉnh. Quyền parse-address hiện hoạt động, không còn ghi BLOCKED_EXTERNAL_AUTH cho resolver Production.

Demo API3036/FE5187 chạy Auth thật và DB thật, quote-only. [Đăng nhập](http://127.0.0.1:5187/dang-nhap), [Quotes](http://127.0.0.1:5187/app/tao-van-don). Backend bắt đầu20:40 ngày14/12, TTL120phút (~22:40 giờ Việt Nam); Auth JWT theo module chính thức, hết phiên đăng nhập lại. [Restart Windows](./NATIONWIDE_RUNBOOK.md). Không xóa dữ liệu/tài khoản, không ghi đè hybrid, không tạo đơn Production, không fallback mock.

---

## Log bàn giao trước đợt final implementation (giữ nguyên để truy vết)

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
