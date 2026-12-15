## UC-01 close: Quote123 timeout

Parallel sender/receiver resolution under unchanged9.5s deadline; validated catalog memoization and per-revision hashing.87/87 affected backend and61/61 affected frontend pass; typecheck/build/lint pass. Public equivalent route quote129: GHN46503/GHTK31650,1892ms UI request (resolver457ms, fee1296ms); quote123 historical TIMEOUT is unchanged. GHN Sandbox Shop246323, Sandbox-only service53320, genuine fee20900VND; no order or production rate/service reuse. [Current handover and precise limits](./FINAL_REVIEW.md).

# UC-01 Quotes — nationwide catalog, production rates and product UI

Base `main`17236cd; head `feature/quotes-nationwide-goship`. Tiếp tục module đã review, không viết lại; lịch sử và baseline nằm trong FINAL_REVIEW. PR chưa merge, không auto-merge/main/force push.

## Phạm vi hoàn thành

- UC-01: nhập sender/receiver/parcel/COD/payer, POST `/api/v1/quotes`, GET `/api/v1/quotes/{quoteId}`. PostgreSQL lưu rate_requests/parcels/parcel_items/attempts/rates; JWT/USER/ownership, BigInt/string, timeout tối đa10giây, partial success, expiry tối đa15phút, RepeatBox occurrenceId và callback Booking giữ nguyên contract.
- Catalog GHN chính thức34 tỉnh/3321 ward mới và63 tỉnh/722 huyện/11980 ward legacy. Namespace nội bộ, không phải mã Chính phủ. Version/cache/retry/atomic+rollback/last-known-good; selector phân cấp mới/cũ, tìm không dấu, reset con, không raw ID.55 ward khóa GHN vẫn được thử GHTK độc lập;3 huyện thiếu data không bịa ward.
- **GHTK3→6 mapping tĩnh có nguồn**; đồng thời bỏ thiết kế bắt buộc mapping tay cho mọi ward. Trâm đã duyệt resolver chính thức trong GhtkAdapter hiện có: parse-address cho mapping/đường chưa xác minh, kiểm tra chính xác locality và chi tiết được nhận diện, cache theo account/partner/environment/catalog revision, positive24h/negative60s, max500, dedupe, không persist raw address/token. Resolver+fee dùng cùng deadline9,5giây, không retry. Không adapter song song, không fuzzy crosswalk.
- Quote-only Production GHN/GHTK trên profile riêng, Auth thật và DB thật. Backend chặn tạo/đọc vận đơn, tracking/COD/hủy. Không ghi đè hybrid GHN Sandbox/GHTK Production của main.
- UI theo3 ảnh Goship, giữ DS VietGo:4 section dọc, contact label/input, hàng gửi, table desktop/card mobile. Bỏ banner kỹ thuật, mapping/version/statistics, card lặp, disabled Booking controls. Hai hãng luôn hiện, kể cả chưa có rate; trạng thái ngắn tiếng Việt, phí/ETA thiếu “—”, mock thật vẫn được ghi nhãn.
- GHTK `fee.fee` pro-shape giữ nguyên tổng; extFees.amount có đủ dữ liệu map vào surchargeFee để hiển thị, không cộng lại tổng. Không gán insurance GHN tùy tiện vào serviceFee; không fake ETA/giá/rẻ nhất. Chênh lệch cơ sở tính phí và khối lượng GHN tham khảo nằm trong chi tiết thu gọn.
- Validation FE/BE, hierarchy/profile, số hữu hạn/storage limits, VN mobile0/+84, duplicate submit guard, stale/late response, input change và new-request failure không tái sử dụng rate cũ. Legacy carrier tự đổi hệ nhưng chưa có crosswalk được giữ chưa xác minh.

## Bằng chứng thực tế

**Long Hưng/Nguyễn Văn Tỏ→Thủ Đức/Đặng Văn Bi, Giày dép500g20×50×20cm, COD0/SHOP:** quote119; GHN rate194 **46503VND**, GHTK rate195 **31650VND**. Không dùng Đặng Văn Bi ở Long Hưng. GHTK breakdown30000+0+1650, tổng vẫn31650 từ response.

18 profile live: GHN17SUCCESS/1unsupported; GHTK12SUCCESS/3NO_SERVICE/3unverified. Thêm3 live để chụp UI: **21 bản ghi** khớp hãng→POST→GET→DB→UI, expiry cap, surcharge và shipments=0. Không coi21 bản ghi là21 tuyến độc lập. Sài Gòn→Thủ Đức có GHTK23210 qua runtime resolver, không có static mapping. Dĩ An và Sài Gòn chiều nhận đã đi tới fee nhưng delivery=false, giữ NO_SERVICE; sai đường/thiếu chi tiết không được chuyển thành rate.

## Kiểm thử cuối

- Backend **98/98**, fail0/skip0: Quotes, Carrier, HTTP/PostgreSQL với carrier transport double, catalog/resolver/cache/deadline/validation/RepeatBox; INVALID_ADDRESS lưu API+DB đúng.
- Frontend Quotes/Booking/RepeatBox/API client **73/73**. Typecheck/build hai phía+tools, lint frontend Quotes exit0 trên Node24.24.0. Backend chưa có lint script; Vite còn warning bundle lớn.
- Chrome Auth thật,18 live profile và3 live screenshot; responsive375/768/1440, reset con, clean UI.10 checks UI; timeout/expiry/503/stale dùng API double có nhãn, không phải carrier live. Không JS pageerror, Booking trực tiếp bị403.
- **Booking vẫn FAIL:** branch mới2pass/8fail/2cancelled, giống baseline main17236cd. Guard BOOKING_UNAVAILABLE chặn adapter instances mà tests mock methods; parent90s timeout. Không sửa guard/assertion/timeout hoặc module Giang để che lỗi. Cần Giang/Trâm xử lý test binding/Booking readiness.

## File dùng chung cần Trâm review

Chỉ4 file ngoài Quotes theo phương án đã duyệt: `backend/src/integrations/carriers/ghtk/ghtk.adapter.ts`, `ghtk/ghtk-address-resolver.ts` (mới), `quote-catalog.ts` (districtName optional, không thay HTTP DTO), `quotes-live.test.ts`. Không sửa GHN Adapter, shared transport, Router/AppModule/config/Auth/Booking/Tracking/schema/migration/OpenAPI. Phần còn lại ở hai thư mục Quotes. Không có source file bị xóa; helper notice/card/banner lặp đã được bỏ.

## Tài liệu, log và ảnh

[Bàn giao hiện tại + ma trận/nguồn/giới hạn](./FINAL_REVIEW.md), [runbook Windows](./NATIONWIDE_RUNBOOK.md), [inventory](./NATIONWIDE_FILES.md), [acceptance](./ACCEPTANCE.md), [tổng hợp kiểm thử](./evidence/implementation-validation.json), [security](./evidence/implementation-security.json).

[Backend log](./evidence/implementation-backend.txt), [Booking log](./evidence/implementation-booking.txt), [frontend log](../../../../frontend/src/features/quotes/evidence/implementation-frontend.txt), [DB](./evidence/implementation-postgres.json), [fee response](./evidence/implementation-carrier-responses.json), [runtime resolver](./evidence/implementation-runtime-resolutions.json).

[Live18 profile](../../../../frontend/src/features/quotes/evidence/implementation/live-results.json), [UI3 live+checks](../../../../frontend/src/features/quotes/evidence/implementation/ui-results.json), [Long Hưng hai giá thật](../../../../frontend/src/features/quotes/evidence/implementation/long-hung-comparison-live.png), [desktop](../../../../frontend/src/features/quotes/evidence/implementation/desktop-live.png), [mobile](../../../../frontend/src/features/quotes/evidence/implementation/live-375.png).

## Giới hạn và nghiệm thu

Chưa tuyên bố hỗ trợ giao hàng toàn quốc: resolver có thể chưa nhận diện chi tiết, fee có thể NO_SERVICE theo chiều; legacy crosswalk chưa đầy đủ. Catalog source là inventory hãng có version, không khẳng định duy nhất/pháp lý hiện hành. Không xác minh vị trí vật lý/số nhà hay quyền lấy hàng bằng một báo giá. Sandbox national chưa kiểm chứng, không copy Production IDs; hybrid main cần Trâm chốt profile đúng. Booking/Tracking/COD/hủy Sandbox chưa hoàn tất. GHN>=20kg chưa có item metrics trong snapshot, fail riêng GHN và giữ GHTK hợp lệ.

Không có secret/env/build output/PII thật trong diff. Không tạo vận đơn Production, không fallback mock, không tự merge. Request review NguyenThiThuyTram.
