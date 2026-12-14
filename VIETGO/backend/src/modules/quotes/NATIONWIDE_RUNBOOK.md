# Windows — demo Quotes độc lập, catalog toàn quốc

Thực hiện trên branch feature/quotes-nationwide-goship. Không dùng script này để đổi profile main hybrid hoặc tạo vận đơn. Cần Node>=24.14.1<25 (đã dùng24.24.0 portable), npm theo lockfile và Docker Desktop/PostgreSQL16. Backend/frontend đã có node_modules trên máy kiểm thử; máy mới chạy npm ci riêng từng thư mục.

## Chuẩn bị an toàn

Backend/.env là **profile quote-only Production riêng**, không ghi đè root .env.local của Trâm. Nếu chưa có file, copy `catalog/production.env.example` rồi chủ tài khoản tự nhập token GHN Production/Shop6834640 và GHTK Production. Không gửi token trong chat, không copy token Sandbox thay Production. Điền DATABASE_URL localhost/JWT_SECRET riêng>=32bytes. Giữ carrier service GHN-TYPE-2 và GHTK-ROAD active theo danh mục của nhóm; script chỉ kiểm tra, không tự tạo/sửa shared service rows. Database mới cần Trâm cấp/seed service catalogue phù hợp; không coi seed demo là cấu hình carrier thật đã sẵn sàng.

Trong backend, khi Docker Desktop đang chạy:

```powershell
docker compose up -d --wait postgres
```

Giữ volume hiện có. Không reset database. Nếu là DB mới được nhóm cấp thì dùng migration/seed hiện hành theo README; không sửa schema/migration. Máy kiểm thử dùng DB phát triển5433 cho demo này; cấu hình5434 của main không bị thay đổi.

## Khởi động / dừng / cập nhật

Trong backend:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action start
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action status
```

- Frontend: http://127.0.0.1:5187/dang-ky hoặc `/dang-nhap`.
- Trang: http://127.0.0.1:5187/app/tao-van-don.
- Backend: http://127.0.0.1:3036/api/v1; GET/users/me chưa đăng nhập trả401 là bình thường.
- Backend tự đóng sau120phút. Auth theo JWT1h của module chính thức; hết phiên đăng nhập lại, không broker.
- Process/log chỉ ở `%TEMP%/vietgo-quotes-nationwide`. Không đưa log raw/credential vào Git. Script bind127.0.0.1, start hidden, lưu PID, stop chỉ process có command line đúng. Port đã có người dùng sẽ báo lỗi, không tự kill process lạ.

Khi cần restart/sync, dừng demo trước để không có reader giữa hai view catalog:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action stop
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action sync
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action start
```

Sync đầu có thể cần821 endpoint/page master-data, rate-limited/cache/retry; các lần sau dùng cache24h, null district30phút. Không gọi master-data mỗi lần mở form. Công cụ từ chối profile không phải GHN Production/Shop6834640, không sử dụng giá giả. Snapshot backend ởTEMP, snapshot public trong Quotes frontend. Nếu TEMP bị dọn, chạy sync để tái tạo. Public overlay đã ở repo, không cần file kho riêng cũ. Tải lỗi không ghi đè bằng catalog rỗng; cặp view được stage/rollback và startup kiểm tra version.

Chạy thủ công nếu cần chẩn đoán, vẫn dùng Node đúng phiên bản:

```powershell
# Backend
node --import tsx src/modules/quotes/catalog/sync.mts .env
node --import tsx src/modules/quotes/catalog/demo.mts --quote-only
# Frontend, terminal khác
$env:VITE_API_BASE_URL='http://127.0.0.1:3036/api/v1'
$env:VITE_QUOTE_ADDRESS_CATALOG_URL=''
node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5187 --strictPort --bypass-lock
```

Không sửa `scripts/local.ps1`, EnvService, AppModule, Router hoặc token root để chạy demo này. Muốn tích hợp catalog/profile vào luồng main, Trâm chốt cấu hình v2 đúng môi trường trước; không dùng snapshot Production cho GHN Sandbox.

## Demo cho nhóm/giảng viên

1. Tự đăng ký tài khoản phát triển trên UI, đăng nhập Auth thật. Không cần token thử nghiệm từ chat.
2. Địa giới mới, hai đầu Hồ Chí Minh → Phường Thủ Đức; đường Võ Văn Ngân và Đặng Văn Bi. Nhập tên/điện thoại thử nghiệm được phép (mobile VN), không dùng PII người khác. Hàng Quần áo500g20×15×10cm, khai giá200000, COD0, Shop trả.
3. Lấy báo giá, đối chiếu hai hãng. Kết quả từng ghi21001/23210 nhưng **không phải giá cố định**; luôn lấy lại API. GHTK chỉ báo giá, GHN Booking đang khóa, không click/đổi code để mở khóa.
4. Đổi tỉnh gửi sang Hà Nội: phường phải reset, kết quả cũ hiện cảnh báo. Chọn Ba Đình/Phan Đình Phùng rồi báo giá mới; hoặc thử liên tỉnh.
5. Chọn Đà Nẵng/Hải Châu/Trần Phú để thấy GHN còn giá khi GHTK thiếu mapping. Không kết luận GHTK không hỗ trợ toàn miền Trung.
6. Thử địa giới cũ để thấy thêm quận/huyện và reset con. Huyện không có dữ liệu/phường bị khóa được đánh dấu; không nhập mã thô để bypass.
7. Không tạo vận đơn. Demo vẫn độc lập khi Booking Sandbox chưa hoàn thiện. Tracking/COD/hủy không thuộc endpoint được harness cho phép.

## Kiểm thử lại

Backend: Node --import tsx --test các file quotes.test.ts, quotes-http.test.ts, quotes-postgres.test.ts, integrations/carriers/quotes-live.test.ts, live/readiness.test.mjs, live/local-session-policy.test.mjs, next/sandbox-profile.test.mjs, next/acceptance-http-policy.test.mjs, catalog/catalog.test.ts, repeatbox-calendar.test.ts; đặt QUOTES_INTEGRATION=1 để không skip PostgreSQL. Typecheck/build theo package; CLI riêng `tsc -p src/modules/quotes/catalog/tsconfig.tools.json`.

Frontend: vitest run src/features/quotes src/features/shipments src/features/repeatbox src/services/api-client.test.ts --maxWorkers=1; tsc -b; vite build; eslint src/features/quotes --max-warnings 0. Browser thật dùng `browser.nationwide.mjs` với Playwright ngoài repo qua QUOTES_PLAYWRIGHT_PATH; `--ui-only` lấy giá live rồi kiểm tra API double expiry/stale/503 riêng. Không gọi screenshot/mock là kết quả carrier live. Script live-proof.mts đọc DB và trace đã lọc, không SELECT PII.

Booking regression dùng `next/booking-regression.mts --nationwide` trên container mới tự dọn. Hiện bộ này không đạt do thay đổi guard của main; xem NATIONWIDE_HANDOVER, không tự nới timeout/đổi test của Giang. Không chạy công cụ Demo/JWT broker lịch sử như một runtime mới của main.
