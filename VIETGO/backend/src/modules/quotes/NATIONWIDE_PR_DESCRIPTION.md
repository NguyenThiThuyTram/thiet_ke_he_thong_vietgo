# Quotes: nationwide carrier catalogue and comparison UI

## Final review 14/12/2026

Đã đối chiếu đủ ba ảnh Goship mới gửi, chỉnh contact label/input, section spacing và nhóm hàng. Backend **87/87**, frontend **64/64**, typecheck/build/lint feature đạt; Chrome2 live +9 checks. Booking main gốc và PR cùng2pass/8fail/2cancelled, chứng minh baseline main. GHTK8 GET có kiểm soát: Level4 có quyền nhưng cả4 fee payload delivery=false; mở rộng0, không publish mapping đoán. Siết alias/host Sandbox fail-closed, giữ Production live. [Bàn giao review + bảng đối chiếu ảnh + log baseline](./FINAL_REVIEW.md), [ảnh mới](../../../../frontend/src/features/quotes/evidence/final-review/desktop-live.png). Các số86/86 và ảnh cũ bên dưới là log trước final review.

Base main17236cd, head feature/quotes-nationwide-goship. PR10 đã merge; PR này tiếp tục module hiện hữu, không viết lại hoặc sửa shared config/adapter/schema/OpenAPI/Router/Auth/Booking/Tracking.

## Phạm vi

- Đồng bộ GHN Production master-data chính thức, version/cache/retry/rate-limit/validator và publish có rollback last-known-good.34 tỉnh/3321 phường mới;63 tỉnh/722 huyện/11980 phường cũ;3 huyện data=null,55 phường legacy bị khóa được đánh dấu.
- Namespace VietGo riêng, không coi là mã Chính phủ; không lấy ID Sandbox thay Production. GHN15301 mã inventory; GHTK chỉ3 mapping ghi nhận phản hồi,15298 mục chưa xác minh. Không ghép tên gần giống. Candidate Hải Châu/Trần Phú trảdelivery=false nên không publish mapping hoặc biến fee thành rate.
- Refactor chính QuotesPage: hai section dọc có thu gọn, một selector phân cấp mới/cũ, tìm có/không dấu, reset con,8 loại hàng qua description, bảng desktop/card mobile. Bỏ input mã hãng thô và nhánh JWT broker của QuotesRoute; giữ Auth chính thức, test bảo vệ ownership token-provider. Không xóa evidence/test/tooling lịch sử.
- Validation phone di động VN0/+84 đồng bộ FE/BE, quan hệ province/ward phía backend, tiền BigInt/string, finite/storage limits, deadline helper, stale-response guard và vô hiệu hóa kết quả cũ sau yêu cầu mới thất bại. GHN>=20kg fail riêng hãng trước network do snapshot thiếu item metrics; không sửa contract để giả payload.
- Demo Production quote-only riêng Auth/PostgreSQL thật, API3036/FE5187; backend chặn mọi thao tác vận đơn và HTTP client chỉ cho fee/services/ETA. Không đổi root .env.local hybrid của nhóm, không tạo vận đơn Production. GHTK chỉ báo giá, GHN Booking vẫn khóa.

## Đã kiểm chứng

5 cặp tuyến/7 profile live: GHN6SUCCESS/1unsupported; GHTK5SUCCESS/1NO_SERVICE/1missing-mapping. Thủ Đức và Ba Đình nội tỉnh21001/23210; Thủ Đức→Ba Đình34000/28485; Hải Châu GHN15501/GHTK chưa mapping; Trấn Biên GHN31501/GHTKNO_SERVICE;20kg chỉGHTK112885; COD/RECEIVER1kg21001/23210. Đây là phí tại thời điểm response, không giá mặc định. Thêm2 lượt live để chụp UI cuối ngày14/12;9 bản ghi khớp response hãng→POST→GET→PostgreSQL→UI, không Shipment.

GHTK total giữ fee.fee ở pro-shape, không cộng extFees; phí/ETA thiếu giữ null. Không gắn nhãn rẻ nhất hoặc ETA suy diễn. Danh mục toàn quốc không có nghĩa hai hãng đã được thử trên mọi tuyến.

## Kiểm thử

- Backend Quotes/Carrier/PostgreSQL/RepeatBox/catalog/policy/phone **86/86**, fail0/skip0;5 catalog/privacy tests chạy lại sau hardening public view.
- Frontend Quotes/Booking/API client/catalog/stale **64/64**. Typecheck/build hai phía và CLI, lint frontend Quotes đạt trên portable Node24.24.0. Backend chưa cấu hình lint, Vite còn cảnh báo bundle lớn.
- Chrome Auth thật, native hierarchical selectors, responsive375/768/1440, input invalidation, direct HTTP422 sai parent và403 Booking; không lỗi JS nghiêm trọng. Expiry/timeout/null/stale/503 dùng API double ghi nhãn riêng, không fallback runtime.
- **Booking regression FAIL trên main hiện tại:**2pass/8fail/2cancelled, parent90s timeout; guard BOOKING_UNAVAILABLE chặn các adapter instance mà test Giang mock methods. Không đổi source Booking/adapter/test/assertion/timeout để che lỗi. Cần Giang/Trâm review binding test doubles. Không dùng17/17 lịch sử thay kết quả mới.

## Bằng chứng / hướng dẫn

[Bàn giao đầy đủ + nguồn/thống kê/ma trận](./NATIONWIDE_HANDOVER.md), [Windows start/stop/sync/demo](./NATIONWIDE_RUNBOOK.md), [file mới/sửa/xóa](./NATIONWIDE_FILES.md), [tổng hợp](./evidence/nationwide-validation.json), [catalog](./evidence/nationwide-catalog.json).

[Backend log](./evidence/nationwide-backend-final.txt), [Booking log lỗi](./evidence/nationwide-booking.txt), [frontend log](../../../../frontend/src/features/quotes/evidence/nationwide-frontend-final.txt), [PostgreSQL](./evidence/nationwide-postgres.json), [carrier responses đã lọc](./evidence/nationwide-carrier-responses.json), [security scan](./evidence/nationwide-security.json).

[Live profiles](../../../../frontend/src/features/quotes/evidence/nationwide/live-results.json), [UI cuối + ca double](../../../../frontend/src/features/quotes/evidence/nationwide/ui-results.json), [desktop](../../../../frontend/src/features/quotes/evidence/nationwide/desktop-live.png), [bảng live](../../../../frontend/src/features/quotes/evidence/nationwide/comparison-desktop-live.png), [mobile](../../../../frontend/src/features/quotes/evidence/nationwide/live-375.png), [partial miền Trung](../../../../frontend/src/features/quotes/evidence/nationwide/central-partial-live.png).

## Giới hạn / cần review trước tích hợp

- Ba ảnh Goship đã được cung cấp và đối chiếu trong FINAL_REVIEW.md; không thêm chức năng Booking/parser/dữ liệu giả để sao chép ảnh.
- GHTK chưa có master-data toàn quốc được cấp quyền; không suy ra mapping từ tên. Sandbox national inventory chưa chạy; không dùng Production IDs cho Sandbox.
- Main đanghybrid GHN Sandbox/GHTK Production; demo này có profile Production riêng. Trâm cần chốt catalog v2/profile trước áp vào luồng main. Catalog array cũ không được tự đoán thành v2. Không tự đổi global config.
- Phân loại401/403 carrier chi tiết cần Trâm duyệt shared error mapping; adapter hiện gộp một số lỗi vào CARRIER_ERROR. Phone policy hiện chỉ mobile VN, số bàn cần thống nhất nếu mở rộng.
- Booking/Tracking/COD/hủy Sandbox thuộc Giang/Nghi/Trâm và chưa được nghiệm thu trong PR này. GHTK Sandbox ngoài phạm vi hiện tại.

Không merge, không main/force push, không auto-merge, không credential/env/build output hoặc PII thực. Request review NguyenThiThuyTram.
