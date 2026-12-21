# UC-01 VietGo • Kịch bản bảo vệ 6 phút

**Mở ngay** [Đăng nhập](http://127.0.0.1:5173/dang-nhap) → [Tạo vận đơn](http://127.0.0.1:5173/app/tao-van-don). Chọn **Cũ ở cả hai đầu** cho lần đầu. Chỉ bấm **Lấy báo giá mới**. Dừng ở bảng so sánh. Không xác nhận tạo vận đơn.

## 1. Chuẩn bị trong 10 phút

- **Phút 0–2** — Mở Docker Desktop và kiểm tra dưới đây. Nếu cả hai cổng đang chạy, bỏ qua lệnh khởi động. Không pull, cài lại, seed hay đồng bộ ngay trước giờ demo.
- **Phút 2–4** — Dùng tài khoản USER của bạn đã đăng ký trên máy. Có USER trong DB nhưng chưa xác minh mật khẩu của tài khoản có sẵn. Nếu chưa có phiên, [đăng ký](http://127.0.0.1:5173/dang-ky) bằng email riêng và mật khẩu tự đặt, đăng nhập trước khi chiếu. Không dùng tài khoản test tự sinh của lần kiểm tra.
- **Phút 4–6** — Làm thử tuyến cũ → cũ ở mục 2. Ghi ID vào giấy. Giữ tab kết quả làm dự phòng. Nếu có thể chuẩn bị trước 15 phút, để tab này mở cho phần hết hạn. Nếu chỉ còn 10 phút thì dùng câu SQL tìm giá cũ hết hạn.
- **Phút 6–8** — Mở tab mới cùng phiên, DevTools → Network. Mở PowerShell thứ hai chạy psql theo mục 4. Mở VS Code tại thư mục chứa backend và frontend.
- **Phút 8–10** — Đọc lời thoại và đánh dấu các dòng code ở mục 7. Ẩn email, mật khẩu, request headers và file cấu hình khi chiếu.

```powershell
Set-Location "C:\Users\Yen Nhi\frappe-crm\hasaki_integration\VIETGO\VIETGO"
git status -sb
docker ps --filter name=vietgo-postgres --format "{{.Names}} {{.Status}}"
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 status
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5173/dang-nhap).StatusCode
```

Mong đợi database up, HTTP 200, Catalog exists True, GHN dev-online-gateway và GHTK services.giaohangtietkiem.vn. Nếu chưa chạy, bật Docker Desktop rồi chạy dòng database. Chạy backend và frontend trong hai cửa sổ riêng cùng thư mục. Giữ cửa sổ mở. Ctrl+C trong đúng cửa sổ rồi chạy lại dòng tương ứng để restart.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
```

## 2. Demo 1 • 0:00–1:50 • Lấy báo giá

> Em phụ trách UC-01 từ nhập kiện hàng đến so sánh cước. Em dùng tài khoản USER, GHN Sandbox và GHTK Production. Hai hãng trả giá độc lập. Hôm nay em chỉ gọi báo giá.

Mở Network **trước khi điền** để dùng lại bằng chứng trong demo 2. Cả hai đầu chọn tỉnh **Hồ Chí Minh**. Dùng dữ liệu liên hệ minh họa, không dùng để gửi hàng.

| Trường | Gửi | Nhận |
|---|---|---|
| Họ tên | Test | Test |
| Điện thoại | 0900000001 | 0900000001 |
| Cũ • Quận/huyện | Thành Phố Thủ Đức | Thành Phố Thủ Đức |
| Cũ • Phường | Phường Linh Trung | Phường Linh Chiểu |
| Cũ • Địa chỉ chi tiết | Đại học Nông Lâm, Khu phố 6 | Đường Võ Văn Ngân |
| Mới • Phường | Phường Linh Xuân | Phường Thủ Đức |
| Mới • Địa chỉ chi tiết | Đại học Nông Lâm, Khu phố 6, Phường Linh Trung, Thành Phố Thủ Đức | Đường Võ Văn Ngân, Phường Linh Chiểu, Thành Phố Thủ Đức |

**Kiện** — Mô tả và mặt hàng tùy chọn để trống như lần chạy Chrome. Nhập trọng lượng **500** g, dài **12**, rộng **12**, cao **12** cm, khai giá **30000**, COD **50000**, người trả **Người gửi**. Không dùng dấu phân cách hàng nghìn khi nhập.

| Gửi → nhận | Dùng dòng trong bảng | ID lịch sử để đối chiếu |
|---|---|---|
| Cũ → Cũ | Gửi cũ, nhận cũ | 31, 35 |
| Mới → Mới | Gửi mới, nhận mới | 32 |
| Cũ → Mới | Gửi cũ, nhận mới | 33 |
| Mới → Cũ | Gửi mới, nhận cũ | 34 |

Sau mỗi lần đổi hệ, chọn lại tỉnh và các cấp dưới, sửa cả địa chỉ chi tiết. Bấm lấy giá. Nếu thời gian ngắn, chỉ trình bày một tuyến rồi giải thích ba biến thể.

**Mốc tham khảo** — GHN 20.900 đ, GHTK 23.100 đ. Đọc chính số vừa trả trên màn hình. Tách tổng cước hãng khỏi phí dịch vụ VietGo. Dấu gạch ở ETA hoặc phí thành phần nghĩa là chưa có dữ liệu. Không tự cộng phụ phí vào tổng đã gồm phí.

> Địa giới mới được thử trực tiếp trước. Khi GHN Sandbox trả đúng lỗi chuyển đổi đã nhận diện, hệ thống chỉ thử lại bằng mã cũ nếu người dùng ghi rõ phường, quận cũ và có đúng một kết quả đã xác minh. Dữ liệu lưu vẫn là địa giới người dùng chọn. Kết quả này không chứng minh GHN xử lý trực tiếp mọi địa chỉ mới.

## 3. Demo 2 • 1:50–2:50 • Catalog trong Chrome

1. F12 → Network → Fetch/XHR → lọc `address-catalog`. Nếu chưa ghi, vào tab mới, mở Network và Ctrl+R trước khi nhập. Không tải lại tab đang giữ giá.
2. Mở form → GET `provinces` lấy hai hệ. Chọn Cũ và Hồ Chí Minh → `districts?...`. Chọn Thành Phố Thủ Đức → `wards?...`. Với Mới, chọn tỉnh sẽ tải wards trực tiếp. Gõ `linh trung` để minh họa tìm không dấu.
3. Chọn request → Preview/Response, chỉ tên, mã, quan hệ và revision. Không mở Headers khi chiếu. Cùng cấp đã tải có thể được dùng lại từ React Query, kể cả khi Chrome Disable cache. Tìm trong danh sách con được lọc tại máy, không cần request cho từng phím. API cũng hỗ trợ q.
4. Chuyển sang **All**, lọc lần lượt `catalog.snapshot.json` và `verified-addresses-hybrid.json` → 0 request. Đổi tỉnh để chứng minh huyện/phường cũ bị xóa. Không bấm tạo đơn.

| Body chưa nén đo ở localhost | Byte |
|---|---:|
| File frontend cũ, trước refactor | 2.320.537 |
| provinces | 5.901 |
| districts của TP.HCM cũ | 1.914 |
| wards của TP Thủ Đức | 4.102 |
| Tổng 3 cấp cũ | 11.917 |
| wards của TP.HCM mới | 14.784 |

> Backend đọc và kiểm tra một nguồn dữ liệu, lập Map theo cấp cha. Frontend chỉ lấy phần cần thiết. Lúc mở form giảm khoảng 99,75% số byte dữ liệu địa chỉ. Network có thể hiển thị dung lượng truyền đã nén hoặc cache, nên em so sánh cùng loại kích thước body. Không suy ra thời gian tải giảm cùng tỷ lệ.

## 4. Demo 3 • 2:50–4:05 • Chứng minh DB

Network → lọc `quotes` → chọn đúng **POST /api/v1/quotes**, HTTP 201 → Response → sao chép **id** cấp ngoài, chỉ lấy chữ số. Không dùng rate.id hay ID lịch sử. Không chiếu Payload chứa thông tin liên hệ.

PowerShell chạy một lần:

```powershell
docker exec -it vietgo-postgres psql -X -U vietgo -d vietgo_demo
```

Trong psql, dán riêng hai dòng dưới, nhập ID khi được hỏi rồi Enter. Không gõ phần `vietgo_demo=#`. Nếu gõ nhầm, Ctrl+C để hủy câu đang nhập.

```sql
\pset pager off
\prompt 'Quote ID: ' qid
```

Dán khối sau. Chỉ đọc, không hiển thị họ tên, điện thoại, địa chỉ chi tiết hay token.

```sql
SELECT q.rate_request_id, q.sender_province_code, q.sender_ward_code,
       q.receiver_province_code, q.receiver_ward_code,
       p.weight_grams, p.length_cm, p.width_cm, p.height_cm,
       p.declared_value, q.cod_amount, q.payer
FROM rate_requests q JOIN parcels p USING (rate_request_id)
WHERE q.rate_request_id = :'qid'::bigint;

SELECT a.rate_request_id, c.carrier_code AS carrier,
       a.request_status AS status, a.error_code, a.is_mock,
       r.rate_id, r.total_fee, r.quoted_at, r.expires_at,
       r.expires_at - r.quoted_at AS validity,
       r.expires_at > now() AS within_time
FROM quote_attempts a
JOIN carriers c ON c.carrier_id = a.carrier_id
LEFT JOIN rates r ON r.quote_attempt_id = a.quote_attempt_id
WHERE a.rate_request_id = :'qid'::bigint
ORDER BY c.carrier_code, r.rate_id;
```

> rate_requests lưu yêu cầu và mã người dùng chọn, parcels lưu kiện. Mỗi hãng có một quote_attempts. Một lần thử có thể không có rate hoặc có nhiều rate nên em dùng LEFT JOIN. is_mock=false cùng bằng chứng request và giao diện cho thấy luồng đang dùng adapter thật. within_time chỉ kiểm tra thời gian.

Đổi ID bằng cách chạy lại dòng prompt. Thoát bằng `\q`.

## 5. Demo 4 • 4:05–5:00 • Một hãng lỗi

Mở tab khác. Dùng **Mới → Mới**, giữ nguyên hai phường mới ở mục 2 và thông số kiện. Chỉ nhập chi tiết **Đại học Nông Lâm, Khu phố 6** và **Đường Võ Văn Ngân**, bỏ hậu tố phường, quận cũ. Gửi báo giá. Lần kiểm chứng 36 trả GHN FAILED/CARRIER_ERROR, GHTK SUCCESS 23.100 đ. Dùng ID vừa nhận để chạy lại SQL.

> GHN không chuyển đổi được và thiếu dữ liệu để thử lại an toàn. GHTK vẫn có thể trả giá. Nếu hai hãng đều lỗi kỹ thuật thì service trả 503. NO_SERVICE là kết quả nghiệp vụ riêng.

Nếu lần này hãng hoạt động bình thường, trình bày đúng kết quả mới và dùng bản ghi lịch sử 36 hoặc 27 minh họa. Không cố gây lỗi. **Khôi phục** bằng cách dán lại hai địa chỉ mới đầy đủ ở mục 2 hoặc trở về tab ban đầu. Không tắt hãng, không sửa DB, không có lệnh ghi để hoàn tác.

## 6. Demo 5 • 5:00–6:00 • Hết hạn

Nếu tab chuẩn bị đã qua giờ hết hạn, mở tab đó, chỉ trạng thái hết hạn và nút chọn bị khóa nếu dịch vụ đủ điều kiện cho Booking. GHTK chỉ báo giá. Nếu cấu hình tắt Booking, không dùng việc thiếu nút làm bằng chứng hết hạn. Không đổi giờ máy hay timestamp DB.

Khi chưa đủ 15 phút, dùng câu SQL sau trên dữ liệu lịch sử. Sao chép ID từ kết quả rồi chạy lại mục 4. Mở thêm canSelect và bookingRateIssue trong code. Nếu chưa quan sát trực tiếp giao diện hết hạn, nói rõ đang minh họa bằng SQL và test.

```sql
SELECT a.rate_request_id, r.rate_id, r.quoted_at, r.expires_at,
       now() AS db_now, r.expires_at > now() AS within_time
FROM rates r JOIN quote_attempts a USING (quote_attempt_id)
WHERE r.expires_at <= now() AND NOT a.is_mock
ORDER BY r.expires_at DESC LIMIT 3;
```

> Backend giới hạn hiệu lực tối đa 15 phút, có thể ngắn hơn theo hãng. GET /api/v1/quotes/{quoteId} kiểm tra chủ sở hữu, đọc DB và tính lại isAvailable, không gọi hãng. Giao diện so sánh thời gian mỗi giây. Lấy báo giá mới sẽ tạo yêu cầu khác.

Khôi phục bằng nút **Lấy báo giá mới**. Không thay đổi dữ liệu cũ.

**Kết luận** — Em đã tách danh mục khỏi giao diện, giữ nguyên hợp đồng báo giá và kiểm chứng cả bốn tổ hợp. Phạm vi dịch vụ và thời gian phản hồi vẫn phụ thuộc từng hãng.

## 7. Mở code theo câu hỏi của thầy

Đường dẫn tương đối từ thư mục chứa backend và frontend, commit 2d9f76c. VS Code Ctrl+P → dán đường dẫn kèm :số dòng. Nếu chỉ có 60 giây, mở **quotes.service.ts:73**, **quote-catalog.ts:145**, **ghn-quote-address.ts:8**, **schema.ts:43**.

| Thầy hỏi gì? | Mở file và dòng | Hàm làm gì? Em nói gì? |
|---|---|---|
| Nhập và đổi tỉnh ở đâu? | `frontend/src/features/quotes/AddressSelector.tsx:170`, 201 | AddressSelector và changeProvince xóa cấp dưới khi thay cha. SearchableSelect ở dòng 8 lọc trên danh sách con. |
| Tại sao không bị lẫn kết quả cũ? | `frontend/src/features/quotes/address-catalog.ts:33`, 37, 48, 54, 92 | catalogAddress xử lý alias, searchText bỏ dấu, provinceQuery tải tỉnh. useBranch tách query key theo revision, cha và bản nháp, chuyển AbortSignal cho apiClient. useAddressCatalog gộp hai đầu. |
| Catalog trả dữ liệu gì? | `backend/src/modules/quotes/catalog/address-catalog.controller.ts:19` | list lấy index, kiểm tra quan hệ, lọc q, trả đúng một cấp. 400 sai cha, 409 lệch revision, 503 thiếu catalog. D08 ở `docs/D08-architecture-api/openapi.yaml:225`. |
| Nguồn duy nhất ở đâu? | `backend/src/integrations/carriers/quote-catalog.ts:145`, 26, 62, 133, 156–157 | load kiểm tra metadata file rồi validateCatalog. buildIndex dựng Map, catalogIndex tái sử dụng theo đối tượng. index cấp dữ liệu cho API, address tra cặp mã cho adapter. |
| Ai kiểm tra môi trường? | `backend/src/modules/quotes/catalog/quote-address-policy.ts:13`, 16, 26 | validate kiểm tra mã tỉnh và phường. preflight xử lý riêng cấu hình và điều kiện mỗi hãng. GHN Sandbox và GHTK Production có cấu hình độc lập. |
| Form gửi ra sao? | `frontend/src/features/quotes/QuotesPage.tsx:72`, 158 và `frontend/src/features/quotes/service.ts:6`, 10 | submit kiểm tra catalog và chặn gửi trùng. Khi chọn giá, lưu nhãn địa chỉ trước callback. getQuote đọc lại theo ID. |
| Ai xác thực đầu vào? | `backend/src/modules/quotes/quotes.controller.ts:22`–28 và `backend/src/modules/quotes/quote-input.dto.ts:4`, 11, 17, 26 | Controller yêu cầu USER, POST trả 201, GET nhận quoteId. DTO kiểm tra liên hệ, mặt hàng, kiện và toàn bộ yêu cầu. |
| Tạo quote và RepeatBox? | `backend/src/modules/quotes/quotes.service.ts:20`, 37–56, 73–108 | create kiểm tra chủ sở hữu và draft khi có occurrenceId, lưu yêu cầu rồi chạy hai hãng song song. Từng kết quả được lưu riêng. |
| Tại sao chậm một hãng vẫn có giá? | `backend/src/modules/quotes/quotes.service.ts:112`–120 | call giới hạn 10 giây mỗi hãng bằng Promise.race và chuẩn hóa lỗi. Adapter có giới hạn 9,5 giây, không cộng thời gian hai hãng. |
| GHN tính cước bằng gì? | `backend/src/integrations/carriers/ghn/ghn.adapter.ts:148`, 150, 168–182, 193, 211 | getRates dùng available-services rồi fee, chỉ lấy leadtime khi phù hợp. Thử lại dùng chung deadline. |
| Tại sao không tự đổi phường mới? | `backend/src/integrations/carriers/ghn/ghn-quote-address.ts:8`, 24 | legacyQuoteAddress kiểm tra hậu tố và mapping duy nhất. sandboxConversionFailure chỉ cho phép đúng lỗi chuyển đổi HTTP 400. Không sửa snapshot. |
| GHTK lấy tổng phí ở đâu? | `backend/src/integrations/carriers/ghtk/ghtk.adapter.ts:31`, 42, 50–51, 81–86, 100 | resolveAddress dùng mapping hoặc parse-address, getRates gọi shipment/fee. delivery=false không tạo giá. Với phản hồi Pro dùng fee.fee, không cộng phụ phí lần hai. |
| Lưu vào đâu? | `backend/prisma/schema.prisma:30`, 55, 70, 83, 94, 108, 127 | RateRequests → Parcels → ParcelItems. QuoteAttempts liên kết Rates; Carriers và CarrierServices xác định hãng và dịch vụ. |
| GET và hiệu lực? | `backend/src/modules/quotes/quotes.service.ts:122`, 127, 131, 139 và `backend/src/modules/quotes/quote-rules.ts:16` | get kiểm tra chủ sở hữu, đọc giá đã lưu, expiresAt chọn hạn sớm hơn. isAvailable còn phụ thuộc giá và trạng thái dịch vụ. |
| Giao diện khóa giá thế nào? | `frontend/src/features/quotes/schema.ts:40`–45, `frontend/src/features/quotes/booking-limits.ts:9`–14, `frontend/src/features/quotes/QuoteComparison.tsx:37`, 59–60 | rateDeadline, canSelect, bookingRateIssue kiểm tra thời gian và khả dụng. Nút chọn bị chặn và kiểm tra lại khi nhấn. |

## 8. 15 câu vấn đáp nhanh

1. **Vì sao chuyển catalog về backend?** Để API, policy và adapter cùng đọc một phiên bản; trình duyệt tải ít dữ liệu hơn.
2. **Vẫn có JSON không?** Có một file backend được Git bỏ qua. Frontend chỉ nhận dữ liệu công khai theo cấp.
3. **Tại sao không thêm bảng DB?** Danh mục hiện đọc nhiều, cập nhật theo đợt. Map và thay file nguyên tử đáp ứng phạm vi hiện tại.
4. **Khi sync lỗi?** Kiểm tra dữ liệu trước, ghi file tạm rồi rename. Bản cũ được giữ khi công bố thất bại.
5. **Cache đổi phiên bản ra sao?** Backend nhận biết thay đổi file, tính revision từ nội dung. Frontend kiểm tra lại khi hoạt động, gặp 409 thì tải lại tỉnh.
6. **Tại sao cần alias?** Để nhận diện cặp mã cũ của draft mà không tự sửa dữ liệu người dùng đã lưu.
7. **Tại sao phường trùng tên không bị lẫn?** Dùng mã và kiểm tra tỉnh, huyện cha thay vì chọn theo tên gần giống.
8. **Tại sao chung tuyến nhưng giá khác?** Mỗi hãng có dịch vụ, biểu phí và môi trường khác nhau. Giá Sandbox không phải cam kết giá thương mại.
9. **Có đảm bảo hai hãng toàn quốc?** Không. 15.302 bản ghi thuộc hai hệ địa giới, không phải số tuyến được phục vụ.
10. **Một hãng lỗi thì sao?** Vẫn lưu cả hai attempts và giữ rate hợp lệ của hãng kia.
11. **NO_SERVICE khác FAILED?** Một bên xác nhận không có dịch vụ, một bên không lấy được kết quả tin cậy.
12. **Thiếu ETA thì sao?** Không tự suy diễn ngày giao. Một rate hợp lệ có thể thiếu ETA.
13. **Vì sao ID dạng chuỗi?** PostgreSQL BigInt có thể vượt khoảng số nguyên chính xác của JavaScript.
14. **Người khác có xem quote được không?** JWT xác định người dùng, get đối chiếu user_id của quote và từ chối sai chủ sở hữu.
15. **Báo giá có tạo vận đơn không?** Không. UC-01 chuyển thông tin lựa chọn sang Booking, tạo vận đơn là thao tác riêng.

## 9. Phương án dự phòng và kết quả kiểm chứng

| Tình huống | Thao tác |
|---|---|
| GHN timeout hoặc lỗi chuyển đổi | Giữ kết quả hãng kia. Thử lại đúng một lần hoặc dùng cũ → cũ. Hệ mới cần hậu tố đầy đủ như mục 2. Không đổi sang Production. |
| GHTK không có dịch vụ | Kiểm tra địa chỉ chi tiết và tuyến mẫu. Nếu delivery=false thì tôn trọng NO_SERVICE, không hiển thị số phí kèm theo. |
| Backend hoặc frontend không lên | Kiểm tra health và 5173, chạy đúng launcher ở mục 1. Không mở profile cũ 5187. Không chạy npm ci khi ứng dụng đang mở. |
| Database mất kết nối | Bật Docker Desktop, chạy launcher database rồi kiểm tra health. Nếu sai tài khoản hoặc DB, đối chiếu riêng với Trâm, không xóa volume. |
| Catalog lỗi | Chạy status. Kiểm tra đường dẫn trong cấu hình riêng, dùng bản backend đúng profile đã bàn giao. Chỉ khi thiếu và có Internet mới chạy `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 sync-sandbox` từ thư mục ứng dụng. |
| 401 ở API VietGo | Đăng nhập lại. Phân biệt với lỗi token hãng ở backend. |
| Token hãng hết hạn | Nhờ chủ tài khoản cấp lại đúng môi trường qua kênh riêng rồi restart backend. Không chiếu token hoặc gửi qua chat. |
| Mất Internet | Dùng tab đã giữ và các dòng lịch sử trong DB cục bộ. Nếu mất cả DB, mở phần kết quả trong tài liệu này và [bằng chứng trước refactor](ADDRESS_MODEL_FIX.md). |

**Lời thoại dự phòng** — “Đây là kết quả đã lưu từ lần gọi API thật trước đó, không phải phản hồi trực tiếp lúc này. Em đang trình bày cơ chế lưu, đối chiếu và thời hạn.” Không gọi GET bằng tài khoản khác để đọc quote lịch sử. Chỉ dùng truy vấn demo đã loại dữ liệu cá nhân.

### Bản kiểm chứng ngày 20/12/2026

- Branch `refactor/uc01-address-catalog-api`, HEAD `2d9f76c42da9768fb18f6a14858624ac233c0c20`. So với main cục bộ `6c17be2` có cả `f41ae22` và `a987dcd`. 32 file khác, +787/−198 dòng trước hướng dẫn này. Quét diff theo mẫu không phát hiện secret. Không push hay merge.
- **Kiểm chứng lại trực tiếp** — Chrome đăng ký, đăng nhập và báo giá trên 5173/3000. Quote 35 cũ/cũ có hai giá 20.900 và 23.100 đ. Quote 36 mới/mới bỏ hậu tố có GHN CARRIER_ERROR, GHTK 23.100 đ. PostgreSQL xác nhận is_mock=false, hạn 15 phút cho ba rate. Không tải JSON tĩnh. Network lần này provinces 5.901 B, districts 1.914 B, wards cũ 4.102 B, wards mới 14.784 B.
- **Clone sạch trên cùng máy** — Checkout đúng SHA trong thư mục tạm, npm ci offline hai phía, PostgreSQL 16 riêng, dùng cấu hình local qua tiến trình và catalog backend có sẵn. Frontend 5178 và health 3078 trả 200; đăng ký 201, login 200, provinces 200 với 97 mục. Đã dừng môi trường tạm. Không chuyển bí mật vào Git. Chưa thử máy khác hoặc sync lại từ đầu trên clone.
- **Bằng chứng đã có** — Cùng nhánh đã đồng bộ 824 request trong 17,12 giây, có 34 tỉnh mới, 63 tỉnh cũ, 724 huyện, 15.302 phường/xã. Kết quả Chrome và DB 31–34 đủ bốn tổ hợp. D08 kiểm tra trước đó chỉ thêm GET catalog. Xem [LIVE_SETUP.md](LIVE_SETUP.md#catalog-api).
- **Regression đã có** — 99 test backend, 48 HTTP/PostgreSQL cô lập và 67 frontend đạt. Có test double cho hãng, cache, alias, prefill, đổi cha, phản hồi muộn, Booking, RepeatBox và expiry. Chưa chờ 15 phút quan sát UI lần này. Không tạo vận đơn, không reset DB. Không cam kết GHN hỗ trợ trực tiếp mọi địa chỉ mới.
