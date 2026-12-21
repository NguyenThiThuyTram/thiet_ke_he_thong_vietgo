# Bàn giao Complaint & Admin/CSKH

Nhánh `feat/complaints-admin` · OpenAPI v1.0.0. Phạm vi Backend gồm `complaints`, `admin` và `dashboard`. Phạm vi Frontend gồm `features/complaints` và `features/admin`.

## UC06 · Quy trình cuối ngày 21/12/2026

Áp dụng mục này thay cho hướng dẫn cũ về tiếp nhận, chuyển tiếp, phản hồi và từ chối. Giữ bảy trạng thái, bốn loại khiếu nại và schema hiện tại. Không migration, không thay đổi vận đơn, COD hay thực hiện bồi thường.

| Bước | Thao tác và điều kiện |
|---|---|
| Tiếp nhận | POST /api/v1/admin/complaints/{complaintId}/actions với ASSIGN và startReview=true gán ADMIN và chuyển OPEN → IN_REVIEW trong một giao dịch. Ghi một sự kiện ACCEPTED_ASSIGNED. ASSIGN riêng vẫn dùng được cho client cũ. |
| Bổ sung | Chỉ cho xác nhận thông tin bổ sung khi có nội dung hoặc chứng từ mới của Shop sau yêu cầu. |
| Chuyển hãng | POST /forward chỉ chạy khi gateway đủ điều kiện. PENDING dành cho API đang gửi. POST /manual-forward ghi liên hệ ngoài hệ thống bằng UNKNOWN, không gửi tới hãng. Cả hai đường gửi bị khóa khi chưa rõ kết quả. |
| Xác minh | Dùng /manual-forward với verification=true và message là căn cứ. SENT phải qua bước này đối với kênh hỗ trợ. FAILED mở lại lựa chọn chuyển, UNKNOWN cho ghi nhận vẫn chưa rõ một lần rồi chỉ cho xác minh dứt điểm. Lưu kênh ban đầu và thời điểm từng sự kiện. |
| Chờ kết quả | POST /carrier-updates bắt buộc sufficient dạng boolean. false lưu phản hồi tạm và cho cập nhật tiếp. true mở giải quyết hoặc từ chối. Chỉ phản hồi cũ đã lưu trước thay đổi mới được hiểu là đủ căn cứ khi thiếu trường này. |
| Giải quyết | IN_REVIEW có thể giải quyết trực tiếp. Nếu SENT phải có kết quả hãng hợp lệ. Shop xác nhận đúng lần giải quyết hoặc yêu cầu xử lý lại. CSKH chỉ đóng sau khi xác nhận hoàn tất và ghi chú. |
| Từ chối | MARK_REJECTED từ IN_REVIEW hoặc WAITING_CARRIER cần lý do và căn cứ trong message. Ghi REJECTED → CLOSED cùng giao dịch. Shop xem lý do trong chi tiết và lịch sử. Không có email, không cần xác nhận Shop. Lịch sử cũ được giữ nguyên. |

Các đường dẫn rút gọn ở bảng cùng có tiền tố /api/v1/admin/complaints/{complaintId}. Client cũ gửi SENT ngay lần đầu hoặc gửi phản hồi thiếu sufficient cần cập nhật. Timeline dùng thời gian Việt Nam, cùng thời điểm thì tăng dần theo ID. Không gộp các lần phân công và bắt đầu xác minh riêng của dữ liệu cũ.

**Đối chiếu đặc tả.** SI-14 và SO-10 giữ phạm vi hỗ trợ khiếu nại. Cần đồng bộ UC-06, WF-03, SEQ-03 và quy tắc trạng thái D04 về tiếp nhận gộp, phản hồi nhiều lượt, giải quyết trực tiếp, Shop yêu cầu xử lý lại, xác nhận theo lần và đóng ngay khi từ chối. Đã cập nhật OpenAPI D08.

**Kiểm thử cô lập.** Backend 45/45, frontend 49/49, Edge 6/6, tablet và validation 3/3. Ca 1–3 và 5–8 kiểm tra luồng UI qua HTTP và PostgreSQL. Ca 4 dùng gateway test double. Ca 9–13 và 15 gồm kiểm tra quyền, tranh chấp đồng thời, xem lý do từ chối phía Shop và chống đóng sai. Ca 14 kiểm tra thời gian, thứ tự và audit. Ca 16 kiểm tra reload qua Edge. Ca 17 gồm typecheck, build và lint frontend. Không dùng mock làm bằng chứng hãng thật. Ba BLOCKED về vận đơn GHN thật, quyền Ticket API và chuyển tiếp/nhận kết quả thật còn nguyên.

**Demo.** Kiểm tra chỉ đọc vietgo_demo ghi nhận 9 vận đơn, 6 khiếu nại, 69 sự kiện, 8 chứng từ. Dùng 2 phiên trình duyệt, mở /app/khieu-nai/tao-moi?shipmentId=5 và /admin/khieu-nai. Vận đơn 003 và 004 chưa có khiếu nại lúc đọc. Dùng hai hồ sơ riêng cho giải quyết và từ chối do hồ sơ đã đóng chỉ đọc. Chỉ ghi nhận liên hệ có thật trên local. Dùng fixture độc lập cho luồng hãng.

## Mốc trước · Xác nhận kết quả theo từng lần giải quyết

Mục này thay thế hướng dẫn đóng và chuyển bước ở các mốc cũ. Giữ 7 trạng thái, không thay schema, không cần migration. Dùng khóa hàng và lịch sử trong cùng giao dịch. Chỉ ADMIN được phân công xử lý. Shop chỉ quyết định trên khiếu nại của chính mình.

- Phân công → bắt đầu xác minh → yêu cầu bổ sung hoặc chuyển hãng hoặc giải quyết trực tiếp. Nếu đã gửi hãng thì phải có phản hồi hợp lệ cho lần chờ hiện tại. Sau khi lưu phản hồi, có thể giải quyết ngay từ WAITING_CARRIER hoặc tiếp tục xác minh ở IN_REVIEW. UNKNOWN chỉ cho đối soát, PENDING khóa gửi lại.
- Theo yêu cầu mới, cho phép IN_REVIEW → RESOLVED trực tiếp và RESOLVED → IN_REVIEW khi Shop yêu cầu xử lý lại. Quy tắc cũ về REJECTED được thay thế bằng đóng ngay khi từ chối ở mục đầu. Nhóm trưởng cần đồng bộ các điểm này với đặc tả cũ.
- POST /api/v1/complaints/{complaintId}/resolution-decisions nhận resolutionId là chuỗi ID sự kiện RESOLVED mới nhất, decision là CONFIRM hoặc REOPEN. REOPEN bắt buộc reason. Ghi SHOP_CONFIRMED hoặc SHOP_REOPENED với người thực hiện, thời điểm và resolution_id. Giữ mọi kết quả cũ.
- POST /api/v1/admin/complaints/{complaintId}/actions với CLOSE bắt buộc có resolutionId hiện tại, completed=true, message không trống và xác nhận tương ứng của Shop. Không tự đóng, không thay đổi vận đơn, không yêu cầu xác nhận hồi tố cho CLOSED. Client cũ cần cập nhật payload CLOSE.
- Chứng từ và nội dung bổ sung là các sự kiện riêng do upload độc lập. Lịch sử sắp theo thời gian và ID. Shop không nhận nội dung trao đổi nội bộ trong lịch sử. Không suy diễn phương thức thực tế từ cấu hình hãng.

### Kiểm thử theo yêu cầu mới

| Ca | Nội dung đã kiểm tra | Kết quả và môi trường |
|---|---|---|
| TC01–03 | Tạo, phân công, tiếp nhận, bổ sung và tiếp tục | PASS Edge + HTTP + PostgreSQL cô lập |
| TC04 | Giải quyết trực tiếp | PASS HTTP + PostgreSQL cô lập |
| TC05–07 | Gửi thành công, thất bại rồi chuyển thủ công, timeout và chặn gửi trùng | PASS gateway test double, không gửi hãng |
| TC08–11 | Hotline, lưu phản hồi, mở bước giải quyết, Shop xem và xác nhận, Admin đóng | PASS Edge + PostgreSQL cô lập |
| TC12–14 | Shop yêu cầu xử lý lại, xác nhận kết quả mới, chặn thiếu xác nhận và sai phiên bản | PASS HTTP + PostgreSQL cô lập, test giao diện nhập lý do |
| TC15–16 | Quyền sở hữu, sai trạng thái, chỉ đọc sau đóng | PASS HTTP và Edge với fixture |
| TC17–19 | Reload, chứng từ, lịch sử, chống gửi lặp | PASS Edge và HTTP với fixture, đối chiếu local chỉ đọc |
| TC20 | Tái hiện bước chờ Hotline GHN, lưu phản hồi, giải quyết | PASS Edge với fixture tương đương #4 |

Backend 44/44, frontend 47/47, Edge 6/6 và 3/3 tablet/validation. Build và typecheck hai phía, lint frontend đạt. Hai URL tracking và tracking/events trả 404 trong fixture giám sát tablet vì ngoài module test. Không dùng kết quả trên để xác nhận tích hợp hãng. Giữ ba BLOCKED GHN thật về vận đơn, quyền Ticket API và chuyển tiếp/nhận phản hồi.

Local vietgo_demo 5434 có 9 vận đơn, 5 khiếu nại, 53 sự kiện, 7 chứng từ. Đã mở /admin/khieu-nai/4 trên 5173, thấy VG-DEMO-UC06-001, Hotline GHN và Đang chờ Shop xác nhận. Bản ghi đã RESOLVED trước khi kiểm tra. Không ghi thêm phản hồi hoặc đóng thử.

### Demo tại http://127.0.0.1:5173

Dùng hai phiên trình duyệt cho Shop và Admin. Để thử từ đầu, mở /app/khieu-nai/tao-moi?shipmentId=5 (VG-DEMO-UC06-003 còn trống lúc kiểm tra). Tại /admin/khieu-nai phân công cho chính mình, tiếp nhận, yêu cầu bổ sung. Shop gửi nội dung hoặc chứng từ, Admin tiếp tục xác minh. Có thể giải quyết trực tiếp. Chỉ ghi nhận liên hệ và phản hồi hãng khi có căn cứ, dùng fixture để diễn tập nhánh này. Tại /app/khieu-nai/{id}, Shop yêu cầu xử lý lại và nhập lý do. Admin gửi kết quả mới, Shop xác nhận, Admin đánh dấu đã hoàn tất và nhập ghi chú để đóng. Có thể dùng #4 để demo từ bước xem kết quả. Thao tác gửi trên local sẽ lưu dữ liệu.

## Chuyển tiếp GHN từ trang Admin · cập nhật sau đợt sửa bộ lọc

**PASS thực tế trên local, không gửi đến hãng.** Edge mở /admin/khieu-nai/2 với Admin. GET /api/v1/complaints/2 trả 200, RESOLVED, SENT, apiForwarding.available=false. Nút API bị khóa. Đây là trạng thái quan sát được ở lượt này, thay cho mốc OPEN bên dưới. Không POST vào dữ liệu DEMO. Không dùng SENT thủ công để xác nhận kết nối thật.

**Cách sử dụng.** Trong Chi tiết khiếu nại GHN, mục Chuyển tiếp qua API hãng nằm cạnh phần thông tin chuyển tiếp, trước biểu mẫu thủ công. Khi đủ điều kiện, chọn Chuyển tiếp qua GHN API rồi xác nhận. Không tạo thêm endpoint. UI gọi POST /admin/complaints/{complaintId}/forward và đọc lại chi tiết kể cả khi lỗi. Không gửi qua cả hai kênh. GHTK vẫn dùng thủ công. Phản hồi hãng tiếp tục do CSKH ghi nhận có căn cứ qua carrier-updates.

**Điều kiện phía máy chủ.** GET chi tiết của ADMIN có trường tùy chọn apiForwarding gồm available và reasons. USER không nhận trường này. Bản frontend gặp backend cũ sẽ khóa gửi. Cùng hàm kiểm tra được chạy lại dưới khóa bản ghi khi POST, endpoint yêu cầu ADMIN. Chỉ cho phép hãng GHN, GHN_API, IN_REVIEW, NOT_SENT hoặc FAILED, không có mã ticket đã lưu, booking SUCCESS có mã hãng không rỗng tối đa 32 ký tự, loại dữ liệu mock/DEMO, giới hạn mô tả 2.000 ký tự. Provider complaintGateway phải có submitGHNTicket và xác nhận ticketPermissionVerified=true sau khi xác minh quyền. Không suy ra quyền từ token hay việc báo giá thành công.

- PENDING lưu trước khi gọi gateway, chặn yêu cầu đồng thời. Nếu tiến trình dừng cần đối soát thủ công, không tự gửi lại.
- SENT có ID hợp lệ lưu mã hãng, thời gian, lịch sử và chuyển WAITING_CARRIER. FAILED trả 502 và lưu thất bại. Timeout hoặc thiếu ID xác nhận trả 202 UNKNOWN, chỉ xác minh kết quả trước khi cân nhắc gửi lại.
- [GHN Create Ticket](https://developer.ghn.vn/en/docs/ticket/create) yêu cầu form với order_code thực thuộc shop, category và description. Tạo ticket không có bảo đảm idempotency phía hãng. [GHN Get Ticket](https://developer.ghn.vn/en/docs/ticket/detail) cần quyền Ticket và ticket_id thuộc tài khoản để đọc hội thoại công khai.

**BLOCKED.** Cấu hình hiện có trỏ Sandbox nhưng truy vấn chỉ đọc không có đơn GHN thật tạo thành công hoặc mã ticket GHN để kiểm tra quyền. Không thử tạo, không dò ID. Chưa đăng ký adapter thật và chưa đồng bộ phản hồi. Cần đối soát đơn Sandbox, xác nhận quyền, sau đó triển khai và đăng ký provider thật, kiểm thử theo tài liệu và chỉ gửi khi được phê duyệt. Giữ nguyên 3 BLOCKED của ma trận trước.

**PASS fixture.** PostgreSQL riêng và backend 43/43, gồm gateway kiểm thử, không có gateway, thiếu quyền, 403, mã không hợp lệ, chuyển đồng thời, mất phản hồi, xác minh, từ chối và thành công. Frontend Admin và Complaint 46/46, gồm xác nhận, khóa gửi trùng, backend cũ, trạng thái API và thủ công. Backend typecheck, frontend typecheck, lint và build đạt. Vite còn cảnh báo chunk trên 500 kB. Edge E2E 6/6 trên PostgreSQL tạm, 0 lỗi console và 0 ngoại lệ JS. Đã cập nhật selector bộ lọc chung, chờ link được cập nhật và xác minh nút GHN bị khóa trong khi tiếp tục được luồng thủ công. Các mục bên dưới mô tả những lần kiểm tra trước.

**Tệp đợt này** trong VIETGO

- backend/src/modules/complaints/ gồm application/complaint.service.ts, infrastructure/complaint.repository.ts, presentation/complaint.controller.ts, tests/complaint.application.test.ts, tests/complaint.integration.test.ts, tests/complaint.browser.mjs và HANDOVER.md.
- frontend/src/features/ gồm admin/AdminComplaintsPage.tsx, admin/admin.test.tsx, complaints/service.ts và complaints/types.ts.
- docs/D08-architecture-api/openapi.yaml bổ sung trường tùy chọn cho ComplaintDetail. Không thay đổi schema database hay cấu hình bí mật.

## Mốc trước · Chi tiết Admin và tìm kiếm chung

Đã mở [khiếu nại 2](http://127.0.0.1:5173/admin/khieu-nai/2) trên Edge với tài khoản Admin hiện có. Vận đơn VG-DEMO-UC06-002 của USER 2 đã có khiếu nại OPEN và một chứng từ từ trước lượt kiểm tra này. Dùng chính khiếu nại 2 để tiếp tục thực hành, không tạo lại theo kịch bản cũ bên dưới. Đối chiếu chỉ đọc trước và sau trên vietgo_demo cho cùng 9 vận đơn, 3 khiếu nại, 4 chứng từ, 18 sự kiện. Phiên bản dòng của cả ba khiếu nại giữ nguyên, ID 2 có xmin 1338.

- Đối chiếu bằng matchRoutes cho thấy bản 6034da1 thiếu route con chi tiết, nên URL /admin/khieu-nai/2 khớp * và hiển thị trang 404. Bản local chưa commit đã có route và trả HTTP 200 trên tab mới trước khi sửa. Không tái hiện được lỗi trên tab mới nên chưa thể xác nhận bản frontend trong tab cũ. Nếu còn mở tab trước khi cập nhật router, tải lại bằng Ctrl+F5.
- Trong frontend/src/routes/router.tsx, gom danh sách và chi tiết dưới cùng route con `khieu-nai/:complaintId?` của ProtectedPortal Admin. Trong frontend/src/features/admin/AdminComplaintsPage.tsx, phân biệt ID sai, HTTP 404 của khiếu nại và 403 với trang không khớp router. Giữ trang chi tiết độc lập, các thao tác và lịch sử.
- [Danh sách](http://127.0.0.1:5173/admin/khieu-nai) có ô tìm chung, trạng thái và Xóa bộ lọc. Enter áp dụng từ khóa, đổi trạng thái áp dụng ngay và về trang 1. frontend/src/features/admin/complaint-shops.ts lọc trạng thái ở server, khi có từ khóa thì duyệt mọi trang, ghép chủ vận đơn, so khớp OR mã khiếu nại, mã vận đơn, tiêu đề, tên hoặc ID Shop, rồi phân trang. Chuẩn hóa dấu, hoa thường và khoảng trắng. Dùng [#2](http://127.0.0.1:5173/admin/khieu-nai?q=%232) để tìm theo ID, số trần còn được đối chiếu với văn bản. URL cũ có shop giữ điều kiện Shop riêng kết hợp q. Chi phí truy vấn tăng theo số vận đơn, không đổi API.
- Edge local đã kiểm tra 3 ID 2, 1, -1, vào trực tiếp, Xử lý, reload, Back và Quay lại danh sách giữ bộ lọc. Đủ 7 trạng thái kết hợp tìm kiếm, xóa lọc, Dashboard OPEN, chiều rộng 390/820/1440 px. Trên desktop cả ba ô cao 40 px. Không có tham chiếu COMPLAINT trên trang Integration local khi kiểm tra, đã xác minh liên kết bằng fixture frontend.
- frontend/src/features/admin/admin.test.tsx dùng routes thật với phiên giả lập, kiểm tra cả 403/404 và tìm kiếm nhiều trang. Admin và foundation đạt 16/16. Lint, typecheck và build đạt. Vite cảnh báo chunk lớn hơn 500 kB.
- Ảnh thực tế đã che thông tin riêng tư nằm ngoài Git trong `%USERPROFILE%\Documents\VietGo-UC06-DEMO\Minh-chung-Admin`, gồm `admin-list.png` và `admin-detail-2.png`. Kịch bản Edge cũ trong backend còn tham chiếu ô Shop và nút Tìm kiếm đã bỏ. Không sửa backend trong lượt này. Ba BLOCKED GHN giữ nguyên. Các mục sau phản ánh mốc trước khi có khiếu nại 2.

## UC-06 · Hoàn thiện giao diện và dữ liệu thực hành ngày 20/12/2026

Bản local trên `feat/complaints-admin`, tiếp nối Draft PR #16. Kết quả 24 tiêu chí vẫn là **20 PASS, 0 FAIL, 3 BLOCKED, 1 NOT APPLICABLE**. Đủ để Hân thực hành nội bộ. Ba mục 21–23 còn chặn nghiệm thu với hãng gồm xác nhận tạo đơn GHN Sandbox, quyền GHN Ticket API, chuyển tiếp và nhận phản hồi thật. Không gửi yêu cầu đến hãng. Vận đơn ID 3 vẫn UNKNOWN, không đặt lại.

### Dữ liệu và quyền xem

Đối chiếu chỉ đọc trên `vietgo_demo`, container `vietgo-demo-postgres`, cổng 5434. Trước và sau chuẩn bị có 4 → 9 vận đơn, 2 → 2 khiếu nại, 3 → 3 chứng từ, 16 → 16 sự kiện. USER 2 sở hữu vận đơn 1 và khiếu nại 1 (VG-DEMO-UC06-001). USER 1, VietGo Demo Customer, sở hữu vận đơn −1 và khiếu nại −1 (VIETGO-FOUNDATION-DEMO). Admin thấy cả hai. USER 2 đọc khiếu nại 1 được 200, đọc −1 nhận 404, gọi danh sách Admin nhận 403. Giữ nguyên phân quyền, tài khoản và dữ liệu cũ.

Năm dòng sau thuộc USER 2, được kiểm tra trong [Quản lý vận đơn](http://127.0.0.1:5173/app/van-don) và danh sách chọn khiếu nại. Tất cả có booking SUCCESS mô phỏng, chưa có khiếu nại. Quote đánh dấu mock, có rate, kiện và mặt hàng, booking attempt và lịch sử vận chuyển tương ứng. Hai dịch vụ DEMO mới ở trạng thái tắt để tách khỏi báo giá thực. Không dùng mã DEMO để tra cứu tại hãng.

| ID | Vận đơn | Hãng | Trạng thái | Thực hành | PDF |
|---|---|---|---|---|---|
| 4 | [VG-DEMO-UC06-002](http://127.0.0.1:5173/app/van-don/4) | GHN | IN_TRANSIT | Trễ hẹn 17/12 | 01, 02, 07 |
| 5 | [VG-DEMO-UC06-003](http://127.0.0.1:5173/app/van-don/5) | GHN | DELIVERED | Hư hỏng | 03 |
| 6 | [VG-DEMO-UC06-004](http://127.0.0.1:5173/app/van-don/6) | GHN | IN_TRANSIT | Nghi thất lạc | 04 |
| 7 | [VG-DEMO-UC06-005](http://127.0.0.1:5173/app/van-don/7) | GHTK | DELIVERED | Chênh lệch COD | 05 |
| 8 | [VG-DEMO-UC06-006](http://127.0.0.1:5173/app/van-don/8) | GHTK | IN_TRANSIT | Trễ hẹn 16/12 | 06 |

PDF nằm ngoài Git tại `%USERPROFILE%\Documents\VietGo-UC06-DEMO`. Bảy tệp đã qua kiểm tra PDF, dung lượng 55.801–58.631 byte, có nhãn DEMO. Không tải lên local. Tên tương ứng là `01-Phieu-gui-002.pdf`, `02-Giao-cham-002.pdf`, `03-Hu-hong-003.pdf`, `04-Chua-nhan-004.pdf`, `05-Doi-chieu-COD-005.pdf`, `06-Bo-sung-CSKH-006.pdf`, `07-Bo-sung-CSKH-002.pdf`.

### Quyết định giao diện theo feedback nhóm trưởng

- Tách bố cục ghép danh sách và chi tiết. Shop dùng `/app/khieu-nai`, `/app/khieu-nai/tao-moi`, `/app/khieu-nai/:complaintId`. Giữ liên kết cũ có shipmentId, cảnh báo khi rời biểu mẫu, phân biệt tài khoản trống và tìm kiếm không khớp.
- Admin dùng `/admin/khieu-nai` và `/admin/khieu-nai/:complaintId`. Danh sách không tự chọn. Nút Xử lý mở trang riêng có chủ vận đơn, phân công, nội dung, chứng từ, hành động hợp lệ, chuyển tiếp, kết quả và lịch sử. Dashboard lọc theo trạng thái. Sự cố COMPLAINT có ID hợp lệ liên kết đến chi tiết. Quay lại danh sách giữ q, status, shop và page.
- Tìm chủ vận đơn theo tên không phân biệt dấu hoặc ID chính xác. API danh sách chưa có bộ lọc Shop. Khi lọc, đọc các trang sau bộ lọc q/status, ghép thông tin qua GET shipment và monitoring theo nhóm tối đa 4 vận đơn, rồi phân trang lại. Báo lỗi nếu thiếu thông tin hoặc phát hiện tổng thay đổi. Có thể chậm với tập lớn, không có ảnh chụp nhất quán nếu dữ liệu thay đổi đồng thời. Không lọc Shop thì chỉ ghép trang đang xem. Không đổi hợp đồng API.
- Form nhận kéo thả, chọn và bỏ tệp. Giữ trong RAM, tối đa 5 PDF/JPG/JPEG/PNG, mỗi tệp tối đa 5.000.000 byte. Khóa gửi trùng, tạo bằng khóa idempotency, sau khi có ID mới tải tuần tự, báo tiến trình và kết quả từng tệp. Tạo thất bại thì chưa tải. Nếu một phần lỗi, giữ khiếu nại và thử lại riêng tệp lỗi sau khi đối chiếu trạng thái và chứng từ. Đối chiếu theo tên và số byte nên hai tệp khác nội dung trùng cả hai thuộc tính cần đổi tên. Sau reload mất tệp trong RAM, kiểm tra danh sách rồi chọn lại tệp còn thiếu ở chi tiết khi OPEN hoặc WAITING_CUSTOMER.
- `status.tsx` dùng chung nhãn và chấm màu. OPEN/PENDING xanh dương, IN_REVIEW chàm, WAITING_CUSTOMER/UNKNOWN/timeout hổ phách, WAITING_CARRIER cam, RESOLVED/SENT/SUCCESS xanh lá, REJECTED/FAILED/lỗi tích hợp đỏ, CLOSED xám, NOT_SENT và sự kiện không trạng thái trung tính. Trạng thái vận chuyển dùng component domain có sẵn.

### Kịch bản thực hành có nhãn DEMO

1. Shop mở [tạo trên đơn 002](http://127.0.0.1:5173/app/khieu-nai/tao-moi?shipmentId=4), chọn giao hàng chậm, mô tả quá hạn 17/12, chọn PDF 01 và 02 rồi gửi. Kiểm tra hai tệp tại chi tiết.
2. Admin mở [bộ lọc #2](http://127.0.0.1:5173/admin/khieu-nai?shop=%232), chọn Xử lý, phân công cho mình, tiếp nhận rồi yêu cầu bổ sung xác nhận chưa nhận hàng.
3. Shop tải PDF 07, gửi nội dung bổ sung. Admin tiếp tục xử lý. Chỉ mô phỏng trên DEMO, dùng kênh và căn cứ ghi rõ “DEMO – mô phỏng”, không liên hệ hãng. Ghi nhận thủ công SENT, phản hồi mô phỏng sau thời điểm chuyển, giải quyết và đóng. Shop mở lại xem kết quả. Nếu UNKNOWN, xác minh trước, không gửi lại.

### Kiểm thử và minh chứng

- Edge local trên 5173/3000 với Shop và Admin hiện có. Admin thấy ID 1 và −1. Tìm `hong han` hoặc `#2` trả 1, tìm `1` trả −1. Đã mở chi tiết 1 rồi quay lại, URL giữ `?shop=%232` với một kết quả. Không lưu ảnh người dùng thật.
- Edge trên PostgreSQL tạm tách biệt, `UC06_CAPTURE=refine` đạt 6/6. Mất phản hồi sau tạo, reload và gửi cùng khóa vẫn có đúng một khiếu nại. Kiểm tra tệp lúc gửi, bổ sung, tải đúng byte, quyền truy cập, phân công, yêu cầu thông tin, phản hồi Shop, chuyển tiếp thủ công, phản hồi mô phỏng, giải quyết, đóng, Shop xem kết quả và giám sát Admin.
- `UC06_CAPTURE=tablet` đạt 3/3. HTTP từ chối sai kiểu, thiếu trường, enum và độ dài. GHTK_MANUAL kiểm tra FAILED → UNKNOWN → xác minh SENT, chặn lặp 409 qua API fixture, ghi phản hồi và đóng trên UI. Kiểm tra 4 trạng thái booking, bằng chứng, người xác minh, thời gian và số attempt không tăng. Tab, Enter, Escape, nhãn, focus hộp thoại và ngăn chi tiết đã kiểm tra trên Edge. Test chờ sự kiện close thực khi mở lại hộp thoại. Không phải kiểm toán toàn bộ WCAG.
- 1440/820/390 px, không có ngoại lệ JS, lỗi console hay HTTP bất thường thuộc UC-06 trong hai lượt E2E đạt. Có 403/404 chủ đích khi thử quyền và 404 ngoài UC-06 do fixture không dựng Tracking/RepeatBox. Kho chứng từ của bài thử phải nằm ngoài repository, kể cả khi chuyển cache sang D. Đã giữ cơ chế bảo vệ này và dùng thư mục tạm ngoài dự án cho Edge E2E.
- Tái sử dụng H5–H10 cho kiểm tra byte, cô lập, từ chối và đóng. Không chạy lại backend nghiệp vụ. Tám cặp màu có tỷ lệ tương phản chữ/nền tính được từ 4,52 đến 6,92. Kiểm thử nhãn/chấm cho 13 giá trị khác nhau, bao gồm PENDING dùng chung.
- Regression frontend 15/15 file, 140/140 test với một worker. Sau khi nối tham chiếu COMPLAINT, điều chỉnh thông báo đóng và thêm hai ca, chạy lại riêng Admin đạt 10/10, gồm màu lỗi tích hợp, liên kết và yêu cầu căn cứ khi từ chối. Typecheck (tsc -b trong build), lint và build đạt. Vite cảnh báo gói index 789,08 kB sau minify vượt ngưỡng 500 kB. Không thay đổi cấu hình build chung.

Ảnh chỉ dùng dữ liệu kiểm thử riêng. Xem [Shop trước](../../../../frontend/src/features/complaints/acceptance/shop-after/) và [Admin trước](acceptance/after/). Bản mới có 29 ảnh trong [refine](acceptance/refine/).

| Nhóm | Minh chứng mới |
|---|---|
| Shop | [Danh sách](acceptance/refine/shop-list.png) · [Trống](acceptance/refine/empty.png) · [Tạo](acceptance/refine/create.png) · [Tệp đã chọn](acceptance/refine/selected.png) · [Chi tiết](acceptance/refine/shop.png) · [Timeline](acceptance/refine/closed.png) |
| Admin | [Danh sách](acceptance/refine/admin-list.png) · [Lọc Shop](acceptance/refine/admin-filter.png) · [Xử lý, chứng từ và lịch sử](acceptance/refine/admin.png) · [Chuyển tiếp](acceptance/refine/forwarded.png) |
| Giám sát | [Dashboard](acceptance/refine/dashboard.png) · [Vận đơn](acceptance/refine/shipments.png) · [Tích hợp](acceptance/refine/issues.png) · [Đang tải](acceptance/refine/loading.png) · [Lỗi](acceptance/refine/error.png) |
| Responsive | [Shop mobile](acceptance/refine/shop-mobile.png) · [Admin mobile](acceptance/refine/admin-mobile.png) · [Shop tablet](acceptance/refine/tablet/shop-create.png) · [Admin tablet](acceptance/refine/tablet/admin-actions.png) · [GHTK](acceptance/refine/tablet/ghtk-closed.png) · [Booking](acceptance/refine/tablet/four-states.png) |

### Tệp local tính cả phần Shop chưa commit từ trước

- `frontend/src/features/complaints/` gồm `ComplaintsPage.tsx`, `CreateComplaintPage.tsx`, `ShopComplaintDetail.tsx`, `ComplaintAttachments.tsx`, `upload-batch.ts`, `status.tsx`, `shop-ui.tsx`, `complaint-view.tsx`, `submission.ts`, `types.ts`, `complaints.test.tsx`, `acceptance/shop-before/` và `acceptance/shop-after/`.
- `frontend/src/features/admin/` gồm `AdminComplaintsPage.tsx`, `complaint-shops.ts`, `AdminDashboardPage.tsx`, `AdminShipmentsPage.tsx`, `AdminIntegrationPage.tsx` và `admin.test.tsx`. File dùng chung `frontend/src/routes/router.tsx` chỉ thêm import và ba route UC-06.
- `backend/src/modules/complaints/` gồm `HANDOVER.md`, `tests/complaint.browser.mjs`, `tests/final-acceptance.mjs` và `acceptance/refine/`. Không sửa nghiệp vụ backend, schema, migration hay module thành viên khác.

---

Các mục dưới đây lưu kết quả theo từng mốc trước đợt hoàn thiện này. Số liệu và ảnh ở đầu tài liệu áp dụng cho bản local hiện tại.

## Cập nhật sau Draft PR #16 · Khiếu nại phía Shop

Bản chỉnh sửa tại local trên nhánh `feat/complaints-admin`. Các bảng nghiệm thu GHN và danh sách 82 file ở dưới thuộc commit `6034da1`. Kết quả nghiệp vụ vẫn là **20 PASS, 0 FAIL, 3 BLOCKED, 1 NOT APPLICABLE**. Các mục 21–23 về xác nhận vận đơn, quyền GHN Ticket và chuyển tiếp thật giữ nguyên. Không phát lại booking, không ghi vào DEMO.

### Kiểm tra giao diện

1. Đăng nhập Shop, mở [Khiếu nại](http://127.0.0.1:5173/app/khieu-nai). Khi chưa có yêu cầu, trang chỉ hướng dẫn tạo lần đầu. Khi có dữ liệu, nhập từ khóa, chọn trạng thái và chuyển trang nếu có trên 20 bản ghi. Thử từ khóa không khớp rồi xóa bộ lọc.
2. Chọn [Tạo khiếu nại](http://127.0.0.1:5173/app/khieu-nai/tao-moi). Liên kết cũ từ vận đơn có `?shipmentId=…` tự chuyển sang trang tạo với đơn đã chọn. Thử Hủy, Quay lại, Escape khi có nội dung chưa lưu. Khi tải lại hoặc đóng tab, cảnh báo phụ thuộc trình duyệt. Không lưu nội dung nháp vào bộ nhớ trình duyệt.
3. Chỉ thử gửi trên dữ liệu kiểm thử. Khi thành công, trang tạo được thay bằng `/app/khieu-nai/:complaintId`. Mở lại URL trực tiếp, kiểm tra lịch sử, thông tin bổ sung và liên kết vận đơn. Tải tệp lên khi OPEN hoặc WAITING_CUSTOMER, phản hồi khi WAITING_CUSTOMER. Quay lại danh sách giữ `q`, `status` và `page`. Mã đầy đủ nằm trong Thông tin bổ sung.

### Ảnh Edge trên dữ liệu kiểm thử riêng

| Màn hình | Trước, bố cục chung | Sau, desktop | Tablet | Mobile |
|---|---|---|---|---|
| Danh sách | [Trước](../../../../frontend/src/features/complaints/acceptance/shop-before/list.png) | [1440 px](../../../../frontend/src/features/complaints/acceptance/shop-after/list.png) | [820 px](../../../../frontend/src/features/complaints/acceptance/shop-after/list-tablet.png) | [390 px](../../../../frontend/src/features/complaints/acceptance/shop-after/list-mobile.png) |
| Tạo khiếu nại | [Trước](../../../../frontend/src/features/complaints/acceptance/shop-before/create.png) | [1440 px](../../../../frontend/src/features/complaints/acceptance/shop-after/create.png) | [820 px](../../../../frontend/src/features/complaints/acceptance/shop-after/create-tablet.png) | [390 px](../../../../frontend/src/features/complaints/acceptance/shop-after/create-mobile.png) |
| Chi tiết | [Trước](../../../../frontend/src/features/complaints/acceptance/shop-before/detail.png) | [1440 px](../../../../frontend/src/features/complaints/acceptance/shop-after/detail.png) | [820 px](../../../../frontend/src/features/complaints/acceptance/shop-after/detail-tablet.png) | [390 px](../../../../frontend/src/features/complaints/acceptance/shop-after/detail-mobile.png) |

[Shop chưa có khiếu nại](../../../../frontend/src/features/complaints/acceptance/shop-after/empty.png) · [Bộ lọc không có kết quả](../../../../frontend/src/features/complaints/acceptance/shop-after/no-results.png) · [Truy cập chi tiết của Shop khác](../../../../frontend/src/features/complaints/acceptance/shop-after/error.png)

### Phạm vi thay đổi

- Trong `frontend/src/features/complaints/`, các file `ComplaintsPage.tsx`, `CreateComplaintPage.tsx`, `ShopComplaintDetail.tsx` và `shop-ui.tsx` đảm nhận ba màn hình, điều hướng và hiển thị trạng thái. `complaint-view.tsx` tách phần lịch sử và chứng từ để tái sử dụng, giữ giao diện Admin. `complaints.test.tsx` bổ sung hồi quy theo route.
- `frontend/src/routes/router.tsx` thêm hai route con trong cổng Shop có sẵn. Tài liệu cập nhật tại `backend/src/modules/complaints/HANDOVER.md`. Ảnh lưu trong hai thư mục `acceptance/shop-before` và `acceptance/shop-after` dưới thư mục tính năng frontend.

### Kết quả hồi quy giao diện

- `npm.cmd test -- --maxWorkers=3` đạt 124/124 trong 15 file. Bộ Shop kiểm tra phân trang, chuyển route, lỗi quyền, tải lại khi lỗi, giới hạn tệp, giữ khiếu nại khi upload lỗi, chặn nhấn gửi lặp và dùng lại khóa khi mất phản hồi. `npm.cmd run build` gồm typecheck và `npm.cmd run lint` đạt. Vite cảnh báo gói JS chính 781,89 kB sau minify.
- Edge đạt 4/4 nhóm, không có exception hay console error. Lượt kiểm tra dùng Vite thử nghiệm ở cổng 5187, ứng dụng Nest kiểm thử có guard, PostgreSQL 16 tạm và tài khoản fixture. Đã tạo khiếu nại qua liên kết vận đơn, giả lập mất phản hồi 201 sau khi server ghi thành công, tải lại và gửi cùng khóa nhận 200. DB chỉ có một khiếu nại và một sự kiện tạo tương ứng. Upload và download PDF khớp từng byte.
- Shop khác nhận 404 khi xem chi tiết hoặc tải chứng từ, API Admin trả 403. Link giao diện quản trị bị chuyển hướng. ADMIN yêu cầu thông tin, Shop bổ sung thành công. Đã kiểm tra tìm kiếm, trạng thái, điều hướng và giữ bộ lọc sau reload, focus, Tab, Enter, Escape và xác nhận bỏ nội dung. Các ảnh đã đo ở 390, 820 và 1440 px không tràn ngang. Chưa đánh giá bằng trình đọc màn hình hoặc thiết bị di động thật.
- Phần chạy Edge tái sử dụng các bước E1–E4 của `tests/complaint.browser.mjs` với bộ chọn và điều hướng Shop điều chỉnh trong bộ nhớ. Không sửa runner backend theo giới hạn phạm vi. Runner cũ vẫn tìm nút trong danh sách cạnh chi tiết và thông báo rỗng cũ. Để tái lập trên UI mới, chọn liên kết theo tiêu đề thay cho nút theo mã và đối chiếu thông báo “Bạn chưa có khiếu nại nào”. Các 404 của tracking và repeatbox/plans do ứng dụng thử không đăng ký các module đó. Kết quả E2E cũ phía dưới là của bản trước refactor.

## Đối chiếu nghiệm thu cuối · 20/12/2026

Đã đọc [Giai đoạn 2, tab công việc nhóm](https://docs.google.com/document/d/1NfIGOOmhMyGV90BfcIVQ2AHN7OzHu8fsv3ESDERLzIo/edit?tab=t.upkjxrxz7vq4) phần Hân, TEAM_HANDOVER.md, BAO_CAO_DU_AN.md, docs/00-project/BAN_GIAO_TASK_DEMO.md, D01 requirements và scope, D02 UC-06, D03, D04, WF-03, D06, SEQ-03, D08 và các test trong module. Tham khảo [GoShip](https://goship.io/) ở mức luồng vận hành đa hãng trên trang công khai. Không truy cập khu vực quản trị riêng của GoShip.

### Kết luận cho Hân và nhóm trưởng

**Chưa đủ điều kiện đánh dấu hoàn thành toàn bộ Giai đoạn 2.** Đủ để review nội bộ và demo có nhãn. Bảng dưới đếm 24 tiêu chí theo phạm vi kiểm tra của lượt bàn giao. Mỗi dòng tính một lần. Các bảng truy vết, API, ảnh và số test chỉ giải thích kết quả. PASS thực tế áp dụng đúng bước đã quan sát trên local hoặc Sandbox, kể cả kiểm tra từ chối có chủ đích. PASS fixture/mock dùng dữ liệu hoặc gateway kiểm thử. Lỗi 400 của GHN được ghi vào điều kiện chặn nghiệm thu liên hệ thống.

| Mã | Điểm kiểm tra | Căn cứ | Kết quả |
|---|---|---|---|
| 01 | Đăng nhập ADMIN và đối chiếu số liệu, trạng thái rỗng | Local DEMO, Dashboard và danh sách | PASS thực tế |
| 02 | Bảo toàn ticket và lịch sử DEMO | SELECT chỉ đọc, 12 sự kiện và 2 chứng từ | PASS thực tế |
| 03 | Kết nối GHN Shop và lấy giá thật | Shop 200 đã có, quote mới 201 | PASS thực tế |
| 04 | Tra cứu UNKNOWN và lưu dấu vết, không tạo lại đơn | CARRIER_LOOKUP, một attempt | PASS thực tế |
| 05 | Tạo, tải và đọc lại chứng từ, tiếp nhận trên bản ghi UNKNOWN | AppModule, PDF 592 byte | PASS thực tế |
| 06 | Chặn forward khi thiếu gateway, bảo toàn trạng thái | 422 và kiểm tra lại lịch sử, shipment | PASS thực tế |
| 07 | Phân quyền và tách chủ sở hữu | H1, H4, H8, E3 | PASS fixture/mock |
| 08 | Idempotency, cạnh tranh và rollback | H2–H3, E1 | PASS fixture/mock |
| 09 | Định dạng, dung lượng, số tệp, quyền đọc và bảo toàn ticket khi lỗi | H5, E2–E3 | PASS fixture/mock |
| 10 | Yêu cầu bổ sung, phân công, chuyển trạng thái, giải quyết hoặc từ chối, khóa ticket | H6–H7, H9–H10, E4–E5 | PASS fixture/mock |
| 11 | Chuyển tự động, timeout, chống gửi trùng | H7, H9 với gateway kiểm thử | PASS fixture/mock |
| 12 | GHN thủ công, ghi nhận phản hồi và đóng | H7, E5 | PASS fixture/mock |
| 13 | GHTK_MANUAL xuyên suốt với ba outcome và chống lặp | H10, F2 | PASS fixture/mock |
| 14 | Lịch sử, actor, timestamp, độc lập shipment/COD | H7, E5–E6, F2 | PASS fixture/mock |
| 15 | Dashboard trên tập có đủ bốn trạng thái, đếm và lọc danh sách | F3 | PASS fixture/mock |
| 16 | Điều hướng, chi tiết, quay lại và reload giữ bộ lọc | A, E6, F3 | PASS fixture/mock |
| 17 | Xác minh thủ công UNKNOWN và lưu bằng chứng không tăng attempt | E6, F3 | PASS fixture/mock |
| 18 | Nhật ký tích hợp, lọc, ẩn thông tin và xem sự cố | H8, A, E6, F3 | PASS fixture/mock |
| 19 | ValidationPipe runtime, DTO và giới hạn | H1, H8, F1 | PASS fixture/mock |
| 20 | Responsive, nhãn, bàn phím và focus trên các form đã đo | A, E1–E6, F2–F3 | PASS fixture/mock |
| 21 | Vận đơn GHN được xác nhận và Shop thao tác trên đơn thành công | DEMO #3, quote 8 thật, booking 202 UNKNOWN, lookup UNRESOLVED | BLOCKED |
| 22 | Xác minh quyền GHN Ticket bằng yêu cầu hợp lệ | Đơn 3 chưa có mã GHN, chưa có ticket hãng hợp lệ để tra cứu | BLOCKED |
| 23 | API thứ 14 chuyển thật, nhận phản hồi hãng, giải quyết và đóng | Chưa có xác nhận quyền, gateway hoặc phản hồi thật cho đơn 3 | BLOCKED |
| 24 | Tạo đơn production hoặc tích hợp Ticket API GHTK | Ngoài phạm vi GHTK_MANUAL | NOT APPLICABLE |

**24 tiêu chí gồm 20 PASS, 0 FAIL, 3 BLOCKED và 1 NOT APPLICABLE.** Trong 20 PASS có 6 PASS thực tế và 14 PASS fixture/mock.

### Cập nhật mới nhất · thao tác trên giao diện DEMO ngày 20/12/2026

**Mở [chi tiết Shop #3](http://127.0.0.1:5173/app/van-don/3) hoặc [danh sách Shop](http://127.0.0.1:5173/app/van-don) bằng USER ID 2.** Admin xem [bộ lọc UNKNOWN](http://127.0.0.1:5173/admin/van-don?bookingStatus=UNKNOWN) và [lịch sử xác minh](http://127.0.0.1:5173/admin/van-don/3?bookingStatus=UNKNOWN). Không bấm tạo lại đơn để demo.

| Trường | Kết quả hiện tại |
|---|---|
| Môi trường | Edge, Vite 127.0.0.1:5173, Nest 127.0.0.1:3000/api/v1, vietgo-demo-postgres 127.0.0.1:5434, DB vietgo_demo. Hân trực tiếp đăng nhập USER ID 2. Không tạo môi trường riêng trong lượt này. |
| Định danh | Quote 8, rate 4, shipment 3, booking attempt 3, mã VietGo `VG-22BEC9DCF1A14959AE4051EADB877992`. Một attempt, UNKNOWN. Chưa có mã GHN hoặc Complaint ID. |
| Dữ liệu thử | 12 Lê Lợi, Phường Bến Nghé, Quận 1 → 10 Trường Sa, Phường 12, Quận 3, Hồ Chí Minh. Địa chỉ thử theo danh mục cũ, mã GHN 1442/20101 → 1444/20312. Sổ tay TEST, 500 g, 20 × 15 × 10 cm, khai giá 50.000 ₫, COD 0 ₫, Shop trả. |
| Bảo toàn | Trước có 3 vận đơn toàn DB. Sau có 4, vẫn đủ ID -1, 1, 2. USER 2 thấy 3 gồm 2 cũ và 1 mới. Ticket 2, chứng từ 3, lịch sử 16 giữ nguyên. Không đổi tài khoản, quyền, chủ sở hữu hoặc đơn cũ. |

**Cấu hình được Hân duyệt.** Vite ban đầu thiếu cờ chọn dịch vụ, backend mặc định tắt tạo đơn. Khởi động lại cùng dịch vụ, bật tạm `VITE_GHN_SANDBOX_BOOKING_ENABLED=true` và `GHN_SANDBOX_BOOKING_ENABLED=true` trong tiến trình. File môi trường giữ nguyên. Sau khi khởi động lại thông thường, cờ có thể tắt, dữ liệu đã lưu vẫn còn. Đã thêm duy nhất service_id 2, GHN-TYPE-2, Hàng nhẹ, active từ catalog. Dịch vụ DEMO cũ giữ nguyên. Không sửa code Quotes, Booking, Address Mapping, UI hoặc cấu hình GHTK.

| Bước và minh chứng đã lọc | Kết quả |
|---|---|
| [Đối soát mã cũ](acceptance/ghn-demo/00-lookup.json) | GET GHN Sandbox theo mã tham chiếu cũ 400, không tìm thấy đơn. Không gửi lại booking cũ. |
| [Preview](acceptance/ghn-demo/01-preview.json) và [form Shop](acceptance/ghn-demo/02-form.png) | Thử tuyến khác Thủ Đức. Preview riêng 400 SERVER_ERR_COMMON, Address convert decode fail. Tên phường, quận, tỉnh và cờ địa chỉ cũ theo [hợp đồng Create](https://developer.ghn.vn/en/docs/order/create). |
| [Quote 6](acceptance/ghn-demo/03-quote.json), [ảnh lỗi](acceptance/ghn-demo/03-quote.png), [đối chiếu phí trực tiếp](acceptance/ghn-demo/03-fee-diagnostic.json) | VietGo 503, GHN INVALID_RESPONSE. DB chỉ có dịch vụ DEMO tắt. QuotesService loại rate chưa có service_code tương ứng. Fee cùng tuyến trả 200, 20.900 ₫. |
| [Form](acceptance/ghn-demo/04-input.png), [quote 7](acceptance/ghn-demo/05-quote.json), [ảnh lỗi](acceptance/ghn-demo/05-quote.png) | Sau khi thêm dịch vụ, lần kế tiếp 503, GHN CARRIER_TIMEOUT. Chỉ thử lại bước báo giá. |
| [Quote 8](acceptance/ghn-demo/06-quote.json), [ảnh giá](acceptance/ghn-demo/06-quote.png), [xác nhận](acceptance/ghn-demo/07-review.png) | 201, GHN SUCCESS, isMock=false, 20.900 ₫. Phí VietGo 1.000 ₫, tổng dự kiến 21.900 ₫. GHTK thiếu mapping, không đặt đơn. |
| [Booking](acceptance/ghn-demo/08-booking.json), [kết quả](acceptance/ghn-demo/08-booking.png), [chi tiết](acceptance/ghn-demo/09-detail.png), [Shop](acceptance/ghn-demo/10-shop-list.png) | Một POST /shipments/bookings qua Edge, VietGo 202 UNKNOWN, BOOKING_UNCONFIRMED_RESPONSE. Không thu được log HTTP gốc của GHN Create lần này. Không gán HTTP 400 lần cũ hoặc lỗi Preview cho Create mới. |
| [Admin](acceptance/ghn-demo/11-admin.png), [xác minh](acceptance/ghn-demo/12-verify.json), [lịch sử](acceptance/ghn-demo/12-verify.png) | CARRIER_LOOKUP từ giao diện, 202 UNRESOLVED, BOOKING_LOOKUP_NOT_FOUND lúc 02:29:12 giờ Việt Nam. Vẫn một attempt. Chưa đủ cơ sở kết luận không có đơn bên hãng. |

Các JSON HTTP từ Edge đã bỏ header và che trường nhạy cảm. GET đối soát, Fee trực tiếp và Preview là bản trích riêng của GHN Sandbox. Mã request VietGo dùng đối chiếu với log backend. Thông tin liên hệ là dữ liệu thử. Không lưu phiên đăng nhập trong thư mục bàn giao.

**Ba điều kiện còn chặn.** Cần nhóm Booking và GHN kiểm tra kết quả Create theo booking key đã lưu của shipment 3. Chưa xác định lỗi thuộc mapping hay hệ thống hãng. Chỉ khi có mã đơn hợp lệ mới thử [Create Ticket](https://developer.ghn.vn/en/docs/ticket/create), hoặc xác minh quyền đọc bằng [Get Ticket](https://developer.ghn.vn/en/docs/ticket/detail) với ticket thuộc tài khoản. Chưa có mã phù hợp nên chưa gọi Ticket, chưa tạo khiếu nại trên đơn 3, chưa gửi forward hoặc nhập phản hồi. Giữ manual fallback cho trường hợp có căn cứ thật. Không dùng ticket fixture để nghiệm thu thay.

### Tái lập môi trường local cho nhóm trưởng

Để xem kết quả đã lưu, dùng DB hiện có và các liên kết Shop, Admin phía trên. Không cần bật tạo đơn. Git không mang theo dữ liệu DB, tài khoản, chứng từ tải lên hay bí mật. Trên máy khác, ID 3 có thể không tồn tại hoặc thuộc đơn khác. Đối chiếu mã VietGo trước khi xem. Không phát lại yêu cầu booking trong minh chứng.

1. Dùng cấu hình local của nhóm ngoài Git tại VIETGO. Kiểm tra Vite trỏ đến `http://127.0.0.1:3000/api/v1`, backend dùng `vietgo_demo` trong `vietgo-demo-postgres` qua `127.0.0.1:5434`. Chạy `./scripts/local.ps1 status` tại VIETGO để kiểm tra host GHN là `dev-online-gateway.ghn.vn` và catalog tồn tại. Dùng thông tin xác thực Sandbox do nhóm quản lý.
2. Kiểm tra danh mục bằng truy vấn chỉ đọc bên dưới. Kết quả mong đợi là một dịch vụ Hàng nhẹ đang hoạt động. Trên DB đã bàn giao, Hân đã duyệt thêm đúng một dòng local. Đây không phải migration. Nếu thiếu trên máy khác, người quản lý danh mục cần bổ sung đúng mapping GHN-TYPE-2, serviceTypeId 2 từ catalog trước khi dùng tính năng. Không bật lại dịch vụ DEMO cũ.

```sql
SELECT c.carrier_code, s.service_code, s.service_name, s.is_active
FROM carrier_services s JOIN carriers c USING (carrier_id)
WHERE c.carrier_code = 'GHN' AND s.service_code = 'GHN-TYPE-2';
```

3. Chỉ khi cần tái lập trạng thái bật Sandbox đã duyệt, dùng hai PowerShell riêng tại VIETGO thay cho lệnh khởi động thường. Chỉ chạy khi hai cổng ứng dụng trống. Không khởi tạo thêm backend hoặc DB. Hai cờ chỉ có hiệu lực trong phiên và tiến trình con, với điều kiện file local không ghi đè chúng.

```powershell
# PowerShell 1
$env:GHN_SANDBOX_BOOKING_ENABLED = 'true'
./scripts/local.ps1 backend
```

```powershell
# PowerShell 2
$env:VITE_GHN_SANDBOX_BOOKING_ENABLED = 'true'
./scripts/local.ps1 frontend
```

Để trở lại cấu hình mặc định, dừng các tiến trình khi kết thúc demo, đóng hai phiên và dùng lệnh khởi động thường trong phiên mới. Không cần reset dữ liệu. Việc bật cờ không xác nhận quyền Ticket API.

Các mục sau mô tả **lượt trước** trên DB riêng và dữ liệu nền trước khi tạo shipment 3. ID 1 của DB nghiệm thu cũ không trỏ đến shipment 1 của vietgo_demo.

### GHN Sandbox · nhật ký rút gọn ngày 20/12/2026

AppModule qua HTTP, tài khoản QA trên PostgreSQL 16 riêng. Chỉ bật booking trong tiến trình thử với host dev GHN. Không đổi cấu hình chung. Giữ DB đối soát trong container đã dừng `uc06-accept-1797706375904`, shipment 1. Không gửi lại booking đang UNKNOWN.

| Bước | Kết quả và nguồn |
|---|---|
| Shop | Dùng lại Get Shop 200. Không gọi lại. |
| POST /quotes | GHN available-services, fee, leadtime đều 200. VietGo 201, SUCCESS, is_mock=false, 20.900 ₫, Linh Trung → Linh Chiểu. |
| POST /shipments/bookings | Gọi một lần. GHN v2/shipping-order/create 400. VietGo 202 BOOKING_UNCONFIRMED_RESPONSE, UNKNOWN, thiếu mã hãng, đúng 1 attempt. Chưa có vận đơn Sandbox được xác nhận. |
| POST /admin/shipments/1/booking-verifications | CARRIER_LOOKUP qua detail-by-client-code trả 400. VietGo 202 UNRESOLVED, BOOKING_LOOKUP_NOT_FOUND. Một bản ghi ADMIN QA -13 lúc 2026-12-19T18:53:50.066Z. Vẫn UNKNOWN, 1 attempt. Chưa đủ căn cứ kết luận đơn không tồn tại. |
| [Preview Order](https://developer.ghn.vn/en/docs/order/preview) | Dựng lại payload từ snapshot cùng khóa và thử thêm tuyến Linh Xuân → Thủ Đức theo địa chỉ mới. Cả hai lần xem trước đều 400 SERVER_ERR_COMMON, “Address convert decode fail: invalid character 'o' in literal null (expecting 'u')”. Lỗi chuyển đổi địa chỉ được xác nhận ở Preview. Adapter không lưu thông báo gốc của Create nên chưa thể khẳng định hai lỗi cùng nguyên nhân. |
| Shop nội bộ trên bản ghi UNKNOWN | GET /shipments/1 200, POST /complaints 201 OPEN, POST evidence 201, GET có xác thực khớp từng byte PDF 592 byte. |
| Admin nội bộ | START_REVIEW 200. POST /admin/complaints/1/forward 422 FORWARDING_NOT_ALLOWED khi chưa gắn gateway. Không gửi ra hãng. GET chi tiết 200 IN_REVIEW / NOT_SENT. Lịch sử chỉ có CREATED, EVIDENCE_ADDED, STATUS_CHANGED. Dữ liệu shipment kể cả COD giữ nguyên. |
| Quyền và phản hồi thật | [Create Ticket](https://developer.ghn.vn/en/docs/ticket/create) cần order_code hợp lệ. [Get Ticket](https://developer.ghn.vn/en/docs/ticket/detail) cần ticket_id có quyền đọc. Thiếu cả hai, chưa thể thực hiện phép thử hợp lệ. HTTP 400 thiếu ID ở lần trước không xác nhận hoặc bác bỏ quyền. Không dò ID hoặc tạo dữ liệu phản hồi giả. |

**Điều kiện gỡ chặn**. Quotes đã trả giá. Nhóm Booking và GHN cần đối soát theo khóa hiện tại, kiểm tra ánh xạ địa chỉ và xác nhận mã vận đơn. Nhóm trưởng xác nhận quyền, cấu hình gateway khi có quyền tạo. Khi có mã hợp lệ, nghiệm thu từ chi tiết đơn thành công qua Shop, chứng từ, START_REVIEW, forward đúng một lần, kiểm tra mã hãng và phản hồi trước khi giải quyết, đóng. Nếu thiếu quyền, dùng kênh thủ công có bằng chứng. Giữ lượt thử trên đơn UNKNOWN ở trạng thái hiện tại.

### GHTK_MANUAL · F2 trên database nghiệm thu riêng

| Bước | Minh chứng fixture, không gọi GHTK |
|---|---|
| Shop và Admin trên Edge | Từ chi tiết QA-GHTK-14 SUCCESS/DELIVERED, tạo ticket, ADMIN tiếp nhận qua START_REVIEW. |
| POST manual-forward qua HTTP có xác thực | FAILED 200, lặp 409. UNKNOWN 200, SENT thiếu xác minh 409. SENT với verification=true 200, lặp 409. Không gán mã ticket hãng. |
| Phản hồi và kết luận trên Edge | Ghi nguồn và phản hồi fixture, hủy xác nhận bằng Escape rồi xác nhận giải quyết, đóng. Shop đọc lại CLOSED / GHTK_MANUAL / SENT. [Ảnh ticket](acceptance/final/ghtk-closed.png). |
| Đối chiếu DB | Đúng 8 sự kiện CREATED → STATUS_CHANGED → FORWARD_FAILED → FORWARD_UNKNOWN → FORWARDED_MANUAL → CARRIER_RESPONSE → RESOLVED → CLOSED. Đủ actor, timestamp và ba outcome đúng thứ tự. So sánh toàn dòng shipment trước và sau khớp cả COD. |

### Minh chứng bổ sung và quyết định của Hân

[Runner bổ sung](tests/final-acceptance.mjs) PASS 3/3 trên PostgreSQL 16, Nest và Edge. F1 gửi shipmentId kiểu số, thiếu description, category ngoài enum và subject 201 ký tự. Cả bốn trả 400 VALIDATION_ERROR, số ticket vẫn bằng 0. F2 theo bảng GHTK. F3 gồm các bước sau.

1. [Dashboard](acceptance/final/dashboard.png) có 4 đơn, 1 PENDING và 1 UNKNOWN. Dashboard theo thiết kế chỉ tách hai nhóm cần theo dõi. [Danh sách](acceptance/final/four-states.png) và GET admin/shipments xác nhận đúng 1 đơn mỗi bộ lọc SUCCESS, FAILED, PENDING, UNKNOWN.
2. Nhấn Enter trên liên kết UNKNOWN, mở chi tiết, quay lại giữ nguyên ?bookingStatus=UNKNOWN. [Xác minh](acceptance/final/verified.png) bằng MANUAL_EVIDENCE, đọc lại monitoring có QA-UC06-VERIFY, ADMIN -13, verifiedAt hợp lệ và CONFIRMED_NOT_CREATED. Các ID attempt và shipment liên quan giữ nguyên, vẫn 4 đơn.
3. [Tích hợp](acceptance/final/integration.png) mở chi tiết bằng bàn phím, focus vào dialog và Escape đóng. F2 kiểm tra trả focus về nút xác nhận. Đo 820 × 1180 giả lập, kiểm nhãn liên kết và tabIndex của trường hiển thị trên form đã đi qua, dùng Tab và Enter cho nút, điền trường bằng script. Năm ảnh không tràn chiều ngang trang. Không suy rộng thành chứng nhận WCAG. Edge ghi 0 exception, 0 console error. 404 repeatbox/plans và tracking, tracking/events do phạm vi module của test app.

Hân chọn tách database Sandbox khỏi DEMO và fixture để giữ bằng chứng gốc. Chỉ thử một booking, dùng tra cứu và Preview để tránh tạo trùng. Giữ chuyển thủ công có xác minh do chưa chứng minh được quyền Ticket. Không thay đổi API contract, mã nghiệp vụ hoặc giao diện trong lượt cuối. Chỉ thêm chế độ final cho runner, bài kiểm tra, 5 ảnh và cập nhật tài liệu. Dùng lại kết quả suite trước bên dưới. Khi demo, mở DEMO chỉ đọc rồi trình bày ảnh F2–F3 và bảng GHN riêng. Không phát lại booking để demo.

### Ma trận yêu cầu, kiểm thử và bằng chứng

H1–H10 là các ca con trong [complaint.integration.test.ts](tests/complaint.integration.test.ts) theo thứ tự khai báo. E1–E6 là sáu giai đoạn trong [complaint.browser.mjs](tests/complaint.browser.mjs). A là [admin.test.tsx](../../../../frontend/src/features/admin/admin.test.tsx). Ký hiệu GĐ2 dùng để đối chiếu hai tiêu chí lớp nghiệm thu của nhóm, không bổ sung mã yêu cầu chính thức.

| Mã | Tiêu chí | API hoặc màn hình | File chính | Ca | Bằng chứng | Kết quả |
|---|---|---|---|---|---|---|
| SI-14, BR-09, UR-15, FR-11, AC-17 | Shop chỉ tạo và xem khiếu nại của mình | POST/GET complaints, Shop | complaint.service.ts, complaint.repository.ts, ComplaintsPage.tsx | H1, H4, E3 | Tạo trên đơn khác bị 403, danh sách cách ly theo chủ | PASS |
| FR-11, AC-18 | Lưu ticket, mã nội bộ, liên kết, chống lặp | POST complaints | complaint.service.ts, submission.ts | H2–H3, E1 | Hai request đồng thời 201/200, key xung đột 409, lỗi history rollback, retry sau mất 201 còn 1 ticket | PASS |
| AC-19, NFR-06 | Kiểm tra file, giới hạn và tải riêng tư | POST/GET evidence | evidence.service.ts, evidence-format.ts, complaint-view.tsx | H5, complaint.application.test.ts, E2–E3 | Chấp nhận đúng 5.000.000 byte, từ chối thêm 1 byte, tối đa 5 file, file lỗi không mất ticket, tải đúng byte, Shop khác 404 | PASS |
| UR-16, FR-12, AC-22 | Theo dõi và bổ sung | GET detail, POST updates, Shop | complaint.controller.ts, ComplaintsPage.tsx | H6, E4 | Bổ sung sớm bị 422, bổ sung hợp lệ 201, CSKH tiếp tục sau yêu cầu | PASS |
| UR-17, FR-13, AC-22 | Phân công, tiếp nhận, kết luận, khóa CLOSED | POST actions, Admin | complaint.service.ts, complaint-actions.ts, AdminComplaintsPage.tsx | H6–H7, H9–H10, E4–E5, A | Chặn gán USER, tiếp nhận tranh chấp 200/422, kết luận cần căn cứ, RESOLVED và REJECTED đều đóng được | PASS |
| FR-14, AC-20, NFR-08 | Giữ ticket khi lỗi, không gửi lại mù | POST forward | complaint.service.ts | H7, H9 | Gateway không gắn trả 422. Test double giữ đúng 1 lời gọi khi tranh chấp, timeout thành UNKNOWN, xác minh FAILED | PASS nội bộ |
| FR-14, AC-20 | GHN Ticket API có quyền và mã hãng thật | POST forward | complaint.service.ts, carrier-support-gateway.ts | Kiểm tra staging | Chưa có mã ticket đối chiếu hoặc gateway được xác minh | BLOCKED |
| FR-14, AC-21 | GHN thủ công và GHTK_MANUAL | POST manual-forward | complaint.dto.ts, complaint.service.ts, AdminComplaintsPage.tsx | H7, H10, E5, A | GHN 200/409 khi ghi trùng. GHTK FAILED → UNKNOWN → xác minh SENT, không có ID giả | PASS fixture |
| AC-23, NFR-07 | Actor, thời gian, phản hồi không trùng, độc lập shipment/COD | POST carrier-updates, detail | complaint.mapper.ts, complaint.service.ts | H7, H9, E5–E6 | Có actor và timestamp, phản hồi lặp 201/409, đơn đã giao vẫn SUCCESS/DELIVERED và COD 0 | PASS trong phạm vi nhập phản hồi |
| SI-10, FR-08, UR-10 | KPI từ DB, lọc toàn tập, nhật ký lịch sử | Dashboard, vận đơn, tích hợp | admin-monitoring.repository.ts, AdminDashboardPage.tsx, AdminShipmentsPage.tsx, AdminIntegrationPage.tsx | H8, A, E6, local | Tổng khớp DB, lọc mã hãng, ngày và timeout, drawer QUOTE không trỏ đến shipment | PASS |
| AC-09, NFR-02 | Kiểm soát ADMIN và lỗi an toàn | admin/* | admin-monitoring.controller.ts, admin-monitoring.repository.ts | H1, H8, admin-monitoring.test.ts | 401/403, mã ngoài danh sách ẩn, không tìm kiếm được chuỗi lỗi nội bộ | PASS phạm vi UC-06 |
| NFR-05 | Responsive, tải, lỗi, rỗng, điều hướng | Sáu màn hình | feature-ui.tsx, useMonitoring.ts, các page | A, E6, bộ ảnh | 390 px không tràn ngang ở trang đã đo, desktop 1440 px, reload và quay lại giữ query | PASS viewport đã đo |
| GĐ2 Shop | Từ vận đơn GHN Sandbox thật đến ticket và tải lại tệp | Chi tiết Shop → khiếu nại | ComplaintsPage.tsx, complaint-view.tsx | E1–E3 và DB local | Luồng fixture đạt, không có vận đơn thật đủ căn cứ | BLOCKED hãng thật |
| GĐ2 Admin | Đăng nhập, xử lý, xem lỗi và xác minh UNKNOWN không tạo trùng | Admin và booking-verifications | AdminShipmentsPage.tsx, AdminComplaintsPage.tsx | E4–E6, local | DB tạm trước/sau có 2 vận đơn và 1 attempt, không POST tạo vận đơn, kết quả còn sau reload | PASS fixture |

### Kiểm tra môi trường và quyết định UI

- Backend local cổng 3000, Vite 5173. Cổng host 5434 chuyển tới 5432 trong vietgo-demo-postgres. Database vietgo_demo có 1 ADMIN và 2 USER theo truy vấn trong container. Kết nối theo cấu hình local cũng thấy 1 VietGo Demo Admin. Đăng nhập ADMIN trả 200. Không tái hiện được lần truy vấn thiếu ADMIN trước đây, chưa có căn cứ xác định chính xác câu lệnh cũ sai ở đâu. Kiểm tra lại bằng SELECT current_database(), role, count(*) FROM users GROUP BY role trên đúng DB. Không tạo lại tài khoản.
- Trước lượt tạo đơn 3, Dashboard local trả 3 vận đơn, 0 PENDING, 0 UNKNOWN, 5 lỗi. DB có 2 SUCCESS, 1 FAILED, cả ba là DEMO có báo giá mô phỏng. Hai bộ lọc rỗng đều trả 200, tổng 0. Trạng thái sai trả 400. Edge mở Dashboard, danh sách, PENDING, UNKNOWN, tích hợp và khiếu nại Admin trực tiếp qua local, không thấy lỗi API. Kết quả này được ghi nhận trước lượt thao tác trực tiếp trên DEMO.
- GET [GHN Shop staging](https://developer.ghn.vn/en/docs/shop/get-shop) trả HTTP 200, mã shop cấu hình nằm trong kết quả. Điều này chỉ xác nhận tra cứu shop. Phép thử ticket thiếu ID trả 400, không kết luận từ lỗi xác thực về quyền Ticket API. Lượt cuối dùng riêng một yêu cầu booking Sandbox như bảng trên.
- Khi chạy tsx, Nest có thể thiếu design:paramtypes cho handler dùng tham số đường dẫn. Đã khai báo kiểu runtime tại controller UC-06 có tham số này, giữ ContractPipe với expectedType cho body/query, dbId kiểm bigint, guard kiểm role và dịch vụ kiểm file. Test bootstrap thu cảnh báo và thất bại nếu còn cảnh báo metadata của các controller trên. HTTP từ chối ID sai, trường dư, enum sai, pageSize 101 và outcome thiếu. Không sửa global ValidationPipe.
- GET admin/dashboard bổ sung openComplaintCount, reviewComplaintCount, waitingCarrierCount, mockQuoteShipmentCount. Liên kết vào đúng status, nhóm việc CSKH tách khỏi vận đơn. Thanh tỷ lệ dùng tổng vận đơn, không thêm chuỗi thời gian khi API chưa có.
- GET admin/shipments bổ sung bookingCounts cho 5 lựa chọn nhanh gồm tổng và 4 trạng thái. Đếm trước phân trang, giữ q, carrier và shipmentStatus, bỏ riêng bookingStatus để có thể so sánh giữa các tab. Lọc mới quay về trang 1. Giao diện tách rỗng do bộ lọc, DB trống, trang vượt phạm vi và lỗi. Chi tiết dùng timeline, monitoring trả thêm adminUserId để biết người xác minh.
- GET admin/integration-issues thêm q tìm mã phân loại, mã an toàn, thông báo và ID. Dùng bộ lọc hãng/loại để chia nhóm trên toàn tập. Gợi ý ưu tiên kiểm tra booking chưa rõ hoặc timeout là hướng dẫn thao tác, không phải mức SLA hay trạng thái đã khắc phục.
- Danh sách và chi tiết ticket hiển thị tên CSKH, mã VietGo và updatedAt. Cập nhật mốc thời gian trong cùng giao dịch khi thêm tệp, bổ sung và phản hồi. Giữ thời gian sự kiện riêng. Lịch sử mới nhất trước, tách kênh xác minh khỏi lần gửi. Bổ sung xác nhận trước khi kết luận hoặc đóng, kiểm tra căn cứ trước khi lưu chuyển tiếp.
- File dùng chung trong toàn bộ thay đổi hiện có gồm D08 openapi.yaml cho hợp đồng và frontend/src/routes/router.tsx cho route chi tiết đã có từ đợt trước. Đợt UI này không sửa thêm router, sidebar, header, theme, Auth hoặc nghiệp vụ thành viên khác.

### Ảnh nghiệm thu

Ảnh Edge dùng Nest và PostgreSQL 16 độc lập với fixture kiểm thử. Hai lần chạy tạo ID và thời gian khác nhau. PENDING là trạng thái rỗng. UNKNOWN là fixture có dữ liệu. Loading và error được tạo bằng tạm giữ fetch rồi trả 503 trong trình duyệt test, không phải sự cố backend thật. Đặt UC06_CAPTURE=after khi chạy runner bên dưới để chụp lại. Giữ bộ before làm mốc cũ.

| Màn hình | Trước | Sau |
|---|---|---|
| Dashboard | [Trước](acceptance/before/dashboard.png) | [Sau](acceptance/after/dashboard.png) |
| Danh sách vận đơn | [Trước](acceptance/before/shipments.png) | [Sau](acceptance/after/shipments.png) |
| PENDING rỗng | [Trước](acceptance/before/pending.png) | [Sau](acceptance/after/pending.png) |
| UNKNOWN | [Trước](acceptance/before/unknown.png) | [Sau](acceptance/after/unknown.png) |
| Chi tiết | [Trước](acceptance/before/detail.png) | [Sau](acceptance/after/detail.png) |
| Tích hợp | [Trước](acceptance/before/issues.png) | [Sau](acceptance/after/issues.png) |
| Khiếu nại Admin | [Trước](acceptance/before/admin.png) | [Sau](acceptance/after/admin.png) |
| Khiếu nại Shop | [Trước](acceptance/before/shop.png) | [Sau](acceptance/after/shop.png) |
| Đang tải | [Trước](acceptance/before/loading.png) | [Sau](acceptance/after/loading.png) |
| Lỗi tải | [Trước](acceptance/before/error.png) | [Sau](acceptance/after/error.png) |
| Điện thoại 390 px | [Trước](acceptance/before/mobile.png) | [Sau](acceptance/after/mobile.png) |

Ảnh bổ sung ở 390 px gồm [chi tiết vận đơn](acceptance/after/detail-mobile.png), [Admin](acceptance/after/admin-mobile.png) và [Shop](acceptance/after/shop-mobile.png).

E2E không có console.error hoặc exception. 403 trên GET admin/complaints và 404 tải tệp bằng Shop khác là ca từ chối có chủ đích. 404 tracking, tracking/events và ở một số lần chạy repeatbox/plans do test app chỉ đăng ký các module phục vụ UC-06. Đã kiểm tra danh sách lỗi theo đường dẫn bỏ chuỗi truy vấn. Không dùng suite này để nghiệm thu các API ngoài phạm vi. Chưa kiểm thử trình đọc màn hình hoặc toàn bộ luồng chỉ dùng bàn phím.

## Truy vết nghiệp vụ

| Yêu cầu | Căn cứ | Triển khai và kiểm tra |
|---|---|---|
| SI-14, FR-11, AC-17–19 | UC-06 bước 1–5, D04-DR-26–29, D08 tạo ticket | Kiểm tra chủ vận đơn, unique key, ticket và lịch sử `CREATED` cùng giao dịch. HTTP kiểm tra rollback và tranh chấp. E2E thử lại sau khi mất phản hồi `201`. |
| FR-12, AC-17/19/22 | UC-06 A1/A4/E10, D04-DR-37/38/42, D08 updates/evidence | Danh sách, chi tiết, bổ sung và chứng từ có quyền sở hữu. HTTP kiểm tra giới hạn đồng thời và rollback. E2E kiểm tra lịch sử và tải lại đúng byte. |
| FR-13, AC-22 | UC-06 bước 6/10/11, D04-DR-30/31/38/40, WF-03, SEQ-03 | ADMIN tiếp nhận, yêu cầu bổ sung, phân công theo ID, ghi căn cứ kết quả và đóng. Khóa ticket trước cập nhật. Dùng fixture đã xác nhận chuyển tiếp trong test. |
| FR-14, AC-20/21/23 | UC-06 A2/A3/E4–E8, D04-DR-32–36/39/41, D08 | Ghi phản hồi đã xác minh và chống trùng theo ticket. Chuyển tiếp thủ công có xác nhận. GHN API cần gateway được cấp quyền. |
| SI-10, FR-08 | D01 Scope, D08 `admin/shipments`, `integration-issues`, `dashboard` | Giám sát và đếm từ PostgreSQL. Booking `UNKNOWN` được tách riêng. HTTP và E2E kiểm tra dữ liệu thật và DTO đã lọc. |
| Xác minh booking `UNKNOWN` | UC-02/03, D08 `booking-verifications`, TEAM_HANDOVER | Frontend đã nối hai operation của Giang. E2E kiểm tra xác minh thủ công trên fixture UNKNOWN. Hai operation không thuộc Backend trong PR này. |

## Trạng thái 14 API

Các đường dẫn dùng prefix `/api/v1`. `HTTP` là Nest test app với guard thật và PostgreSQL 16 riêng. `E2E` là Edge chạy các page API mode qua Vite và cùng loại Nest test app trên database riêng. Hai tầng test độc lập.

| Operation | Backend | Frontend / phạm vi nghiệm thu |
|---|---|---|
| `POST /complaints` | PASS | UI tạo ticket và retry có cùng key. HTTP và E2E. |
| `GET /complaints` | PASS | Danh sách USER, q, status, phân trang, cách ly owner. HTTP và E2E. |
| `GET /complaints/{id}` | PASS | Chi tiết, lịch sử, metadata chứng từ. HTTP và E2E. |
| `POST /complaints/{id}/updates` | PASS | Bổ sung khi `WAITING_CUSTOMER`. HTTP và E2E. |
| `POST /complaints/{id}/evidence` | PASS | Multipart, giới hạn dung lượng/số lượng, storage riêng. HTTP và E2E. |
| `GET /complaints/{id}/evidence/{evidenceId}` | PASS | HTTP và E2E qua Blob client có xác thực, đối chiếu SHA-256. |
| `GET /admin/complaints` | PASS | Lọc q và status, phân trang, ADMIN. HTTP và E2E. |
| `POST /admin/complaints/{id}/actions` | PASS | HTTP kiểm tra phân công theo ID ADMIN và chuyển trạng thái. E2E kiểm tra tiếp nhận, yêu cầu bổ sung, giải quyết và đóng. UI nhập ID ADMIN, mặc định là người đăng nhập. |
| `POST /admin/complaints/{id}/forward` | BLOCKED hãng thật | PASS từ chối HTTP 422 do thiếu gateway. Fixture tầng service kiểm tra PENDING, tranh chấp 409, thất bại 502, UNKNOWN và tiếp nhận có ID. |
| `POST /admin/complaints/{id}/manual-forward` | PASS | HTTP kiểm tra GHN thủ công tranh chấp 200/409, GHTK FAILED → UNKNOWN → xác minh SENT, phân quyền và dữ liệu sai. E2E GHN thủ công trên fixture. |
| `POST /admin/complaints/{id}/carrier-updates` | PASS | HTTP kiểm tra chống trùng, E2E ghi nhận và dùng phản hồi hợp lệ làm căn cứ. |
| `GET /admin/shipments` | PASS | Lọc toàn tập, tìm mã VietGo/hãng và phân trang. HTTP và E2E. |
| `GET /admin/integration-issues` | PASS | Báo giá, booking, tracking và complaint có lỗi ghi nhận. HTTP và E2E. |
| `GET /admin/dashboard` | PASS | Bốn KPI toàn thời gian từ DB. HTTP và E2E. |

**13/14 API gốc đạt trong phạm vi ứng dụng.** API thứ 14 theo danh sách công việc là POST forward, đạt nhánh từ chối và mô phỏng, BLOCKED ở hãng thật. Thứ tự dòng trong bảng nhóm theo chức năng.

| API bổ sung hoặc dùng chung | Kết quả và phạm vi |
|---|---|
| GET /admin/shipments/{id}/monitoring | Bổ sung UC-06, PASS fixture H8, E6. Kiểm quyền, chi tiết và lịch sử xác minh. |
| GET /admin/shipments/{id} | Dùng chung, đọc chi tiết qua giao diện Admin trên fixture. |
| POST /admin/shipments/{id}/booking-verifications | Dùng chung, PASS fixture thủ công. Sandbox đã ghi UNRESOLVED. |
| GET /shipments/{id} | Dùng chung, PASS đọc chi tiết UNKNOWN qua HTTP. |
| POST /quotes và POST /shipments/bookings | Dùng chung, giá thật PASS, xác nhận đơn BLOCKED như bảng GHN. |

## Nghiệm thu từng màn hình

| Route | Export | Điểm tích hợp |
|---|---|---|
| `/app/khieu-nai` | ComplaintsPage | Danh sách, tìm kiếm, lọc và phân trang. Nhận liên kết cũ từ vận đơn. |
| `/app/khieu-nai/tao-moi` | CreateComplaintPage | Chọn vận đơn, hủy có cảnh báo, chống gửi lặp và chuyển đến chi tiết sau khi tạo. |
| `/app/khieu-nai/:complaintId` | ShopComplaintDetail | Lịch sử, phản hồi, chứng từ, bổ sung và quay lại đúng bộ lọc. |
| `/admin/khieu-nai` | `features/admin/AdminComplaintsPage.tsx` → `AdminComplaintsPage` | PASS tiếp nhận, bổ sung, chuyển thủ công, ghi phản hồi, giải quyết và đóng. REJECTED kiểm qua HTTP. |
| `/admin` | `features/admin/AdminDashboardPage.tsx` → `AdminDashboardPage` | PASS bốn liên kết KPI, điều hướng PENDING/UNKNOWN, phân biệt số 0, chờ tải và lỗi. |
| `/admin/van-don` | `features/admin/AdminShipmentsPage.tsx` → `AdminShipmentsPage` | PASS bộ lọc URL, rỗng, phân trang và mở chi tiết. Dùng `GET /admin/shipments/{id}` và `POST /admin/shipments/{id}/booking-verifications` của Giang. |
| `/admin/van-don/:shipmentId` (mới) | AdminShipmentsPage theo tham số route | PASS tải lại, xem chủ hàng, lịch sử, xác minh bằng chứng và quay lại đúng bộ lọc. |
| `/admin/tich-hop` | `features/admin/AdminIntegrationPage.tsx` → `AdminIntegrationPage` | PASS lọc, tổng hợp, mở drawer, tách tham chiếu báo giá. Tracking chỉ phản ánh lỗi còn trong bản ghi hiện tại. |

AppModule và router đã tích hợp. OperationsPage dùng phiên Auth và apiClient.download. E2E dùng đăng nhập thật với tài khoản kiểm thử, đi từ chi tiết vận đơn qua liên kết khiếu nại và xác minh booking qua API Shipment.

Đặt `COMPLAINT_EVIDENCE_DIR` thành đường dẫn tuyệt đối ngoài repository. Chỉ tài khoản backend được quyền đọc ghi và thư mục không được phục vụ công khai. File lưu theo UUID do server sinh. Giao dịch thất bại trước commit sẽ dọn file. Nếu mất kết nối quanh thời điểm commit, cần đối chiếu các file mồ côi với `complaint_evidence.storage_key` trước khi dọn.

Với API mode, cấu hình `VITE_API_BASE_URL` và cho phép origin thực của Frontend trong `CORS_ORIGINS` của Backend. Dùng dữ liệu phân quyền thật cho nghiệm thu sau khi tích hợp.

## Chạy kiểm thử

Dùng Node.js 24, dependency đã cài sẵn và một PostgreSQL 16 tạm liên kết loopback. Tạo các database thử nghiệm **trống và riêng** cho từng suite, tên `complaint_test_http` và `complaint_test_e2e`, vai trò test `complaint_test`. Mỗi lần chạy lại dùng database trống mới. Harness từ chối kết nối ngoài `127.0.0.1`, sai tên database hoặc database đã có người dùng. Dùng mật khẩu được tạo riêng cho container thử, không sử dụng `.env` dự án.

Trong `VIETGO/backend`, với PowerShell trên Windows:

```powershell
$env:DOTENV_CONFIG_PATH = 'NUL'
$env:COMPLAINT_TEST_DATABASE_URL = '<URL database thử nghiệm complaint_test_http>'
$env:DATABASE_URL = $env:COMPLAINT_TEST_DATABASE_URL
npm.cmd run db:deploy
node --import tsx --test src/modules/complaints/tests/*.test.ts src/modules/admin/tests/*.test.ts
npm.cmd run typecheck
npm.cmd run build
```

Đổi sang URL database thử nghiệm `complaint_test_e2e`, cập nhật lại `DATABASE_URL`, rồi chạy `npm.cmd run db:deploy` và:

```powershell
node --import tsx src/modules/complaints/tests/complaint.browser.mjs
```

Để chạy riêng F1–F3 trên DB E2E trống khác, đặt `$env:UC06_CAPTURE = 'final'` trong PowerShell trước lệnh node bên trên. Lượt này ghi ảnh vào acceptance/final. Bỏ biến sau khi chạy bằng `Remove-Item Env:UC06_CAPTURE`.

Runner khởi tạo Nest trên cổng động và Vite tại `127.0.0.1:5187`. Mặc định sử dụng Microsoft Edge cài sẵn trên Windows. Có thể đặt `COMPLAINT_TEST_BROWSER` trỏ tới Chromium tương thích. E2E dùng dữ liệu tổng hợp, mô phỏng mất phản hồi 201 và xác nhận retry trả 200 với đúng một ticket. Không kết nối hãng thật.

Trong frontend chạy `npm.cmd test -- --maxWorkers=3`, `npm.cmd run lint` và `npm.cmd run build` (bao gồm typecheck).

## Quyết định và thay đổi D08 ngày 20/12/2026

**13/14 operation gốc PASS trên hệ thống thử nghiệm.** API còn thiếu nghiệm thu thật là POST /admin/complaints/{id}/forward (dòng thứ 9 trong bảng, không phải dashboard). Thêm một API Admin chỉ đọc ngoài 14 operation gốc. Giữ nguyên phiên bản OpenAPI chung để nhóm trưởng quyết định khi phát hành.

### Chuyển tiếp và khiếu nại

- POST manual-forward bắt buộc outcome thuộc SENT, FAILED, UNKNOWN. Thiếu hoặc sai trả 400 để tránh tự suy diễn hãng tiếp nhận. Triển khai client và server cùng đợt. Không đổi schema DB hoặc ghi bù lịch sử cũ. Client cũ cần cập nhật.
- ADMIN nhập channel, contactedAt có múi giờ, message làm căn cứ và reference nếu có. Chỉ IN_REVIEW với NOT_SENT hoặc FAILED được ghi lần mới. SENT đặt last_forwarded_at, chuyển WAITING_CARRIER và ghi FORWARDED_MANUAL. FAILED và UNKNOWN giữ IN_REVIEW, ghi FORWARD_FAILED hoặc FORWARD_UNKNOWN. Nếu thử lại vẫn thất bại, giữ FAILED và ghi sự kiện mới.
- UNKNOWN chỉ nhận verification=true khi đối chiếu lần trước, kết quả phải là SENT hoặc FAILED. Mặc định verification=false, kể cả khi đọc dữ liệu cũ. Thời điểm liên hệ lại hoặc xác minh phải sau lần thất bại/chưa rõ gần nhất. Khóa hàng, cập nhật ticket và lịch sử cùng giao dịch. Chặn ghi trùng cùng thời điểm, gửi lại khi PENDING/SENT, xác minh sai trạng thái và sửa CLOSED. Hệ thống không thể ngăn hai người tự liên hệ ngoài VietGo.
- GHN giữ forwardingMethod=GHN_API. Khi chưa xác nhận quyền, CSKH liên hệ thủ công. GHTK_MANUAL chỉ dùng kênh chính thức, không tạo ID hãng giả. Lưu kênh thực, thời gian, tham chiếu, outcome và cờ xác minh trong metadata. Khi được xác nhận quyền và payload, nhóm trưởng có thể gắn provider complaintGateway với submitGHNTicket và nghiệm thu trước khi bật gửi tự động. PENDING được lưu trước lời gọi. Nếu tiến trình dừng giữa chừng cần đối soát, không tự gửi lại.
- Sau bổ sung trên ticket SENT, tiếp tục qua IN_REVIEW rồi WAITING_CARRIER cùng giao dịch, cần phản hồi mới trước RESOLVED/REJECTED. Sửa ví dụ /forward 202 giữ IN_REVIEW và /updates giữ fromStatus, toStatus null theo D03, WF-03 và SEQ-03.
- GET complaints và admin/complaints nhận q (mã ticket, mã VietGo, tiêu đề) và status. Chi tiết có vietgoTrackingCode, assignedToName để liên kết theo vai trò và hiển thị CSKH. Tệp PDF/JPG/JPEG/PNG tối đa 5.000.000 byte/tệp, 5 tệp/ticket, kiểm tra quyền cả khi tải xuống.

### Giám sát

- GET admin/shipments nhận q, carrier, bookingStatus, shipmentStatus. Lọc toàn tập trước phân trang, giữ URL danh sách khi mở chi tiết, tải lại và quay lại. GET /admin/shipments/{shipmentId}/monitoring mới, chỉ ADMIN, PASS HTTP và E2E. Đọc tên chủ hàng và lịch sử bằng bộ đọc booking-audit hiện có. Hiển thị kết quả, thời gian, phương thức, tham chiếu và ghi chú thủ công. Không xuất payload tra cứu hãng. Giữ nguyên hai API của Giang. Form cần cả booking và lần xử lý tương ứng UNKNOWN.
- GET admin/integration-issues nhận q, carrier, operation, type, from, to, sort và phân trang. Hai ngày tính trọn theo UTC+7, mặc định mới trước. total, errorCount, timeoutCount theo cùng bộ lọc, không cộng ba số. type=ERROR khớp is_error của Dashboard, gồm timeout và loại trừ booking UNKNOWN thiếu mã lỗi. type=UNKNOWN lọc mã BOOKING_UNKNOWN. Không coi liên hệ thủ công thất bại là lỗi API.
- originalCode chỉ trả mã đã biết, null nếu thiếu hoặc ngoài danh sách an toàn. code là mã phân loại. Không xuất lỗi thô. Giữ phạm vi cũ loại báo giá is_mock khỏi thống kê. mockQuote ghi nhãn booking gắn với báo giá mô phỏng. Không suy ra nguồn từ ID âm. Chỉ BOOKING/TRACKING có tham chiếu hợp lệ mới dẫn tới vận đơn. Không suy diễn kết nối realtime hoặc retry booking.

## Kết quả kiểm thử và giới hạn

| Hạng mục | Kết quả |
|---|---|
| Backend UC-06 và Admin | PASS 45/45, 0 skip. Unit, regression và HTTP PostgreSQL 16 tạm. Kiểm tra giới hạn byte, số tệp đồng thời, quyền, rollback, lịch sử, chống trùng và hai hãng trên fixture. |
| Frontend | PASS 119/119 trong 15 file Vitest. Lint, typecheck, build PASS. Vite cảnh báo bundle JS chính trên 500 kB. |
| Backend typecheck và build | PASS. Backend không có script lint. Chưa chạy các suite backend riêng của nghiệp vụ khác. |
| E2E Edge | PASS 6/6 trên DB tạm riêng. Mất phản hồi tạo ticket, tải đúng byte, cách ly USER, bổ sung, đóng, Dashboard, reload, lọc sự cố và ghi bằng chứng. Số booking và vận đơn không tăng. |
| OpenAPI | PASS Swagger CLI 4.0.4 validate, parse YAML và 0 tham chiếu nội bộ bị thiếu. Công cụ báo deprecated, không thêm dependency dự án. Git diff --check PASS. |
| FAIL còn lại | Không có trong các suite nội bộ đã chạy. Đã sửa truy vấn biên ngày cuối và đồng bộ E2E khi reload. |
| Chưa kiểm thử trực tiếp | GHTK trên tài khoản thật, HTTP 202 từ gateway Ticket thật, luồng trình duyệt REJECTED. REJECTED có kiểm thử HTTP. |
| BLOCKED | Nghiệm thu với vận đơn GHN Sandbox thật còn phụ thuộc đối soát Booking và quyền GHN Ticket. DEMO không thay thế kết quả hãng. |

Đối chiếu DB local chỉ đọc ngày 20/12/2026. VG-DEMO-UC06-001 vẫn SUCCESS với 1 ticket CLOSED/SENT, 12 sự kiện và 2 bản ghi chứng từ. VG-DEMO-UC06-UNKNOWN hiện FAILED sau xác minh, giữ nguyên. Chưa tải lại nội dung tệp DEMO trong đợt này.

Theo [GHN Get Ticket](https://developer.ghn.vn/en/docs/ticket/detail), cần ticket_id thuộc tài khoản và quyền ticket. Không có carrier_ticket_id dạng số của GHN trong dữ liệu local. GET staging /shiip/public-api/ticket/detail với cấu hình Sandbox thiếu ticket_id trả HTTP 400. Chưa kết luận được quyền đọc hoặc tạo. Không dò ID, không tạo ticket hãng hoặc gọi API GHTK chưa xác minh.

## Chạy và nghiệm thu lại

1. Với DB local hiện có và .env.local của nhóm, mở hai PowerShell tại VIETGO, chạy riêng `./scripts/local.ps1 backend` và `./scripts/local.ps1 frontend`. Dùng URL Vite in ra. Không seed, reset hoặc chạy migration trên DEMO.
2. Shop mở ticket đã nghiệm thu và liên kết vận đơn. ADMIN đối chiếu bốn thẻ với tổng kết quả, thử thẻ số 0, đổi trang, tìm mã hãng, mở chi tiết, F5 và quay lại. Kiểm tra drawer QUOTE không dẫn sang vận đơn.
3. Chỉ dùng DB test riêng cho thay đổi dữ liệu. Tạo ticket, thêm chứng từ, yêu cầu bổ sung và tiếp tục xử lý. Ghi FAILED rồi UNKNOWN với thời gian tăng dần. Xác minh SENT, nhập phản hồi, kết luận rồi đóng. Kiểm tra lịch sử và nút bị khóa. Dùng runner bên trên để tái lập gồm xác minh booking UNKNOWN.

## File trong bản bàn giao trước refactor Shop (6034da1)

Hai file dùng chung thuộc phạm vi bàn giao gồm D08 OpenAPI cho các hợp đồng Complaint và Admin, cùng router để mở chi tiết /admin/van-don/:shipmentId và quay lại danh sách theo bộ lọc. Không thay đổi cấu hình runtime trong Git.

Đã đối chiếu danh sách 82 file và liên kết cục bộ, kiểm tra cú pháp hai runner và git diff --check. Quét theo giá trị cấu hình nhạy cảm và mẫu thông tin xác thực không phát hiện trùng khớp. Không kèm file môi trường, payload gốc hoặc header xác thực. Đã kiểm tra OCR và cấu trúc PNG của 41 ảnh, cùng các trường của 8 JSON. Các số điện thoại trong ảnh fixture khớp dữ liệu tổng hợp của complaint-test-app.ts. Email fixture dùng miền example.invalid. Ảnh fixture và ảnh từ giao diện DEMO được tách riêng. Lượt DEMO thêm 11 ảnh và 8 JSON trong acceptance/ghn-demo, đã liên kết theo từng bước.

Đường dẫn tính từ VIETGO. Danh sách gồm 33 file mã nguồn, test và tài liệu trong working tree, kể cả thay đổi chưa commit từ trước. 41 ảnh PNG và 8 JSON liệt kê riêng ở bảng minh chứng. Không commit, push, merge, chuyển nhánh hoặc reset DB.

- `backend/src/modules/admin/admin-monitoring.controller.ts`
- `backend/src/modules/admin/infrastructure/admin-monitoring.repository.ts`
- `backend/src/modules/admin/tests/admin-monitoring.test.ts`
- `backend/src/modules/complaints/HANDOVER.md`
- `backend/src/modules/complaints/application/complaint.service.ts`
- `backend/src/modules/complaints/application/evidence.service.ts`
- `backend/src/modules/complaints/infrastructure/complaint.repository.ts`
- `backend/src/modules/complaints/presentation/admin-complaint.controller.ts`
- `backend/src/modules/complaints/presentation/complaint.controller.ts`
- `backend/src/modules/complaints/presentation/complaint.dto.ts`
- `backend/src/modules/complaints/presentation/complaint.mapper.ts`
- `backend/src/modules/complaints/tests/complaint-test-app.ts`
- `backend/src/modules/complaints/tests/complaint.application.test.ts`
- `backend/src/modules/complaints/tests/complaint.browser.mjs`
- `backend/src/modules/complaints/tests/complaint.integration.test.ts`
- `backend/src/modules/complaints/tests/final-acceptance.mjs`
- `docs/D08-architecture-api/openapi.yaml`
- `frontend/src/features/admin/AdminComplaintsPage.tsx`
- `frontend/src/features/admin/AdminDashboardPage.tsx`
- `frontend/src/features/admin/AdminIntegrationPage.tsx`
- `frontend/src/features/admin/AdminShipmentsPage.tsx`
- `frontend/src/features/admin/admin.test.tsx`
- `frontend/src/features/admin/complaint-actions.ts`
- `frontend/src/features/admin/service.ts`
- `frontend/src/features/admin/types.ts`
- `frontend/src/features/complaints/ComplaintsPage.tsx`
- `frontend/src/features/complaints/complaint-view.tsx`
- `frontend/src/features/complaints/queries.ts`
- `frontend/src/features/complaints/service.ts`
- `frontend/src/features/complaints/types.ts`
- `frontend/src/routes/router.tsx`
- `backend/src/modules/admin/monitoring.dto.ts`
- `frontend/src/features/admin/useMonitoring.ts`
