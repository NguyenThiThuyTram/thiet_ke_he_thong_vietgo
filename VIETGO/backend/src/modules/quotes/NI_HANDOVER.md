> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

# NI01–NI07 — bàn giao giai đoạn Sandbox và Quotes → Booking

## Quyết định phạm vi mới của Trâm — hiện hành

**Cập nhật token mới lúc12:05 ngày13/12/2026 (Việt Nam):** chủ tài khoản xác nhận đã thu hồi/thay token và lưu file local; đã gọi lại GHN Sandbox account/master-data/service/fee thành công. Shop246323 active, kho có address, huyện3695/phường90737 Linh Trung, service53320/type2, kiện500g20×15×10cm/giá trị200000/COD0 có total20900. [Bằng chứng token mới, không chứa token](./evidence/ghn-sandbox-rotated-token-verification.json). Không kiểm chứng độc lập việc token cũ đã bị thu hồi. Blocker thiếu token mới đã được gỡ; vị trí đường UIT/crosswalk/binding và Booking/Tracking/COD/hủy vẫn chưa nghiệm thu. Không tạo vận đơn. Các ghi chú “chưa gọi lại Sandbox/chờ rotate” phía dưới là lịch sử trước xác nhận này.

GHN/GHTK **Production Quotes**; chỉ **GHN Sandbox** cho Booking/mã vận đơn/tracking/COD/hủy trong phạm vi API hỗ trợ. **GHTK Sandbox ngoài phạm vi nghiệm thu**, OTP401 không còn chặn nghiệm thu lần này. Các bảng và ghi chú cũ phía dưới giữ làm lịch sử.

| Mục | Trạng thái mới | Bằng chứng / dependency |
| --- | --- | --- |
| NI01 | PARTIAL | GHN Sandbox account/master-data/fee20900 đã kiểm chứng trước; token từng lộ cần rotate, chưa gọi lại bằng token cũ. GHTK Sandbox ngoài phạm vi. |
| NI02 | PARTIAL | Catalog Production3 phường giữ nguyên; mã Sandbox Linh Trung3695/90737 có bằng chứng; kho UIT/crosswalk theo tuyến cần chủ kho/Giang xác nhận. Không cố định service53320/phí20900 cho tuyến khác. |
| NI03 | PARTIAL | [Đề xuất cần Trâm duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md); chưa có environment binding trong DB/API, không chuyển rate Production vào Sandbox. Giang nối guard/requote/idempotency/service/kho. |
| NI04 | PARTIAL | Production nhiều kiện/tuyến đã kiểm chứng; quote11 mới21001/23210. Sandbox chỉ500g cùng phường, chưa đa tuyến bằng token mới. |
| NI05 | PASS | Quotes/Carrier/PG/RepeatBox và policy80/80, frontend/API client59/59. Lỗi/null/expiry giữ nguyên, không fallback; double tách live. |
| NI06 | PARTIAL | Quote11/rates19–20 POST201/GET200/DB/UI. UI GHTK khóa, GHN chờ Sandbox hợp lệ; gọi thẳng local backend cả hai rate403, không Shipment. Booking Sandbox/mã hãng/tracking/COD/hủy NOT_TESTED, cần Giang/Nghi/Trâm; Demo không thay Sandbox. |
| NI07 | PASS | Năm tài liệu được cập nhật phạm vi/runbook/dependency; PASS tài liệu không phải PASS tích hợp toàn hệ thống. |
| AC-01/02/03/04/08 | PASS phạm vi Quotes đã kiểm thử | Validation, hai giá Production/DB/UI, null phí/ETA, partial/error; không mở rộng sang Booking/Tracking/COD/hủy chưa chạy. |

[Browser](../../../../frontend/src/features/quotes/evidence/ni-acceptance/browser-result.json), [ảnh](../../../../frontend/src/features/quotes/evidence/ni-acceptance/comparison-production.png), [PostgreSQL](./evidence/acceptance-scope-postgres.json). Backend policy hiện chỉ ở **local quote-only harness**, chưa gắn ShipmentsService dùng chung. Không tuyên bố backend chính thức đã triển khai policy GHTK; Trâm/Giang cần review/tích hợp. UI acceptance bật VITE_QUOTES_ACCEPTANCE_MODE=1, Demo độc lập giữ nguyên.

Regression bổ sung: nguyên bộ Booking của Giang **17/17** trên PostgreSQL16 container mới tự dọn, carrier double; Quotes80/80 riêng, không cộng lẫn thành số test live. Chrome mock **16/16** chạy lại độc lập. Typecheck/build backend/frontend/tools và lint Quotes đạt trên Node24.24.0; backend chưa cấu hình lint, Vite vẫn cảnh báo bundle lớn. [Log Booking](./evidence/acceptance-scope-booking.txt), [log backend](./evidence/acceptance-scope-backend.txt), [log frontend](../../../../frontend/src/features/quotes/evidence/acceptance-scope-frontend.txt), [mock Chrome](../../../../frontend/src/features/quotes/evidence/acceptance-scope-mock.json).

Fetch: main1839143/Giangb2efb07 không đổi; không thấy branch tracking mới trên origin truy cập được. PR10 vẫn mở. Không sửa shared adapter/schema/migration/OpenAPI/Booking/Tracking hoặc tự gửi tin cho thành viên. Chrome đầu thiếu `/users/me` trong allowlist khiến reload mất phiên; đã sửa đúng endpoint Auth trong harness, thêm regression, Chrome chạy lại đạt; không thay Auth hay nới guard vận đơn. Không gọi Sandbox bằng token từng gửi chat, không retry signup GHTK, không tạo đơn Production.

## Lịch sử trước quyết định đổi phạm vi

Fetch origin: main `18391432ad3199efe5495d6f86dc7081e2c4f1ba`, Booking Giang `b2efb075f72e5e3c3f2e7b1db3ff4aacd3861219`, không đổi; GitHub không có PR mở trước lượt này. PR6/7 đã được nhóm trưởng merge, lượt này không merge. Auth thật và wrapper Booking hiện đã có. Các đoạn ngày12/12 bên dưới là lịch sử, gồm trạng thái chưa có tài khoản/chưa commit của thời điểm đó.

| Mục | Trạng thái | Bằng chứng và phần chưa đạt |
| --- | --- | --- |
| NI01 | PARTIAL | [GHN Sandbox thật](./evidence/ni-ghn-sandbox.json): account active Shop246323, master-data huyện3695/ward90737 Linh Trung, service53320/type2, fee20900. GHTK BLOCKED_EXTERNAL: OTP401 theo bằng chứng người dùng, chưa tự tái hiện/không thử lại. |
| NI02 | PARTIAL | [Audit catalog/DB](./evidence/ni-catalog-audit.json) chỉ 3 phường và 2 đường Thủ Đức. Sandbox xác minh mã Linh Trung riêng; không thay catalog Production bằng mã Sandbox. Địa chỉ đường UIT chưa xác minh độc lập; chưa có catalog toàn hệ thống. |
| NI03 | PARTIAL | Checklist và source Booking bên dưới; handoff thực qua Auth/HTTP/DB/UI Demo. Chưa có xác nhận cấu hình từ Giang; adapter createBooking hãng thật vẫn fail-closed. |
| NI04 | PARTIAL | [4 profile Production](./evidence/ni-production-matrix.json): 500g/1kg COD người nhận/5kg lớn/20kg; [liên tỉnh](./evidence/ni-production-interprovince.json). GHN20kg FAILED, GHTK Trấn Biên NO_SERVICE; không sửa thành thành công. Sandbox chỉ 500g cùng phường; chưa có nhiều tuyến Sandbox. |
| NI05 | PASS | Regression Quotes/Carrier/PostgreSQL và UI kiểm tra partial,503,timeout,NO_SERVICE,INVALID_RESPONSE, thiếu phí/ETA, ownership, expiry, mapping/auth lỗi; fault injection là test double, không cố gây lỗi hãng thật. Phản hồi Production NO_SERVICE và GHN hàng nặng được giữ nguyên. |
| NI06 | PARTIAL | [Production UI/Auth/GET](../../../../frontend/src/features/quotes/evidence/ni-production/browser-result.json) quote10/rates17–18 và [PostgreSQL](./evidence/ni-production-postgres.json) khớp21001/23210, expiry<=900s, không shipment. [Demo Auth/Booking](./evidence/ni-handoff-http.json)7 nhóm và Chrome thực reload/double-click. Booking Sandbox NOT_TESTED do adapter Giang chưa sẵn sàng; Demo không thay thế Sandbox. |
| NI07 | PARTIAL | [Hướng dẫn Windows/demo/restart](./NI_DEMO_RUNBOOK.md), profiles và blocker rõ. Chưa thể cung cấp quy trình Booking Sandbox đã nghiệm thu khi dependency chưa hoàn thành. |
| AC-01 | PASS | Validation frontend/backend, chuỗi trắng, dữ liệu kiện được lưu; backend/frontend regression và Chrome nhập đơn thật. |
| AC-02 | PASS | Production hai hãng trên tuyến đã xác minh, isMock=false, POST201/GET200/DB/UI; Demo gắn nhãn. Không suy ra hỗ trợ toàn quốc hay Sandbox cả hai hãng. |
| AC-03 | PASS | GHN21001/GHTK23210 khớp DB/API/UI; GHTK total dùng fee.fee không cộng extFees; thiếu phí giữ null, không mặc định0. |
| AC-04 | PASS | ETA hợp lệ mới hiện; lượt live hiện không có ETA, UI “Chưa có dữ liệu ETA”; test không tạo ETA giả. |
| AC-08 | PASS | Regression partial/503/timeout và NO_SERVICE, không fallback; phạm vi PASS là xử lý nghiệp vụ đã kiểm thử với double + các response live đã ghi, không phải mọi lỗi hãng đã thử live. |

Kết quả hiện hành: backend **78/78** (gồm RepeatBox và4 policy Sandbox), frontend/API client **57/57**; xem log `ni-current-*`. Auth được kiểm tra qua register/login HTTP và Chrome thực, không JWT broker. Typecheck/build hai phía, typecheck công cụ, lint Quotes frontend chạy lại; backend chưa có cấu hình lint. Chỉ gọi PASS sau khi đối chiếu log cuối. Log lịch sử75/57 và lượt thất bại cũ giữ nguyên.

Chrome mock mới **16/16**: [kết quả](../../../../frontend/src/features/quotes/evidence/ni-current-mock/browser-results.json). Lượt đầu trỏ nhầm preview API bị guard từ chối; lượt sau assertion loading còn nhãn cũ “Đang lấy báo giá…” trong khi main hiện dùng “Đang xử lý…”. Chỉ sửa selector của browser test trong Quotes, không sửa sản phẩm hoặc nới timeout. Hai log lỗi trước được giữ tại cùng thư mục; lượt cuối16/16 và lint đạt. Ảnh Production/Demo đã xem trực tiếp, input Production được che; handoff dùng tên/điện thoại synthetic và đường công khai.

GHTK **BLOCKED_EXTERNAL_AUTH** (nguồn: người dùng): trang `https://khachhang-staging.ghtklab.com`, endpoint `/fw/fancy-public/api/v1/register-shop/send-otp`, preflight200/OTP401, message `Unauthenticated`, LogID `6b1e06b55b005230`, RequestID `aec80fb6-616a-4408-b9aa-20cd3ccfc963`. Chưa rõ nguyên nhân. Trâm/chủ tài khoản gửi thông tin này cho hỗ trợ GHTK để xin tài khoản/quyền staging; không tự động đăng ký lại, không lách auth. Khi được cấp token, nhập file local, chạy readiness/account/catalog/compare rồi phối hợp Giang Booking staging. Production ShopCode S23183565 không dùng thay credential staging.

GHN Sandbox kho có address và API xác nhận Linh Trung, không phải bằng chứng vị trí đường UIT hoặc mã Linh Xuân. Chủ kho/Giang đối chiếu địa chỉ công khai UIT và mã địa giới với GHN trước Booking. GHN Production metadata kho rỗng trước đây chưa được xác minh lại ở lượt NI; không tuyên bố hai kho đăng ký tương đương chỉ vì cùng payload báo giá.

Local hiện có Production quote-only3025/FE5185 (Auth thật, chặn Booking writes, TTL60phút) và Demo3024/FE5184 (DB riêng tự dọn sau30phút). Không đưa secret lên frontend/log/Git. Token Sandbox đã được gửi trong chat: chủ tài khoản nên thu hồi/cấp mới sau phiên kiểm thử; không ghi giá trị token vào tài liệu. Không sửa shared source, schema, migration, OpenAPI hoặc nghiệp vụ Giang.

Ngày12/12/2026, nhánh `feature/quotes-sandbox-validation`, base `origin/main=1839143`. Xem [ma trận task/file/dependency/test/AC](./NI_PLAN.md). Không viết lại Quotes/Carrier Adapter/Booking, không sửa schema, migration, OpenAPI, Auth, Router hoặc AppModule.

## Kết luận hiện tại

**Đã kiểm chứng luồng nội bộ Auth → Quotes → Booking → PostgreSQL và UI với carrier Demo trên môi trường cô lập. Chưa nghiệm thu tạo vận đơn Sandbox.** Người dùng xác nhận chưa có tài khoản Sandbox; hai adapter createBooking thật vẫn chưa được triển khai trong main hiện tại. Không dùng credential production để test Sandbox, không tạo vận đơn production và không thay bằng mock rồi gọi là Sandbox thành công.

Production Quotes GHN21001/GHTK23210 đã nghiệm thu ở PR6/7; tái sử dụng toàn bộ [bằng chứng](./FINAL_HANDOVER.md), không gọi lại chỉ để tạo số liệu mới. GitHub hiện cho thấy nhóm trưởng đã merge PR4/5/6/7/8/9; lượt NI không thực hiện merge, push hoặc mở PR.

| Task | Trạng thái thực tế | Phần còn chờ |
| --- | --- | --- |
| NI01 | Đã xác minh tài liệu chính thức và hoàn thiện preflight an toàn; readiness hiện BLOCKED, exit2 | Cần tài khoản/token/ShopId staging riêng và account/fee response thực tế của cả hai hãng |
| NI02 | Audit catalog hiện có và service DB đã chạy: 3 phường cụ thể, 2 street Thủ Đức, GHN-TYPE-2 và GHTK-ROAD active, chỉ đọc | Catalog Sandbox phải lấy/xác minh lại trên tài khoản staging; không tự sao chép mã vùng production |
| NI03 | Đã đối chiếu source Giang, lập checklist service/kho/đơn vị và điểm gọi createBooking bên dưới | Trâm/Giang xác nhận cấu hình và kho staging, Giang hoàn thiện carrier Booking theo G02/G03 |
| NI04 | 4 profile kiện/tuyến synthetic qua HTTP/DB thực đạt; giữ bằng chứng production hai chiều trước đó | Kiểm thử nhiều tuyến Sandbox thực chờ NI01/NI02; Demo không chứng minh phạm vi giao hàng |
| NI05 | Đạt trong kiểm thử có kiểm soát: thiếu total/ETA, partial/error/503/NO_SERVICE/expiry; không fallback | Những ca phản hồi Sandbox thực còn pending; không cố gây sự cố lên production |
| NI06 | Đạt luồng nội bộ trên DB riêng, Auth và UI thật, carrier Demo ghi nhãn; đúng quoteId/rateId, snapshot, idempotency và xác nhận người dùng | Quotes → carrier Booking Sandbox → mã hãng thật vẫn BLOCKED bởi credential và createBooking adapter |
| NI07 | Đã có hướng dẫn riêng Production/Sandbox/Demo và các lệnh preflight/account/compare chỉ đọc | Bổ sung account/fee/booking evidence khi dependencies được cấp, không công bố trước khi chạy |

## Nguồn chính thức và tài khoản Sandbox

Đã đọc ngày12/12/2026:

- [GHN API Overview](https://developer.ghn.dev/en/docs/getting-started/overview): production `https://online-gateway.ghn.vn`, staging `https://dev-online-gateway.ghn.vn`.
- [GHN Get Token](https://developer.ghn.dev/en/docs/token/get-token): đăng nhập Developer Portal staging `https://developer.ghn.dev`, xác minh tài khoản/OTP, Manage token; tài khoản và token tách với production. ShopId lấy từ thông tin tài khoản staging, xác nhận thuộc đúng token và active.
- [GHN Calculate Fee](https://developer.ghn.dev/en/docs/order/calculate-fee): staging fee POST `/shiip/public-api/v2/shipping-order/fee`; gram/cm/VND, service_type_id2 cho hàng dưới20kg, cần kho và mã vùng từ đúng môi trường. Các địa chỉ ví dụ trong docs không mặc nhiên là route của tài khoản nhóm.
- [GHTK tổng quan](https://api.ghtk.vn/docs/submit-order/logistic-overview/): staging `https://services-staging.ghtklab.com`, trang khách hàng `https://khachhang-staging.ghtklab.com`, Token và PARTNER_CODE theo tài khoản/quyền được cấp. Đăng nhập/đăng ký trên trang staging, vào quản lý API token theo tài liệu; nếu không tự đăng ký hoặc không được cấp quyền, Trâm liên hệ GHTK. Chưa có tài khoản nên chưa xác nhận khả năng tự onboarding thực tế của tài khoản nhóm.
- [GHTK fee](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/) và [Pro §3.2](https://pro-docs.ghtk.vn/3-shipping_api/#32-calculate-shipping-fee-api): endpoint GET `/services/shipment/fee`; delivery=false là không phục vụ điểm đó; không coi fee.name là mã dịch vụ. Giữ xử lý pro-shape fee.fee là tổng đã kiểm chứng, không cộng extFees lần nữa; shape thiếu căn cứ giữ null như code hiện tại.

Chủ tài khoản tự thao tác OTP/token; không gửi token trong chat hoặc ảnh. Không thử token production trên staging để đoán quyền. Việc tài liệu có host staging **không chứng minh** tài khoản nhóm đã có quyền API.

## Kiểm kê thay đổi và an toàn bàn giao

Chỉ có thay đổi trong hai thư mục Quotes, không sửa source Booking/Carrier Adapter/Auth dùng chung. [Quét bảo mật](./evidence/ni-security.json) không khớp credential hiện hành/JWT/private key, không có file .env/node_modules/build output trong diff; ảnh dùng tài khoản synthetic và mã DEMO. .env.sandbox.local được Git ignore. Chưa commit/push hoặc mở PR mới cho giai đoạn NI. Đã bỏ upstream origin/main khỏi nhánh công việc để tránh push nhầm.

Source Booking trên main được đối chiếu với `origin/feature/shipments-uc02=b2efb07`: nhóm đã bổ sung wrapper ShipmentRoutes và hỗ trợ/nhãn Demo; không tự áp lại PR5. Đề nghị Giang review checklist service/kho dưới đây khi triển khai G02/G03; chưa có trao đổi/xác nhận từ Giang được ghi nhận nên NI03 chưa đánh dấu hoàn thành.

## Cấu hình và lệnh Sandbox — chỉ đọc account/quote

1. Sao chép mẫu `next/sandbox.env.example` thành **backend/.env.sandbox.local** (Git ignore); giữ backend/.env production hiện có nguyên trạng.
2. Điền token/ShopId staging riêng; tạo JWT_SECRET riêng tối thiểu32byte, DATABASE_URL PostgreSQL localhost với database riêng tên như `vietgo_quotes_sandbox`. Không dùng database `vietgo` chung cho booking Sandbox. Migration vẫn dùng file hiện có, không sửa schema.
3. Trong backend, Node>=24.14.1<25, chạy:

```powershell
node --import tsx src/modules/quotes/next/sandbox.mts readiness .env.sandbox.local
node --import tsx src/modules/quotes/next/sandbox.mts account .env.sandbox.local
```

Readiness exit2/BLOCKED hiện là kết quả đúng vì chưa có profile/credential, không gửi request Sandbox. Khi đủ cấu hình, CONFIGURED_NOT_API_VERIFIED chỉ xác nhận policy cấu hình, không phải API đã thành công. Account dùng lại CLI đọc shop/kho hiện có; không log body/header/token/địa chỉ riêng. Cần đối chiếu thêm kho/mã vùng theo checklist NI03 trước tính phí.

4. Tạo catalog JSON **riêng cho Sandbox** theo `quote-catalog.ts`: mỗi địa chỉ/dịch vụ có evidence từ API staging; serviceCode nội bộ phải khớp catalog DB được duyệt. Không lấy v3 ID production mặc định làm ID staging. Đặt CARRIER_QUOTE_CATALOG_PATH riêng và chỉ đặt SANDBOX_CATALOG_VERIFIED=1 sau khi thực sự đối chiếu. Cờ này là xác nhận của người vận hành, không thay bằng chứng response hãng.
5. Chuẩn bị QuoteInput JSON cục bộ với tuyến staging được hai hãng xác minh, cùng parcel/payer/COD; không đưa PII vào Git. Sau đó:

```powershell
node --import tsx src/modules/quotes/next/sandbox.mts compare .env.sandbox.local C:\local-only\verified-sandbox-input.json
node --import tsx src/modules/quotes/next/catalog-audit.mts .env.sandbox.local
```

Launcher chỉ có readiness/account/compare; không có lệnh tạo đơn. Nó từ chối host production, token trùng với token production đang cấu hình, database ngoài localhost hoặc database dùng chung, catalog cùng path production, thiếu field; child process không kế thừa carrier credential/partner/demo mode từ môi trường cha. Optional carrier keys được đặt rỗng để dotenv không lấp lại bằng production. Đây là chặn nhầm cấu hình; người vận hành vẫn phải chứng minh nguồn token/quyền/catalog staging.

## Checklist phối hợp Trâm/Giang (NI03)

Chưa gửi tin nhắn hoặc sửa code của Giang trong lượt này; checklist sẵn để nhóm dùng xác nhận:

1. Trâm xác nhận base cấu hình Sandbox/production và quyền token. GHN shop của đúng tài khoản staging phải active, metadata địa chỉ đủ, ward/province/district thuộc cùng hệ mã; không coi shop active là kho đã tương đương. Metadata kho GHN production rỗng là evidence cũ, chưa được kiểm lại trong lượt NI.
2. GHTK lấy pick_address_id từ list_pick_add của **cùng tài khoản staging**; so khớp sender chính xác, không chọn kho chỉ vì cùng phường. Không chuyển địa chỉ kho riêng giữa hai hãng nếu chưa được chủ dữ liệu cho phép.
3. `GHN-TYPE-2` là serviceCode nội bộ; quote adapter dùng service_type_id2. Giang phải xác minh trường service_id/service_type_id mà createBooking cần, không truyền chuỗi nội bộ thành ID hãng. `GHTK-ROAD` là transport road, không phải fee.name hoặc warehouse ID.
4. Booking snapshot giữ gram/cm/VND từ quote; adapter Booking chịu trách nhiệm đổi đơn vị theo API hãng. Payer/COD/declaredValue/địa chỉ/dịch vụ phải khớp; không tự suy field thiếu. Hàng GHN>=20kg còn thiếu item metrics trong snapshot, vẫn là blocker, không tự sửa API Contract.
5. `ShipmentRoutes → BookingFlow` đã nối callback có result/input, initialRateId; POST Booking chỉ gửi rateId/bookingKey/occurrenceId theo OpenAPI. QuoteId truy qua rate/attempt/request ở Backend; không thêm DTO field.
6. Khi G02/G03 sẵn sàng, chạy quote Sandbox mới → xác nhận → kiểm mã hãng Sandbox và DB, thử replay cùng UUID không tạo trùng, timeout/UNKNOWN không retry mù. Không trỏ cấu hình sang production để hoàn tất tiêu chí còn thiếu.

## Kiểm thử đã chạy và bằng chứng

`next/handoff.mts` dùng AppModule hiện tại, migrations/seed hiện có trên database mới `quotes_ni_<timestamp>`. Không truncate dữ liệu phát triển. Process chỉ có credential DB localhost/JWT ngẫu nhiên, token carrier rỗng; mọi fetch ra ngoài loopback bị chặn trước request. Adapter Demo của Trâm được tái sử dụng, các fault injection chỉ trên instance trong harness, không sửa nghiệp vụ Booking/adapter source.

- [7/7 nhóm kiểm tra HTTP/DB](./evidence/ni-handoff-http.json): Auth register/login, quote POST/GET/ownership/401, cả hai carrier Demo → Booking/Shipment, đúng service/rate/request/snapshot, idempotent replay, 4 profile1/500/1500/19999g và kích thước khác nhau, expiry, thiếu total/ETA, partial/503/NO_SERVICE. External requests0, production orders0. `--run` tự drop đúng DB riêng sau chạy.
- [Audit catalog chỉ đọc](./evidence/ni-catalog-audit.json): Thủ Đức/Hồ Chí Minh, Ba Đình/Hà Nội, Trấn Biên/Đồng Nai; GHN-TYPE-2/type2 và GHTK-ROAD/road active trong DB. Hai street công khai chỉ được xác minh ở Thủ Đức. Không có mới mapping/coverage quốc gia hay Sandbox được suy từ audit này.
- [Browser thật](../../../../frontend/src/features/quotes/evidence/ni-handoff/browser-result.json): đăng ký/đăng nhập trên UI Auth, quote11/rate16→shipment3 DEMO trong DB cô lập; không POST Booking trước xác nhận; reload khôi phục handoff; bấm xác nhận hai lần chỉ một request. Quote201/Booking201, external requests0.
- [Đọc lại PostgreSQL cho browser](./evidence/ni-browser-postgres.json): quote11/rate16/shipment3 khớp browser, booking SUCCESS, mã DEMO và đúng1 attempt; query read-only trên DB riêng.
- Ảnh [quote Demo](../../../../frontend/src/features/quotes/evidence/ni-handoff/quotes-demo.png), [xác nhận](../../../../frontend/src/features/quotes/evidence/ni-handoff/booking-confirmation-demo.png), [kết quả DEMO](../../../../frontend/src/features/quotes/evidence/ni-handoff/shipment-result-demo.png). Không gọi đây là ảnh Sandbox hoặc production shipment.
- Sandbox profile policy:3/3 test đạt; backend regression Quotes/Carrier/PG và policy tổng **75/75**, fail0/skip0. Frontend Quotes/Booking/API client **57/57** đạt. Typecheck/build hai phía, typecheck công cụ .mts và lint feature Quotes đạt trên Node24.24.0 portable; backend không cấu hình lint. [Tổng hợp](./evidence/ni-validation.json), [backend log](./evidence/ni-backend-regression.txt), [frontend log cuối](../../../../frontend/src/features/quotes/evidence/ni-frontend-regression-final.txt). Vite vẫn có cảnh báo bundle lớn. Lượt frontend đầu dùng env3024 của UI test làm assertion API URL mặc định sai và một ca Booking vượt timeout; đã chạy lại với env test mặc định, một worker, không sửa nghiệp vụ hoặc nới timeout,57/57 đạt. Lint harness ban đầu thiếu import URL, đã sửa import và chạy lại đạt. Docker ban đầu tắt; đã khởi động, compose PostgreSQL16 healthy. Không dùng số72/45 lịch sử để gọi là lượt kiểm thử NI.

## Chạy Demo nội bộ an toàn và Production Quotes

```powershell
# Backend: cần Docker/PostgreSQL phát triển localhost đang chạy.
node --import tsx src/modules/quotes/next/handoff.mts --run
# Hoặc --serve: chạy cùng 7 nhóm kiểm tra rồi giữ server localhost3024 trong30phút.
node --import tsx src/modules/quotes/next/handoff.mts --serve
```

Frontend Demo riêng: VITE_API_MODE=api, VITE_API_BASE_URL=http://127.0.0.1:3024/api/v1, VITE_CARRIER_DEMO=1, VITE_QUOTES_LOCAL_SESSION_URL và VITE_QUOTE_ADDRESS_CATALOG_URL để rỗng; Vite bind127.0.0.1:5184. Mở http://127.0.0.1:5184/dang-ky, dùng tài khoản synthetic mới; `/app/tao-van-don` là luồng thật của main với **carrier Demo**, không broker USER cũ. Server tự đóng và drop DB riêng sau30phút; không dùng dữ liệu demo làm nơi lưu lâu dài. Có thể chạy lại --serve để tạo DB mới; không sửa/xóa database khác để dọn test.

Production Quotes giữ hướng dẫn LIVE_SETUP và catalog đã nghiệm thu: CARRIER_MODE=live, production hosts/tokens ở backend/.env, frontend API mode và VITE_CARRIER_DEMO tắt. Chỉ gọi account/compare/Quotes API đọc/tính phí; **không xác nhận Booking khi đang dùng production**. Việc main đã có wrapper Booking không phải cho phép tạo vận đơn production trong test. Để test xác nhận, dùng môi trường cô lập Demo nói trên hoặc Sandbox sau khi Giang hoàn thiện.

## Việc chủ tài khoản cần làm tiếp

Tạo/xin cấp tài khoản Sandbox GHN/GHTK theo các link chính thức, cấu hình .env.sandbox.local riêng (không gửi token trong chat), đăng ký/xác minh kho staging và quyền fee. Trâm/Giang xác nhận checklist service/kho và hoàn thiện adapter Booking Sandbox. Khi báo đã sẵn sàng, chạy preflight/account/catalog/compare, rồi kiểm thử carrier Sandbox E2E; chỉ bổ sung trạng thái ĐẠT khi có response và DB/UI proof thực tế.
