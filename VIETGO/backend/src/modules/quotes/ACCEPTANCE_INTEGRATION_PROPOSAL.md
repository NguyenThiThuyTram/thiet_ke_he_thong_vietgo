# Đề xuất tích hợp theo quyết định mới — cần Trâm duyệt, chưa triển khai shared code

Ngày13/12/2026; PR10, main1839143, Booking Giangb2efb07 không đổi sau fetch. Không thấy nhánh tracking riêng mới trên origin hiện truy cập được. Main TrackingService hiện hỗ trợ dữ liệu nội bộ/Demo; real getTracking/createBooking ở adapter vẫn kế thừa UnavailableCarrierAdapter. Không coi việc đọc source là phối hợp đã được thành viên xác nhận.

## Quyết định đã được nhóm trưởng chốt

GHN/GHTK Production chỉ báo giá và so sánh; tạo/tra cứu/cập nhật/hủy vận đơn chỉ GHN Sandbox trong phạm vi API cung cấp. GHTK Sandbox **ngoài phạm vi nghiệm thu**, OTP401 chỉ còn là ghi chú lịch sử, không còn blocker của phạm vi mới. Demo độc lập vẫn giữ nguyên.

## Điểm cần duyệt trước khi nối Booking

1. **Trâm — binding môi trường theo nghiệp vụ.** EnvService/CarrierIntegrationModule hiện một base/token cho mỗi hãng; không được thay host Production đang phục vụ getRates thành Sandbox rồi coi rate cũ hợp lệ. Đề nghị cấu hình riêng quote-production và shipment-ghn-sandbox, tách token/ShopId/catalog, host allowlist chính xác; GHTK không có capability Booking trong acceptance. Không đưa credential lên frontend. Thay đổi shared adapter/config cần Trâm duyệt và phân công Giang/Nghi, lượt Quotes này chưa sửa.
2. **Trâm — nguồn môi trường bền vững và truy vết.** Rates/QuoteAttempts hiện không lưu environment; BookingInput chỉ có rateId/bookingKey/occurrenceId, không đủ chứng minh rate đó thuộc Sandbox. Đề nghị duyệt metadata môi trường gắn quote/rate và liên kết handoff server-side: owner, sourceProductionQuoteId/rateId, targetSandboxQuoteId/rateId, hai snapshot bất biến, version mapping/catalog, thời hạn và thời điểm người dùng xác nhận. Cần thiết kế bảng/field/DTO/error status do Trâm chốt; chưa tự thêm schema/migration/OpenAPI. Không dùng carrier_rate_id/error_message/occurrenceId để nhét metadata, không chỉ dựa vào sessionStorage hoặc header client tự khai.
3. **Giang — guard trước tác động DB/hãng.** Trong acceptance, backend từ chối GHTK Booking trước repository.prepare và trước tạo row PENDING/attempt; từ chối mọi rate Production (kể cả GHN), thiếu environment, môi trường không rõ hoặc token/ShopId/catalog không khớp. Idempotent replay vẫn kiểm tra owner/binding. Quote-only harness hiện chặn tất cả Booking bằng403, nhưng đây không phải guard đã nối vào module Booking chính thức. HTTP code/error contract shared cần nhóm chốt, không dùng mã harness để tự sửa OpenAPI.
4. **Yến Nhi + Giang — requote Sandbox và xác nhận riêng.** Giữ nguyên Production quote/rate. Tra địa chỉ từ API Sandbox, kho UIT phải được chủ kho xác nhận; service phải lấy lại từ available-services theo tuyến. Giữ đúng gram/cm/COD/giá trị/payer/items; thay mã địa chỉ/service chỉ qua crosswalk có bằng chứng tương đương vị trí. Lấy quote Sandbox mới, lưu rate mới, hiển thị cả giá Production và giá Sandbox, yêu cầu xác nhận riêng. Rate nguồn/đích hết hạn, input thay đổi hoặc thuộc user khác thì vô hiệu hóa handoff và requote. Không chuyển tiếp source rateId trực tiếp vào Booking Sandbox.
5. **Giang — createBooking/cancel.** Chỉ dispatch bằng profile GHN Sandbox đã xác minh, kiểm tra lại service/shop/warehouse và rate environment tại thời điểm gửi. Cùng bookingKey chỉ một vận đơn; timeout/UNKNOWN không retry mù, cần tra cứu hãng trước quyết định. Chỉ PASS khi có mã GHN Sandbox thực, DB/GET/UI khớp. Không tự gắn mã DEMO thành mã Sandbox.
6. **Nghi — tracking/COD.** Tra cứu đúng carrierTrackingCode của Shipment có binding GHN Sandbox; không suy môi trường từ hình dạng mã đơn. Mapping trạng thái và lịch sử có căn cứ từ hãng. DELIVERED không đồng nghĩa đã thu/đối soát COD; giữ unknown/null nếu hãng chưa cung cấp. Không gọi tracking/COD/cancel Production trong acceptance. Ghi rõ thao tác Sandbox nào hãng không hỗ trợ, không giả lập SUCCESS.

## Tiêu chí để mở khóa nút GHN

Chỉ sau khi các quyết định trên được duyệt và shared backend sẵn sàng: token Sandbox mới, kho/crosswalk/service xác minh theo tuyến, target rate Sandbox còn hạn và ownership đúng, liên kết hai quote lưu bền vững, UI hiển thị phí Sandbox và người dùng xác nhận. Hiện chưa đủ nên UI fail-closed “Chờ xác minh Sandbox”; không cung cấp flag frontend tự mở khóa. Nút GHTK “Chỉ báo giá” luôn bị khóa trong acceptance.

## Bằng chứng hiện có và phần chưa đạt

- Production quote11/rates19–20: GHN21001/GHTK23210; POST201/GET200, UI có giới hạn, trực tiếp gọi local backend với cả hai rate bị403. DB kiểm tra riêng trong acceptance-scope-postgres.json. Đây là test quote-only harness, chưa phải Booking service guard của Giang.
- GHN Sandbox cũ: Shop246323 active, district3695/ward90737 Linh Trung, service53320/type2, fee20900 cho500g cùng phường. Không hardcode cho tuyến mới. Token đã lộ trong chat cần rotate; lượt cập nhật này không gọi lại Sandbox bằng token cũ.
- UIT: API xác minh mã Linh Trung, chưa độc lập xác minh vị trí đường/khác nhãn Linh Xuân. Không tái sử dụng catalog Production như catalog Sandbox.
- Booking Sandbox/mã hãng/tracking/COD/hủy: **NOT_TESTED**, cần Giang/Nghi/Trâm như trên; không còn chờ GHTK Sandbox.
