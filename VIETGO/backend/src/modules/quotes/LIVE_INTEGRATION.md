# UC-01 — chuẩn bị tích hợp carrier thật

## Cập nhật sau khi được cấp quyền sửa — 12/12/2026

Đã tạo branch local `feature/quotes-live-integration` từ `8fdc9b7`, fetch origin/main thành công (main không có commit mới). Đã triển khai getRates trong hai adapter hiện có, catalog resolver có provenance, partner header/config, AppModule và route chính. Không thay Prisma/schema/migration/OpenAPI hoặc các operation Booking/tracking/complaint. PR6 không thay đổi; chưa commit/push nhánh tích hợp.

Hướng dẫn vận hành hiện tại: [LIVE_SETUP.md](./LIVE_SETUP.md). Các mục khảo sát/phạm vi đề xuất bên dưới ghi lại baseline trước triển khai; quyền sửa đã được người dùng xác nhận, **không còn là blocker**. Patch đăng ký module đã được thực hiện trong source; không áp dụng lại patch đề xuất.

Kết quả mới trên Node24.24.0 portable, SHA256 đối chiếu nguồn chính thức: backend60/60 (22unit +1HTTP +14adapter +22PostgreSQL subtests +1parent), readiness5/5; frontend19/19; browser16/16 mock regression +4/4 main-route/API401 thật. Typecheck/build hai phía và lint Quotes/router đạt. Cảnh báo bundle frontend>500kB còn tồn tại, build exit0. Log lần chạy đầu thất bại vẫn lưu, kết quả cuối xem [ACCEPTANCE.md](./ACCEPTANCE.md).

Đã sửa hai lỗi tương thích được test phát hiện: DTO có expectedType rõ ràng để tsx không bỏ validation; optional numeric null của RepeatBox không chuyển thành0 khi nạp form. Không đổi snapshot/contract. Một test PostgreSQL mới dùng chính adapter + HTTP client thật, chỉ thay fetch tại ranh giới carrier; chứng minh normalization→HTTP→DB, **vẫn là carrier double**, không live.

Chưa có request carrier thật do credential và catalog đều thiếu. GHTK total mặc định null; chỉ dùng trực tiếp fee.fee khi có evidence xác nhận inclusive theo tài khoản, không tự cộng phí. GHN hàng nặng>=20kg chưa hỗ trợ vì snapshot thiếu metric từng item. Auth login/session và ghép BookingFlow vẫn chờ module của nhóm. Không tuyên bố có giá thật hoặc E2E hoàn chỉnh.

Ngày khảo sát: 12/12/2026. **CHƯA nghiệm thu live / E2E.** Không có giá GHN/GHTK thật để báo cáo. Không tạo vận đơn, thu tiền hoặc gọi API có phí. Tài liệu này bổ sung, không thay thế log kiểm thử lịch sử.

## Repository và dependency đã kiểm tra

- Repository `NguyenThiThuyTram/thiet_ke_he_thong_vietgo`; branch `feature/quotes`, HEAD `8fdc9b7401f2d75cbbdfc5e386cbb4e10aae73e5`. Fetch origin; main `b665bc4965169d847f29e1eb43008985d5cb20e1`, không có commit main mới cần ghép.
- [PR #6](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/6) đang mở, chưa merge. Khảo sát chưa thấy review/comment mới cần xử lý.
- Đã khảo sát các remote branch foundation/database, complaints-admin và shipments-uc02: GHN/GHTK vẫn là UnavailableCarrierAdapter; chưa tìm thấy triển khai getRates thật hoặc catalog địa chỉ. Auth mới có foundation.
- **Booking đã có** tại `origin/feature/shipments-uc02` (`b2efb07`): tái sử dụng ShipmentsModule/BookingFlow và bàn giao của Giang; không viết lại. BookingQuote cần QuoteInput + QuoteResult của cùng báo giá, snapshot và occurrenceId. Callback Quotes hiện trả selection; cần wrapper phối hợp lưu cả QuoteResult, không tự đoán dữ liệu còn thiếu.
- AppModule chưa import QuotesModule; `/app/tao-van-don` còn PlaceholderPage, `/dang-nhap` là PublicInfo. Không thể dùng JWT tự cấp hoặc preview để chứng minh đăng nhập E2E thật.
- Đã đối chiếu README, TEAM_HANDOVER, D01/D02 UC-01, D03 DBML/Data Dictionary/Prisma, D04, D05 WF-01, D07 SEQ01, D08 OpenAPI/integration-contract/architecture và source carrier/config. Không sửa các nguồn này.

## Mapping của nhóm và tài liệu chính thức

[API Mapping GHN – GHTK – VietGo](https://docs.google.com/spreadsheets/d/15Z9adlLPihxs-0tun1zSQzLksT2n7ZU6T6wxIf2EpxI/edit) đọc trực tiếp các tab GHN/GHTK/Mapping, A1:M60; modified time connector 05/11/2026. Sheet mô tả cả Booking và Quotes; không áp dụng field đăng đơn cho API fee. Không có crosswalk từng mã tỉnh/phường hoặc danh sách serviceCode đã phê duyệt trong phần đọc này.

### GHN

[Overview](https://developer.ghn.vn/en/docs/getting-started/overview): production `https://online-gateway.ghn.vn`, staging `https://dev-online-gateway.ghn.vn`. Header Token, ShopId và JSON cho các POST dưới đây. Token phải đúng môi trường và sở hữu shop.

[Available services](https://developer.ghn.vn/en/docs/master-data/get-service): POST `/shiip/public-api/v2/shipping-order/available-services`; body shop_id, tuyến cũ from_district/to_district hoặc tuyến mới is_new_*_address + *_ward_id_v2 + *_address_v2. Dùng service_type_id trả về, không service_id. Response code/data array phải hợp lệ; body trống có thể do shop không tồn tại, không tự đổi thành NO_SERVICE. Lỗi gồm USER_ERR_COMMON, CLIENT_NOT_BELONG_OF_SHOP, WARD_IS_INVALID, SERVER_ERROR_COMMON.

[Calculate fee](https://developer.ghn.vn/en/docs/order/calculate-fee): POST `/shiip/public-api/v2/shipping-order/fee`; weight gram, length/width/height cm, insurance_value/cod_value VND, service_type_id. Địa chỉ cũ cần district_id/ward_code; địa chỉ mới dùng *_ward_id_v2 và *_address_v2. Response `data.total` là tổng, `service_fee` là cước cơ bản, insurance_fee/cod_fee và các trường phụ phí có nghĩa riêng. Sheet Mapping ghi data.total_fee cho response tổng quát; không dùng nó thay data.total của endpoint fee. Không tự cộng phí; chưa chốt cách gom nhiều thành phần vào ba trường phí VietGo. Payer không nằm trong bảng tham số fee: không tự gửi payment_type_id của Booking. Lỗi đầu vào/quyền shop/địa chỉ phải trả lỗi an toàn, không raw message.

[Leadtime](https://developer.ghn.vn/en/docs/order/leadtime): POST `/shiip/public-api/v2/shipping-order/leadtime`, district/ward cũ và service_type_id; data.leadtime là Unix giây, leadtime_order có ISO. Trang này chưa mô tả field địa chỉ mới như fee: cần mapping legacy được xác minh hoặc để ETA null. Không lấy ETA từ API create order vì phạm vi chỉ đọc/báo giá.

[New province](https://developer.ghn.vn/en/docs/master-data/get-province-new): GET `/shiip/public-api/v3/master-data/province/all`.
[New ward](https://developer.ghn.vn/en/docs/master-data/get-ward-new): GET `/shiip/public-api/v3/master-data/ward/all-by-province-id?province_id=...&offset=0&limit=200`; `_id`, parent_id và status là dữ liệu GHN, không mặc nhiên bằng mã VietGo. Chỉ nhận bản ghi active và đúng tỉnh; data:null không phải danh mục hợp lệ. Cần đối chiếu tên/mã và phiên bản hành chính, không hardcode tuyến mẫu.

### GHTK

[Môi trường và token](https://api.ghtk.vn/docs/submit-order/logistic-overview/): production `https://services.giaohangtietkiem.vn`, staging `https://services-staging.ghtklab.com`. Header Token và X-Client-Source (PARTNER_CODE). Backend hiện chưa định nghĩa biến partner code; đề xuất nhóm trưởng duyệt `GHTK_PARTNER_CODE` trong env schema/service/example, chưa tự thêm. Token tạo trên website khách hàng, màn hình thông tin shop/cấu hình API; chọn quyền tính phí và các quyền đọc catalog cần thiết. Không cần quyền tạo đơn cho kiểm thử này. Xác thực thất bại có thể HTTP403; response success:false không phải thành công dù HTTP200.

[Fee](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/): GET `/services/shipment/fee`; pick_province/pick_ward, province/ward dùng **tên**; district optional trên trang tiếng Việt. weight **gram**, value VND; transport road/fly phải có căn cứ cấu hình. Có pick_address_id của kho; không dùng kho khác thay sender mà không đối chiếu. Response fee.fee, insurance_fee, extFees, delivery; không có trường tổng/ETA rõ ràng trong schema công bố. Giữ ETA null, không suy ra tổng bằng phép cộng. Cần xác nhận ý nghĩa tổng phí với GHTK trước khi cho chọn rate. fee.name (vùng cước) không tự coi là serviceCode. Sheet Mapping rule KG áp dụng products[].weight của đăng đơn, không API fee.

[Errors](https://api.ghtk.vn/docs/submit-order/error-handling/): 20101/HTTP401 token không hợp lệ; 10101/10103 lỗi hệ thống. Bảng lỗi fee vẫn liệt kê district/pick_district bắt buộc, khác trang fee tiếng Việt và tương tự trang tiếng Anh cũ. Cần account-specific verification; không tự đổi QuoteInput/API contract để né mâu thuẫn.

[Kho gửi](https://api.ghtk.vn/docs/submit-order/api-get-pick-addresses/): GET `/services/shipment/list_pick_add`; đọc ID/kho tài khoản, không log tên/điện thoại/địa chỉ kho.
[Giải pháp](https://api.ghtk.vn/docs/submit-order/solutions/): GET `/open/api/v1/shop/solution/list`; solution_id Long cần tránh mất chính xác JSON number, không tự coi đây là catalog dịch vụ cơ bản. Cần mapping road/fly/solution được nhóm duyệt vào carrier_services; Quotes chỉ đọc, không upsert.
[Địa chỉ đặc biệt](https://api.ghtk.vn/docs/submit-order/api-get-specific-addresses/): GET `/services/address/getAddressLevel4`, trả địa chỉ cấp4 từ province/district/ward_street, không thay thế catalog toàn quốc hoặc crosswalk VietGo.

## Phạm vi cần xác nhận quyền sửa

Đề xuất branch riêng `feature/quotes-live-integration` từ HEAD Quotes sau khi thống nhất với nhóm trưởng. Chưa tạo branch, commit hoặc push thay đổi này; không đưa shared code vào PR6.

1. `backend/src/integrations/carriers/ghn/ghn.adapter.ts`, `ghtk/ghtk.adapter.ts`: chỉ override getRates; giữ nguyên Booking/tracking/complaint. Dùng CarrierHttpClient chung; xác minh schema response; lỗi chuẩn CARRIER_TIMEOUT/CARRIER_ERROR/INVALID_RESPONSE, không secret/raw message.
2. Module carrier, resolver/catalog trong vùng dùng chung do nhóm trưởng chỉ định; crosswalk cần version, provenance, province/ward và mã hãng, không thay QuoteInput hoặc snapshot RepeatBox. Seed/mapping service phải được nhóm trưởng duyệt riêng; không tự sửa schema/migration.
3. CarrierHttpClient: hiện timeout mỗi request; getRates nhiều request cần **một deadline chung <=10 giây** và cùng AbortSignal. External abort hiện có thể bị classify NETWORK: adapter phải nhận biết deadline hoặc duyệt sửa client. Không retry vượt ngân sách; fee hợp lệ + ETA lỗi có thể giữ fee/ETA null trong ngân sách.
4. Env schema/service/.env.example cho partner header nếu được duyệt; không credential trong frontend. Hai base URL phải cùng loại môi trường dự kiến; cần chốt quy ước isMock cho staging thật, không lấy isMock=false làm bằng chứng live.
5. AppModule: patch cụ thể [register-module.proposed.patch](./live/register-module.proposed.patch), **chưa áp dụng**, chỉ đăng ký module, không giải quyết Auth/mapping/carrier.
6. `frontend/src/routes/router.tsx` và wrapper tích hợp do nhóm trưởng duyệt: QuotesPage trong PortalLayout, token provider Auth, VITE_API_MODE=api, Booking wrapper nhận input/result/selection đúng snapshot. Chưa thay placeholder bằng form thiếu Auth rồi gọi đó là E2E. Không tạo lại Booking/Auth.

## Credential readiness và cách chuẩn bị

Kết quả hiện tại: GHN_BASE_URL/GHN_TOKEN/GHN_SHOP_ID/GHTK_BASE_URL/GHTK_TOKEN đều chưa có giá trị; DB/JWT cục bộ đã có. Không xuất giá trị credential. Chủ tài khoản tự nhập vào `VIETGO/backend/.env` hoặc secret store, không gửi token trong chat, không dùng VITE_*.

- GHN: đăng nhập [portal chính thức](https://developer.ghn.vn/en/docs/token/get-token), mục quản lý token; lấy ShopId thuộc tài khoản/kho được phép báo giá, xác nhận whitelist IP nếu có. Không dùng token production cho staging.
- GHTK: đăng nhập [cấu hình API](https://khachhang.giaohangtietkiem.vn/web/thong-tin-shop/cau-hinh-api), tạo token có hạn/quyền tính phí; xác nhận partner code với chủ tài khoản và kho gửi hợp lệ. Staging cần tài khoản/quyền staging riêng, chưa xác minh được quyền thực tế.
- Node hiện 24.13.0 không đạt README >=24.14.1 <25. Cài Node24 từ nguồn [Node.js](https://nodejs.org/en/download), chọn bản >=24.14.1, <25; mở terminal mới, kiểm tra `node --version`, chạy lại kiểm thử. Không sửa engines/package.json.

## Công cụ đã chuẩn bị và cách chạy

Từ backend: `node --test src/modules/quotes/live/readiness.test.mjs` và `node src/modules/quotes/live/readiness.mjs`.
Harness chỉ đọc env, không HTTP/DB mutation, không in URL cấu hình hoặc secret. Exit2 là chưa nghiệm thu live, kể cả đã có credential; không giả định credential presence đồng nghĩa quyền API. [Log](./evidence/live-readiness-results.txt).

## Trạng thái nghiệm thu

- Mock/double: lịch sử 45/45 backend, 18/18 frontend; browser mock16/16, theo ACCEPTANCE/log cũ, **không phải kết quả chạy lại của lần khảo sát này**.
- HTTP/PostgreSQL thật: đã kiểm chứng trước đây với carrier doubles; chưa có rates nguồn hãng thật trong DB.
- Sandbox thật: CHƯA CHẠY GHN/GHTK, thiếu credential/mapping/adapter/quyền sửa.
- Production thật: CHƯA CHẠY GHN/GHTK; không có response/HTTP status/quoteId/rateId thực tế để ghi.
- E2E đăng nhập → main route → hai hãng → DB → chọn Booking: CHỜ Auth/router/adapter/catalog và quyền tích hợp; không có ảnh live. Ảnh preview lịch sử không đổi nhãn thành live.
- Giới hạn15phút, BigInt/string, ownership, RepeatBox, partial/503/NO_SERVICE và Booking callback giữ code/test hiện có; chưa kiểm chứng tương thích response hãng thật.

## Kế hoạch chạy khi được mở dependency

Chuẩn bị tối thiểu hai tuyến từ catalog đã duyệt, cùng shipment cho hai hãng; biến thể cân nặng/kích thước, khai giá/COD khi endpoint hỗ trợ. Ghi ngày giờ/environment/method/path/HTTP status/latency và business status. Sanitizer chỉ cho phép field kỹ thuật/phí/ETA, bỏ Token/header/log message/raw URL query/PII. Không lưu raw response rồi mới redaction.

Đối chiếu response carrier → normalized result → attempts/rates PostgreSQL → GET quote → UI, giữ quoteId/rateId dạng string; screenshot form/result/partial/DB/callback đã bỏ PII. Các tình huống lỗi khó tạo trực tiếp dùng double và ghi nhãn riêng. Không tạo Booking thật: kiểm tra callback lựa chọn, không gọi API tạo vận đơn có phí.

Kết quả báo giá từng tuyến hiện **NOT_RUN** cho cả GHN/GHTK; phí/ETA/quoteId/rateId/DB linkage chưa có. Chỉ lập bảng giá sau khi có response thực tế. Chưa đạt điều kiện hoàn thành cuối cùng của yêu cầu.
