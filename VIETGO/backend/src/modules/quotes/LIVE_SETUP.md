# Catalog API
UC-01 • 20/12/2026 • Catalog địa chỉ qua API. Phần này là hướng dẫn hiện hành; các ghi chú lịch sử đã được dọn.
UC-01 • 20/12/2026 • `refactor/uc01-address-catalog-api` trên `a987dcd`. Các ghi chú cũ dưới phần này chỉ dùng để tra cứu lịch sử.

### Chạy trên máy mới

Dùng Node 24.14.1 đến trước 25, Docker Desktop và PowerShell tại thư mục `VIETGO` chứa backend, frontend và scripts. Cấu hình riêng duy nhất cần nhận là `.env.local` hoặc bản `.env.handover.local` chép thành `.env.local`. Có thể tự tạo từ `.env.example` và điền bí mật qua kênh riêng. Không đưa file thật vào Git.

- GHN Sandbox `https://dev-online-gateway.ghn.vn`, ShopId 246323, token Sandbox. GHTK Production `https://services.giaohangtietkiem.vn`, token Production riêng. Đặt `CARRIER_REQUEST_TIMEOUT_MS=9500`.
- `CARRIER_QUOTE_CATALOG_PATH=./backend/.env.hybrid-catalog.json` tính từ thư mục chứa scripts. Launcher đổi sang đường dẫn tuyệt đối trước khi chạy backend. Kiểm tra không còn đường dẫn máy khác trong file được nhận.
- `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`. Không cần file dữ liệu hay token hãng trong frontend. Không dùng phiên USER tắt.
- `backend/.env.hybrid-catalog.json` được Git bỏ qua. Có thể nhận riêng bản đã kiểm tra đúng profile hoặc tự sinh bằng sync-sandbox. Không chạy sync mỗi lần mở web. Không cần thay schema.

```powershell
Set-Location backend
npm.cmd ci
npm.cmd run db:generate
Set-Location ../frontend
npm.cmd ci
Set-Location ..
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 database
# Nếu chưa có catalog
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 sync-sandbox
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 status
```

Dùng DB phát triển đã khởi tạo của nhóm. Với DB hoàn toàn mới, làm bước migration/seed tiêu chuẩn trong [bàn giao demo](../../../../docs/00-project/BAN_GIAO_TASK_DEMO.md) bằng đúng cấu hình DB trước khi chạy `local.ps1 quote-services`. Lệnh này chỉ thêm dịch vụ thiếu trên DB cục bộ, dừng khi dữ liệu xung đột. Không reset hoặc seed lại DB đang dùng.

Mở hai cửa sổ tại cùng thư mục. Chạy mỗi dòng ở một cửa sổ. Ctrl+C để dừng, chạy lại để restart.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 backend
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\local.ps1 frontend
```

Mở http://127.0.0.1:5173/dang-nhap bằng USER, chọn Tạo vận đơn rồi chỉ lấy báo giá. Xem [chi tiết dữ liệu nhập cũ/mới](ADDRESS_MODEL_FIX.md). Địa chỉ mới cần phần phường và quận cũ chính xác nếu GHN gặp lỗi chuyển đổi. Không suy ngược từ phường đã sáp nhập.

### Đọc code và gọi API

Tất cả đường dẫn dưới đây tương đối với `backend/src` hoặc `frontend/src`. Xem [D08](../../../../docs/D08-architecture-api/openapi.yaml) cho schema. GET có JWT USER, tiền tố `/api/v1/address-catalog/`.

1. `provinces?model=legacy` lấy tỉnh và revision. Bỏ model để lấy cả hai hệ trong một request. `environment` mô tả GHN.
2. `districts?provinceCode=sb-o-p-202` dành cho hệ cũ.
3. `wards?provinceCode=sb-o-p-202&districtCode=sb-o-d-3695&q=linh%20trung` hoặc `wards?provinceCode=sb-n-p-1000001`. Có thể dùng wardCode thay districtCode để phục hồi bản nháp. Thêm revision vào truy vấn con để phát hiện catalog đổi. Sai quan hệ trả 400, đổi phiên bản 409, không đọc được catalog 503.

| Hàm / file | Vai trò và quan hệ gọi |
|---|---|
| `modules/quotes/catalog/sync-sandbox.mjs` • fetchJson, mapLimit | Đọc master data GHN, giới hạn đồng thời, kiểm tra kết quả và so với phiên bản cũ, giữ ánh xạ GHTK và dịch vụ đã duyệt. Gọi publishCatalog. |
| `catalog/catalog-store.ts` • publishCatalog | Validate bản sẽ ghi, dựng index, ghi file tạm cùng thư mục rồi rename nguyên tử. Lỗi trước rename giữ file trước. Công cụ resolve-ghtk.mts cũng dùng hàm này. |
| `catalog/catalog-model.ts` • validateSnapshot, compileCatalog | Kiểm tra quan hệ và biên dịch snapshot v2 cũ bằng Map theo ID, không ghép tên gần đúng. |
| `integrations/carriers/quote-catalog.ts` • CarrierQuoteCatalog.load, index, address | load kiểm tra metadata file và validateCatalog. index dùng catalogIndex, address tra cặp mã qua locationKey. Booking tiếp tục gọi address. |
| Cùng file • catalogIndex, buildIndex, district, ward | WeakMap theo đối tượng catalog. buildIndex tính revision theo nội dung, nhóm district và ward theo cha, lập bảng alias và trạng thái dịch vụ. |
| Cùng file • normalizedArea, legacyAreaKey | Khóa địa danh chính xác cho legacyQuoteAddress trong ghn/ghn-quote-address.ts. Trùng khóa thì không chuyển đổi. GhtkAdapter.getRates dùng chung revision, giữ phân tách tài khoản và môi trường. |
| `catalog/quote-address-policy.ts` • catalog, validate, preflight | QuotesService dùng cùng provider. Kiểm tra cặp mã và cấu hình từng hãng độc lập trước khi gọi adapter. |
| `catalog/address-catalog.controller.ts` • AddressCatalogController.list, fold, invalid | QuotesModule đăng ký controller. list tra index và lọc theo cấp, fold bỏ dấu, invalid báo lỗi 400. Chỉ chiếu trường được phép công khai. |
| `features/quotes/address-catalog.ts` • provinceQuery.queryFn, useBranch, useAddressCatalog | apiClient gửi JWT và AbortSignal. useBranch chọn truy vấn huyện, phường theo mã cha và revision. useAddressCatalog hợp nhất hai nhánh, unique loại mã trùng, busy báo tải, retry thử lại, remember giữ nhãn cho ShipmentRoutes khi chọn giá. |
| `features/quotes/AddressSelector.tsx` • SearchableSelect, AddressSelector, changeProvince, onDistrictChange | Lọc không dấu trong danh sách con, xóa cấp dưới khi đổi cha. catalogAddress dùng alias để hiển thị, giữ nguyên mã trong snapshot cho RepeatBox. |
| `features/quotes/QuotesPage.tsx` • QuotesPage, submit | Gọi hook, chặn gửi khi đang tải/lỗi hoặc sai cặp mã. Khi chọn rate, gọi remember trước callback hiện hữu. |

React Query kiểm tra lại phiên bản mỗi phút khi trang hoạt động. Cache con 5 phút tách theo revision và mã cha. Khi 409, lấy lại danh sách tỉnh. API Quotes, hạn giá và callback Booking không đổi.

### Kết quả kiểm tra tại máy phát triển

- Catalog 97 tỉnh/thành theo hai hệ, 724 huyện, 15.302 phường/xã, 5 huyện trống, 415 cờ cảnh báo. Không suy ra vùng phủ dịch vụ từ số lượng catalog.
- Chrome không tải JSON tĩnh. Quote 31–34 theo thứ tự cũ/cũ, mới/mới, cũ/mới, mới/cũ. Cả 8 attempts SUCCESS, is_mock=false, 15 phút, GHN 20.900 đ và GHTK 23.100 đ. Lần trước quote 27 GHN timeout, vẫn giữ 23.100 đ GHTK. Có thể dùng SQL trong ADDRESS_MODEL_FIX.md với ID tương ứng. Không tạo đơn.
- Một lượt đo HTTP localhost, kích thước body chưa nén. File tĩnh 2.320.537 B / 11,6 ms. Tỉnh 5.901 B / 4,9 ms, huyện TP.HCM 1.914 B / 4,8 ms, phường TP Thủ Đức 4.102 B / 4,1 ms. Tổng 11.917 B / 13,8 ms nếu tải tuần tự. Chrome lần tải tỉnh đầu sau khởi động 305 ms, các lần sau 6–14 ms. Phường mới TP.HCM 14.784 B.
- Lọc “linh” 1.000 lần trong Node, quét toàn bộ rồi lọc tên 198,65 ms, dùng index huyện rồi lọc 32,02 ms. HTTP q=linh trung 165 B / 4,6 ms. Số liệu từng lượt, không phải SLA.
- Đồng bộ mới 824 request master data trong 17,12 giây, trong đó công bố file 99 ms. Đo riêng ghi file tạm cùng dữ liệu, cách cũ ghi đôi 29 ms, cách mới validate và rename 72,88 ms. Không có baseline tải toàn bộ từ hãng của script cũ. Không chạy lại hàng trăm request chỉ để so thời gian.
