# Catalog API

UC-01 • 20/12/2026 • `refactor/uc01-address-catalog-api` trên `a987dcd`. Các ghi chú cũ dưới phần này chỉ dùng để tra cứu lịch sử.

### Chạy trên máy mới

Dùng Node 24.14.1 đến trước 25, Docker Desktop và PowerShell tại thư mục `VIETGO` chứa backend, frontend và scripts. Cấu hình riêng duy nhất cần nhận là `.env.local` hoặc bản `.env.handover.local` chép thành `.env.local`. Có thể tự tạo từ `.env.example` và điền bí mật qua kênh riêng. Không đưa file thật vào Git.

- GHN Sandbox `https://dev-online-gateway.ghn.vn`, ShopId 246323, token Sandbox. GHTK Production `https://services.giaohangtietkiem.vn`, token Production riêng. Đặt `CARRIER_REQUEST_TIMEOUT_MS=9500`.
- `CARRIER_QUOTE_CATALOG_PATH=./backend/.env.hybrid-catalog.json` tính từ thư mục chứa scripts. Launcher đổi sang đường dẫn tuyệt đối trước khi chạy backend. Kiểm tra không còn đường dẫn máy khác trong file được nhận.
- `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`. Không cần file dữ liệu hay token hãng trong frontend. Không dùng phiên USER tắt.
- `backend/.env.hybrid-catalog.json` được Git bỏ qua. Có thể nhận riêng bản đã kiểm tra đúng profile hoặc tự sinh bằng sync-sandbox. Không chạy sync mỗi lần mở web. Không cần thay schema.

```powershell
Set-Location backend
npm.cmd ci
npm.cmd run db:generate
Set-Location ../frontend
npm.cmd ci
Set-Location ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database
# Nếu chưa có catalog
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 sync-sandbox
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 status
```

Dùng DB phát triển đã khởi tạo của nhóm. Với DB hoàn toàn mới, làm bước migration/seed tiêu chuẩn trong [bàn giao demo](../../../../docs/00-project/BAN_GIAO_TASK_DEMO.md) bằng đúng cấu hình DB trước khi chạy `local.ps1 quote-services`. Lệnh này chỉ thêm dịch vụ thiếu trên DB cục bộ, dừng khi dữ liệu xung đột. Không reset hoặc seed lại DB đang dùng.

Mở hai cửa sổ tại cùng thư mục. Chạy mỗi dòng ở một cửa sổ. Ctrl+C để dừng, chạy lại để restart.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
```

Mở http://127.0.0.1:5173/dang-nhap bằng USER, chọn Tạo vận đơn rồi chỉ lấy báo giá. Xem [chi tiết dữ liệu nhập cũ/mới](ADDRESS_MODEL_FIX.md). Địa chỉ mới cần phần phường và quận cũ chính xác nếu GHN gặp lỗi chuyển đổi. Không suy ngược từ phường đã sáp nhập.

### Đọc code và gọi API

Tất cả đường dẫn dưới đây tương đối với `backend/src` hoặc `frontend/src`. Xem [D08](../../../../docs/D08-architecture-api/openapi.yaml) cho schema. GET có JWT USER, tiền tố `/api/v1/address-catalog/`.

1. `provinces?model=legacy` lấy tỉnh và revision. Bỏ model để lấy cả hai hệ trong một request. `environment` mô tả GHN.
2. `districts?provinceCode=sb-o-p-202` dành cho hệ cũ.
3. `wards?provinceCode=sb-o-p-202&districtCode=sb-o-d-3695&q=linh%20trung` hoặc `wards?provinceCode=sb-n-p-1000001`. Có thể dùng wardCode thay districtCode để phục hồi bản nháp. Thêm revision vào truy vấn con để phát hiện catalog đổi. Sai quan hệ trả 400, đổi phiên bản 409, không đọc được catalog 503.

| Hàm / file | Vai trò và quan hệ gọi |
|---|---|
| `modules/quotes/catalog/sync-sandbox.mjs` • fetchJson, mapLimit | Đọc master data GHN, giới hạn đồng thời, kiểm tra kết quả và so với phiên bản cũ, giữ ánh xạ GHTK và dịch vụ đã duyệt. Gọi publishCatalog. |
| `catalog/catalog-store.ts` • publishCatalog | Validate bản sẽ ghi, dựng index, ghi file tạm cùng thư mục rồi rename nguyên tử. Lỗi trước rename giữ file trước. Công cụ resolve-ghtk.mts cũng dùng hàm này. |
| `catalog/catalog-model.ts` • validateSnapshot, compileCatalog | Kiểm tra quan hệ và biên dịch snapshot v2 cũ bằng Map theo ID, không ghép tên gần đúng. |
| `integrations/carriers/quote-catalog.ts` • CarrierQuoteCatalog.load, index, address | load kiểm tra metadata file và validateCatalog. index dùng catalogIndex, address tra cặp mã qua locationKey. Booking tiếp tục gọi address. |
| Cùng file • catalogIndex, buildIndex, district, ward | WeakMap theo đối tượng catalog. buildIndex tính revision theo nội dung, nhóm district và ward theo cha, lập bảng alias và trạng thái dịch vụ. |
| Cùng file • normalizedArea, legacyAreaKey | Khóa địa danh chính xác cho legacyQuoteAddress trong ghn/ghn-quote-address.ts. Trùng khóa thì không chuyển đổi. GhtkAdapter.getRates dùng chung revision, giữ phân tách tài khoản và môi trường. |
| `catalog/quote-address-policy.ts` • catalog, validate, preflight | QuotesService dùng cùng provider. Kiểm tra cặp mã và cấu hình từng hãng độc lập trước khi gọi adapter. |
| `catalog/address-catalog.controller.ts` • AddressCatalogController.list, fold, invalid | QuotesModule đăng ký controller. list tra index và lọc theo cấp, fold bỏ dấu, invalid báo lỗi 400. Chỉ chiếu trường được phép công khai. |
| `features/quotes/address-catalog.ts` • provinceQuery.queryFn, useBranch, useAddressCatalog | apiClient gửi JWT và AbortSignal. useBranch chọn truy vấn huyện, phường theo mã cha và revision. useAddressCatalog hợp nhất hai nhánh, unique loại mã trùng, busy báo tải, retry thử lại, remember giữ nhãn cho ShipmentRoutes khi chọn giá. |
| `features/quotes/AddressSelector.tsx` • SearchableSelect, AddressSelector, changeProvince, onDistrictChange | Lọc không dấu trong danh sách con, xóa cấp dưới khi đổi cha. catalogAddress dùng alias để hiển thị, giữ nguyên mã trong snapshot cho RepeatBox. |
| `features/quotes/QuotesPage.tsx` • QuotesPage, submit | Gọi hook, chặn gửi khi đang tải/lỗi hoặc sai cặp mã. Khi chọn rate, gọi remember trước callback hiện hữu. |

React Query kiểm tra lại phiên bản mỗi phút khi trang hoạt động. Cache con 5 phút tách theo revision và mã cha. Khi 409, lấy lại danh sách tỉnh. API Quotes, hạn giá và callback Booking không đổi.

### Kết quả kiểm tra tại máy phát triển

- Catalog 97 tỉnh/thành theo hai hệ, 724 huyện, 15.302 phường/xã, 5 huyện trống, 415 cờ cảnh báo. Không suy ra vùng phủ dịch vụ từ số lượng catalog.
- Chrome không tải JSON tĩnh. Quote 31–34 theo thứ tự cũ/cũ, mới/mới, cũ/mới, mới/cũ. Cả 8 attempts SUCCESS, is_mock=false, 15 phút, GHN 20.900 đ và GHTK 23.100 đ. Lần trước quote 27 GHN timeout, vẫn giữ 23.100 đ GHTK. Có thể dùng SQL trong ADDRESS_MODEL_FIX.md với ID tương ứng. Không tạo đơn.
- Một lượt đo HTTP localhost, kích thước body chưa nén. File tĩnh 2.320.537 B / 11,6 ms. Tỉnh 5.901 B / 4,9 ms, huyện TP.HCM 1.914 B / 4,8 ms, phường TP Thủ Đức 4.102 B / 4,1 ms. Tổng 11.917 B / 13,8 ms nếu tải tuần tự. Chrome lần tải tỉnh đầu sau khởi động 305 ms, các lần sau 6–14 ms. Phường mới TP.HCM 14.784 B.
- Lọc “linh” 1.000 lần trong Node, quét toàn bộ rồi lọc tên 198,65 ms, dùng index huyện rồi lọc 32,02 ms. HTTP q=linh trung 165 B / 4,6 ms. Số liệu từng lượt, không phải SLA.
- Đồng bộ mới 824 request master data trong 17,12 giây, trong đó công bố file 99 ms. Đo riêng ghi file tạm cùng dữ liệu, cách cũ ghi đôi 29 ms, cách mới validate và rename 72,88 ms. Không có baseline tải toàn bộ từ hãng của script cũ. Không chạy lại hàng trăm request chỉ để so thời gian.

---

## Lịch sử trước khi chuyển sang API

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

Giao diện lấy danh mục từ API sau đăng nhập. Xem [hướng dẫn hiện hành](#catalog-api).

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
