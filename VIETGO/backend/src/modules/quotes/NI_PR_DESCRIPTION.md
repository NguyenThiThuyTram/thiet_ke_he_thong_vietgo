# NI01–NI07: Sandbox validation and safe Quotes → Booking handover

## Phạm vi mới của Trâm — hiện hành

Production Quotes GHN/GHTK; thao tác vận đơn chỉ GHN Sandbox. GHTK Sandbox ngoài phạm vi, không còn blocker. UI acceptance giới hạn GHTK chỉ báo giá, GHN chờ requote/mapping/binding Sandbox hợp lệ; Demo riêng không đổi. Local backend harness chặn cả Booking và tracking/COD/cancel Production; guard chung chờ Giang/Trâm tích hợp. [Đề xuất cần duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md), [ma trận mới](./NI_HANDOVER.md), [ảnh mới](../../../../frontend/src/features/quotes/evidence/ni-acceptance/comparison-production.png), [DB](./evidence/acceptance-scope-postgres.json). Quote11/rates19–20 Production POST201/GET200/DB/UI21001/23210, trực tiếp Booking cả hai rate403, không Shipment. Quotes/backend80/80; Booking Giang17/17 PostgreSQL cô lập/carrier double; frontend59/59. Typecheck/build/lint feature đạt; không nghiệm thu Sandbox Booking/tracking/COD/hủy chưa chạy. Các phần bên dưới là mô tả commit trước, không còn dùng GHTK Sandbox làm điều kiện bắt buộc. Token Sandbox cần rotate; không gọi lại bằng token cũ.

## Lịch sử PR trước quyết định đổi phạm vi

Tiếp tục UC-01 đã được merge qua PR6/7, không viết lại module. Chỉ thay đổi hai thư mục Quotes, không sửa shared source, Auth, Booking, Carrier Adapter, schema, migration hoặc OpenAPI. Base main, head feature/quotes-sandbox-validation.

## Đã thực hiện

- Production fee-only: GHN21001/GHTK23210 cho500g;1kg COD người nhận;5kg lớn GHN66006/GHTK33760;20kg GHN FAILED/GHTK112885. Liên tỉnh Đồng Khởi–Trấn Biên GHN31501/GHTKNO_SERVICE. Không biến lỗi thành thành công, không tạo đơn Production.
- Auth thật → POST Quotes201 → GET200 → chọn rate → Booking confirmation UI; quote10/rates17–18 khớp PostgreSQL/API/UI, expiry<=15phút, không Shipment. Local harness chặn write Booking. Không dùng JWT broker.
- GHN Sandbox account active Shop246323, huyện3695/ward90737 Linh Trung xác minh từ API; available service53320/type2; fee20900 thật. Chưa nghiệm thu vị trí đường UIT hoặc Booking Sandbox. GHN probe độc lập không bị chặn bởi GHTK chưa onboarding.
- Demo cô lập: Auth/HTTP/PostgreSQL thật, carrier Demo hiện có;7 nhóm kiểm thử handoff/snapshot/ownership/idempotency/expiry/null/partial/503/NO_SERVICE; Chrome đăng nhập thật, reload, double-click chỉ1 Booking. Không gọi đây là Sandbox carrier E2E.
- Profiles tách Production/Sandbox/Demo; read-only catalog audit, công cụ secret scan staged/untracked, hướng dẫn Windows/restart/demo, ma trận NI và AC.

## Kiểm thử và bằng chứng

- Backend78/78, fail0/skip0: Quotes/Carrier/PostgreSQL/RepeatBox/Sandbox policy. Frontend Quotes/Booking/API client57/57. Auth kiểm tra trực tiếp HTTP/Chrome.
- Typecheck/build backend/frontend và tools, lint frontend Quotes đạt trên Node24.24.0 portable đúng README; Node hệ thống24.13.0 không đạt. Backend chưa cấu hình lint; Vite cảnh báo bundle>500kB.
- Chrome mock16 scenarios được chạy riêng và ghi nhãn; log đầu trỏ API mode bị guard từ chối giữ nguyên, không coi là test live.
- [NI_HANDOVER và ma trận nghiệm thu](./NI_HANDOVER.md), [NI_PLAN](./NI_PLAN.md), [FINAL_HANDOVER](./FINAL_HANDOVER.md), [Windows runbook](./NI_DEMO_RUNBOOK.md), [LIVE_SETUP](./LIVE_SETUP.md), [ACCEPTANCE](./ACCEPTANCE.md).
- [Log backend](./evidence/ni-current-backend.txt), [tổng hợp](./evidence/ni-current-validation.json), [security](./evidence/ni-current-security.json), [Production matrix](./evidence/ni-production-matrix.json), [liên tỉnh](./evidence/ni-production-interprovince.json), [GHN Sandbox](./evidence/ni-ghn-sandbox.json), [DB Production](./evidence/ni-production-postgres.json), [Demo HTTP](./evidence/ni-handoff-http.json).
- [Browser Production](../../../../frontend/src/features/quotes/evidence/ni-production/browser-result.json), [ảnh so sánh thật](../../../../frontend/src/features/quotes/evidence/ni-production/comparison-production.png), [handoff chưa Booking](../../../../frontend/src/features/quotes/evidence/ni-production/handoff-production-no-booking.png), [Demo browser/ảnh](../../../../frontend/src/features/quotes/evidence/ni-handoff), [Chrome mock](../../../../frontend/src/features/quotes/evidence/ni-current-mock/browser-results.json), [frontend log](../../../../frontend/src/features/quotes/evidence/ni-current-frontend.txt).

## Chưa hoàn tất / cần Trâm–Giang

GHTK Sandbox BLOCKED_EXTERNAL_AUTH: người dùng cung cấp OTP401/Unauthenticated, LogID6b1e06b55b005230, RequestIDaec80fb6-616a-4408-b9aa-20cd3ccfc963; không tự retry signup hoặc bypass. Cần hãng cấp tài khoản/quyền staging. GHN Production metadata kho cũ chưa xác minh lại; UIT Sandbox còn khác nhãn Linh Xuân/Linh Trung và chưa xác minh vị trí đường. Giang chưa có real createBooking adapter trong source hiện tại; Booking Sandbox NOT_TESTED. Catalog chỉ3 phường, chưa toàn quốc; GHN hàng20kg chưa đạt. Không tuyên bố toàn bộ production E2E đã nghiệm thu.

Trâm review catalog/config/base và checklist; Giang xác nhận service/kho/đơn vị/snapshot/expiry/bookingKey trước triển khai Booking staging. Không sửa nghiệp vụ của thành viên khác, không merge/main push/force push/auto-merge. Không commit env/token/PII/build output; các ảnh dùng synthetic identity và đường công khai.
