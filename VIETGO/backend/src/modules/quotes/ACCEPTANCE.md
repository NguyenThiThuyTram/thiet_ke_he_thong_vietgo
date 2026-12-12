# Nghiệm thu UC-01 — bằng chứng ngày 11/12/2026

Kết quả sau review GitHub: [45/45 backend tests, 0 skip](./evidence/review-feedback-backend-results.txt), [18/18 frontend tests](../../../../frontend/src/features/quotes/evidence/review-feedback/frontend-results.json), typecheck/build hai phía và lint frontend đạt. Mã lỗi an toàn được kiểm tra ở POST/GET/DB; whitespace validation đồng bộ, không trim hoặc đổi RepeatBox snapshot; 5 trường hợp thông báo và nhãn tiếng Việt được component-test. Chưa mở PR, chưa merge.
Chrome sau review: [16/16 scenario và 16 ảnh mới](../../../../frontend/src/features/quotes/evidence/review-feedback/README.md); log/ảnh cũ giữ nguyên. Expiry, BigInt, ownership, RepeatBox, concurrency và callback đã chạy regression, không thay HTTP status/API enum.

Kết quả lịch sử tại commit `0f8ab61`: [40/40 backend tests, 0 skip](./evidence/backend-results.txt), 11/11 frontend unit/component/service tests, [12/12 Chrome scenarios](../../../../frontend/src/features/quotes/evidence/browser-results.json). Giữ nguyên log/ảnh lịch sử. PostgreSQL 16.16 và Chrome 158.0.8127.108 thực. Carrier responses trong test được kiểm soát bằng double, không phải API GHN/GHTK live.

| Tiêu chí | Kết quả | Bằng chứng thực tế |
| --- | --- | --- |
| Docker + PostgreSQL 16 | Đạt | [Environment](./evidence/environment-results.txt): Engine 29.4.1, compose healthy, migration up to date; db:seed và db:smoke đã chạy đạt |
| POST /api/v1/quotes | Đạt trong harness độc lập | HTTP 201 qua controller, ValidationPipe, JWT/RBAC, QuotesService và PostgreSQL thật; không sửa AppModule |
| GET /api/v1/quotes/{quoteId} | Đạt trong harness độc lập | HTTP 200 khớp POST, quote người khác 403, ID sai 400, không tồn tại 404; không gia hạn rate cũ |
| rate_requests/parcels/parcel_items/quote_attempts/rates | Đạt | SQL/Prisma read-back kiểm tra user, gram, Decimal 12.34, quantity/code, tiền BigInt, hai attempt và hai rate đúng hãng |
| Timeout ≤10 giây/carrier | Đạt ở port/service | Hai promise treo thực; HTTP về khoảng 10.1 giây gồm DB/HTTP overhead, hai TIMEOUT attempts đã commit; không tuần tự thành 20 giây |
| Partial success | Đạt | GHN fail/GHTK success và ngược lại giữ rate hãng còn lại; [ảnh partial](../../../../frontend/src/features/quotes/evidence/partial-1440.png) |
| Hai hãng lỗi →503 | Đạt | HTTP CARRIERS_UNAVAILABLE; request/parcel/items và FAILED attempts vẫn còn, rates rỗng; gọi adapter foundation thật cũng 503 |
| NO_SERVICE →rates=[] | Đạt | HTTP 201, cả hai NO_SERVICE; [ảnh](../../../../frontend/src/features/quotes/evidence/no-service.png), không nhầm technical error |
| Không suy diễn phí/ETA | Đạt | Phụ phí/ETA null còn nguyên; tiền 9007199254740993 không mất chính xác; thiếu total giữ null và không cho chọn; ảnh partial ghi Chưa có dữ liệu |
| Hiệu lực tối đa 15 phút | Đạt | Read-back expires_at−quoted_at≤900000ms, deadline hãng 60s được giữ; legacy null+quoted_at cũ không khả dụng; [ảnh expired](../../../../frontend/src/features/quotes/evidence/expired.png), browser quote lại chọn được |
| Ownership/JWT/USER | Đạt | HTTP không token/token sai 401, ADMIN 403, USER khác 403, userId thừa trong body 400; auth user lookup từ DB thật |
| BigInt và ID string | Đạt | Input/DB/output giữ 9007199254740993 chính xác; output quote/rate ID string; overflow bị chặn, ID âm seed được unit-test |
| RepeatBox occurrenceId | Đạt trong Quotes | HTTP/DB ownership, draft match, liên kết atomic; carrier thất bại vẫn lưu link; missing/skipped/draft mismatch bị chặn; PENDING/UNKNOWN/SUCCESS đều 409 kể cả shipment_id chưa link |
| Đồng thời Quotes | Đạt | Hai transaction thực cùng bị chặn trên occurrence; pg_stat_activity có hai lock waiters; kết quả 201/409; link chỉ thuộc winner, FK/unique được DB enforce |
| Đồng thời xuyên Booking/RepeatBox | Chờ tích hợp | Quotes lock đã xác minh; code Booking/draft mutation chưa tích hợp phải dùng cùng khóa và xác minh lại snapshot/rate |
| Catalog carrier/service | Đạt | Quotes chỉ đọc, serviceCode không cấu hình bị INVALID_RESPONSE; test xác nhận carrier_services count không tăng |
| Validation/loading/responsive | Đạt trên Chrome | [12 ảnh](../../../../frontend/src/features/quotes/evidence/README.md): 375/768/1440px không overflow; focus field lỗi, spinner và disabled submit |
| Bàn giao Booking | Đạt callback Quotes | Browser thật nhận quoteId/rateId/input/rate/isMock; sửa COD khóa chọn; unavailable/expired không chọn. Không tạo booking và không gọi endpoint booking |
| File chung/secret/generated | Đạt kiểm tra diff | [Git audit](./evidence/git-audit.txt), [manifest](./evidence/changed-files.txt); chỉ hai thư mục Quotes, env/generated/node_modules/dist bị ignore |
| Carrier live/end-to-end ứng dụng | Chưa đạt | GHN/GHTK foundation chưa triển khai; chưa có credential hãng, login UI/token provider và catalog địa chỉ chung. API mode không có fallback success |
| Node theo README | Chưa đạt phiên bản yêu cầu | Check thực tế dùng Node 24.13.0/npm 11.6.2, frontend yêu cầu >=24.14.1 <25; cần nhóm chạy lại trên runtime đã chốt |

Source đã đối chiếu trực tiếp OpenAPI v1.0.0, TEAM_HANDOVER, UC-01 và Integration Contract trong checkout `b665bc4`. Không sửa contract. Khác biệt mô tả D02/D07 về phiên đăng nhập được giải quyết theo D08 C13 (JWT bắt buộc), không tự nới quyền.

Browser scenarios chạy ở mock mode có nhãn, kiểm chứng rendering/interaction thực; không phải frontend→backend end-to-end. Backend integration dùng DB/application thật; carrier double chỉ thay mạng ngoài. Kết quả cũ dùng stub được giữ như smoke test, không dùng để khẳng định persistence hoặc concurrency.

Yến Nhi đã review và cho phép commit/push `feature/quotes` để review trên GitHub; chưa cho phép mở PR hoặc merge. Nhóm trưởng thực hiện các thay đổi file chung được mô tả trong HANDOVER.md trước nghiệm thu toàn hệ thống. Các blocker về Carrier Adapter thật và tích hợp Router/AppModule giữ nguyên.
