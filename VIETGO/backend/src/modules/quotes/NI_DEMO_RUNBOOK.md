# Windows — chạy NI và demo an toàn

## Phạm vi mới — ưu tiên phần này

GHTK Sandbox ngoài nghiệm thu. Hai hãng Production chỉ báo giá; mọi thao tác vận đơn chỉ GHN Sandbox sau khi Trâm duyệt [binding/requote/guard](./ACCEPTANCE_INTEGRATION_PROPOSAL.md), Giang hoàn thiện Booking/hủy và Nghi tracking/COD. Hiện chưa mở khóa GHN do thiếu metadata môi trường/crosswalk/kho và adapter. Không thực hiện Booking Sandbox bằng rate Production; lấy quote Sandbox riêng và xác nhận phí riêng, không ghi đè giá Production. Không tự đổi adapter/config/schema/OpenAPI để vượt dependency.

Trong terminal frontend nghiệm thu thêm `$env:VITE_QUOTES_ACCEPTANCE_MODE='1'` trước lệnh Vite5185. Backend dùng production-server.mts --quote-only hiện allowlist Auth/Quotes, từ chối cả Booking và tracking/COD/cancel Production. Đây là local harness, không thay guard shared Booking. UI hiển thị GHTK “Hiện chỉ hỗ trợ báo giá và so sánh cước”, GHN “Chờ xác minh Sandbox”; **không còn bước chọn Production rate sang xác nhận Booking** trong acceptance. Các hướng dẫn chọn rate cũ bên dưới thuộc demo trước khi đổi phạm vi.

Demo độc lập: `$env:VITE_QUOTES_ACCEPTANCE_MODE=''`, `$env:VITE_CARRIER_DEMO='1'`, API3024/FE5184; vẫn giữ đầy đủ test/mã DEMO. Không dùng Demo để báo PASS GHN Sandbox. GHN Sandbox token từng lộ cần rotate; chưa gọi lại API Sandbox trong lượt cập nhật này. GHTK staging401 chỉ là lịch sử ngoài phạm vi, không cần retry signup hoặc chờ giải quyết để nghiệm thu GHN.

Từ repository root, app nằm trong `VIETGO`. Cài Git, Docker Desktop và Node>=24.14.1<25 (lượt này dùng portable24.24.0; Node hệ thống24.13.0 không đạt README). Chạy `npm ci` riêng backend/frontend theo lockfile hiện có. Không sửa engines để né yêu cầu runtime.

## Database và cấu hình

Trong backend: sao chép `.env.example` thành `.env` nếu máy mới chưa có; không ghi đè file đang có credential. Điền DATABASE_URL/JWT_SECRET cục bộ theo README/compose, bật Docker Desktop rồi `docker compose up -d --wait postgres`. Chạy migration hiện có `npx prisma migrate deploy`, `npx prisma db seed` nếu database phát triển chưa có dữ liệu nền. Không reset volume hoặc sửa migration/schema. Không gửi file env lên Git.

Production: `.env`, `CARRIER_MODE=live`, GHN host `https://online-gateway.ghn.vn`, Shop6834640; GHTK `https://services.giaohangtietkiem.vn`, ShopCodeS23183565. Giữ catalog ngoài repo đã xác minh qua CARRIER_QUOTE_CATALOG_PATH. Chỉ cấp token cần quyền đọc kho/danh mục/tính phí cho demo; không cần quyền tạo đơn Production.

Sandbox: copy `next/sandbox.env.example` thành backend/.env.sandbox.local nếu chưa có; GHN host `https://dev-online-gateway.ghn.vn`, Shop246323, token lấy từ portal staging theo LIVE_SETUP; GHTK host `https://services-staging.ghtklab.com`, token riêng khi được cấp. Không copy token Production. Cấu hình DB riêng/JWT riêng/catalog riêng trước chạy hệ thống Sandbox đầy đủ. Kiểm tra GHN độc lập không yêu cầu GHTK/DB: `node --import tsx src/modules/quotes/next/ghn-sandbox-account.mts --fee`. Lệnh chỉ account/master-data/service/fee, không Booking. Bộ launcher hai hãng `next/sandbox.mts` vẫn cố ý yêu cầu cấu hình cả hai để chạy compare chung; thiếu GHTK không cản lệnh GHN độc lập.

## Production Quotes — kịch bản chính, không tạo vận đơn

Backend terminal, từ backend:

```powershell
node --import tsx src/modules/quotes/next/production-server.mts --quote-only
```

Frontend terminal, từ frontend:

```powershell
$env:VITE_API_MODE='api'
$env:VITE_QUOTES_ACCEPTANCE_MODE='1'
$env:VITE_API_BASE_URL='http://127.0.0.1:3025/api/v1'
$env:VITE_CARRIER_DEMO=''
$env:VITE_QUOTES_LOCAL_SESSION_URL=''
$env:VITE_QUOTE_ADDRESS_CATALOG_URL=''
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5185 --strictPort --bypass-lock
```

Mở http://127.0.0.1:5185/dang-ky, tự tạo tài khoản phát triển, đăng nhập Auth thật. Vào `/app/tao-van-don`. Hai đầu dùng province `ghn-v3:1000001`, ward `ghn-v3:1003580`; đường công khai Võ Văn Ngân → Đặng Văn Bi. Quần áo500g20×15×10cm, giá trị200000, COD0, người gửi trả. Nhập tên/điện thoại thử nghiệm được phép; không dùng PII người khác. Bấm lấy báo giá, so sánh và kiểm tra giới hạn: GHTK chỉ báo giá, GHN chờ dữ liệu Sandbox hợp lệ, không chuyển rate Production sang Booking. Harness chỉ cho Auth/Quotes, chặn cả tracking/COD/cancel Production. TTL60phút, hết hạn chạy lại backend; Auth JWT theo module chính thức. Không phải broker hoặc đường tắt đăng nhập.

Người dùng có thể đổi input/tuyến; chỉ3 phường đã có catalog, không hỗ trợ quốc gia mặc định. Trấn Biên Đồng Nai province`ghn-v3:1000006`, ward`ghn-v3:1006140`, đường Đồng Khởi: lượt này GHN31501/GHTKNO_SERVICE. Không hứa hai hãng đều có dịch vụ. Phí có thể đổi ở lần gọi sau.

## Demo dự phòng — kiểm tra Booking nội bộ

Backend: `node --import tsx src/modules/quotes/next/handoff.mts --serve`. Dùng DB cô lập `quotes_ni_*`, tự migrate/seed, Auth thật, carrier Demo, chặn toàn bộ HTTP hãng. TTL30phút, tự dọn đúng DB test khi shutdown; nếu bị kill cưỡng bức, xác minh tên DB và process trước khi dọn thủ công, không xóa DB phát triển.

Frontend chạy các lệnh trên nhưng API3024, port5184, `$env:VITE_CARRIER_DEMO='1'`. Mở http://127.0.0.1:5184/dang-ky. Tạo tài khoản mới trong DB test, đăng nhập, lấy báo giá mô phỏng, chọn, reload, xác nhận; kết quả mã DEMO. Không gọi đây là GHN/GHTK Sandbox E2E. Khi hết TTL, chạy lại backend và đăng ký lại do DB mới.

## Bàn giao Giang/Trâm

Trâm xác nhận catalog chung, quyền staging và base PR. Giang xác nhận kho/service và triển khai createBooking Sandbox trong phần việc của mình trước demo Booking hãng. RateId là string, Booking backend lấy snapshot từ rate; không truyền lại input sửa tay để tạo đơn từ quote cũ. Kiểm tra owner/expiry/bookingKey và double-click theo NI_HANDOVER. GHTK onboarding401 cần hỗ trợ hãng; không tự retry/bypass. Token Sandbox từng gửi chat cần rotate. Khi được cấp GHTK, chạy policy/readiness/account, xác minh kho/catalog/service, quote trước; chỉ Booking khi tất cả host/token/quyền chắc chắn Sandbox.
