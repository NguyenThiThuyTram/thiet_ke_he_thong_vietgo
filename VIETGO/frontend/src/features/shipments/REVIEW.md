# G02 — Duyệt Shipment & Booking

## Full-stack QA · G04

Mở PowerShell tại workspace. Chế độ `Serve` tạo PostgreSQL tạm riêng, áp dụng migration hiện có rồi khởi động Nest test app và Vite trên loopback. Cần Docker Desktop đang chạy, image `postgres:16-alpine` có sẵn và dependency của repo đã được cài.

```powershell
Set-Location D:\VietGo-Giang\VIETGO\backend
& .\src\modules\shipments\qa\Start-ShipmentQa.ps1 -Mode Serve
```

Giữ cửa sổ này mở khi kiểm thử. Khi tự khởi động ở PowerShell, nhấn `Ctrl+C` để dừng phiên và dọn container QA do chính lệnh đó tạo. Chế độ `Browser` chạy bộ Edge E2E trên cổng `5189`. Chế độ `Http` chỉ chạy backend test. Mỗi chế độ có database test riêng.

| Màn hình hoặc tình huống | Link Full-stack QA trên cổng 5188 |
| --- | --- |
| Chọn và so sánh Rate GHN/GHTK | [Tạo vận đơn](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=success&slot=review-ghn) |
| Xác nhận, sau đó kết quả booking | [Xác nhận GHN](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=success&slot=review-ghn&carrier=GHN) · [Xác nhận GHTK](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=success&slot=review-ghtk&carrier=GHTK). Sau POST URL giữ bước kết quả khi tải lại trong cùng tab. |
| Người dùng và phân trang | [Vận đơn của tôi](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/van-don) · [Tài khoản USER thứ hai](http://127.0.0.1:5188/src/features/shipments/qa.html?user=other#/app/van-don) |
| Chi tiết đã lưu | [VG-LEGACY từ PostgreSQL QA](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/van-don?shipmentId=-92). Có thể mở chi tiết mới từ kết quả POST hoặc từ danh sách. |
| Hết hạn và bị hãng từ chối | [Rate hết hạn](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=expired&slot=review-expired) · [Carrier từ chối](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=rejected&slot=review-rejected&carrier=GHN) |
| Timeout carrier hoặc ngắt phản hồi ở trình duyệt | [Carrier timeout → UNKNOWN](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=timeout&slot=review-unknown&carrier=GHN) · [Timeout browser](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=browser-timeout&slot=review-timeout&carrier=GHN). Ở ca browser, chờ backend hoàn tất rồi chọn **Gửi lại cùng yêu cầu**. |
| PENDING và recovery | [Request đang xử lý](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=active&slot=review-pending&carrier=GHN). Tải lại tab trong lúc đang gửi rồi chọn phát lại để đọc PENDING. [PENDING gián đoạn](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=interrupted&slot=review-recovery&carrier=GHN). Chờ quá 30 giây rồi chọn **Tải lại trạng thái**. |
| RepeatBox | [Xác nhận từ kỳ gửi QA](http://127.0.0.1:5188/src/features/shipments/qa.html#/app/tao-van-don?case=repeatbox&slot=review-repeat&carrier=GHN) |

Đổi `slot` trong URL để chuẩn bị Rate mới trong QA. Giữ cùng `slot` và tab nếu muốn thử reload hoặc khôi phục một lần xác nhận. QA dùng JWT fixture hợp lệ, Rate/snapshot fixture trong PostgreSQL và `shipmentApiService` cho toàn bộ API USER. Khi đã nhận `shipmentId`, **Tải lại trạng thái** đọc GET. Sau khi booking được xác minh, GET nhận trạng thái mới sẽ invalidate cache danh sách của phiên đó. QA không có thanh **Kịch bản xem trước** hoặc nút **Đặt lại**. [Coverage G04](../../../../backend/src/modules/shipments/qa/G04-COVERAGE.md)

Kết quả G04 đạt 32/32 Vitest và 20/20 tình huống Browser Full-stack QA. Trình chạy Browser dùng PostgreSQL thật với carrier test double, kiểm cả mất phản hồi POST sau commit, timeout client, phát lại cùng key và cập nhật trạng thái sau xác minh Admin.

### Nghiệm thu cuối G05

Đã đọc lại vận đơn QA `GHN-25` từ phiên duyệt của bạn. Chi tiết có **35.000 đồng** tổng cước xác nhận, **180.000 đồng** COD, **550 g**, **Chờ lấy hàng** và **một lần gửi thành công**. Danh sách có **26 vận đơn**, kết hợp GHN và Chờ lấy hàng còn **9**. Các kết quả này dùng carrier test double.

G05 giữ thông báo lỗi `QUOTE_EXPIRED` hoặc `RATE_NOT_BOOKABLE` khi tải lại tab để người dùng vẫn có thể về báo giá. Các trường hợp timeout hoặc mất phản hồi tiếp tục cho phát lại thủ công với cùng khóa khi chưa có ID. Lần chạy cuối đạt **34/34 Vitest** và **20/20 Browser Full-stack QA**. Phiên duyệt G04 trên 5188 được giữ dữ liệu. Để chạy source G05 từ đầu với một database QA mới, dùng các lệnh PowerShell trong mục Full-stack QA. [Báo cáo G05](../../../../reports/submissions/G05-Tra-Giang.md)

## Xem trước trên Vite

Preview dùng Shop Portal hiện có và dữ liệu tổng hợp. **Đặt lại** xóa lần xác nhận của kịch bản đang xem để bắt đầu lại từ bước chọn dịch vụ. Điểm nối về Quote và Khiếu nại mở trang bàn giao minh họa. Preview chạy độc lập với router của ứng dụng.

| Màn hình hoặc kịch bản | URL và cách thử |
| --- | --- |
| Chọn dịch vụ | [Chọn Rate](http://localhost:5173/src/features/shipments/preview.html?screen=select&case=success). Chọn GHN hoặc GHTK. Dịch vụ giao nhanh không khả dụng được khóa. |
| Kiểm tra và xác nhận | [Xác nhận](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=success). Xem người gửi/nhận, kiện, phí, bên trả phí và COD. Có thể chọn lại dịch vụ hoặc quay về báo giá. |
| `SUCCESS` | [Thử booking thành công](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=success). Nhấn **Xác nhận tạo vận đơn** để xem mã VietGo và mã hãng. [Mở thẳng kết quả](http://localhost:5173/src/features/shipments/preview.html?screen=result&case=success). |
| `FAILED` | [Thử booking thất bại](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=failed). Nhấn **Xác nhận tạo vận đơn** để xem lỗi và đường về báo giá. [Mở thẳng kết quả](http://localhost:5173/src/features/shipments/preview.html?screen=result&case=failed). |
| `PENDING` | [Thử booking đang xử lý](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=pending). Nhấn xác nhận, sau đó **Tải lại trạng thái** để đọc lại hồ sơ. [Mở thẳng kết quả](http://localhost:5173/src/features/shipments/preview.html?screen=result&case=pending). |
| `UNKNOWN` | [Thử booking đang xác minh](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=unknown). Nhấn xác nhận. **Tải lại trạng thái** chỉ đọc hồ sơ và giữ kết quả `UNKNOWN` trong kịch bản này. [Mở thẳng kết quả](http://localhost:5173/src/features/shipments/preview.html?screen=result&case=unknown). |
| Rate hết hạn | [Rate hết hạn](http://localhost:5173/src/features/shipments/preview.html?screen=select&case=expired). Các Rate hết hạn bị khóa. [Bước xác nhận hết hạn](http://localhost:5173/src/features/shipments/preview.html?screen=confirm&case=expired) cũng khóa thao tác gửi. |
| Danh sách | [Vận đơn của tôi](http://localhost:5173/src/features/shipments/preview.html?screen=list&case=success). Chọn **Sau** để sang trang 2. Lọc theo `GHN`/`GHTK` hoặc trạng thái vận chuyển. Mỗi lần đổi lọc trở về trang đầu. |
| Rỗng, đang tải, lỗi | [Rỗng](http://localhost:5173/src/features/shipments/preview.html?screen=list&case=empty) · [Đang tải](http://localhost:5173/src/features/shipments/preview.html?screen=list&case=loading) · [Lỗi](http://localhost:5173/src/features/shipments/preview.html?screen=list&case=error). Kịch bản đang tải hiển thị spinner trong 3 giây rồi trả dữ liệu. |
| Chi tiết | [Vận đơn VG-MH-101](http://localhost:5173/src/features/shipments/preview.html?screen=detail&case=success). Xem phí, hai vòng đời trạng thái, COD, hộp thoại lần gửi và điểm nối Tracking. Mở **Tạo khiếu nại** để kiểm tra `shipmentId` được chuyển sang route của Hân. |

## Điểm tích hợp

| Thành viên hoặc phần việc | Giao diện bàn giao |
| --- | --- |
| Nhi · Quote | `BookingFlow` nhận `BookingQuote` gồm `input: QuoteInput` đã dùng để báo giá và `result: QuoteResult` của D08. `result.id` nhận diện phiên báo giá, `rates` cung cấp dịch vụ và `attempts` cung cấp kết quả từng hãng. `input.occurrenceId` được chuyển nguyên sang `BookingInput` nếu có. `onEditQuote` quay lại luồng Quote. Bên Quote cần khôi phục cùng input và result nếu mở lại bước xác nhận sau reload. |
| Khải · Auth và tích hợp app | Host cấp cùng `ShipmentContext` cho ba màn hình, gồm `service` và `scope` theo mode/tài khoản/phiên, ổn định qua reload cùng phiên. Phiên thật nối token qua API Client chung. `sessionStorage` theo tab chỉ giữ định danh Quote trong khóa lưu, `rateId`, `occurrenceId`, UUID, pha gửi và `shipmentId` nếu đã biết. |
| G03 · Backend | `shipmentApiService` gọi `POST /shipments/bookings`, `GET /shipments` và `GET /shipments/{shipmentId}` qua `apiClient`. Host tích hợp chọn service thật khi chạy API. Lỗi được trả theo API Client hiện có. Preview chỉ tiêm service mock. UI đọc `bookingStatus` trong body 2xx và không tự phát lại mutation. Mất phản hồi trước khi có ID cho phép người dùng gửi lại cùng payload và UUID. Khi đã có ID, tải lại kết quả qua GET. |
| Nghi · Tracking/COD | `ShipmentDetailPage` hiển thị summary trong `ShipmentDetail` và nhận `renderTrackingHistory(shipment)`/`renderCod(shipment)` nếu cần gắn module tương ứng. Lịch sử tracking chỉ mount khi người dùng mở. |
| Tường · RepeatBox | Dữ liệu kỳ đi qua `QuoteInput.occurrenceId` và `BookingInput.occurrenceId`. Backend/RepeatBox phụ trách xác minh kỳ và ghi liên kết shipment sau `SUCCESS`. |
| Hân · Khiếu nại | Link `/app/khieu-nai?shipmentId=<DbId>` theo HANDOVER. Màn hình Admin xác minh tiếp tục do Hân phụ trách. |
| Nhóm trưởng · Router và quyết định nghiệp vụ | Review màn hình trước khi nối router. Preview dùng query nội bộ cho chi tiết để tái sử dụng breadcrumb và trạng thái menu của Shop Portal. Route thật do nhóm thống nhất. Cần chốt phương án lưu bằng chứng, phục hồi PENDING và HTTP replay trước G03. |

## Tệp trong G02

| Nhóm | Tệp mới |
| --- | --- |
| Màn hình | `BookingFlow.tsx`, `ShipmentsPage.tsx`, `ShipmentDetailPage.tsx`, `ShipmentFields.tsx` |
| Dữ liệu và API | `shipment.types.ts`, `shipment.service.ts`, `shipment.queries.ts`, `shipment-display.ts`, `booking-confirmation.ts` |
| Preview | `preview.html`, `preview.tsx`, `preview.css`, `shipment.fixtures.ts` |
| Kiểm thử và bàn giao | `shipments.test.tsx`, `REVIEW.md` |

## Kiểm thử

- `npm.cmd run lint`, `npm.cmd run typecheck` và `npm.cmd run build` đạt. Build dùng entry chính. Preview được xác minh trực tiếp trên Vite dev.
- `npm.cmd test -- --pool=threads` đạt 31/31 test trên 7 tệp, gồm 9 test riêng cho Shipment. Dùng `threads` vì sandbox chặn thao tác `spawn` của pool mặc định.
- Microsoft Edge headless kiểm tra chọn, xác nhận, danh sách và chi tiết ở 375, 768, 1440 px. Luồng bốn kết quả giữ UUID khi reload và mở chi tiết đúng hồ sơ. Kiểm tra thêm Rate hết hạn, lọc hai trường, phân trang, đang tải, rỗng, lỗi, phím Tab/Escape và điểm nối Tracking/Khiếu nại. Theo dõi network của trang ghi nhận 0 request tới API nghiệp vụ trong các kịch bản preview.
