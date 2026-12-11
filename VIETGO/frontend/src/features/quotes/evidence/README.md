# Bằng chứng nghiệm thu Quotes — 11/12/2026

Chrome 158.0.8127.108 thực, headless, Windows. [Kết quả machine-readable](./browser-results.json). Dữ liệu liên hệ là fixture synthetic, mọi ảnh ghi rõ Mock/Demo và không phải carrier thật. 12 tình huống và 12 PNG; không có pageerror.

| Tiêu chí | Bằng chứng | Kết quả/giới hạn |
| --- | --- | --- |
| Responsive 375/768/1440 | [375](./form-375.png), [768](./form-768.png), [1440](./form-1440.png) | Không tràn ngang toàn trang; form chuyển một/hai cột |
| Validation thật/focus | [validation](./validation.png) | 10 field required báo lỗi; focus sender.name; không render quote |
| Loading và khóa submit | [loading](./loading.png) | Có spinner; nút submit disabled trong khi promise chờ |
| Partial success + phí/ETA thiếu | [mobile](./partial-375.png), [tablet](./partial-768.png), [desktop](./partial-1440.png) | GHN có rate, GHTK FAILED; giá thiếu ghi Chưa có dữ liệu, ETA không đoán; rate invalid disabled |
| Hết hạn và lấy báo giá mới | [expired](./expired.png) | Từ enabled sang disabled khi expiry đến; thao tác quote lại tạo rate selectable mới |
| Không có dịch vụ | [no service](./no-service.png) | Không có nút chọn; khác trạng thái technical error |
| Hai hãng lỗi | [error](./carriers-error.png) | Banner 503, không có lựa chọn, không silent fallback |
| Callback Booking | [callback](./booking-callback.png) | Nhận quoteId + rateId + mock flag; sửa COD sau quote khóa lựa chọn |

Scenario partial/loading/expiry/error được tái tạo bằng **service double chỉ trong page browser test** và chạy ở mock mode; không có mock success trong API mode production. Browser test không chứng minh carrier thật hoặc end-to-end frontend→backend. Backend được kiểm tra riêng qua real HTTP và PostgreSQL thật trong [backend-results.txt](../../../../../backend/src/modules/quotes/evidence/backend-results.txt).

Chưa thực hiện screen reader/Firefox/Edge hoặc chụp ảnh trong layout ứng dụng tích hợp; router dùng chung vẫn placeholder theo phạm vi không sửa. UI giữ nguyên Design System và stylesheet chung.
