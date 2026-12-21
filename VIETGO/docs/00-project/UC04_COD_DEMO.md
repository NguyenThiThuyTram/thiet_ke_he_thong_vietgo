# Nghi — bàn giao UC-04 Xem thông tin COD (P0) và D03

## Phạm vi
- Căn cứ phân công ngày 17/12: Nghi phụ trách UC-04, D03 tổng thể; Khải phụ trách UC-03. Không sửa luồng tracking/booking, menu, báo giá.
- D01: SI-08 / BR-05 / UR-08 / FR-07 / NFR-02 / NFR-04 / AC-07 / AC-09.
- D02 UC-04: USER đăng nhập có vận đơn thuộc sở hữu, xem số tiền yêu cầu thu hộ khác cước, trạng thái dữ liệu, nguồn và thời điểm. Không trực tiếp thu hộ hoặc chuyển tiền; không suy diễn từ DELIVERED.
- D03: DBML, ERD, Data Dictionary, mapping và chuẩn hóa tại docs/D03-data. 18 bảng, 215 cột, 27 FK, 11 CHECK sau các migration mới. D04-DR-17..19: 6 thuộc tính COD trong Shipment, 5 dataStatus.
- D08: GET /api/v1/shipments/{shipmentId}/cod (USER); response CodInfo không đổi cấu trúc. 401 chưa đăng nhập, 403 không sở hữu, 404 không tồn tại.

## Cơ chế thực hiện
`ShipmentDetailPage` → /app/cod?shipmentId=... → `TrackingController.getCod` → `CodService.get` → PostgreSQL và (khi đủ điều kiện) GHN Sandbox.
1. Tìm shipment và kiểm tra ownership trước mọi gọi hãng.
2. Số tiền 0: NOT_APPLICABLE. Booking chưa thành công: PENDING. Dữ liệu mô phỏng: trả hồ sơ seed, không gọi carrier. GHTK không tích hợp COD trong demo.
3. Đơn GHN Sandbox thật có COD: GET chi tiết order bằng order_code theo https://developer.ghn.vn/en/docs/order/info. Kiểm tra success, mã đơn, shop_id, cod_amount trùng số đã lưu.
4. Chỉ đọc bool is_cod_collected. true → COLLECTED, false → NOT_COLLECTED. Thiếu → PENDING; sai định dạng/chênh lệch số tiền/lỗi hãng → ERROR, giữ giá trị và mốc xác minh cũ. Không dùng status giao hàng, không suy ra chuyển tiền. Mốc cod_updated_at là thời điểm bắt đầu lần tra cứu thành công có bằng chứng, không phải ngày tiền được thu.
5. Màn hình riêng hiển thị số tiền, trạng thái, nguồn, thời gian, mã dữ liệu, cảnh báo dữ liệu giả/lỗi, nút làm mới; có link quay về chi tiết phí. Dữ liệu status cũ được đánh dấu khi chưa xác minh mới.
6. Lỗi truy xuất trả ERROR trên response, không ghi đè cache đáng tin cậy. Khi xác minh mới thành công, lưu cod_data_status/status/carrier_status/source/updated_at. Tracking status và số COD booking không đổi.

## Mở trên máy Windows (PowerShell)
Từ repo mới nhất trên nhánh tính năng (không merge main).
1. Tại VIETGO, sao chép .env.local riêng được nhóm trưởng cung cấp vào gốc, .env.hybrid-catalog.json vào backend. Nếu đường dẫn CARRIER_QUOTE_CATALOG_PATH đang chỉ máy khác, đặt thành đường dẫn tuyệt đối trên máy bạn tới backend/.env.hybrid-catalog.json. Không commit .env.
2. Node 24.x, Docker Desktop / PostgreSQL 16. Cài dependencies backend và frontend bằng npm ci.
3. Bật Docker Desktop: `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database`.
4. Tại VIETGO/backend, thiết lập biến môi trường cho Prisma (giữ nguyên cửa sổ):
   ```powershell
   $env:DOTENV_CONFIG_PATH = (Resolve-Path ..\.env.local).Path
   npm run db:generate
   npm run db:status
   npm run db:deploy
   npm run db:seed
   npm run db:smoke
   ```
   Nếu DB có dữ liệu cũ vi phạm CHECK mới, migration dừng; kiểm tra và thống nhất sửa dữ liệu với nhóm, không reset database tùy tiện.
5. Hai cửa sổ PowerShell tại VIETGO:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
   powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
   ```
   Mỗi lệnh chạy trong cửa sổ riêng. Trình duyệt http://127.0.0.1:5173, health http://127.0.0.1:3000/api/v1/health.
6. Đăng ký USER demo bằng giao diện. Seed cho đúng tài khoản đó (không cần token hãng), tại backend:
   ```powershell
   $env:DOTENV_CONFIG_PATH = (Resolve-Path ..\.env.local).Path
   $env:COD_DEMO_OWNER_EMAIL = "email-da-dang-ky"
   npm run db:seed:cod
   ```
   Seed chạy lặp không tạo trùng; chỉ tạo dữ liệu mô phỏng trong DB. Đăng nhập và vào Vận đơn của tôi hoặc COD.

## Kịch bản demo (3–5 phút)
| Ca | Từ mã demo (chứa hậu tố) | Dữ liệu | Kết quả mong đợi |
|---|---|---|---|
| UC04-01 | NO-COD | 0đ | Không thu hộ COD, không kết luận đã thu |
| UC04-02 | PENDING | 180.000đ, DELIVERED | Chưa có trạng thái COD; không đồng nhất đã giao với đã thu |
| UC04-03 | COLLECTED | 250.000đ | Đã thu hộ từ nguồn mô phỏng, không đồng nghĩa đã chuyển tiền |
| UC04-04 | NOT-COLLECTED | 320.000đ | Chưa thu hộ |
| UC04-05 | UNSUPPORTED | 90.000đ | Hãng chưa hỗ trợ trạng thái COD, tiền vẫn hiển thị |
| UC04-06 | ERROR | 120.000đ | Lỗi truy xuất và trạng thái cũ, mốc cũ, không tự ghi đè |
| UC04-07 | URL của user khác | Đã đăng nhập | 403, không lộ COD |
| UC04-08 | ID không tồn tại / chưa đăng nhập | — | 404 / 401 |

Demo thực: Khi môi trường có vận đơn GHN Sandbox thật và COD > 0, mở chi tiết → Xem thông tin COD mới nhất → Làm mới COD; đối chiếu response đã che thông tin nhạy cảm, cod_amount và cod_status/provenance trong DB. Các file cấu hình bàn giao chưa có cờ GHN_SANDBOX_BOOKING_ENABLED và VITE_GHN_SANDBOX_BOOKING_ENABLED. Chỉ khi Giang/nhóm trưởng đã xác minh cấu hình GHN Sandbox, có thể đặt cả hai cờ true tại .env.local và khởi động lại hai dịch vụ để tạo vận đơn sandbox. Không cần bật các cờ để demo bằng seed. Chỉ báo kết nối live đã đạt nếu nhận được phản hồi thật. Nếu token hoặc quyền sandbox không cho dữ liệu, demo nhãn mô phỏng, ghi rõ giới hạn; không tạo đơn production hay tác động tiền.

## Kiểm thử hiện tại
- PostgreSQL 16.16 riêng: 3 migrations, seed, Prisma schema validation và smoke tests PASS. 18 bảng, 27 FK, 11 CHECK, 11 shipment status.
- Backend: 3 test parser PASS (DELIVERED không suy luận COD; flag bool; từ chối sai shop/mã/tiền). Integration HTTP trên PostgreSQL riêng PASS: 6 fixtures, seed idempotent, 401/403/404, carrier double có/còn thiếu bằng chứng, fallback giữ trạng thái và thời gian cũ. Không có cuộc gọi hãng thực.
- Frontend: 24 regression tests shipment PASS và 3 test COD UI PASS; typecheck, lint và build frontend đã chạy cho code triển khai. Chưa quay video demo hay kiểm tra live bằng GHN Sandbox.
- npm run test:cod (không cần DB); npm run test:cod:integration (chỉ DB riêng tên vietgo_uc04 trên 127.0.0.1, khác cổng 5434; chạy migrate + seed trước; kiểm thử dùng carrier double).

## Trình bày giao diện

1. Mở /app/cod sau khi đăng nhập. Danh sách hiển thị mã VietGo, hãng, số tiền COD và nhãn mô phỏng cho dữ liệu mẫu. Chọn một vận đơn để mở trang chi tiết COD riêng.
2. Mở mẫu PENDING trước. Chỉ vào nhãn Đã giao và kiểm tra 180.000 ₫ COD, cước vận chuyển hiển thị riêng và chưa có trạng thái COD.
3. Mở COLLECTED và NOT-COLLECTED để so sánh hai kết quả AVAILABLE. Mở NO-COD, UNSUPPORTED và ERROR để hoàn thành đủ năm tình trạng dữ liệu. Với ERROR, chỉ ra nhãn Trạng thái đã lưu và mốc cập nhật cũ.
4. Chọn Làm mới COD rồi mở chi tiết vận đơn và quay lại bằng liên kết COD. Đối chiếu vận đơn được chọn theo shipmentId. Dùng phiên chưa đăng nhập để kiểm tra chuyển hướng đăng nhập và GET COD trả 401.
5. Kiểm tra 403 của tài khoản khác và 404 trên database kiểm thử riêng bằng bộ kiểm thử HTTP. Không cần thao tác booking để chạy demo.

Database local vietgo đã có sáu vận đơn DEMO-COD-6-* của tài khoản demo được chỉ định. Truy vấn sau seed xác nhận PENDING có trạng thái vận chuyển DELIVERED và cod_status là NULL.

## Kết quả chạy lại

- Database vietgo trên cổng 5433 phản hồi qua PostgreSQL 16.16. Kiểm kê migration và schema đạt; seed tạo sáu vận đơn cho tài khoản demo.
- Database kiểm thử vietgo_uc04 trên cùng máy chủ được khởi tạo riêng bằng ba file SQL do Prisma CLI trả lỗi schema engine khi chạy deploy. Foundation seed, smoke test và kiểm thử HTTP với carrier double đều đạt. Kiểm thử bao phủ sáu mẫu, chạy seed lặp, quyền sở hữu, 401/403/404 và giữ dữ liệu đã lưu khi hãng lỗi.
- Backend build và ba test parser đạt. Frontend build, lint và 27 test COD/vận đơn đạt. Build có cảnh báo kích thước bundle.
- Trình duyệt xác nhận /app/cod trên cổng 5173 chuyển sang đăng nhập khi chưa có phiên. Trên bản kiểm thử cổng 5174 kết nối database riêng, đã đăng nhập và kiểm tra cả sáu mẫu, số tiền COD và cước tách riêng, nút Làm mới COD và liên kết chi tiết vận đơn. Chưa kiểm tra bằng phiên tài khoản Nghi hoặc phản hồi GHN Sandbox thật.

## Lời thoại báo cáo trước thầy (7–8 phút)

### Chuẩn bị

- Mở http://127.0.0.1:5173/app/cod và đăng nhập bằng tài khoản Nghi. Kiểm tra có sáu mã DEMO-COD-6-*.
- Mở sẵn D03_IMPLEMENTATION.md và VietGo_ERD.drawio. Nếu trình bày API, mở Network và lọc /cod. Chỉ trình chiếu Preview của response, tránh hiển thị Authorization hoặc thông tin đăng nhập.
- Giữ kết quả kiểm thử HTTP để minh họa phân quyền. Dùng cửa sổ riêng tư để demo 401 nếu có thời gian.

### 0:00–0:45 · Giới thiệu phạm vi

> Em là Nghi, phụ trách UC-04 Xem thông tin COD, mức ưu tiên P0. Người gửi đã đăng nhập chọn một vận đơn thuộc tài khoản để xem số tiền yêu cầu thu hộ, tình trạng dữ liệu và nguồn cập nhật. Quản lý vận đơn thuộc UC-02 của nhóm. Em dùng vận đơn và dữ liệu danh sách đã có, đồng thời tích hợp khối Thông tin COD trên trang chi tiết để vào đúng vận đơn đang xem.

### 0:45–2:15 · Luồng chính và ca dễ nhầm

1. Mở Quản lý vận đơn, chọn DEMO-COD-6-PENDING rồi bấm **Xem thông tin COD mới nhất**. Nếu đang ở trang COD, có thể chọn trực tiếp mã PENDING.
2. Chỉ vào mã vận đơn, nhãn **Đã giao hàng**, **25.000 ₫ tổng cước**, **180.000 ₫ tiền thu hộ** và dòng **Chưa có dữ liệu trạng thái COD**.

> Hai số tiền phục vụ hai mục đích khác nhau. 25.000 đồng là cước vận chuyển, còn 180.000 đồng là số tiền shop yêu cầu hãng thu hộ. Vận đơn này đã giao, nhưng hồ sơ chưa có bằng chứng thu hộ nên trạng thái COD vẫn để trống.

### 2:15–4:15 · Sáu vận đơn, năm tình trạng dữ liệu

| Mở mã có hậu tố | Điều chỉ trên màn hình | Lời thoại ngắn |
|---|---|---|
| PENDING | 180.000 ₫, đã giao, chưa có trạng thái COD | VietGo vẫn hiển thị số tiền yêu cầu khi chưa có dữ liệu trạng thái. |
| COLLECTED | 250.000 ₫, có dữ liệu, đã thu hộ, nguồn mô phỏng | Mẫu này mô phỏng bằng chứng xác nhận đã thu hộ. UC-04 chỉ hiển thị trạng thái thu hộ. |
| NOT-COLLECTED | 320.000 ₫, có dữ liệu, chưa thu hộ | Hãng có dữ liệu và trả kết quả chưa thu. COLLECTED và NOT_COLLECTED đều thuộc AVAILABLE. |
| NO-COD | 0 ₫, không thu hộ COD | Đơn này được tạo với yêu cầu thu hộ bằng 0. |
| UNSUPPORTED | 90.000 ₫, hãng chưa hỗ trợ dữ liệu trạng thái | Hệ thống vẫn giữ số tiền yêu cầu thu hộ. |
| ERROR | 120.000 ₫, cảnh báo chưa xác minh được và trạng thái đã lưu | Khi lần tra cứu mới gặp lỗi, em hiển thị thông tin xác minh gần nhất kèm thời điểm và cảnh báo. |

Ở mẫu ERROR, bấm **Làm mới COD**. Vì đây là fixture mô phỏng lỗi, kết quả vẫn là ERROR. Bấm **Xem chi tiết vận đơn và cước phí** để quay về đúng vận đơn.

### 4:15–5:45 · API và phân quyền

> Giao diện gọi GET /api/v1/shipments/{shipmentId}/cod. Backend xác thực phiên, kiểm tra vai trò USER và chủ sở hữu rồi trả số tiền VND dưới dạng chuỗi, tình trạng dữ liệu, trạng thái COD, nguồn và thời điểm. Thiếu bằng chứng thì các trường chưa xác định trả null.

- Chỉ một response PENDING. Tìm amount = "180000", dataStatus = "PENDING" và status = null.
- Cửa sổ riêng tư mở trang COD sẽ chuyển sang đăng nhập. Gọi trực tiếp endpoint COD khi chưa có token trả 401.
- Trình bày kết quả kiểm thử HTTP cho 403 khi USER khác truy cập vận đơn, và 404 khi ID vận đơn không tồn tại. Không cần dùng tài khoản thật thứ hai để minh họa.

### 5:45–7:00 · D03 và đối chiếu thiết kế

> D01 xác định yêu cầu COD qua SI-08, UR-08, FR-07 và AC-07. D02 mô tả luồng UC-04. D04 phân biệt số tiền yêu cầu thu hộ và trạng thái thu hộ. D08 định nghĩa endpoint và DTO. D03 ánh xạ các trường đó vào bảng shipments.

- Trên ERD, chỉ shipments.shipment_id là PK và shipments.user_id là FK đến users. Một người dùng có thể sở hữu nhiều vận đơn, mỗi vận đơn có một chủ sở hữu.
- Chỉ cod_amount, cod_data_status, cod_status, cod_carrier_status, cod_source và cod_updated_at. cod_amount lưu BIGINT VND, có CHECK không âm. Trạng thái, nguồn và thời điểm có thể NULL khi chưa xác định.
- D03 bao phủ 18 bảng nghiệp vụ, 215 cột, 27 FK và 11 CHECK. Trình bày ERD Draw.io, DBML và Data Dictionary nếu thầy hỏi cardinality, chuẩn hóa hoặc ánh xạ quan hệ.

### 7:00–7:30 · Kết luận

> Em đã tạo sáu mẫu cho năm tình trạng dữ liệu. Kiểm thử HTTP trên database riêng đạt cho quyền truy cập và trường hợp lỗi hãng, cùng ba test parser và 27 test frontend liên quan. Phần trình diễn dùng dữ liệu mô phỏng. Phản hồi GHN Sandbox thật vẫn chưa được xác nhận. UC-04 kết thúc ở việc tra cứu thông tin COD trong phạm vi MVP.

### Hỏi đáp dự kiến

- **Vì sao không tạo bảng COD riêng?** UC-04 lưu số tiền yêu cầu và hồ sơ COD hiện hành theo vận đơn. Các thuộc tính này phụ thuộc shipment_id. MVP chưa có thực thể giao dịch chi trả hoặc kỳ đối soát.
- **Tại sao có năm tình trạng mà sáu mẫu?** AVAILABLE xuất hiện ở hai mẫu vì dữ liệu có thể xác nhận đã thu hoặc chưa thu.
- **Khi hãng lỗi, sao còn hiện đã thu hộ?** Giao diện gắn nhãn Trạng thái đã lưu và giữ thời điểm xác minh trước đó. ERROR mô tả lần tra cứu mới.
- **Có dùng lại phần của thành viên khác ở đâu?** Trang COD dùng API danh sách vận đơn và liên kết chi tiết hiện có. Phần tích hợp trong chi tiết vận đơn là khối COD và liên kết mở trang UC-04.

### Chọn vận đơn bằng mã

Trong khung **Vận đơn của tôi**, nhập toàn bộ hoặc một phần mã VietGo hay mã hãng. Danh sách tự lọc khi gõ. Có thể lọc thêm theo ngày tạo (giờ Việt Nam) và trạng thái COD đã lưu. Ví dụ, nhập PENDING rồi chọn mẫu DEMO-COD-6-PENDING. Xóa nội dung ô tìm để quay về danh sách phân trang.
