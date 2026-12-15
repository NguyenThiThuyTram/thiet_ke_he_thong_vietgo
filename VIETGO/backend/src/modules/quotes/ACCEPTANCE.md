> UC01 close: [latest scope/results](./FINAL_REVIEW.md).87/87 affected backend,61/61 affected frontend; quote1291892ms, GHN Sandbox20900VND. Earlier full-suite results below are historical.

> Current PR #11 final implementation (2026-12-14): [FINAL_REVIEW.md](./FINAL_REVIEW.md). Backend98/98, frontend73/73;21 production quote records matched. GHTK3->6 static mappings plus approved runtime resolver. Booking remains2pass8fail2cancelled. Four approved shared integration files changed; all older notes below are historical.

> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

> **Quyết định hiện hành của Trâm:** Production GHN/GHTK chỉ báo giá; Booking/tracking/COD/hủy chỉ GHN Sandbox khi đủ điều kiện. GHTK Sandbox ngoài phạm vi, không còn blocker nghiệm thu. [Ma trận hiện hành](./NI_HANDOVER.md), [đề xuất cần duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md), [runbook](./NI_DEMO_RUNBOOK.md). Quote11/rates19–20 Production POST/GET/DB/UI21001/23210; GHTK UI khóa, GHN chờ Sandbox hợp lệ. Backend local harness từ chối Booking cả hai rate403; guard hệ thống chung chưa tích hợp. Booking Sandbox/mã vận đơn/tracking/COD/hủy NOT_TESTED. Các phần bên dưới giữ làm lịch sử, không phải toàn bộ điều kiện nghiệm thu mới đã PASS.

> **B?n giao cu?i 12/12/2026:** xem [FINAL_HANDOVER.md](./FINAL_HANDOVER.md) cho tr?ng th?i hi?n h?nh, ma tr?n to?n b? UC-01, file d?ng chung, k?t qu? 70/70 backend +23/23 frontend +16/16 Chrome mock v? b?ng ch?ng production quote4 (GHN21001/GHTK23210). C?c ph?n ph?a d??i gi? nguy?n l?ch s?; kh?ng d?ng c?c m?c ch?a c? credential/ch?a t?ch h?p l?m tr?ng th?i hi?n t?i. Nh?nh b?n giao `feature/quotes-live-integration`; PR6 gi? nguy?n, ch?a m? PR t?ch h?p, ch?a merge.

# Nghiệm thu UC-01 — bằng chứng ngày 11/12/2026

## Đạt hai báo giá production cùng tuyến — 12/12/2026

[Bằng chứng GHTK và đối chiếu đủ tiêu chí](./GHTK_LIVE_VERIFICATION.md): quoteId3 có GHN21001VND(rate3), GHTK23210VND(rate4), cả haidelivery/availability hợp lệ; haiSUCCESS,isMock=false. POST201/GET200 và DB/UI khớp, expiry<=15phút, callback chọn cả hai không tạoBooking. 20/20adapter+HTTP regression và23/23frontend đạt. **Đạt mục tiêu một tuyến so sánh live**, không tuyên bố AuthloginE2E/BookingFlow hoặc catalog toànquốc hoàn tất. TuyếnTrấnBiên vẫnNO_SERVICE theo response cũ; log không sửa. Xem ảnh và DBproof trong báo cáo mới; các blocker tổngGHTK/credential bên dưới thuộc lịch sử.

## Production live mới nhất — 12/12/2026

Sau khi bổ sung Đường Đồng Khởi: [quoteId2/rateId2 và DBproof](./evidence/production-dong-khoi-postgres-proof.json), GHN31501VND/GHTKNO_SERVICE; POST201/GET200 và lựa chọnGHN trênUI, bookingsForSelectedRate=0. [Ảnh mới nhất](../../../../frontend/src/features/quotes/evidence/production-live/dong-khoi/requested-live-result.png). Chưa đạt hai rate khả dụng; xem báo cáo live để phân biệt quoteId1 trước đó.

Đạt: kết nối đọc tài khoản hai hãng; GHN quote thật31501VND; POST201/GET200, quoteId1/rateId1, DB phí khớp HTTP/UI, USER test session qua guard/ownership, callback chọn GHN không gọi Booking. GHTK HTTP200/success=true nhưng delivery=false cho tuyến Thủ Đức→Trấn Biên: NO_SERVICE, không giả rate. **Partial live**, chưa đạt hai rate hợp lệ. KhoGHN API vẫn địa chỉ/mã rỗng nên chưa xác minh kho tương đương. Xem [báo cáo/bằng chứng đầy đủ](./PRODUCTION_LIVE_RUN.md). Targeted regression16/16 backend+23/23 frontend, typecheck hai phía/frontend build+lint đạt. Bộ60 backend trước đó không được tuyên bố chạy lại ở lượt này. Credential đã có; Auth E2E/Booking/tổngGHTK/mappingreceiver vẫn mở.

## Kết quả branch tích hợp — 12/12/2026

- getRates GHN/GHTK, mapping resolver/config, AppModule/router: đã triển khai trên `feature/quotes-live-integration`, chưa commit/push; PR6 không thay đổi. Không còn chờ quyền sửa shared code.
- Backend60/60 business tests: [37/37 compiled unit/HTTP/adapter](./evidence/live-integration-compiled-tests.txt), [23/23 PostgreSQL gồm22 tình huống con + parent](./evidence/live-integration-postgres-final.txt). Sau điều chỉnh margin deadline: [15/15 adapter + HTTP qua tsx](./evidence/live-adapter-http-final.txt). JWT test fixture là credential kiểm thử nội bộ, không phải đăng nhập E2E.
- Readiness5/5; [Node24.24.0 được hỗ trợ, credential/catalog thiếu](./evidence/live-readiness-current.txt), [connection probe không gửi request](./evidence/live-connection-results.txt).
- Frontend [19/19](../../../../frontend/src/features/quotes/evidence/live-integration-tests-passed.txt); typecheck/build hai phía đạt; lint feature/router0 lỗi; [frontend build log](../../../../frontend/src/features/quotes/evidence/live-integration-build.txt) có cảnh báo bundle>500kB, exit0.
- Browser [16/16 mock regression](../../../../frontend/src/features/quotes/evidence/live-integration/mock-regression/browser-results.json); [4/4 main-route và HTTP401 thật](../../../../frontend/src/features/quotes/evidence/live-integration/browser-results.json). [Ảnh desktop validation](../../../../frontend/src/features/quotes/evidence/live-integration/main-validation-desktop.png), [API yêu cầu đăng nhập](../../../../frontend/src/features/quotes/evidence/live-integration/main-api-auth-required.png), [mobile390px](../../../../frontend/src/features/quotes/evidence/live-integration/main-mobile.png). Không có ảnh giá live.
- Validation tsx và optional null RepeatBox đã sửa theo regression. Schema/API/snapshot giữ nguyên. Adapter/HTTPclient→DB đã kiểm tra bằng carrier transport double, không lấy isMock=false làm bằng chứng live.
- Live GHN/GHTK, so sánh cùng shipment, DB giá nguồn hãng và đăng nhập→Booking: **chưa đạt/chờ credential, mapping và tích hợp Auth/Booking**. Tổng GHTK còn chờ căn cứ inclusive; GHN>=20kg còn thiếu metric item. Không có số giá thực để lập bảng.

Lệnh/hướng dẫn đầy đủ: [LIVE_SETUP.md](./LIVE_SETUP.md). Các log lần đầu thất bại được giữ để truy vết lỗi đã sửa; đoạn trạng thái ngày11/12 và cập nhật khảo sát bên dưới là lịch sử.

## Cập nhật 12/12/2026 — chưa nghiệm thu live

[PR #6](https://github.com/NguyenThiThuyTram/thiet_ke_he_thong_vietgo/pull/6) đã mở tại HEAD `8fdc9b7401f2d75cbbdfc5e386cbb4e10aae73e5`, chưa merge. Trạng thái “chưa mở PR” bên dưới thuộc lịch sử. [LIVE_INTEGRATION.md](./LIVE_INTEGRATION.md) ghi nguồn chính thức, mapping cần duyệt và blocker. [Readiness tests/log](./evidence/live-readiness-results.txt): 5/5 đạt; kiểm tra env kết luận NOT_LIVE_VERIFIED, không phải carrier acceptance. Chưa chạy lại45/18/16; không có kết quả giá production/staging, DB rates nguồn hãng hoặc ảnh E2E live. Các tiêu chí live đều chờ credential, quyền sửa shared code và dependency; Node vẫn24.13.0. Không coi số test lịch sử là hoàn thành mục tiêu mới.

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
