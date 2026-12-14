> **Nhánh mới 14/12/2026:** xem [NATIONWIDE_HANDOVER.md](./NATIONWIDE_HANDOVER.md), [runbook demo độc lập](./NATIONWIDE_RUNBOOK.md) và [danh sách file](./NATIONWIDE_FILES.md). Catalog GHN có phạm vi toàn quốc; mapping GHTK còn hạn chế, Booking regression trên main mới chưa đạt. Demo Production riêng không đổi cấu hình hybrid của main. Các phần bên dưới giữ làm lịch sử, không thay kết quả kiểm thử mới.

# NI01–NI07 — kế hoạch và điểm tích hợp

## Phạm vi hiện hành theo Trâm

GHTK Sandbox không còn là điều kiện nghiệm thu. Production GHN/GHTK phục vụ so sánh; thao tác vận đơn chỉ GHN Sandbox, không Production. [Trạng thái mới](./NI_HANDOVER.md) và [đề xuất cần duyệt](./ACCEPTANCE_INTEGRATION_PROPOSAL.md) ưu tiên hơn kế hoạch ban đầu bên dưới. Quotes thực hiện UI giới hạn GHTK, khóa handoff chưa xác minh, chuẩn bị mapping/snapshot/requote và guard local harness. Giang sở hữu createBooking/mã hãng/idempotency/UNKNOWN/hủy, Nghi sở hữu tracking/COD; Trâm duyệt binding môi trường và metadata truy vết. Không sửa shared code trước duyệt. Dependency mới là GHN Sandbox/token mới/kho UIT/service/crosswalk/binding và adapter Giang–Nghi, không phải GHTK staging.

> Cập nhật13/12: đã fetch, main1839143/Bookingb2efb07 không đổi. GHN Sandbox Shop246323 đã account/master-data/fee20900 thực; GHTK BLOCKED_EXTERNAL_AUTH theo OTP401 người dùng cung cấp. [Ma trận trạng thái/AC hiện hành](./NI_HANDOVER.md) và [runbook](./NI_DEMO_RUNBOOK.md) bổ sung kế hoạch ban đầu phía dưới. Công cụ mới: ghn-sandbox-account.mts (GHN độc lập), production-matrix.mts (fee only nhiều kiện/tuyến), production-server.mts (Auth thật, chặn Booking), browser-db-proof.mts, browser.ni-production.mjs. Không sửa business/shared source. Production/multi-route và browser đã chạy riêng với Demo/test double.

Nguồn: [tab Task của Trâm](https://docs.google.com/document/d/1NfIGOOmhMyGV90BfcIVQ2AHN7OzHu8fsv3ESDERLzIo/edit?tab=t.upkjxrxz7vq4), đọc12/12/2026. Chỉ thực hiện phần Yến Nhi; không sửa tài liệu nguồn hoặc nghiệp vụ Giang/Khải/Tường.

## Baseline và source đã đối chiếu

Fetch origin ngày12/12: `main=1839143`, `integration/vietgo-demo=6ed8a5c`, `feature/quotes=4e08f04`, `feature/quotes-live-integration=1eb8e5a`, `feature/shipments-uc02=b2efb07`, `feature/complaints-admin=4a8b281`. Các nhánh foundation/database/D03 vẫn có trên origin. GitHub hiện không có PR mở: #4/#5/#6/#7/#8/#9 đã được nhóm trưởng merge; #1 đóng chưa merge. Đây là trạng thái quan sát, không phải thao tác merge của lượt này.

Nhánh mới **feature/quotes-sandbox-validation** từ origin/main; không sửa/push main hoặc merge lại PR6/7. Main đã có Auth thật và wrapper ShipmentRoutes; các blocker Auth/BookingFlow trong bàn giao cũ phải được hiểu theo thời điểm ghi, không bỏ các log lịch sử.

Đã đọc/đối chiếu TEAM_HANDOVER, FINAL_HANDOVER, LIVE_SETUP, ACCEPTANCE, hai adapter, quote-catalog, OpenAPI1.0.0 và Integration Contract, BookingFlow/ShipmentRoutes cùng ShipmentsService/Repository mới nhất. Main kế thừa module Giang từ PR5; GhnAdapter/GhtkAdapter vẫn chỉ override getRates, createBooking còn fail-closed. Không cần viết lại Quotes hoặc wrapper Booking.

## Ma trận triển khai và nghiệm thu

| Task | Phần tái sử dụng | Công việc trong Quotes | Dependency/blocker | Test và tiêu chí đạt |
| --- | --- | --- | --- | --- |
| NI01 | Adapter đã cho phép host staging; account/compare CLI chỉ đọc | `next/sandbox-profile.mts`, `sandbox.mts`, mẫu env riêng | Chưa có .env.sandbox.local/token/ShopId staging riêng; quyền tài khoản do Trâm/chủ tài khoản xác nhận | Policy chặn prod host/token, không ambient fallback; chỉ công nhận API Sandbox sau account read và fee response thật của cả hai |
| NI02 | Catalog version1 đã có provenance, exact pickup fingerprint, các service DB live | `next/catalog-audit.mts`; audit cấu trúc và active DB, không tạo mapping mới | Catalog staging phải xác minh lại từ API staging; catalog toàn hệ thống cần Trâm thống nhất | Không đoán mã; sai/thiếu mapping fail-closed; DB service khớp carrier và active; công bố phạm vi |
| NI03 | GHN-TYPE-2/serviceTypeId2, GHTK-ROAD/transport road, kho riêng từng tài khoản | Checklist phối hợp trong NI_HANDOVER; account CLI chỉ đọc | Giang cần triển khai createBooking staging và ánh xạ internal serviceCode; kho GHN production metadata từng rỗng, chưa có kho staging | Hai bên xác nhận service/warehouse/đơn vị từ cùng tài khoản staging, không gửi kho riêng GHTK sang GHN |
| NI04 | Production tuyến Thủ Đức hai chiều, lịch sử Trấn Biên; không lặp lại500g đã nghiệm thu | Ma trận nhiều trọng lượng/kích thước bằng synthetic Demo; công cụ compare cho input staging đã xác minh | Nhiều tuyến Sandbox thực chờ catalog/token; demo không chứng minh coverage | Bảo toàn input trong DB, cùng input hai hãng; ghi environment và response thật từng ca, không hardcode kết quả |
| NI05 | Regression timeout10s/partial/503/NO_SERVICE/null phí/ETA/hết hạn hiện có | Bổ sung qua AppModule + Quotes + Booking thật trên DB cô lập, carrier Demo/double ghi nhãn | Fault injection carrier thật không cần thiết; bổ sung Sandbox thực khi được cấp | Thiếu total không book, thiếu ETA không bịa, một hãng lỗi giữ hãng kia, hai lỗi503, không fallback |
| NI06 | ShipmentRoutes đã nhận BookingSelection.result và nối BookingFlow; backend Giang đã có guards/idempotency | `next/handoff.mts`, browser harness trong frontend Quotes; không sửa code Booking | Carrier createBooking Sandbox còn thiếu; nội bộ Demo có thể kiểm ngay | Auth thật → quote/rate DB → UI xác nhận → Booking API → Shipment DEMO; đúng rateId/quoteId/snapshot, replay một shipment; Sandbox carrier E2E vẫn pending |
| NI07 | LIVE_SETUP, DEV_SESSION, FINAL_HANDOVER và evidence production giữ nguyên | NI_HANDOVER, cập nhật entry point hướng dẫn staging/production/demo | Chủ tài khoản tự cấu hình secret cục bộ và Trâm/Giang xác nhận quyền | Lệnh riêng từng môi trường; không tạo đơn Production; chỉ đánh dấu ca đã chạy, hướng dẫn blocker rõ |

## Điểm nối cụ thể với Giang

`QuotesPage` callback hiện gồm **quoteId, rateId, rate, input, result, isMock**. `ShipmentRoutes.CreateShipmentFlow` giữ selection theo scope USER, kiểm tra result/input khi khôi phục; truyền `quote={input,result}` và `initialRateId` vào BookingFlow. BookingFlow chuẩn bị UUID bookingKey ổn định và chỉ POST sau nút **Xác nhận tạo vận đơn**. BookingInput chỉ có rateId/bookingKey/occurrenceId theo OpenAPI, không thêm quoteId vào DTO: Backend suy quote qua rate→attempt→request và kiểm tra owner/expiry/snapshot.

`ShipmentsRepository.prepare` khóa bookingKey/rate/occurrence, tạo PENDING trước call; `ShipmentsService.book` gọi adapter.createBooking rồi chuẩn hóa kết quả. Đây là điểm Giang cần triển khai carrier Sandbox; không thay phần nghiệp vụ này trong NI. `serviceCode` nội bộ không phải service_id của GHN hoặc pick_address_id của GHTK; phải đối chiếu riêng trước khi gọi createBooking.

## Ranh giới môi trường

Production evidence21.001/23.210 được tái sử dụng, không dùng token này tạo đơn test. Sandbox là host/account/catalog riêng, không phải CARRIER_MODE=demo. Demo nội bộ dùng adapter mô phỏng có nhãn rõ, database quotes_ni_* riêng, không external HTTP và không chứa token carrier. Không lấy DEMO shipment làm chứng cứ tạo vận đơn Sandbox. Kết quả chạy thực tế và các blocker cuối được cập nhật tại NI_HANDOVER.
