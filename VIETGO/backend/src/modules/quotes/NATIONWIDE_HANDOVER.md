> Current PR #11 final implementation (2026-12-14): [FINAL_REVIEW.md](./FINAL_REVIEW.md). Backend98/98, frontend73/73;21 production quote records matched. GHTK3->6 static mappings plus approved runtime resolver. Booking remains2pass8fail2cancelled. Four approved shared integration files changed; all older notes below are historical.

# Quotes toàn quốc và giao diện so sánh — bàn giao 14/12/2026

Nhánh `feature/quotes-nationwide-goship`, tạo từ `origin/main=17236cd7d2ecf2e53c1ecd7d49ef8005ce012d2d`. PR10 đã merge; không tiếp tục sửa nhánh PR10. Fetch lại ngày14/12: main/Giangb2efb07 không đổi, không có branch tracking mới trong refs origin truy cập được. Không sửa cấu hình/adapter/schema/OpenAPI/Auth/Booking/Tracking/Router dùng chung.

## Kết quả và phạm vi

**Demo độc lập dùng Auth thật + PostgreSQL thật + GHN Production/GHTK Production quote-only đã hoạt động.** Không đổi cấu hình hybrid GHN Sandbox/GHTK Production mà main đang sử dụng. Runtime demo riêng đọc backend/.env Production đã có, bind API3036 và frontend5187; không ghi đè root .env.local hoặc token của thành viên khác. Mọi thao tác vận đơn bị chặn trước controller và HTTP client chỉ cho các endpoint phí/dịch vụ/ETA Production được duyệt. Không tạo đơn Production.

| Yêu cầu | Trạng thái | Bằng chứng / giới hạn |
| --- | --- | --- |
| Catalog phạm vi toàn quốc, hai hệ địa giới | PASS về inventory GHN | 34 tỉnh/3321 phường mới;63 tỉnh/722 huyện/11980 phường cũ. Không cộng thành97 tỉnh hiện hành. Nguồn GHN chính thức, timestamp/version/cache có kiểm tra. |
| Mapping GHN Production | PASS về mã danh mục | 15301/15301 bản ghi phường có mã lấy từ API đúng môi trường. Không phải15301 tuyến đã báo giá.55 phường cũ bị khóa và3 huyện thiếu phường được đánh dấu. |
| Mapping GHTK toàn quốc | PARTIAL | Có3 mapping đã ghi nhận phản hồi hãng;2 địa bàn có delivery=true trong các tuyến thử, Trấn Biên trả NO_SERVICE.15298 mục còn lại chưa có mapping. Không ghép tên gần giống. |
| Mapping GHN Sandbox toàn quốc | NOT_TESTED | Không lấy ID Production cho Sandbox. Bằng chứng Sandbox một kho/phường trước đây giữ riêng; chưa đồng bộ inventory Sandbox toàn quốc. Không còn chờ GHTK Sandbox cho nghiệm thu. |
| Địa chỉ phân cấp/tìm không dấu/reset con | PASS | Một AddressSelector cho cả hai hệ; reset tỉnh/huyện/phường, không nhập mã thô. Chặn parent giả mạo tại backend trước ghiDB/gọi hãng. |
| Refactor QuotesPage/Goship | PARTIAL về đối chiếu ảnh | Refactor trang hiện hữu, hai section dọc có thu gọn, hàng hóa8 loại, bảng desktop/card mobile, Design System VietGo. Chưa nhận3 ảnh Goship nên không tuyên bố khớp chính xác ảnh. |
| Validation/expiry/stale/partial | PASS phần đã kiểm thử | Mobile VN0/+84 đồng bộ FE/BE; không trim snapshot. Tiền BigInt/string, số hữu hạn, giới hạn lưu trữ; deadline một helper mỗi phía. Input đổi hoặc yêu cầu mới thất bại làm kết quả cũ chỉ còn để đối chiếu. |
| Báo giá live | PASS trên các ca đã thử | 5 cặp tuyến,7 profile qua Auth/POST/GET/DB/UI, thêm lượt lấy giá lại để chụp UI cuối; các lần và ngày thực tế nằm trong JSON. Không phải coverage toàn quốc hai hãng. |
| Booking/Tracking/COD/hủy | BLOCKED_OWNER_INTEGRATION | UI giữ khóa; demo backend từ chối. Booking regression của Giang không đạt trên main mới; không sửa module hoặc assertion của Giang để che lỗi. |

## Nguồn và thống kê catalog

[Thống kê thực tế](./evidence/nationwide-catalog.json), [log sync](./evidence/nationwide-sync-final.txt), snapshot public `frontend/src/features/quotes/catalog.snapshot.json` version2. `generatedAt` là lúc biên dịch; **sourceFetchedAt** là thời điểm nguồn sớm nhất trong các cache được sử dụng, không đổi thành thời điểm gọi API mới khi tái dùng cache. Dữ liệu nguồn được lấy ngày13/12; biên dịch/kiểm thử tiếp ngày14/12. File public chỉ whitelist code nội bộ/tên/parent/model/cờ xác minh; không chứa token, ID kho, fingerprint kho hoặc các trường nhân viên/quản trị do API hãng trả về.

- Mới:34 tỉnh/thành,3321 phường/xã, không cấp huyện.
- Cũ theo catalog carrier:63 tỉnh/thành,722 huyện,11980 phường/xã. Đây là inventory legacy của GHN, không khẳng định là danh mục pháp lý hiện hành.
- Có15301 mã phường GHN trong hai hệ,100% số mục trong snapshot.55 phường legacy có SupportType0 bị khóa; không đánh đồng mã tồn tại với có dịch vụ.
- Ba huyện `vg-o-d-3451`, `vg-o-d-2110`, `vg-o-d-1688`: API trả200/data=null; giữ trạng thái chưa có danh sách phường, không dựng dữ liệu.
- GHTK có3 mapping cấu hình/ghi nhận phản hồi: Thủ Đức, Ba Đình, Trấn Biên;3/15301≈0,0196% inventory hai hệ,3/3321≈0,0903% hệ mới. Chỉ Thủ Đức/Ba Đình đã có delivery=true ở các ca thử; Trấn Biên có delivery=false. Không dùng tỷ lệ này làm tỷ lệ giao hàng thành công.
- Sandbox mapping trong snapshot Production:0. Không sao chép ID theo tên giữa môi trường.

Nguồn chính thức đã đối chiếu:

- [GHN tỉnh mới](https://developer.ghn.vn/en/docs/master-data/get-province-new), [phường mới](https://developer.ghn.vn/vi/docs/master-data/get-ward-new), [huyện cũ](https://developer.ghn.vn/en/docs/master-data/get-district), [phường cũ](https://developer.ghn.vn/vi/docs/master-data/get-ward), [dịch vụ](https://developer.ghn.vn/vi/docs/master-data/get-service), [tính phí](https://developer.ghn.vn/vi/docs/order/calculate-fee).
- [QĐ19/2025/QĐ-TTg](https://chinhphu.vn/?classid=0&docid=214409&pageid=27160), [bảng34/3321 của Chính phủ](https://cms.baochinhphu.vn/bang-danh-muc-va-ma-so-cua-34-tinh-thanh-moi-3321-don-vi-hanh-chinh-cap-xa-moi-102250704153652947.htm). Dùng làm căn cứ mô hình/đối chiếu số lượng; **không coi mã GHN là mã hành chính Chính phủ**, chưa có crosswalk mã Chính phủ toàn quốc được nghiệm thu. Mã `vg-n-*`, `vg-o-*` là namespace VietGo cho từng hệ của nguồn carrier.
- [GHTK phí](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/), [kho](https://api.ghtk.vn/docs/submit-order/api-get-pick-addresses/), [địa chỉ cấp4](https://api.ghtk.vn/docs/submit-order/api-get-specific-addresses/), [Pro §3.2](https://pro-docs.ghtk.vn/3-shipping_api/). Tài liệu đã đọc chưa cung cấp master-data tỉnh/huyện/phường toàn quốc mà tài khoản được cấp quyền. API địa chỉ cấp4 bổ sung cho một địa chỉ, không phải API inventory toàn quốc. Không thử endpoint tự suy diễn.

Sync dùng request9s, tối đa3 lần cho lỗi mạng/429/5xx, rate limit200ms giữa lần gọi, cache master24h/cache data=null30phút.821 endpoint/page được cache, không gọi lại từ mỗi form. Validator chặn trùng/orphan/cross-model/rỗng. Stage hai view rồi rename từng file; lỗi publish thứ hai rollback cặp last-known-good. **Dừng demo trước sync**, restart kiểm tra hai view cùng version; không tuyên bố giao dịch filesystem đa-file tuyệt đối trong khi có reader đồng thời. Source carrier có thể thay đổi sau timestamp; không suy diễn mọi thay đổi pháp lý sau QĐ19 đã được áp vào cùng ngày.

Nguồn chuẩn hóa là `nationwide` trong catalog compiled. View public được dẫn xuất tự động, không duy trì danh sách UI thủ công. `verified-production-overlay.json` chỉ là3 crosswalk/service đã review, không chứa warehouse riêng hay giá mặc định. Alias client cũ chỉ giữ bằng exact GHN ID, bảo toàn các snapshot RepeatBox đã có; không fuzzy match hoặc đổi DTO.

## Live: tuyến và profile thực tế

[Browser live](../../../../frontend/src/features/quotes/evidence/nationwide/live-results.json), [PostgreSQL](./evidence/nationwide-postgres.json), [response hãng đã lọc](./evidence/nationwide-carrier-responses.json). Tất cả dùng cùng dữ liệu nghiệp vụ giữa hai hãng; phí và thiếu ETA giữ nguyên response, không hardcode.

| Ca | GHN VND | GHTK VND / kết quả |
| --- | --- | --- |
| Thủ Đức → Thủ Đức,500g20×15×10,COD0,SHOP | 21001 | 23210 |
| Ba Đình → Ba Đình,500g | 21001 | 23210 |
| Hải Châu → Hải Châu,500g | 15501 | CARRIER_MAPPING_MISSING; không gọi hãng bằng mapping đoán |
| Thủ Đức → Ba Đình,500g | 34000 | 28485 |
| Thủ Đức → Trấn Biên/Đồng Khởi,500g | 31501 | NO_SERVICE thực tế, không có rate GHTK |
| Thủ Đức cùng phường,20kg | CARRIER_UNSUPPORTED_PARCEL, không gửi payload giả | 112885 |
| Thủ Đức cùng phường,1kg,COD100000,RECEIVER | 21001 | 23210; API phí GHTK không có đủ tham số COD/payer/dimension nên không coi là phí Booking đã chốt |

Trong7 profile: GHN6 SUCCESS/1 unsupported; GHTK5 SUCCESS/1 NO_SERVICE/1 thiếu mapping. Đây là5 cặp tuyến khác nhau và7 profile, không phải7 tuyến độc lập. Lượt lấy lại giá để chụp UI ngày14 được lưu riêng `ui-results.json`; không cộng thành tuyến mới.

Probe GHTK riêng tại Hải Châu/Trần Phú có [nguồn địa chỉ công khai của Đà Nẵng](https://cttdt.danangportal.gov.vn/vi/web/dng/w/dau-tu-xay-dung-cong-vien-tai-khu-dat-so-2-tran-phu-phuong-hai-chau): [response](./evidence/nationwide-ghtk-central.json) HTTP200,delivery=false. Dù response có fee, không tạo rate khả dụng hoặc publish mapping thành công. Không kết luận GHTK không phục vụ toàn miền Trung từ một payload. Cần hãng cung cấp mapping/cách phân giải chính thức để mở rộng.

GHTK total vẫn lấy fee.fee ở pro-shape, không cộng extFees lần nữa; shape không đủ căn cứ giữ null. Phí khai giá chỉ hiển thị khi DTO hiện có có căn cứ (GHTK insurance mapped từ adapter). GHN chưa có trường insurance riêng trong DTO nên hiển thị thiếu, không lấy0 từ suy đoán. Không tự thêm field OpenAPI. Không gắn nhãn “rẻ nhất” khi chưa có metadata chứng minh cùng cơ sở tính phí, không bịa ETA/tỷ lệ giao thành công.

## Kiểm thử và bằng chứng UI

- Backend Quotes/Carrier/PostgreSQL/RepeatBox/policy/catalog/phone: **86/86**, fail0/skip0; [log](./evidence/nationwide-backend-final.txt). DB suite dùng PostgreSQL thật với carrier double; không gọi nó là production carrier test.
- Frontend Quotes/Booking/API client và address controls/cache/stale: **64/64**; [log](../../../../frontend/src/features/quotes/evidence/nationwide-frontend-final.txt). Typecheck/build hai phía, typecheck CLI catalog và lint frontend Quotes đạt trên Node24.24.0 portable. Backend chưa cấu hình lint. Vite có cảnh báo bundle lớn; snapshot JSON là asset riêng, không gọi API carrier để tải danh mục.
- Auth register/login thực trên Chrome, catalog phân cấp, POST/GET, responsive375/768/1440 và JS console; [UI cuối](../../../../frontend/src/features/quotes/evidence/nationwide/ui-results.json). API double cho expiry/timeout/null/stale/503 ghi nhãn riêng, không dùng thay giá live. HTTP thật còn kiểm tra parent giả mạo422 và Booking cả hai rate403 trước dispatch.
- Ảnh [desktop](../../../../frontend/src/features/quotes/evidence/nationwide/desktop-live.png), [bảng](../../../../frontend/src/features/quotes/evidence/nationwide/comparison-desktop-live.png), [mobile](../../../../frontend/src/features/quotes/evidence/nationwide/live-375.png), [tablet](../../../../frontend/src/features/quotes/evidence/nationwide/live-768.png), [partial live](../../../../frontend/src/features/quotes/evidence/nationwide/central-partial-live.png), [expiry API double](../../../../frontend/src/features/quotes/evidence/nationwide/mock-expired.png). Chỉ dữ liệu synthetic/đường công khai, không token hoặc kho riêng.
- Lượt frontend đầu7 lỗi: assertion dùng heading cũ và fixture số điện thoại1/2 không còn hợp lệ; sửa test theo hành vi UI/validation mới, không bỏ assertion/nới timeout. Một lượt browser gặp overflow ngay lúc resize; đã thêm min-width/grid track/word-wrap và kiểm tra sau fonts/layout frame; lượt cuối đo lại, không bỏ assertion overflow. Log lỗi cũ giữ nguyên.
- **Booking regression KHÔNG ĐẠT:** [log](./evidence/nationwide-booking.txt)2 PASS/8 FAIL/2 CANCELLED; parent90s timeout. Main17236cd thêm guard BOOKING_UNAVAILABLE cho các instance UnavailableCarrierAdapter; test app của Giang vẫn mock methods trên các instance này nên nhận503 thay các status cũ và không giải phóng một race gate. Không nới timeout/đổi assertion/sửa module Giang. Source Booking/adapter không đổi so với main; cần Giang/Trâm cập nhật test-double binding phù hợp quyết định runtime. Không dùng kết quả17/17 lịch sử làm kết quả lượt này.

## Refactor, giới hạn và phối hợp

Một QuotesPage hiện hữu, một AddressSelector cho hai hệ, một view comparison; bỏ selector gộp và ô nhập mã thô. Bỏ nhánh local JWT broker/token-provider/session state của QuotesRoute vì Auth thật đã có; test giữ kiểm tra official Auth không bị ghi đè/unmount xóa và URL broker không được fetch. Không xóa API client/shared Auth. Tập trung deadline ở schema.rateDeadline, format tiền ở formatMoney; không can thiệp helper Booking của người khác. Không xóa file evidence/test/tooling lịch sử; các tool Demo cũ đã bị main loại runtime không được khôi phục thành fallback.

Điện thoại hiện hỗ trợ số di động VN0/+84, không khoảng trắng; số bàn chưa nằm trong policy này. Description vẫn optional theo contract; loại hàng chỉ điền description, không tự bật tags/phụ phí. Kích thước optional theo D08, không tự bịa số đo mặt hàng. Từ20kg GHN cần dữ liệu item metrics ngoài snapshot hiện có nên fail riêng hãng, vẫn thử GHTK. Địa chỉ chi tiết chỉ được kiểm tra nội dung và quan hệ hành chính; chưa có geocoding/số nhà hoặc xác minh kho vật lý toàn quốc.

Trâm cần review migration cấu hình catalog v2/profile khi tích hợp vào main: main hiện hybrid, demo này Production riêng. URL catalog cũ dạng array không được đoán thành v2; form fail-closed đến khi có catalog v2 đúng profile. Không tự đổi global config. Carrier transport hiện gom một số lỗi xác thực vào CARRIER_ERROR; muốn phân loại chính xác401/403 cần Trâm duyệt sửa shared error mapping. Các code preflight riêng Quotes nằm trong errorCode string hiện có, không đổi DTO/status HTTP.

Giang/Nghi tiếp tục Booking/Tracking/COD/hủy GHN Sandbox; giữ proposal handoff môi trường trước đây. GHTK vẫn chỉ báo giá, GHTK Sandbox ngoài phạm vi. Ba ảnh Goship chưa có trong attachment; cần bổ sung để review độ sát ảnh. Quốc gia có inventory carrier không đồng nghĩa đã thử mọi tuyến hoặc hoàn tất toàn hệ thống production.

Xem [runbook Windows](./NATIONWIDE_RUNBOOK.md), [danh sách file](./NATIONWIDE_FILES.md) và PR mới để review; không merge/main push/force push/commit env.
