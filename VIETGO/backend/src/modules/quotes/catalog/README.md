# UC-01 — nhận bàn giao và chạy hybrid

Branch `feature/quotes-hybrid-sandbox`; nền source đã merge PR #11. Backend/frontend/API/resolver đã có trên Git, không cần nhận source hoặc catalog bí mật ngoài repository. Xem [bàn giao và bằng chứng](HYBRID_HANDOVER.md), [hai API Quotes](API_QUOTES.md), [credential](SECRETS_HANDOFF.md).

## Checkout và chạy

Yêu cầu Node **>=24.14.1 <25**, npm, Git, Docker Engine. Kết quả cũ dùng Node24.24.0. Clone vào thư mục riêng, không chép đè cấu hình nhóm:

```powershell
git clone --branch feature/quotes-hybrid-sandbox https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo.git vietgo-uc01
cd vietgo-uc01/VIETGO/backend
# Đặt .env và .env.sandbox.local nhận riêng tại đây, sau đó:
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Setup-QuotesHybrid.ps1 -Action setup -InstallDependencies -StartDatabase -Start
```

Script cài dependencies hai phía, generate Prisma client, khởi chạy PostgreSQL16 theo compose hiện có và chờ healthy, `prepare` rồi start quote-only. Không chạy test, không sync mạng khi dùng catalog đã commit, không reset volume/schema. Docker/npm cần mạng để tải dependencies nếu máy chưa có. Nếu Postgres đã có dữ liệu, mật khẩu trong .env phải khớp cluster; không xóa volume để né lỗi.

UI: http://127.0.0.1:5187/app/tao-van-don ; API: http://127.0.0.1:3036/api/v1. Đăng ký/đăng nhập qua Auth hiện có. Không dùng JWT cũ của máy Nhi. Runtime bind localhost, tự dừng sau120 phút; chặn thao tác vận đơn cả hai môi trường.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Setup-QuotesHybrid.ps1 -Action status
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Setup-QuotesHybrid.ps1 -Action stop
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Setup-QuotesHybrid.ps1 -Action start
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Setup-QuotesHybrid.ps1 -Action restart
```

Nếu runtime Production cũ chiếm cổng3036/5187: dùng `Start-QuotesDemo.ps1 -Action stop -Profile production` đúng launcher sở hữu. Không dừng tiến trình lạ.

## Đặt đúng file; không thiếu runtime

Các đường dẫn sau tính từ repository root (có thư mục `VIETGO`):

| Loại | File / thao tác |
| --- | --- |
| Trâm tự tạo hoặc nhận riêng | `VIETGO/backend/.env`: DB local và GHTK Production. Mẫu `catalog/templates/backend.env.example`; tự điền password/DB URL và GHTK_TOKEN. |
| Trâm tự tạo hoặc nhận riêng | `VIETGO/backend/.env.sandbox.local`: GHN Sandbox token, Shop246323; mẫu `catalog/templates/backend.sandbox.env.example`. Với hybrid, chỉ nhóm GHN ở file này được sử dụng. |
| Script tự sinh, Git ignore | `VIETGO/backend/.env.quotes-hybrid.local`: `prepare` tạo DB/JWT riêng và đường dẫn catalog theo máy, không copy JWT/đường dẫn của Nhi. Mẫu tham chiếu `catalog/hybrid.env.example`. |
| Đã có trên Git | Backend `src/modules/quotes/catalog/hybrid.snapshot.json` và frontend `src/features/quotes/hybrid.snapshot.json`: cập nhật theo cặp, namespace Sandbox `sb-*`, 34 tỉnh/thành và3321 ward mới; service53320 lấy riêng Sandbox. |
| Đã có trên Git | `Setup-QuotesHybrid.ps1`, `Start-QuotesDemo.ps1`, `hybrid.mts`, `demo.mts`, catalog compiler/store/policy, resolver/adapters, Quotes backend/frontend, lockfiles, Prisma schema/migration và compose nền. Checkout đầy đủ repository. |
| Tự sinh, không cần bàn giao | `%TEMP%/vietgo-quotes-hybrid/processes.json`, log/trace timing/resolver/fee; start tạo lại. Không dùng PID/log của máy cũ. |
| Cache tùy chọn | `%TEMP%/vietgo-quotes-hybrid-master-cache/*.json`, `sync` tạo lại. Không cần cache để chạy catalog đã commit. Không có catalog hybrid bắt buộc nằm ngoài Git. |
| Dependencies / dữ liệu local | `node_modules` từ npm ci; Prisma client từ generate; DB `vietgo_quotes_hybrid` từ prepare; Docker volume từ compose. Không cần database dump, dist hoặc binary Node của Nhi. |
| Frontend env | Launcher tự đặt `VITE_QUOTES_PROFILE=hybrid`, API3036, bỏ URL catalog cũ; không cần file .env frontend hoặc root riêng. Không đặt carrier token phía frontend. |

Mẫu nguồn `.env` ghi đúng GHN Sandbox host/Shop246323 nhưng GHN_TOKEN ở đó để trống vì `prepare` lấy từ `.env.sandbox.local`. Không sửa root .env.local/cấu hình dùng chung. Khi ghép launcher của nhóm, Trâm nạp runtime hybrid và đặt profile frontend tương ứng, không trộn ID/service/rate GHN Production.

Refresh catalog tùy chọn, chỉ sau khi đã dừng runtime:

```powershell
node --import tsx src/modules/quotes/catalog/hybrid.mts sync
node --import tsx src/modules/quotes/catalog/hybrid.mts prepare
# start lại bằng launcher hybrid
```

Lệnh sync gọi master-data Sandbox có cache/pacing; không tạo đơn. Catalog cũ vẫn dùng được khi chưa refresh. Production/Production quote-only demo vẫn có launcher `-Profile production` và cấu hình riêng; credential GHN Production không được phát trong bộ hybrid.

## Bằng chứng và trạng thái

- [Hybrid API/GET/PostgreSQL](../evidence/hybrid-postgres.json), [response hãng đã lọc](../evidence/hybrid-carrier-responses.json), [test/typecheck/build/lint trước đây](../evidence/hybrid-checks.json): GHN Sandbox20.900/GHTK Production23.210VND, shipments0. Test cũ38/38 backend,48/48 frontend. Backend chưa có lint script riêng.
- [Chrome](../../../../../frontend/src/features/quotes/evidence/hybrid/ui-results.json):2 tuyến live;9 check bổ sung gồm responsive, HTTP thật và API double, không phải9 lần gọi carrier live. Mock expiry/timeout không được coi là giá hãng thật.
- [6 tuyến cold-cache lịch sử](../evidence/production-six-routes-cold-cache.sanitized.json): Production cả hai hãng, **không phải hybrid/Sandbox**.3SUCCESS/3NO_SERVICE, GHN6SUCCESS, giữ số đo resolver/fee/total; bỏ chi tiết đường/số nhà/liên hệ. Không chạy lại khi bàn giao.
- Deadline carrier9.500ms, contract trần10s; partial success, no fallback mock, ETA thiếu giữ null. Catalog mới không đồng nghĩa GHTK phục vụ toàn quốc; legacy Sandbox chưa xác minh. Booking/Tracking/COD/hủy không thuộc lượt này.
- Repository được GitHub báo **public**, tài khoản kết nối có push nhưng không có admin. Không commit token, password, JWT, env thật hoặc bundle riêng. Không có quyền cấu hình Secrets ở repository; chủ repo cần tiếp nhận credential qua kênh riêng. GitHub Secrets không phải cơ chế tải token về máy khi pull code.

Lượt hoàn tất bàn giao chỉ thêm tài liệu, mẫu, wrapper setup và bằng chứng lịch sử đã lọc; không sửa logic Quotes/adapters/Booking, không chạy lại toàn bộ test và không tạo vận đơn.
