> **B?n giao cu?i 12/12/2026:** xem [FINAL_HANDOVER.md](./FINAL_HANDOVER.md) cho tr?ng th?i hi?n h?nh, ma tr?n to?n b? UC-01, file d?ng chung, k?t qu? 70/70 backend +23/23 frontend +16/16 Chrome mock v? b?ng ch?ng production quote4 (GHN21001/GHTK23210). C?c ph?n ph?a d??i gi? nguy?n l?ch s?; kh?ng d?ng c?c m?c ch?a c? credential/ch?a t?ch h?p l?m tr?ng th?i hi?n t?i. Nh?nh b?n giao `feature/quotes-live-integration`; PR6 gi? nguy?n, ch?a m? PR t?ch h?p, ch?a merge.

# Lần chạy production API thật — 12/12/2026

Branch local `feature/quotes-live-integration`; chưa commit/push, PR6 giữ nguyên. Kết quả này thay thế trạng thái “chưa có credential” trong các mục khảo sát trước, không thay log lịch sử.

## Cập nhật có Đường Đồng Khởi — 11:27 ngày12/12

Người dùng bổ sung đường nhận; đã gọi lại đúng `Đường Đồng Khởi, Phường Trấn Biên, Đồng Nai`, giữ nguyên kiện/payer/COD. GHN vẫn31501VND; GHTK vẫnNO_SERVICE từ delivery=false. Đã submit lại qua Chrome/API thật, POST201/GET200, **quoteId2/rateId2**, chọnGHN; DBreceiver_address khớp tên đường mới, phí khớp HTTP/UI, attemptsSUCCESS/NO_SERVICE,isMock=false; shipments có rateId2=0, không tạo Booking. [Trace](./evidence/production-dong-khoi-comparison.txt), [DB proof](./evidence/production-dong-khoi-postgres-proof.json), [browser output](../../../../frontend/src/features/quotes/evidence/production-live/dong-khoi/browser-result.json), [ảnh kết quả](../../../../frontend/src/features/quotes/evidence/production-live/dong-khoi/requested-live-result.png), [ảnh lựa chọn](../../../../frontend/src/features/quotes/evidence/production-live/dong-khoi/selected-ghn-live.png).

Localhost5181 đã nạp input mới. Phiên USER kiểm thử hiện hết hạn **11:41:59 Asia/Saigon ngày12/12/2026**, bearer chỉmemory; reload trang lấy phiên hiện hành. Không coi GHTKkhôngphụcvụtoàntuyến từ payload hiện tại; cần hãng xác nhận mapping/phạm vi giao. Các kết quả quoteId1 bên dưới giữ làm lịch sử trước khi có tên đường.

## Kết nối và địa chỉ

- GHN Get Shop HTTP200/code200, tìm thấy ShopId6834640, active và trùng cấu hình. Sau khi người dùng báo cập nhật kho, API vẫn trả address/address_v2 rỗng, district_id/ward_id_v2/province_id_v2=0. Chưa xác minh được điểm lấy GHN hoặc hai kho cùng địa chỉ. Không kết luận cập nhật trên portal đã đồng bộ API.
- GHTK list_pick_add HTTP200/success=true, có1 kho, phần hành chính Phường Thủ Đức, TP Hồ Chí Minh. Không ghi tên/điện thoại/địa chỉ chi tiết kho vào artifact. Token-only được endpoint kho và fee chấp nhận; PARTNER_CODE gửi khi có, không còn bắt buộc giả định trước request.
- GHN v3 production xác nhận active: Hồ Chí Minh `_id=1000001`, Thủ Đức `_id=1003580`; Đồng Nai `_id=1000006`, Trấn Biên `_id=1006140`; Hà Nội `_id=1000000`, Ba Đình `_id=1003430` cho tuyến khảo sát bổ sung.
- Catalog local dùng mã có namespace `ghn-v3:<id>`, công khai nguồn GHN, không coi là mã quốc gia hoặc suy mã carrier trực tiếp từ mã VietGo. Mapper vẫn nhận QuoteInput string như contract; không đổi schema/snapshot. Catalog này có3 khu vực đã khảo sát, chưa là danh mục toàn quốc.
- GHTK cần district theo hành vi fee thực tế. Đã đối chiếu danh mục cũ GHN: Thành Phố Thủ Đức/Quận Thủ Đức, Thành phố Biên Hòa. Mapping tên GHTK là bước riêng; delivery=false tại Trấn Biên vẫn cần xác minh chi tiết địa chỉ/phía hãng, không chứng minh hãng không phục vụ toàn tuyến vật lý.

## Tuyến người dùng yêu cầu

Gửi Phường Thủ Đức, TP.HCM → nhận Phường Trấn Biên, Đồng Nai. Quần áo500g,20×15×10cm, khai giá200000 VND, COD0, payerSHOP. Địa chỉ thử chỉ gồm phường/tỉnh người dùng cung cấp; không lấy địa chỉ kho GHTK gửi sang GHN.

- GHN available-services HTTP200/code200: loại2 Hàng nhẹ và5 Hàng nặng. Fee HTTP200/code200: **total31501 VND**, service_fee31501. Dùng loại2, không hardcode giá. Các trường surcharge/service tổng hợp không đủ căn cứ vẫn null; ETA null vì chưa có dữ liệu leadtime cho mapping mới.
- GHTK fee HTTP200/success=true nhưng **delivery=false**; raw fee.fee31650, insurance_fee0, extFees short_exp1650. Đây là dữ liệu chẩn đoán của phản hồi không khả dụng, không phải rate có thể chọn. Không tự cộng hoặc suy ra tổng phí. Adapter trả NO_SERVICE/rates=[], không lưu một rate giả là khả dụng.
- Thử tên đầy đủ district từ catalog cũ vẫn delivery=false. Dùng pick_address_id của chính kho GHTK trả success=false; không dùng nó thay tùy tiện sender. getAddressLevel4 trả success=true/249 địa chỉ công khai, chưa giải quyết đủ khả năng giao tại địa chỉ người dùng. Cần thêm tên đường hoặc xác nhận mapping của hãng; không đoán phường cũ của người nhận.
- Tuyến khảo sát phụ Thủ Đức→Ba Đình với địa chỉ đường công khai và khai giá100000: GHN total34000; GHTK fee28485, delivery=true khi có district, total chưa xác minh. Kết quả phụ này không được dùng thay kết quả tuyến Trấn Biên và không coi là hai tổng phí so sánh được.

## Main route, xác thực, DB và lựa chọn

- Frontend `http://127.0.0.1:5181/app/tao-van-don`, API mode; Backend thật localhost3022.
- Phiên USER **kiểm thử cục bộ được người dùng cho phép**, issuer vietgo/audience vietgo-api, TTL900 giây; user phát triển có sẵn, không sửa Auth, không bỏ guard. Broker chỉ127.0.0.1:3031, Origin chính xác5181; request không Origin hoặc Origin khác trả403; Origin đúng trả200. Bearer chỉ trong memory, no-store, không source/file/localStorage. UI chỉ nạp broker trong ViteDEV; production không thể bật bằng biến cấu hình này. Broker tự dừng sau15 phút, UI bỏ provider khi hết hạn/unmount; chưa phải Auth login E2E.
- Chrome submit thật POST201, quoteId`1`, GET200, rateId`1` GHN, ownership khớp user của phiên kiểm thử. PostgreSQL có request/parcel/item/2attempts/1rate; GHNSUCCESS và GHTKNO_SERVICE, is_mock=false. PhíDB31501 bằng HTTP và UI, hết hạn<=15phút.
- Đã click chọn rateGHN trên giao diện, callback hiển thị lựa chọn; không có request `/shipments/bookings`, không tạo vận đơn/thu tiền. BookingFlow vẫn chờ tích hợp.
- Một lần quản trị catalog DB phát triển riêng đã tạo2 mapping dịch vụ GHN-TYPE-2/GHTK-ROAD từ API đã kiểm tra. QuotesService vẫn chỉ đọc carrier_services, không upsert; không sửa schema/migration/seed foundation, không ghi đè service cũ.

## Bằng chứng và kiểm thử

- [Trace từ chính hai adapter production](./evidence/production-carrier-comparison.txt): available-services/fee GHN và fee GHTK thật; không mock mạng. Exit2 của compare biểu thị chưa có hai rate khả dụng, không phải test giả thành công.
- [DB/GET proof](./evidence/production-postgres-proof.json): exact input dimensions/value, statuses, fee, ownership, expiry và linkage.
- [Browser output](../../../../frontend/src/features/quotes/evidence/production-live/browser-result.json), [form](../../../../frontend/src/features/quotes/evidence/production-live/requested-form.png), [kết quả](../../../../frontend/src/features/quotes/evidence/production-live/requested-live-result.png), [đã chọn GHN](../../../../frontend/src/features/quotes/evidence/production-live/selected-ghn-live.png).
- Regression mới: [16/16 adapter+HTTP](./evidence/production-regression.txt), [23/23 frontend](../../../../frontend/src/features/quotes/evidence/production-live/frontend-regression.txt); backend/frontend typecheck đạt, frontend lint feature/router đạt, [build frontend](../../../../frontend/src/features/quotes/evidence/production-live/build.txt) đạt với cảnh báo bundle lớn. Node24.24.0 portable. Không gọi bộ test double thành production acceptance; không tuyên bố chạy lại toàn bộ60 backend trong lượt này.

## Chưa đạt

Hai rate hợp lệ trên tuyến yêu cầu; mapping/khả năng giao GHTK tại địa chỉ nhận chi tiết; tổng phí GHTK; tính tương đương kho GHN/GHTK; Auth login chính thức; BookingFlow. Hiện là **partial live integration**: cả hai API đã gọi thật, GHN có rate chọn được, GHTK trả NO_SERVICE cho payload hiện tại.

Automatic approval review đã chặn một lệnh dự kiến gửi địa chỉ kho GHTK sang GHN khi chưa có ủy quyền rõ; lệnh không chạy. Các lần báo giá sau dùng địa chỉ hành chính/đường công khai hoặc chính kho GHTK gửi lại GHTK, không chia sẻ kho riêng giữa hãng.
