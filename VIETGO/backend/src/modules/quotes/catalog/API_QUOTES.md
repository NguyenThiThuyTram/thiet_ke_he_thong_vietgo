# API Quotes UC-01 — chỉ dẫn tích hợp hybrid

Tài liệu tóm tắt implementation hiện có, không đổi OpenAPI/DTO. Backend prefix `/api/v1`; localhost demo3036. JWT hợp lệ, role USER, ownership đều giữ nguyên. Token Auth lấy qua luồng Auth của hệ thống; không phải token hãng, không nhúng vào source.

## POST /api/v1/quotes

Header Authorization Bearer của người dùng; Content-Type application/json. Body theo `quote-input.dto.ts`: sender/receiver gồm name, phone, address, provinceCode, wardCode; parcel gồm weightGrams, description?, lengthCm?, widthCm?, heightCm?, declaredValue?, items?; payer SHOP/RECEIVER; codAmount chuỗi số nguyên; occurrenceId chuỗi ID tùy chọn.

```json
{
  "sender": { "name": "<tên gửi>", "phone": "<số di động VN hợp lệ>", "address": "<đường/địa chỉ được phép dùng>", "provinceCode": "<mã sb-n-p từ catalog>", "wardCode": "<mã sb-n-w thuộc tỉnh đó>" },
  "receiver": { "name": "<tên nhận>", "phone": "<số di động VN hợp lệ>", "address": "<đường/địa chỉ được phép dùng>", "provinceCode": "<mã sb-n-p từ catalog>", "wardCode": "<mã sb-n-w thuộc tỉnh đó>" },
  "parcel": { "description": "Quần áo", "weightGrams": 500, "lengthCm": 20, "widthCm": 15, "heightCm": 10, "declaredValue": "200000", "items": [] },
  "payer": "SHOP",
  "codAmount": "0"
}
```

Đây là template, cần thay placeholder; chọn mã từ catalog hybrid đã có, không nhập mã GHN Production hoặc đoán mã. Không trim/đổi snapshot RepeatBox. Nếu có occurrenceId, Quotes kiểm tra ownership, snapshot, trạng thái và transaction liên kết kỳ gửi theo contract hiện có.

HTTP201 có thể gồm partial success hoặc không có dịch vụ. Hai hãng FAILED/TIMEOUT trả503 CARRIERS_UNAVAILABLE, không giả lập thành công. Attempt giữ enum SUCCESS/NO_SERVICE/FAILED/TIMEOUT và mã lỗi an toàn; rate không có dịch vụ không được tạo từ delivery=false. Resolver không xác minh được địa chỉ được phân biệt bằng mã lỗi, không đoán crosswalk.

## GET /api/v1/quotes/{quoteId}

HTTP200 đọc lại quote, attempts và rates của chính chủ; không gọi hãng để gia hạn. QuoteId/rateId và VND là string; tiền/ID DB dùng BigInt. 401 chưa xác thực,403 sai role/chủ sở hữu,404 quote/kỳ không tồn tại,400 validation sai,422 quy tắc nghiệp vụ,409 tranh chấp/trạng thái RepeatBox,503 hai hãng không khả dụng. Không thay HTTP theo giao diện.

Rates giữ carrier/serviceCode/serviceName, shippingFee/surchargeFee/serviceFee/totalFee (string hoặc null), feeDataStatus, ETA nullable, quotedAt/expiresAt, isAvailable. Không tự cộng phí thiếu; GHTK Production totalFee từ fee.fee, extFees chỉ hiển thị đúng breakdown. GHN Sandbox dùng service53320/type2 lấy độc lập; mã nội bộ GHN-SB-53320. Deadline transport9500ms trong trần Quotes10s; rate hiệu lực tối đa15phút, GET không gia hạn. Phải lấy báo giá mới khi đổi input/hết hạn.

## Handoff, không tạo Booking

Callback sẵn có chuyển quoteId/rateId/rate/input/isMock theo contract của frontend; không đổi callback hoặc module Booking trong PR này. Runtime quote-only chặn POST Booking của cả hai hãng. Giang/Trâm chịu trách nhiệm nối BookingFlow và kiểm tra lại ownership/expiry/input ở server trước các nghiệp vụ tiếp theo. Không dùng rate Production cho Booking Sandbox, không tạo vận đơn để thử báo giá.

Catalog backend: `hybrid.snapshot.json`; public frontend: `src/features/quotes/hybrid.snapshot.json`. Môi trường GHN SANDBOX/GHTK PRODUCTION, cả hai cùng phục vụ input địa chỉ từ profile này, GHTK dùng parse-address chính thức đã hoàn thiện. Legacy Sandbox chưa xác minh và catalog không bảo đảm GHTK phục vụ mọi tuyến.
