# VietGo · Bàn giao G03 Shipment & Booking

**Phụ trách** Trà Giang · `feature/shipments-uc02` · P0

## Booking GHN Sandbox từ G06.4

`GHN_SANDBOX_BOOKING_ENABLED` mặc định tắt. Khi bật, backend kiểm tra host GHN Sandbox, Token, ShopId và catalog ở bước tạo mới. Rate phải thuộc người gọi, còn hiệu lực, đã báo giá thành công, có carrier và dịch vụ đang hoạt động, và là rate thật. GHTK chỉ có capability báo giá. Admin vẫn có thể tra cứu GHN Sandbox khi cờ tạo mới đã tắt.

Repository kiểm tra quyền sở hữu và replay theo `bookingKey` trước. Với yêu cầu mới, bộ dựng payload GHN chuẩn bị toàn bộ request mà chưa gọi HTTP. Cấu hình hoặc catalog chưa sẵn sàng trả `503 BOOKING_UNAVAILABLE`. Snapshot hoặc dịch vụ không đáp ứng điều kiện trả `422 RATE_NOT_BOOKABLE`. Cả hai dừng trước `PENDING`. Sau commit, service gửi đúng payload đã chuẩn bị một lần. Quy tắc replay, khóa, phục hồi `PENDING` sau 30 giây và xác minh Admin tiếp tục theo quy ước ở dưới.

### Bật local ở G06.6

Sau khi leader xác nhận quyền tạo và tra cứu của Shop Sandbox, kho trả hàng mặc định và chính sách `KHONGCHOXEMHANG`, dùng các cấu hình sau khi khởi động lại backend local.

- `GHN_SANDBOX_BOOKING_ENABLED=true` và `GHN_BASE_URL=https://dev-online-gateway.ghn.vn`.
- `GHN_TOKEN` và `GHN_SHOP_ID` của Shop Sandbox từ cấu hình riêng, cùng `CARRIER_QUOTE_CATALOG_PATH` trỏ đến catalog địa chỉ và dịch vụ đã xác minh.
- Một báo giá GHN Sandbox mới, còn hiệu lực, đủ kích thước và dùng đúng mã dịch vụ trong catalog. Dữ liệu rate hiện lưu `is_mock` và carrier; môi trường GHN dùng để báo giá cần được xác nhận khi chuẩn bị ca kiểm thử local.

Đặt lại cờ về `false` và khởi động lại backend để dừng tạo mới. Các booking hiện có vẫn đọc, phát lại và xác minh theo quyền hiện hành.

### Nghiệm thu UC02 trên Sandbox ở G06.8

Tuyến hệ cũ Linh Trung → Linh Chiểu đã qua form VietGo, báo giá thật và màn hình xác nhận. Request **#11**, rate **#8** trả GHN Hàng nhẹ **20.900 ₫**, `SUCCESS`, `is_mock=false`. Hai lượt Preview với thông tin QA nhập trực tiếp cùng snapshot và bookingKey hết hạn khoảng 9,5 giây trước HTTP headers. Tra cứu theo key trả kết quả chưa xác nhận. PostgreSQL có 0 shipment và 0 booking attempt cho ca này. Bước gửi Create Order và nghiệm thu chống trùng live vẫn chờ Preview thành công. Bộ hồi quy Shipment HTTP ở PostgreSQL cô lập đạt **25/25** với HTTP doubles. [Báo cáo G06.8](../../../../reports/G06.8-ghn-sandbox-booking.md)

Ca người dùng tự tạo **VG-04395A0F6EFC44F292DB7AA57B624348**, shipment **#2**, rate **#9**, có một attempt **#2** kết thúc `UNKNOWN / CARRIER_TIMEOUT`. GHN Sandbox trả HTTP 400 khi tra cứu mã đã lưu, với thông báo không tìm thấy đơn có tiền tố `corev2_tenant_order_detail_by_client_order_code`. Adapter đã nhận dạng dạng phản hồi này thành `BOOKING_LOOKUP_NOT_FOUND` và giữ `UNKNOWN` để tránh suy diễn kết quả Create Order. [Chi tiết ca #2](../../../../reports/G06.8-ghn-sandbox-booking.md#điều-tra-ca-tạo-trực-tiếp-vg-04395a0f6efc44f292db7aa57b624348)

## Phạm vi API

`ShipmentsModule` cung cấp năm operation theo OpenAPI v1.0.0. Nest test app đã đăng ký module để kiểm tra các route thật qua HTTP, với guard, JWT, validator và PostgreSQL.

| Operation | Route dưới `/api/v1` | Role và sử dụng |
| --- | --- | --- |
| `createBooking` | `POST /shipments/bookings` | USER. Kiểm tra owner, Rate, snapshot, UUID và kỳ gửi. Lưu shipment và attempt PENDING trước khi gọi hãng. |
| `listShipments` | `GET /shipments` | USER. Scope owner, lọc `carrier`/`shipmentStatus`, phân trang mặc định 1/20 và tối đa 100 bản ghi/trang. `total` và `items` đọc cùng snapshot DB. |
| `getShipment` | `GET /shipments/{shipmentId}` | USER sở hữu. Trả `ShipmentDetail` với hai vòng đời, dữ liệu phí/COD/tracking đã lưu và attempt đã lược trường nội bộ. |
| `adminGetShipment` | `GET /admin/shipments/{shipmentId}` | ADMIN. Cùng DTO chi tiết, gồm booking chưa có trạng thái vận chuyển. |
| `verifyUnknownBooking` | `POST /admin/shipments/{shipmentId}/booking-verifications` | ADMIN. `200` khi có kết luận, `202` khi `UNRESOLVED`, `409` khi booking không còn UNKNOWN và `422` khi bằng chứng thủ công chưa đủ. |

Giữ prefix và nền tảng xác thực chung. Role sai tại USER list có `403` từ guard. ID sai định dạng tại các route chi tiết có `400` từ validation. Một Rate đã dùng với UUID mới ngoài RepeatBox trả `422 RATE_NOT_BOOKABLE`. D08 và schema được giữ nguyên. [OpenAPI](../../../../docs/D08-architecture-api/openapi.yaml) · [G01 cập nhật](../../../../reports/submissions/G01-Tra-Giang.md)

## Quyết định do nhóm trưởng Thùy Trâm phê duyệt

### Bằng chứng xác minh UNKNOWN

- `booking_attempts.error_message` chứa JSON đánh dấu `kind: vietgo.booking-audit`, `version: 1`. `originalError` giữ nguyên thông báo gốc. Bộ đọc chấp nhận text, null và JSON cũ không thuộc định dạng audit. `verifications` bổ sung từng mục theo thứ tự ghi gồm `method`, `adminUserId`, `verifiedAt`, `source`, `evidence`, `carrierReference`, mã vận đơn hãng khi có và `result`. Mã lỗi carrier gốc giữ trong `error_code`.
- `CARRIER_LOOKUP` gọi `findBooking` theo mã tham chiếu đã lưu hoặc UUID booking. Port phải cung cấp kết luận rõ ràng. `null`, lỗi, thiếu khả năng tra cứu hoặc kết quả mơ hồ trả `UNRESOLVED`. `MANUAL_EVIDENCE` cần ghi chú và kết luận từ hãng. Nếu kết luận hãng đã tạo, mã vận đơn hãng là bắt buộc.
- Ghi tiếp vào attempt hiện hữu và lưu tham chiếu phù hợp vào `carrier_reference`. Sau lookup, transaction khóa shipment, kiểm tra lại trạng thái và ID attempt. Khi có kết luận, cập nhật shipment và attempt cùng transaction. Trùng mã hãng hoặc kỳ gửi không còn khớp giữ UNKNOWN và lưu nội dung đối chiếu. DTO chỉ xuất các trường D08, gồm tham chiếu công khai theo contract và phần tóm tắt attempt.
- Kiểm thử thực hiện nhiều lần UNRESOLVED trước cả SUCCESS và FAILED, đọc text/null cũ, kiểm tra admin và thời gian ghi, tranh chấp hai xác minh, giữ lỗi gốc và kiểm tra dữ liệu nội bộ vắng mặt trong response.

### Phục hồi PENDING

- Bộ theo dõi request đang xử lý trong bộ nhớ được Thùy Trâm phê duyệt cho **demo một instance NestJS**. Phạm vi này dùng trạng thái sống của chính tiến trình. Triển khai nhiều instance cần cơ chế phối hợp phân tán khác để xác định worker còn hoạt động.
- Transaction giành quyền gửi và tạo shipment/attempt PENDING. Đăng ký quyền xử lý trong bộ nhớ trước lúc commit. Gọi adapter sau commit, giữ quyền đến khi hoàn tất ghi outcome và giải phóng trong `finally`. Cấu hình `CarrierHttpClient` giới hạn thời gian mỗi lời gọi theo D08, tối đa 10 giây. Transaction chỉ giữ khóa trong thời gian thao tác DB.
- Lượt đọc chi tiết hoặc phát lại có thể phục hồi, kể cả sau restart. Khóa row, kiểm tra DB còn PENDING, cả hồ sơ và attempt đã quá 30 giây, và registry không còn request đang xử lý. Sau đó cập nhật cả hai bản ghi sang UNKNOWN. Số attempt và số lượt gọi carrier giữ nguyên. Kết quả đã commit được đọc lại nếu chốt booking và lượt phục hồi tranh chấp.
- Kiểm thử thể hiện PENDING dưới ngưỡng, trên ngưỡng còn chạy, trên ngưỡng đã dừng, restart sau khi lời gọi bị gián đoạn và hai đường xử lý thực sự tranh cùng row lock trong PostgreSQL. Khóa unique có điều kiện trong migration ngăn thêm attempt PENDING khi còn attempt UNKNOWN.

### HTTP và BookingKey

| Trường hợp | HTTP |
| --- | --- |
| Booking mới SUCCESS | `201` |
| Booking mới bị hãng từ chối rõ ràng | `200` |
| Booking mới PENDING hoặc UNKNOWN | `202` |
| Replay PENDING hoặc UNKNOWN | `202` |
| Replay SUCCESS hoặc FAILED | `200` |
| Cùng bookingKey nhưng khác Rate hoặc occurrence | `409 BOOKING_KEY_CONFLICT` |

Replay cùng dữ liệu được nhận diện sau kiểm tra owner và trước kiểm tra hết hạn Rate. Replay trả chính tài nguyên đã lưu, kể cả Rate đã hết hạn. PostgreSQL khóa theo key trong transaction và giữ unique index trên booking key, Rate và mã hãng. Với key chưa có, transaction kiểm tra lại owner, hiệu lực và thông tin Rate. Kiểm thử song song xác nhận cùng key chỉ có một shipment, một attempt và một lượt gọi carrier.

## Giao điểm tích hợp

- **Nhóm trưởng.** Đăng ký `ShipmentsModule` trong `AppModule` lúc tích hợp. Module dùng lại Auth Foundation, global PrismaService và Carrier Integration. Adapter GHN/GHTK hiện chưa kết nối hãng. Kết quả timeout, không rõ hoặc adapter chưa khả dụng được ghi UNKNOWN. Trước khi bật carrier, xác nhận hành vi lookup và quy ước `FAILED` của port là bằng chứng hãng xác nhận việc chưa tạo đơn. [Carrier port](../../integrations/carriers/interfaces/carrier-adapter.ts)
- **Khải và Nhi.** Auth cung cấp JWT và role từ DB. Booking đọc Rate và yêu cầu báo giá đã lưu, áp dụng hạn sớm nhất giữa `quoted_at + 15 phút` và `expires_at`. Rate mock hoặc dịch vụ không khả dụng bị chặn. Snapshot giữ địa chỉ, kiện, mặt hàng, COD và payer. Các trường phí xác nhận được chiếu riêng với báo giá. Kiểu và response dùng ID/tiền dạng chuỗi và giữ null đúng nghĩa.
- **Tường.** Booking khóa row kỳ, đối chiếu owner, `rate_request_id` và `draft_snapshot`, rồi truy qua QuoteAttempt/Rate để kiểm tra PENDING, UNKNOWN hoặc SUCCESS đã tồn tại. Booking ghi nhớ `occurrenceId` đã xác nhận trong JSON nội bộ của attempt để so payload khi phát lại. Bản ghi cũ dùng liên kết shipment hoặc đường `rate_request_id` để đối chiếu. Rate gắn kỳ yêu cầu `occurrenceId`. Khi tạo hoặc xác minh thành công, cùng transaction mới gắn `shipment_id` và chuyển `SHIPMENT_CREATED`. Tích hợp Quote/RepeatBox cần dùng chung khóa row khi chỉnh sửa, bỏ qua hoặc thay báo giá của kỳ.
- **Nghi.** Booking SUCCESS khởi tạo `WAITING_PICKUP` theo D06. Các GET trả trạng thái/COD/tracking đã lưu. Truy vấn hãng để tracking, timeline và cập nhật COD tiếp tục thuộc module của Nghi.
- **Hân.** Hai API Admin chi tiết và xác minh thuộc backend của Giang. Hân nối giao diện Admin và thử `200/202/409/422`. Nhánh xác minh ghi trên attempt hiện hữu. `GET /shipments` và `shipmentId` tiếp tục là điểm nối USER Complaint.
- **Shop.** G03 chuẩn hóa nhãn tiếng Việt trên giao diện G02 và cập nhật thông báo UNKNOWN theo nội dung duyệt. **Tải lại trạng thái** dùng GET hồ sơ hiện tại. Thanh kịch bản và nút **Đặt lại** thuộc entry `preview.tsx`. Khi nối G04, dùng các component nghiệp vụ riêng từ feature và giữ preview độc lập. [Hướng dẫn preview](../../../../frontend/src/features/shipments/REVIEW.md)

## Kiểm thử và tái lập

- Chạy từ `VIETGO/backend`. PostgreSQL test dùng image `postgres:16-alpine`, database riêng `shipment_test`, role test trùng tên, cổng loopback động và lưu trữ tạm. Harness từ chối cổng 5433 của Foundation và kiểm tra database trống trước khi ghi fixture. Sử dụng `DOTENV_CONFIG_PATH=NUL` trên Windows và cấu hình DB test riêng cho cả migration và HTTP suite. Migration đang có được áp dụng bằng `npm.cmd run db:deploy`.
- Dùng `SHIPMENTS_TEST_DATABASE_URL` cho URL cô lập và đặt `DATABASE_URL` về cùng DB khi chạy migration. Sau đó chạy hai test suite và kiểm tra TypeScript/build.

```powershell
node --import tsx --test --test-isolation=none src/modules/shipments/tests/booking-rules.test.ts src/modules/shipments/tests/shipments.integration.test.ts
npm.cmd run typecheck
npm.cmd run build
```

- HTTP suite chạy module thật trong Nest trên loopback, xác thực JWT thật với user fixture và chỉ thay phương thức carrier trên test app. G03 không sử dụng credential hoặc gọi GHN/GHTK thật. Kiểm thử mô phỏng restart bằng việc đóng một Nest test app đang có request gián đoạn rồi mở app mới trên cùng database test.

| Bộ kiểm tra | Kết quả G03 |
| --- | --- |
| Migration hiện tại trên PostgreSQL 16 cô lập | Áp dụng `20261208000000_initial` thành công. |
| Node Test Runner · backend | **16/16 pass**, gồm 2 unit test, 13 kịch bản HTTP integration và test cha. |
| Backend typecheck/build | Đạt cả hai lệnh. |
| Frontend lint/typecheck/build | Đạt cả ba bước. |
| Frontend Vitest | **31/31 pass** trên 7 tệp, gồm test các nhãn mới và hành vi chỉ đọc trạng thái. |
| Edge preview | 375, 768 và 1440 px. Đối chiếu hai thẻ GHN/GHTK ở desktop với cùng nhóm cước, phụ phí, tổng, ETA và hiệu lực. Các nhãn mới, thông báo UNKNOWN và thao tác tải lại đã được kiểm tra. |

## Bàn giao Full-stack QA · G04

### Ba chế độ chạy

| Chế độ | Thành phần thực thi |
| --- | --- |
| Mock Preview | `preview.html` trên Vite 5173, dùng fixture trong trình duyệt. Có thanh chọn kịch bản và nút **Đặt lại**. |
| Full-stack QA | `qa.html` trên Vite riêng. React → API client với JWT → Vite proxy `/api/v1` → Nest `ShipmentsModule` → Prisma → PostgreSQL 16. Carrier test double chỉ được gắn vào Nest test app. Điểm cấp phiên và báo giá fixture chỉ có trong launcher QA trên loopback. |
| Tích hợp chính thức | App và Auth/Quote thật do nhóm trưởng nối. Adapter thật cần xác nhận quyền GHN/GHTK. |

Trong `VIETGO/backend`, chạy `& .\src\modules\shipments\qa\Start-ShipmentQa.ps1 -Mode Serve` để mở cổng 5188. Lệnh tạo container riêng với PostgreSQL trên loopback, mật khẩu chỉ ở trong tiến trình và database dùng bộ nhớ tạm. `-Mode Http` chạy test HTTP. `-Mode Browser` chạy Edge headless và Nest/PostgreSQL thật với carrier double trên cổng 5189, rồi dọn container thử. Giao diện Admin của Hân không nằm trong entry QA. Hai API Admin đã được gọi bằng JWT ADMIN từ trình chạy Browser/HTTP. [URL các màn hình và thao tác thử](../../../../frontend/src/features/shipments/REVIEW.md#full-stack-qa--g04) · [Coverage và bảng kết quả](./qa/G04-COVERAGE.md)

| Operation | Trạng thái tích hợp G04 |
| --- | --- |
| `createBooking` | Nối bước xác nhận và kết quả trong `BookingFlow`. Edge kiểm GHN, GHTK, 422, 409, mất phản hồi và replay. |
| `listShipments` | Nối `ShipmentsPage`. Edge kiểm count, filter, trang 2, cách ly tài khoản và dữ liệu mới sau mutation. |
| `getShipment` | Nối `ShipmentDetailPage` và thao tác tải lại kết quả. Edge kiểm snapshot, attempt, giữ trạng thái sau reload và sau xác minh. |
| `adminGetShipment` | Đạt HTTP trong cả backend suite và lượt Browser. Giao diện của Hân có thể dùng DTO theo Draft PR #4. |
| `verifyUnknownBooking` | Đạt HTTP trong cả hai suite với `CONFIRMED_CREATED`, `CONFIRMED_NOT_CREATED` và `UNRESOLVED`. Backend suite kiểm riêng tranh chấp xác minh. |

### Việc nhóm trưởng thực hiện khi tích hợp

1. Import `ShipmentsModule` trong `AppModule` của ứng dụng chính. Dùng API prefix và các guard/filters/validation hiện có. Các controller của Giang cung cấp ba route USER và hai route Admin detail/verification.
2. Nối router chung tới `BookingFlow`, `ShipmentsPage` và `ShipmentDetailPage` trong Shop Portal. Cấp `shipmentApiService`, `scope` theo phiên và tài khoản ổn định qua reload, và bearer qua `setAuthTokenProvider`. Việc tích hợp dùng component nghiệp vụ trực tiếp để QA entry và preview toolbar tiếp tục nằm riêng.
3. Luồng tạo nhận `BookingQuote` gồm `QuoteInput` và `QuoteResult` của cùng báo giá từ Nhi. Cần khôi phục đúng snapshot sau reload. Tường phối hợp chuyển `occurrenceId`, giữ khóa kỳ khi edit/skip/đổi quote và kiểm tra linkage sau SUCCESS. Nghi gắn `renderTrackingHistory`/`renderCod` khi module sẵn sàng.
4. Hân ghép `GET /admin/shipments/{id}` và `POST /admin/shipments/{id}/booking-verifications` theo Draft PR #4. Đối chiếu đã xác nhận hai dạng body CARRIER_LOOKUP/MANUAL_EVIDENCE và kết quả theo `BookingVerificationResult`. Điều hướng khiếu nại nhận `shipmentId`. Mock Admin của Hân từng thêm một dòng attempt khi xác minh thủ công. Backend dùng đúng attempt cũ, nên Hân cần rà lại kỳ vọng mock khi nối.
5. Trước khi bật tạo đơn thật, nhóm trưởng xác minh tài khoản carrier, cơ chế tra cứu reference và cách adapter chứng minh kết quả FAILED. Giữ triển khai demo một instance khi dùng recovery in-memory.

Tại baseline của Giang, Auth còn Foundation, Quote/Tracking/COD/RepeatBox chưa có module nghiệp vụ và Complaint/Admin nằm ở Draft PR #4 của Hân. G04 dùng fixture ở QA cho những điểm đó. [Draft PR #4](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/4)

## Final review · G05 · 11/12/2026

- Phạm vi bàn giao gồm năm API ở bảng trên và các màn hình USER chọn dịch vụ, xác nhận, kết quả, danh sách và chi tiết vận đơn. QA giữ cùng giao diện đã duyệt. Auth, Quote, Tracking/COD, RepeatBox và Complaint/Admin sử dụng các interface bàn giao nêu ở mục G04.
- Final review phát hiện hai lỗi luồng biên. Với `QUOTE_EXPIRED` hoặc `RATE_NOT_BOOKABLE`, frontend giữ mã lỗi cùng bản ghi xác nhận trong `sessionStorage` để reload vẫn hiện hướng dẫn về báo giá. Với `CARRIER_LOOKUP`, `evidenceNote: ""` trả `400 VALIDATION_ERROR` trước khi tra cứu và ghi lịch sử. `MANUAL_EVIDENCE` thiếu bằng chứng tiếp tục trả `422 BOOKING_EVIDENCE_REQUIRED`.
- Kết quả chạy lại trên source cuối gồm **17/17 backend**, **34/34 frontend**, **20/20 tình huống Browser Full-stack QA**. Backend typecheck/build và frontend lint/typecheck/build đạt. Ma trận giữ đủ 26 tình huống G03 và xác nhận lại các quyết định của Thùy Trâm, gồm recovery in-memory cho một instance. [Ma trận G04 và lần chạy G05](./qa/G04-COVERAGE.md)
- Đọc lại QA 5188 qua HTTP và đối chiếu kết quả người dùng duyệt. `GHN-25` có phí xác nhận `35000` VND, COD `180000` VND, 550 g, `WAITING_PICKUP`, một attempt SUCCESS. Danh sách có 26, lọc GHN và `WAITING_PICKUP` có 9. Đây là phiên G04 giữ nguyên dữ liệu duyệt. Các bộ nghiệm thu G05 chạy với PostgreSQL riêng.
- Các chức năng booking GHN/GHTK, lỗi/timeout, tra cứu/xác minh, chống trùng, reload và recovery đã được kiểm tra với test double. Kết nối hãng thật, cấp quyền và việc xác minh hành vi lookup/idempotency thuộc nhóm trưởng. Trước khi nối app, thực hiện các bước đăng ký module/router và ghép dữ liệu upstream ở mục G04. [Báo cáo G05, danh sách tệp và bản nháp PR](../../../../reports/submissions/G05-Tra-Giang.md)
