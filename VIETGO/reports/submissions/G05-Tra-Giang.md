# G05 · Final Review & Handover · Shipment & Booking

**Trà Giang** · `feature/shipments-uc02` · 11/12/2026

## Kết quả rà soát

**5/5 API sẵn sàng bàn giao để tích hợp.** OpenAPI v1.0.0 giữ nguyên. Kiểm tra DTO, validation, quyền từ JWT, scope và ownership, JSON BigInt/null, idempotency, transaction, recovery, audit và dữ liệu nội bộ bằng source và các assertion. Phạm vi thay đổi chỉ gồm Shipment và báo cáo của Giang. [HANDOVER](../../backend/src/modules/shipments/HANDOVER.md) · [Coverage G03–G05](../../backend/src/modules/shipments/qa/G04-COVERAGE.md)

| API dưới `/api/v1` | Quyền | Trạng thái và điểm đã đối chiếu |
| --- | --- | --- |
| `POST /shipments/bookings` · `createBooking` | USER | Đạt HTTP/Browser. Giữ UUID và snapshot, chốt một shipment/attempt, phân biệt `201/200/202`, `409` khi key khác payload. |
| `GET /shipments` · `listShipments` | USER | Đạt HTTP/Browser. Scope owner, `carrier`/`shipmentStatus`, count cùng snapshot, page mặc định 1/20. Guard chung bảo vệ truy cập sai role. |
| `GET /shipments/{shipmentId}` · `getShipment` | USER sở hữu | Đạt HTTP/Browser. Kiểm lại ownership, dữ liệu legacy và DTO, phân biệt booking/tracking, phí/COD/attempt, reload vẫn lấy dữ liệu đã lưu. |
| `GET /admin/shipments/{shipmentId}` · `adminGetShipment` | ADMIN | Đạt HTTP trong cả backend suite và lượt Browser. DTO chi tiết phù hợp điểm nối của Hân. |
| `POST /admin/shipments/{shipmentId}/booking-verifications` · `verifyUnknownBooking` | ADMIN | Đạt HTTP trong cả hai suite. Các kết quả `CONFIRMED_CREATED`, `CONFIRMED_NOT_CREATED`, `UNRESOLVED`, và validation của hai phương thức đã được thử. |

### Hai lỗi đã sửa

| Phát hiện | Nguyên nhân và phạm vi sửa | Kết quả kiểm lại |
| --- | --- | --- |
| Reload sau `QUOTE_EXPIRED` hoặc `RATE_NOT_BOOKABLE` làm mất thông báo và hiện lại nút gửi cùng yêu cầu | Session chỉ giữ trạng thái gửi, còn mã lỗi nằm trong bộ nhớ mutation. Giữ đúng hai mã lỗi nghiệp vụ đó trong bản ghi xác nhận hiện hữu để tiếp tục hướng người dùng về báo giá. Bố cục, key đã cấp và cách phát lại khi mất kết nối được giữ nguyên. | Hai ca Vitest tái hiện và đạt sau sửa. Browser G04-03 kiểm thêm việc tải lại sau HTTP 422 và số POST giữ nguyên. |
| `CARRIER_LOOKUP` chấp nhận `evidenceNote` rỗng | DTO chỉ kiểm kiểu chuỗi, nên chuỗi rỗng lọt tới `findBooking`. Endpoint từ chối field rỗng theo `minLength: 1` của contract trước khi gọi adapter. Bằng chứng thủ công thiếu vẫn trả `422 BOOKING_EVIDENCE_REQUIRED`. | Assertion HTTP tái hiện `202` trên source cũ. Sau sửa trả `400 VALIDATION_ERROR`, số lookup và audit giữ nguyên. |

## Kết quả thực thi cuối

| Kiểm tra | Kết quả lần chạy G05 |
| --- | --- |
| Backend typecheck, build | Đạt cả hai. |
| Backend unit và HTTP PostgreSQL 16 | **17/17 PASS** gồm 2 unit, 14 kịch bản HTTP, 1 test cha. Migration `20261208000000_initial` áp dụng trên database test độc lập. |
| Frontend lint, typecheck, build | Đạt cả ba. |
| Frontend Vitest | **34/34 PASS**, 7 tệp. Bộ Shipment gồm 12 bài, trong đó có hai ca hồi quy G05. |
| Full-stack QA | **20/20 tình huống PASS** trên Edge, React, NestJS và PostgreSQL riêng. Các thao tác Admin kiểm qua HTTP trong cùng suite. |
| Truy vết | **26/26 tình huống G03** và các quyết định bổ sung của Thùy Trâm được bao phủ. |

Đọc đối chiếu phiên duyệt QA trên cổng 5188 cho kết quả **GHN-25**, `35000` VND cước xác nhận, `180000` VND COD, **550 g**, `WAITING_PICKUP` và **một attempt SUCCESS**. Danh sách có **26** bản ghi. Bộ lọc GHN và Chờ lấy hàng có **9**. Phiên này giữ dữ liệu QA bạn đã duyệt. Các suite G05 chạy trên database riêng và dùng carrier test double. [URL và lệnh chạy QA](../../frontend/src/features/shipments/REVIEW.md)

## Git và kiểm tra dữ liệu dự kiến đưa vào PR

- Nhánh `feature/shipments-uc02`, `HEAD b665bc4`. Diff tracked và staged rỗng. Các tệp dưới đây đang untracked. Đã kiểm `git diff --check` cho tracked/staged và dùng `git diff --no-index --check` đối chiếu từng tệp dự kiến với tệp rỗng, có hỗ trợ CRLF của Windows.
- Kiểm tên đường dẫn và rà mẫu JWT, credential, khóa riêng, URL database có mật khẩu cố định, token carrier/GitHub/AWS trên danh sách dự kiến. Không phát hiện credential hoặc tệp ngoài phạm vi. Không có `.env`, package/lockfile, build output, cache, log hay dữ liệu QA phát sinh trong danh sách. Secret QA được sinh lúc chạy.
- Prisma Schema, migration, OpenAPI, Carrier Adapter, router chung, `app.module.ts` và module của thành viên khác giữ nguyên. Dữ liệu QA đang duyệt được giữ lại.

### 39 tệp dự kiến commit

| Thư mục | Tệp |
| --- | --- |
| `VIETGO/backend/src/modules/shipments/` | `shipments.module.ts`, `HANDOVER.md` |
| `.../shipments/application/` | `shipments.service.ts` |
| `.../shipments/domain/` | `booking-audit.ts`, `booking-result.ts` |
| `.../shipments/infrastructure/` | `shipment-data.ts`, `shipments.repository.ts` |
| `.../shipments/presentation/` | `shipment.dto.ts`, `shipments.controller.ts` |
| `.../shipments/qa/` | `G04-COVERAGE.md`, `Start-ShipmentQa.ps1`, `edge-driver.mjs`, `shipment-browser.mjs`, `shipment-qa-data.ts`, `start-shipment-qa.mjs` |
| `.../shipments/tests/` | `booking-rules.test.ts`, `shipment-contract.ts`, `shipment-fixtures.ts`, `shipment-test-app.ts`, `shipments.integration.test.ts` |
| `VIETGO/frontend/src/features/shipments/` | `BookingFlow.tsx`, `REVIEW.md`, `ShipmentDetailPage.tsx`, `ShipmentFields.tsx`, `ShipmentsPage.tsx`, `booking-confirmation.ts`, `preview.css`, `preview.html`, `preview.tsx`, `qa.html`, `qa.tsx`, `shipment-display.ts`, `shipment.fixtures.ts`, `shipment.queries.ts`, `shipment.service.ts`, `shipment.types.ts`, `shipments.test.tsx` |
| `VIETGO/reports/submissions/` | `G01-Tra-Giang.md`, `G05-Tra-Giang.md` |

**Commit message đề xuất**

```text
feat(shipments): implement shipment booking and management
```

## Bản nháp Pull Request

**Title** `feat(shipments): implement shipment booking and management`

**Base** `main` · **Compare** `feature/shipments-uc02`

### Summary

Triển khai Shipment & Booking cho UC-02 và phần danh sách/chi tiết của UC-03. Nghiệm thu các màn hình Shop qua React → NestJS → Prisma → PostgreSQL 16. Hai endpoint Admin đã kiểm thử với JWT ADMIN để giao diện Hân nối theo Draft PR #4.

### Scope và API implementation

- USER có `POST /shipments/bookings`, `GET /shipments`, `GET /shipments/{shipmentId}`.
- ADMIN có `GET /admin/shipments/{shipmentId}` và `POST /admin/shipments/{shipmentId}/booking-verifications`.
- Dùng OpenAPI v1.0.0, guard JWT/role và kiểm soát ownership. Tiền và ID được xuất dạng chuỗi. Các giá trị chưa xác nhận giữ null theo contract. Bằng chứng nội bộ ở phía backend.

### Frontend implementation

Giữ các màn hình đã duyệt cho chọn dịch vụ, xác nhận, kết quả, danh sách và chi tiết. Dùng TanStack Query và `apiClient`. Preview minh họa và Full-stack QA có entry riêng. API service hiển thị lỗi nhận được và giữ cùng bookingKey khi người dùng phục hồi yêu cầu chưa rõ kết quả.

### Business rules và technical decisions

- Kiểm tra owner, hiệu lực Rate, snapshot và occurrence trước khi gửi. Tạo PENDING trong transaction trước khi gọi carrier và chốt kết quả sau. Dùng UUID và các khóa DB để cùng lần xác nhận không gửi lần hai.
- Replay kết quả có trước cả khi Rate hết hạn. Các kết quả PENDING/UNKNOWN trả `202`, SUCCESS/FAILED đã có trả `200`, booking mới SUCCESS trả `201`.
- PENDING quá 30 giây chỉ phục hồi khi DB vẫn PENDING và registry không còn request sống. Registry in-memory theo quyết định demo một instance của Thùy Trâm.
- UNKNOWN được xác minh qua lookup hoặc căn cứ thủ công. Lưu JSON vào `booking_attempts.error_message`, giữ lỗi gốc và lịch sử. Khi có kết luận, cập nhật attempt và shipment cùng transaction. RepeatBox chỉ liên kết khi SUCCESS.

### Testing results

Backend typecheck/build và frontend lint/typecheck/build đạt. Backend **17/17**, frontend **34/34**, Full-stack **20/20**. Bao phủ **26/26** tình huống nghiệp vụ G03 và các quyết định bổ sung. Kiểm tra replay sau expiry, double-click, mất phản hồi sau commit, timeout browser, restart, tranh chấp recovery/verify, cách ly USER và chống trùng kỳ. [Ma trận và minh chứng PostgreSQL](../../backend/src/modules/shipments/qa/G04-COVERAGE.md)

### Integration instructions

Nhóm trưởng đăng ký `ShipmentsModule` trong `AppModule` và nối router Shop tới `BookingFlow`, `ShipmentsPage` và `ShipmentDetailPage`. Host cung cấp `shipmentApiService`, phiên ổn định qua reload, bearer bằng `setAuthTokenProvider` và input/result của Quote. Khi nối Admin, dùng đúng hai endpoint của Giang. [Chi tiết tích hợp](../../backend/src/modules/shipments/HANDOVER.md) · [Lệnh Full-stack QA](../../frontend/src/features/shipments/REVIEW.md)

### Known limitations và dependencies

- QA dùng JWT fixture, carrier test double và PostgreSQL riêng. Việc cấp quyền và kiểm thử carrier thật do nhóm trưởng phụ trách.
- Auth/Quote cung cấp phiên và báo giá nguồn. Nghi nối Tracking/COD, Tường phối hợp khóa kỳ và snapshot, Hân nối Admin và đích khiếu nại nhận `shipmentId`.
- Cần thống nhất nguồn hiển thị Tracking và phối hợp update draft/RateRequest khi kỳ còn booking chưa kết luận. Triển khai nhiều instance cần cơ chế phối hợp riêng cho recovery.

### Reviewer checklist

- [ ] Đối chiếu năm operation và các cặp role/ownership với D08.
- [ ] Kiểm tra kết quả G05 và minh chứng chỉ một booking/attempt trong các ca phát lại.
- [ ] Đăng ký module, nối router Shop và kiểm tra session/Quote handoff.
- [ ] Ghép Tracking/COD, RepeatBox và Complaint/Admin với chủ module.
- [ ] Xác minh khả năng tạo đơn và lookup GHN/GHTK, thống nhất phạm vi demo một instance trước khi bật carrier.

**Mức độ sẵn sàng** · Source, test và tài liệu đã sẵn sàng cho lượt review cuối. Tích hợp vào app và kết nối carrier thật thuộc bước tiếp theo của nhóm trưởng.
