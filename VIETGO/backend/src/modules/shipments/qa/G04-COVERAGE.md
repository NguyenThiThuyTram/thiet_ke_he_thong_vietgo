# G04 · Coverage Shipment & Booking

**Nhánh** `feature/shipments-uc02` · **Phụ trách** Trà Giang

## Cách đọc

Coverage đánh giá assertion so với tình huống. `PASS` ghi kết quả thực thi. Các dòng dùng cùng bài test được truy vết độc lập và giữ nguyên số lượng hàm test. `PARTIAL → COVERED` chỉ các điểm đã tăng assertion so với G03. Carrier trong các phiên QA là test double.

### Mã bài test backend

| Mã | File và tên test |
| --- | --- |
| U01 | [booking-rules.test.ts](../tests/booking-rules.test.ts) · `audit upgrades both a plain error and null without losing earlier verification results` |
| U02 | [booking-rules.test.ts](../tests/booking-rules.test.ts) · `carrier outcomes only confirm SUCCESS with a code and retain fees only when valid` |
| H01 | [shipments.integration.test.ts](../tests/shipments.integration.test.ts) · `HTTP auth, ownership, validation and not-found responses` |
| H02 | Cùng file · `new SUCCESS commits PENDING before carrier and replays after expiry without another attempt` |
| H03 | Cùng file · `guards and mappers for USER/ADMIN detail and filtered, paged lists including legacy rows` |
| H04 | Cùng file · `rate validity and one booking per Rate under simultaneous different keys` |
| H05 | Cùng file · `simultaneous first requests with the same UUID share one shipment, attempt and carrier call` |
| H06 | Cùng file · `new/replayed FAILED, timeout/ambiguous UNKNOWN, and unavailable adapter fail closed` |
| H07 | Cùng file · `PENDING first response and replay remain 202 before threshold, then recover exactly once` |
| H08 | Cùng file · `live PENDING over 30s is protected while replays, recovery, and carrier completion race` |
| H09 | Cùng file · `backend restart after interrupted dispatch reconciles existing rows without sending again` |
| H10 | Cùng file · `several unresolved verifications preserve plain legacy error and then confirm SUCCESS atomically` |
| H11 | Cùng file · `concurrent unresolved lookups retain history before one terminal FAILED confirmation` |
| H12 | Cùng file · `carrier tracking code collision keeps booking UNKNOWN and evidence can be corrected later` |
| H13 | Cùng file · `RepeatBox guards occurrence ownership, immutable request and a single booking across Rates` |
| H14 | Cùng file · `terminal verification leaves no visible half-updated shipment while the attempt write is locked` · Bổ sung G04 |

## 26 tình huống gốc G03

| ID | Tình huống | Kết quả mong đợi | Test | Assertion hoặc bằng chứng | Coverage G03 → G04 | Kết quả |
| --- | --- | --- | --- | --- | --- | --- |
| G03-TC01 | Booking hợp lệ | 201 và SUCCESS | H02 | Mã VietGo/hãng, `WAITING_PICKUP`, một attempt, snapshot/tiền đúng. | COVERED | PASS |
| G03-TC02 | Lưu PENDING trước carrier | Shipment và attempt đã commit | H02 | Callback carrier đọc từ DB bằng kết nối khác thấy cả hai PENDING và `shipment_status=null`. | COVERED | PASS |
| G03-TC03 | Lặp cùng key | Trả ID cũ, một attempt và một send | H02, H06 | Replay SUCCESS/FAILED/UNKNOWN, đếm trực tiếp attempt và carrier calls. | COVERED | PASS |
| G03-TC04 | Đồng thời cùng key | Một shipment/attempt và một send | H05 | 8 POST đồng thời, một 201, các response cùng ID, một lượt adapter. | COVERED | PASS |
| G03-TC05 | Đồng thời khác key cùng Rate | Một 201 và một `422 RATE_NOT_BOOKABLE` | H04 | Hai POST cùng Rate, counter chỉ tăng một. | COVERED | PASS |
| G03-TC06 | Cùng key, khác payload | `409 BOOKING_KEY_CONFLICT` | H02, H13 | Đổi Rate, thêm hoặc bỏ occurrence trên key đã lưu. | COVERED | PASS |
| G03-TC07 | Rate hết hạn | `422 QUOTE_EXPIRED`, 0 send | H04 | `expires_at` null/quá hạn/tương lai đều chịu trần thời gian quote. | COVERED | PASS |
| G03-TC08 | Rate không khả dụng | `422 RATE_NOT_BOOKABLE` | H04 | Cờ `available:false` và attempt mock, không tăng counter. | COVERED | PASS |
| G03-TC09 | Rate thuộc USER khác | `403 FORBIDDEN` | H01 | JWT owner gửi Rate của USER khác, 0 lần gọi. | COVERED | PASS |
| G03-TC10 | Hãng từ chối | 200, FAILED, không có trạng thái vận chuyển | H06, U02 | Carrier normalized FAILED, replay 200, attempt duy nhất. | COVERED | PASS |
| G03-TC11 | Carrier timeout | 202 UNKNOWN | H06, U02 | Double ném `CarrierTransportError('TIMEOUT')`, `shipmentStatus=null`, cùng ID khi replay. | COVERED | PASS |
| G03-TC12 | SUCCESS thiếu mã | 202 UNKNOWN | H06, U02 | Carrier trả SUCCESS với mã null, không phát sinh code hay trạng thái vận chuyển. | COVERED | PASS |
| G03-TC13 | Replay PENDING/UNKNOWN | 202, không phát thêm request hãng | H06, H07, H08 | Đếm lượt gọi/attempt qua replay và phục hồi. | COVERED | PASS |
| G03-TC14 | PENDING gián đoạn | UNKNOWN khi quá ngưỡng, giữ cùng attempt | H07, H09 | Dữ liệu quá 30 giây, read/replay và Nest app mới sau restart. | COVERED | PASS |
| G03-TC15 | PENDING còn request xử lý | Giữ PENDING dù quá ngưỡng | H08 | Gate giữ worker, 4 replay PENDING, hai request tranh row lock lúc chốt. | COVERED | PASS |
| G03-TC16 | ADMIN xác minh SUCCESS | 200 CONFIRMED_CREATED và SUCCESS | H10, H12 | Mã hãng hợp lệ, audit, một attempt. Mã trùng giữ UNKNOWN. | COVERED | PASS |
| G03-TC17 | ADMIN xác minh FAILED | 200 CONFIRMED_NOT_CREATED, shipment FAILED | H11 | Lookup có chứng cứ chưa tạo, trạng thái vận chuyển null. | COVERED | PASS |
| G03-TC18 | ADMIN xác minh UNRESOLVED | 202, giữ UNKNOWN | H10, H11 | Lookup null/không hỗ trợ/PENDING, ghi nhiều lần vào cùng history. | COVERED | PASS |
| G03-TC19 | Hai request xác minh đồng thời | Giữ history, chốt tối đa một lần | H11 | Hai 202 cùng ghi lịch sử, hai terminal cạnh tranh trả 200 và 409. | COVERED | PASS |
| G03-TC20 | Quyền USER/ADMIN | 401/403 theo guard và ownership | H01, H02, H03 | JWT thiếu, role sai, USER khác, ADMIN đọc và xác minh quyền phù hợp. | COVERED | PASS |
| G03-TC21 | Danh sách, lọc, phân trang | Count, filter và page size chính xác | H03 | Owner có 3 bản ghi, filter GHN/DELIVERED có 1, page xa rỗng giữ total. Browser G04-12 bổ sung trang 2 có dữ liệu. | COVERED | PASS |
| G03-TC22 | Chi tiết và DTO OpenAPI | Chiếu đủ field, đúng kiểu, không có field nội bộ | H02, H03, H10 | Assertion DTO cũ được bổ sung kiểm theo schema D08 thực cho USER/ADMIN, list, kết quả verify và row cũ. | PARTIAL → COVERED | PASS |
| G03-TC23 | Occurrence hợp lệ | Chỉ gắn shipment khi SUCCESS | H13 | Thành công trực tiếp và thành công qua Admin đều gắn `SHIPMENT_CREATED`. | COVERED | PASS |
| G03-TC24 | Kỳ booking trùng | `409 CONFLICT`, một lần gọi cho kỳ | H13 | Hai Rate khác nhau cạnh tranh cùng occurrence, 1 thắng và giữ attempt. | COVERED | PASS |
| G03-TC25 | Snapshot kỳ sai | Từ chối booking và không gửi hãng | H13 | Draft 999 g khác quote 550 g, trả `422 RATE_NOT_BOOKABLE`. | COVERED | PASS |
| G03-TC26 | BigInt, null và dữ liệu nhạy cảm | Tiền/ID dạng chuỗi, null giữ nguyên, audit nội bộ | H02, H03, H10, U02 | Tiền `9007199254740993` từ G03. G04 bổ sung ID `-9007199254740993` qua HTTP, phí null và projection theo schema. | PARTIAL → COVERED | PASS |

## Quyết định bổ sung của Thùy Trâm

| Quyết định | Test và assertion | Coverage G03 → G04 | Kết quả |
| --- | --- | --- | --- |
| Bảo toàn lỗi dạng text/null, audit có cấu trúc, nhiều lần UNRESOLVED và không thêm attempt | U01, H10, H11. Kiểm tra lỗi gốc, ADMIN/nguồn/thời điểm, ba lần UNRESOLVED trước SUCCESS và hai lần trước FAILED, đếm attempt bằng DB. | COVERED | PASS |
| Ghi Shipment/BookingAttempt cùng transaction lúc chốt | H10/H11 kiểm tra trạng thái sau commit. H14 giữ khóa attempt, quan sát kết nối khác vẫn thấy cả hai UNKNOWN, rồi cả hai cùng SUCCESS khi giải phóng khóa. | PARTIAL → COVERED | PASS |
| PENDING dưới ngưỡng, trên ngưỡng còn hoạt động và trên ngưỡng đã ngừng | H07, H08. Chỉnh độ tuổi bản ghi test, khóa worker bằng gate. G04-06/07 kiểm thêm qua màn hình. | COVERED | PASS |
| Restart, cạnh tranh khi chốt, không thêm attempt hoặc carrier call | H07–H09. Nest app test mới dùng cùng DB, dùng `pg_stat_activity` chứng minh contention, đếm DB/hãng. Giới hạn một instance tại [HANDOVER](../HANDOVER.md). | COVERED | PASS |
| HTTP 201/200/202/409 và replay Rate hết hạn | H02, H06–H08, H13. Assert từng mã HTTP, giữ payload/ID, quyền và số attempt. | COVERED | PASS |

## 20 tình huống Full-stack G04

Chạy [shipment-browser.mjs](./shipment-browser.mjs) bằng Edge headless. Các thao tác USER đi qua browser và UI G02, với React → HTTP → Nest → Prisma → PostgreSQL. Các thao tác ADMIN dùng HTTP bên trong cùng lượt chạy và quyền ADMIN thật trong test app, rồi tiếp tục quan sát UI USER. Cột kết quả là lần chạy `-Mode Browser` đã hoàn thành.

| ID | Tình huống | Bằng chứng thực thi | Kết quả |
| --- | --- | --- | --- |
| G04-01 | GHN thành công | UI nhận HTTP 201. PostgreSQL lưu mã GHN, SUCCESS, WAITING_PICKUP, một attempt. | PASS |
| G04-02 | GHTK thành công | UI nhận HTTP 201 qua GHTK double. Đếm một call và một attempt trong DB. | PASS |
| G04-03 | Rate hết hạn | Rate cũ bị khóa từ bước chọn. Khi sửa expiry trong QA sau khi đã chọn, API trả 422 và DB không có booking mới. | PASS |
| G04-04 | Carrier từ chối | UI hiển thị FAILED sau HTTP 200, trạng thái vận chuyển null. | PASS |
| G04-05 | Carrier timeout | API 202 UNKNOWN, attempt có `CARRIER_TIMEOUT`. UI chỉ cung cấp thao tác đọc trạng thái. | PASS |
| G04-06 | PENDING còn worker | Carrier double giữ request, tuổi bản ghi test quá 30 giây. Reload và replay trả 202 PENDING, GET giữ PENDING, một lượt carrier. | PASS |
| G04-07 | PENDING bị gián đoạn | Kết thúc xử lý khi carrier còn PENDING. Đặt tuổi bản ghi test 31 giây và GET phục hồi UNKNOWN trên cùng attempt, `BOOKING_INTERRUPTED`. | PASS |
| G04-08 | Bấm xác nhận liên tục | Edge thực hiện hai lần click. Ghi nhận một POST và một booking/attempt/carrier call. | PASS |
| G04-09 | Reload, browser timeout và cách ly UUID | Reload trước khi gửi giữ key. Hai USER có scope/key riêng. Timeout client 300 ms trong khi server hoàn tất sau 1.200 ms, reload giữ payload và người dùng phát lại nhận 200. | PASS |
| G04-10 | Mất response sau commit | CDP bỏ response backend `201`. DB xác nhận SUCCESS trước khi người dùng phát lại. Replay `200`, cùng key/payload và vẫn một attempt/call. | PASS |
| G04-11 | Danh sách sau tạo | Cùng React session đã cache 25 bản ghi, sau POST thấy 26 và mã VietGo mới. Vitest cũng kiểm tra lệnh invalidate. | PASS |
| G04-12 | Lọc và phân trang | Có dữ liệu ở trang 2. GHTK trả 13, lọc thêm DELIVERED trả 4. Ghi nhận `pageSize=20` và hai filter đúng tên D08. | PASS |
| G04-13 | Chi tiết đã lưu | Điều hướng từ danh sách, reload thấy cùng mã. Kiểm tra địa chỉ, kiện, attempt, phí `35.000 ₫`, COD `180.000 ₫` và link khiếu nại có đúng `shipmentId`. | PASS |
| G04-14 | Ownership | USER thứ hai nhận 403 khi mở ID của owner. Danh sách tài khoản thứ hai rỗng dù owner có vận đơn. | PASS |
| G04-15 | ADMIN xác minh SUCCESS | `MANUAL_EVIDENCE` trả 200, mã hãng đã kiểm chứng, audit bổ sung và không tạo attempt mới. | PASS |
| G04-16 | ADMIN xác minh FAILED | `MANUAL_EVIDENCE` trả 200 `CONFIRMED_NOT_CREATED` sau recovery. USER đọc FAILED. | PASS |
| G04-17 | ADMIN xác minh UNRESOLVED | Admin GET đọc UNKNOWN. POST `CARRIER_LOOKUP` trả 202 `UNRESOLVED` và chỉ thêm lịch sử xác minh. | PASS |
| G04-18 | USER đọc lại sau xác minh | Nút tải lại chỉ GET, hiển thị mã đã xác minh ngay ở kết quả và ở danh sách. | PASS |
| G04-19 | Booking từ RepeatBox | Browser POST kèm `occurrenceId`, chỉ có linkage khi booking SUCCESS và kỳ chuyển `SHIPMENT_CREATED`. | PASS |
| G04-20 | Chống trùng kỳ | Mô phỏng tab mới, chọn Rate/UUID khác cho cùng kỳ. UI nhận 409, DB và bộ đếm carrier xác nhận không tạo thêm. | PASS |

### Minh chứng trực tiếp từ PostgreSQL QA

Các ID bên dưới do lượt Browser tự động tạo trong DB test của chính lượt đó. Phiên xem trực tiếp trên 5188 có database độc lập. Runner đọc bảng `shipments`, `booking_attempts`, `repeat_occurrences` qua Prisma và đối chiếu số lượt gọi adapter test double.

| Kịch bản | Shipment ID | Mã hãng đã lưu | Booking / Vận chuyển | Attempt / Lượt gọi tạo hãng | Phí xác nhận / COD (VND, chuỗi DTO) |
| --- | --- | --- | --- | --- | --- |
| GHN | `1` | `GHN-25` | SUCCESS / WAITING_PICKUP | 1 SUCCESS / 1 | `35000` / `180000` |
| GHTK | `2` | `GHTK-28` | SUCCESS / WAITING_PICKUP | 1 SUCCESS / 1 | `35000` / `180000` |
| Bỏ response 201 rồi replay 200 | `5` | `GHN-39` | SUCCESS / WAITING_PICKUP | 1 SUCCESS / 1 | `35000` / `180000` |
| Sau recovery | `7` | `null` | UNKNOWN / `null` | 1 UNKNOWN / 1 | `null` / `180000` |
| Admin chốt SUCCESS | `8` | `GHN-QA-VERIFIED` | SUCCESS / WAITING_PICKUP | 1 SUCCESS / 1 | `null` / `180000` |

Kỳ `1` liên kết đến shipment `9` và chuyển `SHIPMENT_CREATED`. Các giá trị phí null sau xác minh giữ nguyên vì xác minh mã hãng chưa cung cấp phí xác nhận.

## Kết quả và tệp G04

| Bộ kiểm tra | Thực thi |
| --- | --- |
| Backend unit + HTTP integration | **17/17 PASS**, gồm 2 unit, 14 tình huống HTTP và 1 test cha. Cùng migration `20261208000000_initial` áp dụng thành công trên PostgreSQL 16 cô lập. |
| Frontend Vitest | **32/32 PASS** trên 7 tệp. Suite Shipment có 10 bài, dùng service test double hoặc mock `fetch` để kiểm tra UI/service, gồm assertion invalidate khi đọc kết quả Admin mới. |
| Browser Full-stack QA | **20/20 tình huống PASS** trong một lượt Edge. Phần Admin dùng HTTP thực trong cùng lượt chạy. |
| Kiểm tra build | Backend typecheck/build và frontend lint/typecheck/build đều đạt. |
| Carrier thật | Chưa có lượt chạy. Chờ quyền và năng lực GHN/GHTK được nhóm trưởng xác minh. |

Tổng hợp lượt nghiệm thu cuối có 49 mục PASS do Node Test Runner và Vitest báo cáo, cộng 20 tình huống PASS trong một lượt Browser. Các dòng truy vết G03 và G04 có thể dựa trên cùng test hoặc kiểm lại cùng quy tắc ở tầng khác.

| Phần | Tệp tạo mới hoặc chỉnh sửa |
| --- | --- |
| Backend QA mới | `qa/Start-ShipmentQa.ps1`, `qa/start-shipment-qa.mjs`, `qa/shipment-qa-data.ts`, `qa/edge-driver.mjs`, `qa/shipment-browser.mjs`, `qa/G04-COVERAGE.md`. |
| Backend hỗ trợ | Mới `tests/shipment-contract.ts`. Chỉnh `tests/shipment-test-app.ts`, `tests/shipment-fixtures.ts`, `tests/shipments.integration.test.ts`, `infrastructure/shipment-data.ts`, `HANDOVER.md`. |
| Frontend QA mới | `qa.html`, `qa.tsx` trong `frontend/src/features/shipments/`. |
| Frontend API và bàn giao | Chỉnh `shipment.service.ts`, `shipment.queries.ts`, `shipments.test.tsx`, `REVIEW.md` trong cùng feature. |

Không có tình huống G03 hoặc G04 còn PARTIAL/NOT_COVERED trong phạm vi QA đã nêu. [Điểm phụ thuộc, giới hạn và đăng ký ứng dụng chung](../HANDOVER.md#việc-nhóm-trưởng-thực-hiện-khi-tích-hợp) · [URL và lệnh PowerShell](../../../../../frontend/src/features/shipments/REVIEW.md#full-stack-qa--g04)

## Điều kiện chưa nghiệm thu carrier thật

Các hàng `PASS` trên sử dụng HTTP integration cô lập hoặc unit. Quyền account GHN/GHTK, sandbox, lookup và cơ chế idempotency phía hãng còn phụ thuộc nhóm trưởng. Việc hỗ trợ nhiều backend instance nằm ngoài quyết định recovery đã duyệt.

## Đối chiếu lần chạy cuối G05

| Bộ kiểm tra lại | Kết quả trên source G05 |
| --- | --- |
| Backend unit + HTTP PostgreSQL 16 | **17/17 PASS**, gồm 2 unit, 14 tình huống HTTP và 1 test cha. H10 bổ sung assertion `evidenceNote: ""` với CARRIER_LOOKUP trả 400, giữ nguyên audit và lượt carrier lookup. MANUAL_EVIDENCE thiếu bằng chứng vẫn trả 422. |
| Frontend Vitest | **34/34 PASS** trên 7 tệp. Hai ca mới giữ lỗi `QUOTE_EXPIRED`/`RATE_NOT_BOOKABLE` qua reload, giữ cùng UUID và hướng về báo giá. |
| Browser Full-stack QA | **20/20 PASS**. G04-03 kiểm thêm reload sau 422, thông báo và nút về báo giá vẫn hiện. G04-12/13 xác nhận lại phân trang và chi tiết sau reload. |
| Typecheck, lint, build | Backend typecheck/build và frontend lint/typecheck/build đạt. |

Lần chạy cuối giữ COVERED và PASS cho 26 tình huống G03 và các quyết định của nhóm trưởng. Dòng minh chứng ở phần G04 lấy từ lượt G04. Lượt G05 cũng đọc độc lập PostgreSQL và kiểm tra chống trùng sau mất phản hồi, recovery/attempt, Admin và RepeatBox. [Báo cáo và bản nháp PR G05](../../../../../reports/submissions/G05-Tra-Giang.md)
