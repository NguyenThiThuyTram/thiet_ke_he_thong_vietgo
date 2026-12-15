# Bàn giao GHN Sandbox + GHTK Production

> Điểm vào cho Trâm: [catalog/README.md](README.md), [Setup-QuotesHybrid.ps1](Setup-QuotesHybrid.ps1), [API Quotes](API_QUOTES.md), [bàn giao credential riêng](SECRETS_HANDOFF.md). Bổ sung cuối: source/cặp catalog/mẫu/script đã nằm trên feature/quotes-hybrid-sandbox; repository thực tế public, không có quyền admin để đặt Secrets. Hai file credential thật được chuẩn bị ngoài Git để chuyển riêng, chưa xác nhận Trâm đã nhận. Wrapper setup mới chỉ được kiểm tra cú pháp PowerShell; không chạy lại carrier API hoặc toàn bộ test trong lượt bàn giao. Các kết quả live/test bên dưới giữ nguyên lịch sử.

Ngày 15/12/2026. Branch `feature/quotes-hybrid-sandbox`, tách từ main đã merge PR #11 (`d1c19fa`). Không thay Booking, schema, migration, OpenAPI, guard hay cấu hình chung của nhóm.

## Profile và dữ liệu

- GHN: `https://dev-online-gateway.ghn.vn`, Shop **246323**, token Sandbox local. GHTK: `https://services.giaohangtietkiem.vn`, token Production local. Chỉ gọi báo giá/master-data/parse-address; runtime từ chối tạo vận đơn.
- `hybrid.snapshot.json` backend và frontend được commit cùng nhau: **34 tỉnh/thành, 3.321 phường/xã mới**, lấy độc lập từ API GHN Sandbox. Namespace `sb-n-p-*`/`sb-n-w-*`. Không import ID, service hoặc alias Production GHN. ID số có thể trùng giữa hai môi trường nhưng nguồn lấy độc lập.
- Service GHN Sandbox lấy từ `available-services`: **53320**, loại 2, mã nội bộ `GHN-SB-53320`. GHTK `GHTK-PROD-ROAD`, dùng resolver Production hiện có. Không hardcode giá.
- Database riêng **vietgo_quotes_hybrid**, JWT secret riêng; không trộn rate/service với database demo Production. Startup đối chiếu toàn bộ public catalog, môi trường, namespace, cặp service active; sai cấu hình thì dừng, không fallback.
- Deadline carrier vẫn **9.500 ms**, giữ partial success. GHTK tổng phí lấy `fee.fee`, không cộng lại extFees. Không suy diễn ETA.
- Legacy Sandbox chưa đồng bộ/xác minh trong profile này; lựa chọn địa giới cũ bị vô hiệu hóa. Đây là độ phủ danh mục mới, **không phải xác nhận giao hàng toàn quốc của GHTK**. Resolver vẫn có thể trả UNVERIFIED/NO_SERVICE/TIMEOUT đúng nghiệp vụ.

## File runtime và cách tái tạo

Không chuyển token qua Git/chat. Các file dưới đây được giữ local hoặc tạo lại; không có catalog bắt buộc nằm trong TEMP.

| File/thư mục | Vai trò và cách có lại |
| --- | --- |
| backend/.env | Nguồn DATABASE_URL PostgreSQL local và GHTK Production; chủ tài khoản tự điền. Không sửa cấu hình này khi prepare. |
| backend/.env.sandbox.local | GHN_BASE_URL Sandbox, GHN_SHOP_ID=246323, GHN_TOKEN Sandbox do chủ tài khoản tự điền. |
| backend/.env.quotes-hybrid.local | `hybrid.mts prepare` tạo từ hai nguồn trên, có DB/JWT riêng và đường dẫn catalog tuyệt đối theo máy; Git ignore. Xem `hybrid.env.example` cho cấu hình mẫu không secret. |
| catalog/hybrid.snapshot.json và frontend/src/features/quotes/hybrid.snapshot.json | Cặp catalog đã commit, cùng version; `hybrid.mts sync` cập nhật đồng bộ từ API Sandbox, không đọc catalog Production. |
| %TEMP%/vietgo-quotes-hybrid-master-cache | Cache master-data 24 giờ, không token; có thể tạo lại bằng sync. sourceFetchedAt phản ánh thời điểm dữ liệu gốc kể cả cache. |
| %TEMP%/vietgo-quotes-hybrid | PID, backend/frontend log, trace fee/resolver/timing; tự tạo khi start. Không bàn giao log thô vì có thể chứa metadata local. Bằng chứng đã lọc nằm trong evidence/hybrid*. |
| node_modules, dist | Không commit; npm ci và build trong từng backend/frontend. Node >=24.14.1 <25; lần kiểm thử này dùng 24.24.0. |

## Khởi động / restart

Tại backend, với Node đúng phiên bản, PostgreSQL local đã chạy, dependencies đã cài:

```powershell
node --import tsx src/modules/quotes/catalog/hybrid.mts sync
node --import tsx src/modules/quotes/catalog/hybrid.mts prepare
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action stop -Profile production
powershell -NoProfile -ExecutionPolicy Bypass -File src/modules/quotes/catalog/Start-QuotesDemo.ps1 -Action start -Profile hybrid
```

`prepare` deploy migration hiện có, không reset DB, chỉ upsert service của profile. `sync` cần mạng/token Sandbox; catalog đã commit có thể dùng ngay khi chưa cần refresh. Lỗi setup dừng an toàn và không in raw error/secret.

- UI: http://127.0.0.1:5187/app/tao-van-don — đăng ký/đăng nhập qua Auth hiện có, không bypass guard. API: http://127.0.0.1:3036/api/v1. Runtime bind localhost, tự dừng sau 120 phút; restart bằng `stop/start -Profile hybrid`.
- Launcher mặc định hybrid; nên luôn ghi rõ `-Profile`. Chuyển về demo hai hãng Production: stop hybrid, start `-Profile production`. Hai profile dùng chung cổng nên không chạy đồng thời.
- Khi nhóm dùng launcher riêng, nạp `.env.quotes-hybrid.local`, `CARRIER_QUOTE_CATALOG_PATH` backend và `VITE_QUOTES_PROFILE=hybrid` frontend trước build; bỏ URL catalog Production cũ (`VITE_QUOTE_ADDRESS_CATALOG_URL`). Không tự thay root .env.local của nhóm. Catalog backend/frontend phải cập nhật thành một cặp.

## Bằng chứng và giới hạn nghiệm thu

- `../evidence/hybrid-postgres.json`: đối chiếu response hãng → GET → PostgreSQL; quote nội thành GHN Sandbox **20.900 VND**, GHTK Production **23.210 VND** (22.000 + phụ phí được hãng cung cấp 1.210; tổng lấy trực tiếp fee.fee). Hai attempt isMock=false, expiry tối đa 15 phút, shipments=0.
- `../evidence/hybrid-carrier-responses.json`: trace đã lọc, ghi rõ môi trường từng hãng. `hybrid-runtime-resolutions.json`: resolver đã lọc.
- Frontend `evidence/hybrid/ui-results.json`, ảnh desktop/mobile: 2 request live qua Chrome, 9 tình huống UI dùng API double được ghi riêng. Tuyến miền Trung GHN thành công/GHTK NO_SERVICE giữ kết quả GHN.
- Backend scoped catalog/adapter: **38/38**; frontend catalog/Quotes/Route: **48/48** sau bổ sung regression profile. Typecheck backend/frontend, tools, build hai phía và lint frontend feature được chạy; xem log hybrid tương ứng, không chạy Booking/unrelated tests.
- Chưa nghiệm thu tạo Booking, vận đơn hoặc toàn bộ production flow; Trâm tiếp nhận cấu hình launcher chung, Giang tiếp nhận Booking theo contract đã có. Không có blocker dữ liệu Sandbox cho catalog mới/profile báo giá đã chạy; legacy và độ phủ giao hàng thực tế vẫn là giới hạn nêu trên.
