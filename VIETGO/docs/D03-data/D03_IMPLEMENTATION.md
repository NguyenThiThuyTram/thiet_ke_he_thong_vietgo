# D03 — Đối chiếu thiết kế và CSDL PostgreSQL (UC-04)

## 1. Phạm vi và căn cứ
Thiết kế gốc gồm 18 bảng, bao phủ P0 (tài khoản, báo giá, booking, tracking/COD) và P1 (RepeatBox, khiếu nại). Nguồn thực thi: `backend/prisma/schema.prisma`; 3 migration SQL. ERD chỉnh sửa tại `VietGo_ERD.drawio`, DBML tại `schema.dbml`; 27 FK, cardinality và ý nghĩa xem bảng 4.2 trong `VietGo_Data_Dictionary.md`. Bản PNG cũ cần xuất lại từ Draw.io vì chưa có trường phí GHN bổ sung.

**Đối chiếu:** 18 bảng nghiệp vụ, 215 cột vật lý (không tính relation fields Prisma và bảng theo dõi migration), 27 khóa ngoại, 11 CHECK. So với thiết kế foundation 214 thuộc tính/7 CHECK, migration phí GHN thêm 1 cột JSONB và migration COD thêm 4 CHECK. Không thêm bảng COD vì thông tin yêu cầu thu hộ và hồ sơ COD hiện tại phụ thuộc một vận đơn; không có luồng payout hoặc lịch sử đối soát.

## 2. Cardinality, khóa và ánh xạ

- Mỗi entity ERD thành một bảng; identifier thành PK. Quan hệ 1:N sử dụng FK bên N. Quan hệ 1:0..1 sử dụng FK UNIQUE, ví dụ rate_requests–parcels hoặc rates–shipments. Quan hệ tùy chọn sử dụng FK nullable (repeat_occurrences.shipment_id, complaint_tickets.assigned_to_user_id...).
- Nhiều hãng có nhiều dịch vụ, báo giá và vận đơn; quan hệ được tách qua carrier_services, quote_attempts và rates thay vì mảng hãng trong một cột. FK ghép buộc rate/attempt/service/shipment cùng carrier; repeat plan chỉ tham chiếu template của cùng owner.
- Các ràng buộc PK, FK, UNIQUE kể cả partial unique booking, NOT NULL, CHECK được thực thi trong SQL. Quyền đọc vận đơn, quy tắc chuyển trạng thái và các điều kiện nghiệp vụ xuyên bảng được xử lý tại service/guard, không chỉ bằng CHECK.

## 3. Chuẩn hóa và ngoại lệ có chủ đích

- **1NF:** Các trường cơ bản gồm giá trị đơn, tách danh sách mặt hàng thành parcel_items; không lưu chuỗi các mã hãng hay mã kiện phân cách bằng dấu phẩy.
- **2NF:** Thuộc tính mô tả dịch vụ, hãng và trạng thái nằm trong các bảng danh mục riêng; thuộc tính mỗi lần gọi hãng phụ thuộc khóa của quote_attempt/booking_attempt. Các khóa ghép bổ sung đảm bảo tính nhất quán, không dùng thuộc tính danh mục làm khóa chính.
- **3NF theo lõi giao dịch:** thông tin hãng/dịch vụ/status được tham chiếu qua khóa; thông tin yêu cầu báo giá, kết quả, vận đơn, lịch sử được tách theo vòng đời. Không khẳng định toàn bộ schema thuần 3NF: carrier_id lặp trong rates/shipments có FK ghép để khóa tính nhất quán; địa chỉ, kiện và COD snapshot được lưu khi booking để giữ bằng chứng tại thời điểm xác nhận dù bản mẫu thay đổi. JSONB parcel_snapshot, items_snapshot, draft_snapshot, fee breakdown và metadata có cấu trúc riêng phục vụ truy vết linh hoạt; không dùng JSONB thay các FK cốt lõi.
- Đơn vị tiền VND lưu bigint nguyên, không dùng float. COD tiền yêu cầu nằm tại shipments.cod_amount; khác confirmed_total_fee. Trạng thái COD, nguồn và thời điểm lưu nullable khi chưa biết. CHECK COD không âm ở rate_requests, shipments, shipment_templates; ngoài ra chỉ cho phép 5 cod_data_status theo D04. Không áp đặt trạng thái đã thu theo trạng thái vận chuyển.

## 4. Kiểm kê cột vật lý

Bảng dưới là kiểm kê theo Prisma schema hiện hành. Default biểu diễn theo Prisma; các FK kép/UNIQUE kép/index xem schema.dbml và migration, không suy diễn khóa chỉ từ bảng cột này. Mô tả nghiệp vụ từng bảng/thuộc tính xem Data Dictionary gốc.

| Nhóm bảng | Số cột |
|---|---:|
| users | 7 |
| rate_requests | 15 |
| parcels | 8 |
| parcel_items | 6 |
| carriers | 4 |
| carrier_services | 5 |
| quote_attempts | 9 |
| rates | 19 |
| shipment_statuses | 3 |
| shipments | 35 |
| booking_attempts | 9 |
| tracking_events | 9 |
| shipment_templates | 25 |
| repeat_plans | 13 |
| repeat_occurrences | 9 |
| complaint_tickets | 19 |
| complaint_evidence | 10 |
| complaint_history | 10 |
| **Tổng** | **215** |

### users

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| user_id | bigint | Không | PK | autoincrement() |
| full_name | varchar(100) | Không | — | — |
| email | varchar(255) | Không | UNIQUE | — |
| password_hash | varchar(255) | Không | — | — |
| phone | varchar(20) | Có | — | — |
| role | varchar(10) | Không | — | "USER" |
| created_at | timestamp(6) | Không | — | now() |

### rate_requests

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| rate_request_id | bigint | Không | PK | autoincrement() |
| user_id | bigint | Không | — | — |
| sender_name | varchar(100) | Không | — | — |
| sender_phone | varchar(20) | Không | — | — |
| sender_address | text | Không | — | — |
| sender_province_code | varchar(40) | Không | — | — |
| sender_ward_code | varchar(40) | Không | — | — |
| receiver_name | varchar(100) | Không | — | — |
| receiver_phone | varchar(20) | Không | — | — |
| receiver_address | text | Không | — | — |
| receiver_province_code | varchar(40) | Không | — | — |
| receiver_ward_code | varchar(40) | Không | — | — |
| payer | varchar(20) | Không | — | "SHOP" |
| cod_amount | bigint | Không | — | 0 |
| created_at | timestamp(6) | Không | — | now() |

### parcels

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| parcel_id | bigint | Không | PK | autoincrement() |
| rate_request_id | bigint | Không | UNIQUE | — |
| item_description | text | Có | — | — |
| weight_grams | integer | Không | — | — |
| length_cm | numeric(8, 2) | Có | — | — |
| width_cm | numeric(8, 2) | Có | — | — |
| height_cm | numeric(8, 2) | Có | — | — |
| declared_value | bigint | Có | — | — |

### parcel_items

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| parcel_item_id | bigint | Không | PK | autoincrement() |
| parcel_id | bigint | Không | — | — |
| item_name | varchar(255) | Không | — | — |
| quantity | integer | Không | — | — |
| item_price | bigint | Có | — | — |
| item_code | varchar(100) | Có | — | — |

### carriers

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| carrier_id | bigint | Không | PK | autoincrement() |
| carrier_code | varchar(20) | Không | UNIQUE | — |
| carrier_name | varchar(100) | Không | — | — |
| is_active | boolean | Không | — | true |

### carrier_services

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| service_id | bigint | Không | PK | autoincrement() |
| carrier_id | bigint | Không | — | — |
| service_code | varchar(60) | Không | — | — |
| service_name | varchar(100) | Không | — | — |
| is_active | boolean | Không | — | true |

### quote_attempts

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| quote_attempt_id | bigint | Không | PK | autoincrement() |
| rate_request_id | bigint | Không | — | — |
| carrier_id | bigint | Không | — | — |
| request_status | varchar(30) | Không | — | — |
| error_code | varchar(60) | Có | — | — |
| error_message | text | Có | — | — |
| is_mock | boolean | Không | — | false |
| requested_at | timestamp(6) | Không | — | now() |
| completed_at | timestamp(6) | Có | — | — |

### rates

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| rate_id | bigint | Không | PK | autoincrement() |
| quote_attempt_id | bigint | Không | — | — |
| carrier_id | bigint | Không | — | — |
| service_id | bigint | Không | — | — |
| carrier_rate_id | varchar(100) | Có | — | — |
| shipping_fee | bigint | Có | — | — |
| surcharge_fee | bigint | Có | — | — |
| service_fee | bigint | Có | — | — |
| total_fee | bigint | Có | — | — |
| ghn_fee_breakdown | jsonb | Có | — | — |
| fee_data_status | varchar(30) | Không | — | "UNAVAILABLE" |
| eta_min_days | integer | Có | — | — |
| eta_max_days | integer | Có | — | — |
| eta_expected_at | timestamp(6) | Có | — | — |
| eta_source | varchar(60) | Có | — | — |
| eta_raw | text | Có | — | — |
| is_available | boolean | Không | — | false |
| quoted_at | timestamp(6) | Không | — | now() |
| expires_at | timestamp(6) | Có | — | — |

### shipment_statuses

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| status_code | varchar(30) | Không | PK | — |
| status_name | varchar(100) | Không | — | — |
| is_final | boolean | Không | — | false |

### shipments

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| shipment_id | bigint | Không | PK | autoincrement() |
| booking_key | varchar(100) | Không | UNIQUE | — |
| user_id | bigint | Không | — | — |
| rate_id | bigint | Không | UNIQUE | — |
| carrier_id | bigint | Không | — | — |
| vietgo_tracking_code | varchar(100) | Không | UNIQUE | — |
| carrier_tracking_code | varchar(100) | Có | — | — |
| booking_status | varchar(30) | Không | — | "PENDING" |
| shipment_status | varchar(30) | Có | — | — |
| sender_name | varchar(100) | Không | — | — |
| sender_phone | varchar(20) | Không | — | — |
| sender_address | text | Không | — | — |
| sender_province_code | varchar(40) | Không | — | — |
| sender_ward_code | varchar(40) | Không | — | — |
| receiver_name | varchar(100) | Không | — | — |
| receiver_phone | varchar(20) | Không | — | — |
| receiver_address | text | Không | — | — |
| receiver_province_code | varchar(40) | Không | — | — |
| receiver_ward_code | varchar(40) | Không | — | — |
| payer | varchar(20) | Không | — | — |
| parcel_snapshot | jsonb | Không | — | — |
| cod_amount | bigint | Không | — | 0 |
| cod_data_status | varchar(30) | Không | — | "NOT_APPLICABLE" |
| cod_status | varchar(40) | Có | — | — |
| cod_carrier_status | varchar(100) | Có | — | — |
| cod_source | varchar(50) | Có | — | — |
| cod_updated_at | timestamp(6) | Có | — | — |
| confirmed_shipping_fee | bigint | Có | — | — |
| confirmed_total_fee | bigint | Có | — | — |
| tracking_sync_status | varchar(30) | Có | — | — |
| tracking_last_checked_at | timestamp(6) | Có | — | — |
| tracking_last_error | text | Có | — | — |
| status_updated_at | timestamp(6) | Có | — | — |
| created_at | timestamp(6) | Không | — | now() |
| updated_at | timestamp(6) | Có | — | — |

### booking_attempts

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| attempt_id | bigint | Không | PK | autoincrement() |
| shipment_id | bigint | Không | — | — |
| attempt_no | integer | Không | — | — |
| attempt_status | varchar(30) | Không | — | — |
| carrier_reference | varchar(100) | Có | — | — |
| error_code | varchar(60) | Có | — | — |
| error_message | text | Có | — | — |
| attempted_at | timestamp(6) | Không | — | now() |
| completed_at | timestamp(6) | Có | — | — |

### tracking_events

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| tracking_event_id | bigint | Không | PK | autoincrement() |
| shipment_id | bigint | Không | — | — |
| carrier_event_id | varchar(100) | Có | — | — |
| event_fingerprint | varchar(128) | Không | — | — |
| carrier_status | varchar(100) | Không | — | — |
| normalized_status | varchar(30) | Có | — | — |
| description | text | Có | — | — |
| event_time | timestamp(6) | Có | — | — |
| received_at | timestamp(6) | Không | — | now() |

### shipment_templates

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| template_id | bigint | Không | PK | autoincrement() |
| user_id | bigint | Không | — | — |
| template_name | varchar(150) | Không | — | — |
| sender_name | varchar(100) | Không | — | — |
| sender_phone | varchar(20) | Không | — | — |
| sender_address | text | Không | — | — |
| sender_province_code | varchar(40) | Có | — | — |
| sender_ward_code | varchar(40) | Có | — | — |
| receiver_name | varchar(100) | Không | — | — |
| receiver_phone | varchar(20) | Không | — | — |
| receiver_address | text | Không | — | — |
| receiver_province_code | varchar(40) | Có | — | — |
| receiver_ward_code | varchar(40) | Có | — | — |
| item_description | text | Có | — | — |
| items_snapshot | jsonb | Không | — | — |
| weight_grams | integer | Không | — | — |
| length_cm | numeric(8, 2) | Có | — | — |
| width_cm | numeric(8, 2) | Có | — | — |
| height_cm | numeric(8, 2) | Có | — | — |
| declared_value | bigint | Có | — | — |
| payer | varchar(20) | Không | — | "SHOP" |
| cod_amount | bigint | Không | — | 0 |
| is_active | boolean | Không | — | true |
| created_at | timestamp(6) | Không | — | now() |
| updated_at | timestamp(6) | Có | — | — |

### repeat_plans

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| repeat_plan_id | bigint | Không | PK | autoincrement() |
| template_id | bigint | Không | — | — |
| user_id | bigint | Không | — | — |
| plan_name | varchar(150) | Không | — | — |
| frequency | varchar(20) | Không | — | — |
| day_of_week | integer | Có | — | — |
| day_of_month | integer | Có | — | — |
| start_date | date | Không | — | — |
| end_date | date | Có | — | — |
| next_run_date | date | Có | — | — |
| plan_status | varchar(20) | Không | — | "ACTIVE" |
| created_at | timestamp(6) | Không | — | now() |
| updated_at | timestamp(6) | Có | — | — |

### repeat_occurrences

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| occurrence_id | bigint | Không | PK | autoincrement() |
| repeat_plan_id | bigint | Không | — | — |
| scheduled_for | date | Không | — | — |
| occurrence_status | varchar(30) | Không | — | "DRAFT_READY" |
| draft_snapshot | jsonb | Không | — | — |
| rate_request_id | bigint | Có | — | — |
| shipment_id | bigint | Có | UNIQUE | — |
| created_at | timestamp(6) | Không | — | now() |
| updated_at | timestamp(6) | Có | — | — |

### complaint_tickets

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| complaint_id | bigint | Không | PK | autoincrement() |
| shipment_id | bigint | Không | — | — |
| created_by_user_id | bigint | Không | — | — |
| assigned_to_user_id | bigint | Có | — | — |
| complaint_code | varchar(50) | Không | UNIQUE | — |
| category | varchar(40) | Không | — | — |
| subject | varchar(200) | Không | — | — |
| description | text | Không | — | — |
| status | varchar(30) | Không | — | "OPEN" |
| forwarding_method | varchar(20) | Không | — | — |
| forwarding_status | varchar(30) | Không | — | "NOT_SENT" |
| carrier_ticket_id | varchar(100) | Có | — | — |
| carrier_reference | varchar(150) | Có | — | — |
| idempotency_key | varchar(100) | Không | UNIQUE | — |
| last_forwarded_at | timestamp(6) | Có | — | — |
| resolved_at | timestamp(6) | Có | — | — |
| closed_at | timestamp(6) | Có | — | — |
| created_at | timestamp(6) | Không | — | now() |
| updated_at | timestamp(6) | Không | — | now() |

### complaint_evidence

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| evidence_id | bigint | Không | PK | autoincrement() |
| complaint_id | bigint | Không | — | — |
| uploaded_by_user_id | bigint | Không | — | — |
| file_name | varchar(255) | Không | — | — |
| mime_type | varchar(100) | Không | — | — |
| file_size_bytes | bigint | Không | — | — |
| storage_key | text | Không | UNIQUE | — |
| checksum_sha256 | varchar(64) | Có | — | — |
| evidence_note | text | Có | — | — |
| uploaded_at | timestamp(6) | Không | — | now() |

### complaint_history

| Cột | Kiểu SQL | Cho phép NULL | Khóa đơn | Default |
|---|---|---|---|---|
| history_id | bigint | Không | PK | autoincrement() |
| complaint_id | bigint | Không | — | — |
| actor_user_id | bigint | Có | — | — |
| actor_type | varchar(20) | Không | — | — |
| event_type | varchar(40) | Không | — | — |
| from_status | varchar(30) | Có | — | — |
| to_status | varchar(30) | Có | — | — |
| message | text | Có | — | — |
| event_metadata | jsonb | Có | — | — |
| occurred_at | timestamp(6) | Không | — | now() |

## 5. Kiểm kê database VietGo local

Truy vấn trực tiếp PostgreSQL 16.16 tại 127.0.0.1:5433, database vietgo, xác nhận cả ba migration trong repository có finished_at và không có rolled_back_at. Schema public có 18 bảng nghiệp vụ, 215 cột, 18 PK nghiệp vụ, 27 FK và 11 CHECK. Bảng theo dõi migration được loại khỏi kiểm kê. Số liệu này khớp với schema, DBML và bảng ánh xạ ở trên. Dùng bản Draw.io làm nguồn ERD cập nhật vì bản PNG trong repository là bản xuất cũ.

### Ánh xạ UC-04

| PostgreSQL, bảng shipments | D08 CodInfo | Vị trí hiển thị |
|---|---|---|
| shipment_id | shipmentId | Vận đơn được chọn qua tham số shipmentId |
| cod_amount | amount | Tiền thu hộ COD, định dạng VND từ chuỗi số nguyên |
| cod_data_status | dataStatus | Tình trạng dữ liệu COD |
| cod_status | status | Trạng thái COD hoặc trạng thái đã lưu nếu lần tra cứu mới gặp lỗi |
| cod_carrier_status | carrierStatus | Mã dữ liệu hãng |
| cod_source | source | Nguồn dữ liệu |
| cod_updated_at | updatedAt | Thời điểm cập nhật COD |

confirmed_total_fee thuộc dữ liệu vận đơn và hiển thị riêng ở mục tổng cước. shipment_status chỉ điều khiển nhãn vận chuyển. Khi có lỗi truy xuất hãng, phản hồi COD có thể trả ERROR trong khi database vẫn giữ dữ liệu xác minh lần trước.
