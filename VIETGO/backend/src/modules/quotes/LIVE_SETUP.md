> Current PR #11 final implementation (2026-12-14): [FINAL_REVIEW.md](./FINAL_REVIEW.md). Backend98/98, frontend73/73;21 production quote records matched. GHTK3->6 static mappings plus approved runtime resolver. Booking remains2pass8fail2cancelled. Four approved shared integration files changed; all older notes below are historical.

> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

> **Phạm vi hiện hành của Trâm:** GHN/GHTK Production Quotes, vận đơn chỉ GHN Sandbox; GHTK Sandbox ngoài phạm vi, không còn blocker. Xem [runbook](./NI_DEMO_RUNBOOK.md), [trạng thái](./NI_HANDOVER.md), [đề xuất binding/requote cần duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md). Frontend nghiệm thu bật VITE_QUOTES_ACCEPTANCE_MODE=1; GHTK chỉ báo giá, GHN chờ Sandbox hợp lệ. Không thay token/host Production bằng Sandbox để dùng rate cũ. Token Sandbox từng lộ cần chủ tài khoản rotate trong file local trước gọi lại. Booking/Tracking/COD/hủy Sandbox chỉ PASS khi có bằng chứng thực; Demo tách riêng, Auth thật, không broker JWT.

> R02/R03: **bắt buộc QUOTES_LOCAL_USER_ID**. Broker chỉ chạy từ source CLI `.mts` trong môi trường phát triển, không từ dist. Làm theo [DEV_SESSION.md](./DEV_SESSION.md) trước khi dùng các hướng dẫn lịch sử bên dưới.

> **Giai đoạn NI01–NI07:** main mới đã có Auth và wrapper Booking. Xem [NI_HANDOVER.md](./NI_HANDOVER.md) để chạy Production Quotes, cấu hình Sandbox tách biệt và test Demo cô lập. Sandbox chưa có tài khoản; không dùng production token để tạo đơn test. Demo mới dùng Auth thật, không cần broker USER cũ. Mẫu cấu hình riêng ở `next/sandbox.env.example`.

> **B?n giao cu?i 12/12/2026:** xem [FINAL_HANDOVER.md](./FINAL_HANDOVER.md) cho tr?ng th?i hi?n h?nh, ma tr?n to?n b? UC-01, file d?ng chung, k?t qu? 70/70 backend +23/23 frontend +16/16 Chrome mock v? b?ng ch?ng production quote4 (GHN21001/GHTK23210). C?c ph?n ph?a d??i gi? nguy?n l?ch s?; kh?ng d?ng c?c m?c ch?a c? credential/ch?a t?ch h?p l?m tr?ng th?i hi?n t?i. Nh?nh b?n giao `feature/quotes-live-integration`; PR6 gi? nguy?n, ch?a m? PR t?ch h?p, ch?a merge.

# Chạy Quotes với API carrier thật

Cập nhật production12/12: đã có credential và [bằng chứng gọi hãng/DB/UI thật](./PRODUCTION_LIVE_RUN.md). GHTK tài khoản này chấp nhận Token-only; partner code chỉ gửi khi được cấp, không tự tạo. Người dùng đã cho phép phiên USER localhost15phút riêng; `local-user-session.ts --local-user-session --input <local-input.json>` là công cụ chẩn đoán dev, không thuộc Auth/AppModule hoặc production login. Cần QUOTES_LOCAL_FRONTEND_ORIGIN khớp frontend, broker127.0.0.1:3031, ViteDEV đặt VITE_QUOTES_LOCAL_SESSION_URL=http://127.0.0.1:3031/session; token không ghi file/storage. Hết15phút broker tự dừng, UI bỏ bearer; không tự gia hạn. Hai dịch vụ dev được provision bằng công cụ quản trị riêng, QuotesService không upsert.

Hệ thống đang chạy localhost5181→Backend3022; phiên mới nhất hết11:41:59 ngày12/12/2026. Có thể nhập địa chỉ và lấy lại báo giá, không gọi Booking. GHN31501VND; GHTKhiệnNO_SERVICE cho TrấnBiên/ĐồngKhởi, chưa là hai rate khả dụng. Các mục “thiếu credential” bên dưới ghi baseline trước lần chạy này.

Branch local: `feature/quotes-live-integration`, từ Quotes `8fdc9b7`; main đã fetch, không có thay đổi mới cần merge. Chưa commit/push nhánh tích hợp, PR6 giữ nguyên.

## 1. Tài khoản và credential

Chủ tài khoản thao tác trực tiếp trên website chính thức; không gửi token/OTP trong chat hoặc chụp ảnh token.

**GHN**

1. Mở [GHN Developer production](https://developer.ghn.vn) hoặc [staging](https://developer.ghn.dev), đăng nhập số điện thoại và xác minh theo [hướng dẫn token chính thức](https://developer.ghn.vn/en/docs/token/get-token).
2. Mở menu tài khoản → Manage token → xác minh OTP để xem/copy token vào backend `.env`. Token hai môi trường khác nhau.
3. Lấy ShopId trong thông tin tài khoản; có thể đối chiếu bằng [Get Shop](https://developer.ghn.vn/en/docs/shop/get-shop). Kho phải active và thuộc tài khoản token. Nếu chưa có kho/tài khoản vận chuyển, hoàn tất đăng ký/onboarding trên kênh GHN chính thức và đăng ký điểm lấy với chủ tài khoản/GHN. Không dùng ShopId mẫu trong tài liệu.
4. Đối chiếu địa chỉ kho và sender thực tế, quyền đọc/báo giá và IP được phép. Script chỉ đọc shop; không tự gọi Create Shop hoặc Create Order.

**GHTK**

1. Mở [website khách hàng GHTK](https://khachhang.giaohangtietkiem.vn/web), đăng nhập hoặc hoàn tất đăng ký theo giao diện của hãng.
2. Mở [cấu hình API](https://khachhang.giaohangtietkiem.vn/web/thong-tin-shop/cau-hinh-api) → Tạo Token → đặt tên, hạn sử dụng và quyền tính phí; thêm quyền đọc kho cần dùng. Đây là thao tác theo [tài liệu chính thức](https://api.ghtk.vn/docs/submit-order/logistic-overview/).
3. Lấy PARTNER_CODE/shop code từ chủ tài khoản hoặc GHTK để gửi X-Client-Source; không lấy token làm partner code. Kiểm tra kho gửi đã đăng ký trong tài khoản; nếu thiếu, chủ tài khoản thêm điểm lấy/kho theo giao diện GHTK hoặc liên hệ hỗ trợ hãng. Script đọc danh sách kho nhưng không in PII kho.
4. Nếu dùng staging, cần tài khoản staging tương ứng tại `https://khachhang-staging.ghtklab.com`; không dùng token production để giả định staging hoạt động.

## 2. Backend .env cục bộ

Giữ nguyên DATABASE_URL/JWT_SECRET đã có. Tự điền các biến trong `.env.example`:

- Production: GHN_BASE_URL=`https://online-gateway.ghn.vn`; GHTK_BASE_URL=`https://services.giaohangtietkiem.vn`.
- Staging: GHN_BASE_URL=`https://dev-online-gateway.ghn.vn`; GHTK_BASE_URL=`https://services-staging.ghtklab.com`.
- GHN_TOKEN, GHN_SHOP_ID, GHTK_TOKEN, GHTK_PARTNER_CODE: credential của đúng tài khoản/môi trường.
- CARRIER_QUOTE_CATALOG_PATH: đường dẫn tuyệt đối tới JSON mapping được xác minh; không trỏ tới `.env` hoặc file secret.
- CARRIER_REQUEST_TIMEOUT_MS<=10000; adapter dùng một deadline chung tối đa9500ms để về trước timeout10s của QuotesService.

Không thêm credential carrier vào frontend hoặc VITE_*. `.env` và input chứa thông tin cá nhân để ngoài Git. Khởi động lại backend sau khi cập nhật.

## 3. Catalog bắt buộc, không suy đoán mã

`live/catalog.example.json` chỉ là cấu trúc rỗng, **không phải mapping dùng được**. Kiểu được validate trong `integrations/carriers/quote-catalog.ts`:

- version=1, addresses=[], services=[].
- Mỗi address: provinceCode/wardCode đúng QuoteInput; provinceName/wardName; evidence mô tả nguồn và ngày xác minh. `ghn` là `{wardId:number}` từ catalog mới hoặc `{districtId:number,wardCode:string}` từ catalog cũ. `ghtk` là `{province:string,ward:string,district?:string}` theo tên hãng chấp nhận.
- Chỉ ghép đúng tỉnh/phường có provenance; không chuyển số VietGo thành ID GHN trực tiếp hoặc lấy tên hiển thị bất kỳ thay tên GHTK.
- Mỗi service: carrier, serviceCode/serviceName nội bộ, evidence; GHN có serviceTypeId được available-services trả về; GHTK có transport=road/fly theo tài khoản. Các mã nội bộ phải có trong carrier_services và active. Quotes không upsert, không đổi schema/seed; nhóm trưởng phê duyệt danh mục trước khi chạy.
- Không dùng fee.name vùng cước GHTK làm serviceCode. GHN>=20kg cần thông tin hàng nặng chi tiết ngoài snapshot chung hiện tại; adapter từ chối thay vì tự tạo trọng lượng/kích thước item.
- `ghtkInclusiveFeeEvidence` **để thiếu mặc định**. Chỉ thiết lập nếu đã có xác nhận áp dụng cho tài khoản rằng fee.fee bao gồm toàn bộ phí; khi đó dùng trực tiếp fee.fee làm tổng. Không có cơ sở này thì totalFee=null, không cho chọn rate; không tự cộng insurance/extFees, không tự suy ETA. Credential đơn thuần chưa giải quyết được điểm này.

Nguồn/khác biệt tài liệu, bao gồm mâu thuẫn district GHTK: [LIVE_INTEGRATION.md](./LIVE_INTEGRATION.md). Chưa có crosswalk thực tế được nhóm cấp nên việc so sánh live vẫn chờ dữ liệu này.

## 4. Lệnh kiểm tra, chỉ đọc/báo giá

Từ backend, dùng Node>=24.14.1<25; lượt kiểm thử hiện dùng portable24.24.0 đã đối chiếu SHA256 từ nodejs.org. Không đổi Node hệ thống hoặc engines.

```powershell
node src/modules/quotes/live/readiness.mjs
node --import tsx src/modules/quotes/live/check-connection.ts
node --import tsx src/modules/quotes/live/compare.ts C:\local-only\quote-input.json
```

- readiness exit2 là NOT_LIVE_VERIFIED; không gọi mạng.
- check-connection chỉ đọc shop/kho, không xác nhận quyền báo giá chỉ từ account-read thành công.
- compare validate QuoteInput và gọi **chính hai adapter production**, in path/transport/latency và kết quả chuẩn hóa; không ghi DB, không JWT, không tạo vận đơn. `HTTP_2XX` là transport thành công, không suy thành HTTP200 hoặc business success. Không lưu raw body/header/query; kết quả chuẩn hóa giữ phí/ETA, không chứa địa chỉ/điện thoại.
- Dùng ít nhất hai tuyến hợp lệ, cùng input cho hai hãng; đổi trọng lượng/kích thước/khai giá/COD theo khả năng endpoint. Không coi fixture test là response live.

Để ghi DB qua Backend chạy thật, cần phiên USER thật từ Auth:

```powershell
node --import tsx src/modules/quotes/live/http-compare.ts C:\local-only\quote-input.json
```

Đặt `VIETGO_LIVE_USER_TOKEN` bằng cơ chế secret cục bộ (không paste token trong lệnh/chat), và `VIETGO_LIVE_API_BASE_URL` localhost kèm `/api/v1/`. Script POST/GET Quotes, ghi quoteId/rateId và phí an toàn; không cấp JWT giả và không tạo Booking. Đối chiếu rates/attempts trực tiếp trong DB trước nghiệm thu. Script chưa có phiên hợp lệ để chạy thành công trong môi trường hiện tại.

## 5. Frontend trên route chính

Đặt local frontend VITE_API_MODE=api, VITE_API_BASE_URL trỏ Backend `/api/v1`, CORS_ORIGINS backend khớp frontend; khởi động lại. Truy cập `/app/tao-van-don`, dùng QuotesPage thật trong PortalLayout. Route này chặn mock mode.

Catalog UI tùy chọn: `export-addresses.ts <đường-dẫn-file-mới>` xuất duy nhất provinceCode/wardCode/provinceName/wardName; phục vụ file này như tài nguyên tĩnh cùng origin và đặt VITE_QUOTE_ADDRESS_CATALOG_URL. Không publish file backend chứa cấu hình/evidence/account; không cần thêm API ngoài contract. Khi không cấu hình catalog tĩnh, có thể nhập mã đã xác minh thủ công.

Auth foundation chưa cung cấp login API/session. Nhóm Auth phải cấp phiên qua `setAuthTokenProvider(() => accessToken)` có sẵn; không lưu bearer vào browser storage hoặc bỏ JWT guard để demo. Chưa tích hợp đăng nhập thật thì route trả401 đúng. BookingFlow ở branch Giang chưa ghép vào nhánh này: wrapper có thể dùng onSelectRate của QuotesRoute, cần phối hợp QuoteInput+QuoteResult cùng snapshot/occurrenceId. Chưa gọi Booking hoặc đổi interface carrier Booking/tracking/complaint.

## 6. Điều kiện nghiệm thu còn mở

Credential/quyền API, crosswalk có nguồn, carrier_services đã duyệt, xác nhận tổng GHTK, phiên Auth thật và wrapper Booking. Không có giá live/ảnh so sánh live/quoteId nguồn hãng để báo lúc này. Ảnh main-route hiện chứng minh validation, responsive và401 thật; ảnh16 scenario regression còn dùng mock rõ nhãn.


## Ch?y l?i m?i tr??ng b?n giao cu?i (kh?ng Auth E2E)

D?ng Node >=24.14.1 <25 (?? ch?y to?n b? check tr?n portable24.24.0). T? backend, gi? .env ri?ng v? ch?y c?c b??c theo th? t?:

1. Docker compose PostgreSQL theo repo; kh?ng reset database. N?u m?y m?i, ch?y migration/seed hi?n c? theo README.
2. `node --import tsx src/modules/quotes/live/prepare-verified-local.ts`: ??c catalog ch?nh th?c, t?o catalog/input trong TEMP, ch? th?m catalog path v?o .env n?u ch?a c?. Script n?y ghi l?i input local; kh?ng ch?y trong l?c ng??i d?ng ?ang nh?p.
3. `node --import tsx src/modules/quotes/live/verify-ghtk-local.ts`: x?c minh street/kho ch?nh t?i kho?n, chu?n b? tuy?n c?ng khai; kh?ng chuy?n ??a ch? ri?ng gi?a h?ng.
4. Ch? DB ph?t tri?n m?i thi?u service: review r?i ch?y `node --import tsx src/modules/quotes/live/provision-development-services.ts --apply-development-catalog`. Kh?ng ghi ?? service c? s?n.
5. Backend: BACKEND_PORT=3022, CORS_ORIGINS=http://127.0.0.1:5181; `node dist/src/main.js` sau build. Kh?ng thay global guards.
6. CLI ri?ng: NODE_ENV=development, QUOTES_LOCAL_FRONTEND_ORIGIN=http://127.0.0.1:5181; `node --import tsx src/modules/quotes/live/local-user-session.mts --local-user-session --input "<TEMP>/vietgo-quotes-live-local/requested-input.json"`. USER s?n c?, DB loopback, JWT15ph?t; broker3031 t? d?ng. Kh?ng in response session/token.
7. Frontend env trong process: VITE_API_MODE=api, VITE_API_BASE_URL=http://127.0.0.1:3022/api/v1, VITE_QUOTES_LOCAL_SESSION_URL=http://127.0.0.1:3031/session; `node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5181 --strictPort --bypass-lock`. Kh?ng bind broker/Vite ra m?ng LAN.
8. M? http://127.0.0.1:5181/app/tao-van-don v? l?y quote m?i. Kh?ng d?ng l?i rate h?t h?n. D?ng broker v? ??ng trang khi xong; kh?ng commit .env/catalog local/JWT.

Auth production ph?i cung c?p phi?n th?t qua token provider hi?n c?; tuy?t ??i kh?ng tri?n khai CLI n?y l?m API ??ng nh?p. GHN warehouse metadata c?n thi?u, catalog demo c?n gi?i h?n v? BookingFlow ch?a gh?p: xem FINAL_HANDOVER.
