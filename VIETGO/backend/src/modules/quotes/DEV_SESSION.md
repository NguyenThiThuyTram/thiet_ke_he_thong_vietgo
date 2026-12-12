# Phiên phát triển sau review R02/R03

Đây là công cụ nguồn dành riêng cho máy phát triển, không phải API đăng nhập. Auth/JWT/RolesGuard/ownership của Backend giữ nguyên.

## Cô lập artifact

Broker và policy đã đổi sang `live/local-user-session.mts` và `live/local-session-policy.mts`. Production tsconfig hiện có chỉ lấy `src/**/*.ts`; không module production nào import hai file này. Không sửa tsconfig/package/schema để bật đường tắt. `tsconfig.tools.json` riêng chỉ typecheck công cụ bằng noEmit. Bản dist cũ có thể còn file do TypeScript không dọn output: khi nâng từ commit cũ, xóa đúng `dist/src/modules/quotes/live/local-user-session.js` và `.js.map`, hoặc triển khai từ thư mục build mới. Không copy đè artifact cũ lên production.

Đã kiểm tra cả compiler inputs, danh sách emit thực tế và thư mục dist sau build: không có broker/policy hoặc marker phát JWT thử nghiệm. Xem `evidence/review-hardening-validation.json`.

## Tài khoản được chỉ định

CLI yêu cầu **NODE_ENV=development**, cờ `--local-user-session` và **QUOTES_LOCAL_USER_ID**; thiếu bất kỳ điều kiện nào đều từ chối trước khi cấp JWT. Không có default USER, không tìm USER đầu tiên. ID phải hợp lệ BigInt; DB lookup chính xác `findUnique(user_id)` rồi kiểm tra role USER; tài khoản không tồn tại hoặc không phải USER bị từ chối. DB chỉ localhost.

Phiên nghiệm thu lần này chỉ định tài khoản seed **foundation.customer@example.invalid** có sẵn trong `prisma/seed.ts`: tra đúng tài khoản này để lấy ID rồi đặt env của process. Không tạo/sửa tài khoản, không ghi JWT vào Git hoặc file. Khi dùng tài khoản phát triển khác, người vận hành phải chỉ định ID rõ ràng; không tự chuyển sang tài khoản khác nếu lookup thất bại.

Từ backend với Node >=24.14.1 <25 và dev dependencies:

```powershell
$env:NODE_ENV='development'
$env:QUOTES_LOCAL_USER_ID='<ID tài khoản phát triển đã chỉ định>'
$env:QUOTES_LOCAL_FRONTEND_ORIGIN='http://127.0.0.1:5181'
node --import tsx src/modules/quotes/live/local-user-session.mts --local-user-session --input '<TEMP>/vietgo-quotes-live-local/requested-input.json'
```

Không chạy lệnh broker từ `dist`. Không publish source công cụ làm dịch vụ production. Giới hạn broker: bind127.0.0.1:3031, exact Host/Origin/path, no-store, JWT15phút trong bộ nhớ, tự đóng sau15phút. Sau demo dừng broker/đóng tab; JWT tự hết hạn.

## Quyền sở hữu token provider

- Auth tiếp tục dùng `setAuthTokenProvider` hiện có. Cơ chế chính thức không bị thay bằng tài khoản thử nghiệm.
- Quotes chỉ dùng `installLocalTestTokenProvider` khi slot chưa được đăng ký; nếu Auth đã sở hữu thì từ chối phiên thử nghiệm, không ghi đè và không tự fallback mock.
- `initialInput` phải parse thành công trước khi lấy quyền provider. Response đến sau unmount không được cài provider.
- Disposer so sánh đúng registration đã tạo. Unmount, lỗi load hoặc expiry chỉ thu hồi registration đó; Auth cài sau không bị xóa. Không khôi phục một snapshot Auth cũ có thể đã logout.
- Frontend và API phải localhost trước khi fetch broker. Test provider bị ràng buộc đúng origin API loopback; request sai origin bị chặn trước khi đọc/gửi token. Fetch broker và request dùng token thử nghiệm đều từ chối redirect, tránh chuyển bearer qua Location sang máy khác.
- Provider không lưu token trong localStorage/sessionStorage/source. Production Vite không bật luồng broker DEV.

Test có cả provider chính thức trước/sau, unmount, expiry, parse initialInput lỗi, response đến trễ, URL broker không an toàn và API ngoài localhost. Không coi đây là login E2E qua Auth.
