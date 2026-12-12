> **B?n giao cu?i 12/12/2026:** xem [FINAL_HANDOVER.md](./FINAL_HANDOVER.md) cho tr?ng th?i hi?n h?nh, ma tr?n to?n b? UC-01, file d?ng chung, k?t qu? 70/70 backend +23/23 frontend +16/16 Chrome mock v? b?ng ch?ng production quote4 (GHN21001/GHTK23210). C?c ph?n ph?a d??i gi? nguy?n l?ch s?; kh?ng d?ng c?c m?c ch?a c? credential/ch?a t?ch h?p l?m tr?ng th?i hi?n t?i. Nh?nh b?n giao `feature/quotes-live-integration`; PR6 gi? nguy?n, ch?a m? PR t?ch h?p, ch?a merge.

# GHTK — hai rate production hợp lệ trong cùng quote

12/12/2026, branch `feature/quotes-live-integration`. Không thay code GHN trong lượt xử lý này. Không commit/push, không sửa PR6, schema, OpenAPI hoặc Auth.

## Đối chiếu payload và tài liệu

Nguồn đọc trực tiếp: [VN](https://api.ghtk.vn/docs/submit-order/calculate-shipping-fee/), [EN](https://api.ghtk.vn/en/docs/submit-order/calculate-shipping-fee/), [Pro §3.2](https://pro-docs.ghtk.vn/3-shipping_api/#32-calculate-shipping-fee-api).

- Method/path: GET `/services/shipment/fee`.
- `pick_province`, `province`: tên khu vực từ mapping, không truyền mã GHN/VietGo vào GHTK.
- `pick_district`, `district`: EN bắt buộc, VN tùy chọn. Gửi tên đã đối chiếu; không bỏ district chỉ vì VN đánh dấu optional. Nội thành test dùng `Thủ Đức`.
- `pick_ward`, `ward`: VN bắt buộc, EN tùy chọn. Gửi `Phường Thủ Đức`, đã đối chiếu kho/endpoint địa chỉ hãng.
- `pick_address_id`: ID từ chính tài khoản qua list_pick_add. ID-only trước đó không thành công; ID kèm trường địa chỉ đầy đủ trên tuyến nội thành thành công. Không đưa ID sang GHN. Adapter chỉ dùng ID nếu mã vùng và hash địa chỉ sender trùng chính xác bản ghi kho; không chọn kho khác chỉ vì cùng phường.
- `pick_address`, `address`: giữ nguyên địa chỉ chi tiết của sender/receiver. `pick_street`, `street` tách riêng khi tên đường có trong danh mục công khai đã xác minh; không chuyển cả địa chỉ thành tên đường hoặc đoán ward/district từ text tự do.
- `weight=500` gram, `value=200000` VND, `transport=road`. Không gửi field Booking/COD/payer giả vào fee API. Kích thước20×15×10cm giữ trong QuoteInput/DB và gửi đúng GHN; fee express GHTK dùng các tham số đã xác minh, không tự chế trường kích thước.
- Header Token từ backend.env; tài khoản này đã trả thành công khi không có X-Client-Source. Chỉ thêm header khi được cấp partner code, không dùng token giả làm code.

## Kho và mapping thực tế

list_pick_add trả1 kho đăng ký, vùng Thủ Đức. Đã thử ID của kho đó gửi **lại GHTK** kèm payload đầy đủ: delivery=true, fee23210. Không gửi địa chỉ kho riêng sang GHN. Raw địa chỉ kho không ghi vào source/log; local catalog chỉ lưu fingerprint/ID ngoài Git.

getAddressLevel4 nội thành trả220 địa chỉ công khai; có Võ Văn Ngân và Đặng Văn Bi. GHN v3 xác nhận Thủ Đức ward_id1003580 thuộc province1000001, active. Catalog sử dụng namespace `ghn-v3:` công khai nguồn, không coi là mã quốc gia. Không suy ward mới bằng mã cũ; district GHTK vẫn là mapping riêng.

Tuyến so sánh dùng **hai đường công khai khác nhau**, cả hai payload cùng điểm gửi Võ Văn Ngân và cùng điểm nhận Đặng Văn Bi, đều Phường Thủ Đức. Không giả định hai kho đăng ký tương đương; API Get Shop GHN vẫn chưa cung cấp metadata địa chỉ kho đầy đủ. Quote sử dụng explicit pickup/delivery người kiểm thử đã chọn.

## Phí và normalization có căn cứ

Tài liệu Pro §3.2 cho chính endpoint fee phân biệt `fee.fee` (tổng) và `fee.ship_fee_only` (cước riêng), insurance và extFees. Response production có đúng shape này:

- GHTK delivery=true; ship_fee_only22000; insurance_fee0; extFees short_exp1210; **fee23210**.
- Adapter lấy trực tiếp totalFeeVnd từ fee.fee, shippingFeeVnd từ ship_fee_only. **Không cộng extFees vào tổng lần nữa** và không tính tổng bằng phép cộng.
- Không có field phụ phí tổng hợp được chốt nên surcharge vẫn null; insurance ánh xạ serviceFee0; feeDataStatusPARTIAL nhưng total có nguồn rõ. ETA null vì không có response ETA được công bố/nhận về.
- Shape cũ không có ship_fee_only vẫn giữ xử lý bảo thủ; không tự áp dụng nghĩa tổng khi response không đủ căn cứ. Không dùng config override ghtkInclusiveFeeEvidence cho lần chạy này.

## Kết quả live cùng shipment

Võ Văn Ngân→Đặng Văn Bi, Phường Thủ Đức; quần áo500g,20×15×10cm, khai giá200000, COD0, SHOP trả phí.

- GHN HTTP200/code200; **total21001VND**, SUCCESS.
- GHTK HTTP200/success=true/delivery=true; **total23210VND**, SUCCESS.
- Main route POST201: **quoteId3**, rateId3GHN và rateId4GHTK. Hai attemptisMock=false. Không mock mạng/response trong bài browser live.
- PostgreSQL request/parcel/item/2attempts/2rates; GET200, ownership trùng phiênUSER, tiền string/BigInt khớp UI/GET/DB; cả hai rate selectable, expiry<=15phút. Không có shipment tham chiếu hai rate này.
- Đã chọn lần lượt GHN/GHTK trên UI qua callback. Ảnh cuối hiển thị “Đã chọn GHTK”, quoteId3/rateId4; không gọi API Booking.
- Mobile390px không tràn ngang sau khi layout ổn định. Shared layout còn nhãn prototype/Demo lịch sử; banner Quotes ghi rõ carrier thật và phiên xác thực kiểm thử. Không đổi Design System.

## Bằng chứng mới

- [Trace hai adapter thật](./evidence/production-two-carriers-comparison.txt), exit0: hai rate có tổng phí hợp lệ.
- [DB/GET proof](./evidence/production-two-carriers-postgres-proof.json).
- [Browser result](../../../../frontend/src/features/quotes/evidence/production-live/two-carriers/browser-result.json), [hai hãng đồng thời](../../../../frontend/src/features/quotes/evidence/production-live/two-carriers/requested-live-result.png), [chọn GHTK](../../../../frontend/src/features/quotes/evidence/production-live/two-carriers/selected-ghtk-live.png), [mobile](../../../../frontend/src/features/quotes/evidence/production-live/two-carriers/two-carriers-mobile.png).
- [20/20 adapter+HTTP regression](./evidence/ghtk-comparison-regression.txt), gồm tổng trực tiếp, thiếu phí/ETA, exact-match kho, street/fulladdress, token-only và delivery=false vẫnNO_SERVICE.
- [23/23 frontend](../../../../frontend/src/features/quotes/evidence/production-live/two-carriers/frontend-regression.txt); typecheck hai phía, backend build và lint feature/router đạt trên Node24.24.0 portable. Frontend source nghiệp vụ không đổi trong lượt này; bản build trước đó vẫn được giữ, không tuyên bố chạy build frontend mới.

## Trạng thái và localhost

**Đạt mục tiêu có ít nhất một tuyến so sánh hai tổng phí live hợp lệ**, không phải nghiệm thu toàn bộ hệ thống. Link `http://127.0.0.1:5181/app/tao-van-don`; reload để nạp tuyến nội thành. Phiên USER kiểm thử ngắn hạn giữ JWT/RolesGuard/ownership, bearer chỉmemory; hết hạn **11:56:29 ngày12/12/2026 Asia/Saigon**, tự dừng/dọn như cơ chế đã được người dùng cho phép. Chưa là Auth login E2E, chưa ghép BookingFlow.

Thủ Đức→Đồng Khởi/Trấn Biên trước đó vẫndelivery=false; không đổi cờ hoặc kết luận hãng ngừng giao toàn tuyến. Kết quả nội thành không thay thế/xóa log tuyến cũ. Kho GHN/GHTK tương đương, catalog toàn quốc và mapping Trấn Biên vẫn cần xác minh tiếp nếu mở rộng phạm vi.
