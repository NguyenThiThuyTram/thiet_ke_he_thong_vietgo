# D03 — ERD VietGo (Final)

Nguồn duy nhất: [schema.dbml](schema.dbml). [Data Dictionary](data-dictionary.md).

Chú giải Crow’s Foot: `||` = đúng 1; `|o` / `o|` = 0 hoặc 1; `o{` = 0 hoặc nhiều. PK = khóa chính; FK = khóa ngoại; UK = UNIQUE đơn cột. Đường đứt: quan hệ không định danh (FK không nằm trong PK của bảng con). Nhãn cạnh là FK; FK ghép thể hiện qua nhãn gồm hai trường. Bảng ngoài nhóm chỉ hiện khóa và FK liên quan. Ràng buộc UNIQUE ghép, NOT NULL, CHECK chi tiết xem DBML và Data Dictionary. Hình tổng quan chỉ hiện khóa để tránh quá dài.

## Tổng quan — 18 bảng / 27 quan hệ

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#ffffff','primaryTextColor':'#000000','primaryBorderColor':'#000000','lineColor':'#000000','background':'#ffffff','tertiaryColor':'#ffffff','edgeLabelBackground':'#ffffff'}}}%%
erDiagram
  direction LR
  users {
    bigint user_id PK
  }
  rate_requests {
    bigint rate_request_id PK
    bigint user_id FK
  }
  parcels {
    bigint parcel_id PK
    bigint rate_request_id FK, UK
  }
  parcel_items {
    bigint parcel_item_id PK
    bigint parcel_id FK
  }
  carriers {
    bigint carrier_id PK
  }
  carrier_services {
    bigint service_id PK
    bigint carrier_id FK
  }
  quote_attempts {
    bigint quote_attempt_id PK
    bigint rate_request_id FK
    bigint carrier_id FK
  }
  rates {
    bigint rate_id PK
    bigint quote_attempt_id FK
    bigint carrier_id FK
    bigint service_id FK
  }
  shipments {
    bigint shipment_id PK
    bigint user_id FK
    bigint rate_id FK, UK
    bigint carrier_id FK
    varchar(30) shipment_status FK "nullable"
  }
  shipment_statuses {
    varchar(30) status_code PK
  }
  booking_attempts {
    bigint attempt_id PK
    bigint shipment_id FK
  }
  tracking_events {
    bigint tracking_event_id PK
    bigint shipment_id FK
    varchar(30) normalized_status FK "nullable"
  }
  shipment_templates {
    bigint template_id PK
    bigint user_id FK
  }
  repeat_plans {
    bigint repeat_plan_id PK
    bigint template_id FK
    bigint user_id FK
  }
  repeat_occurrences {
    bigint occurrence_id PK
    bigint repeat_plan_id FK
    bigint rate_request_id FK "nullable"
    bigint shipment_id FK, UK "nullable"
  }
  complaint_tickets {
    bigint complaint_id PK
    bigint shipment_id FK
    bigint created_by_user_id FK
    bigint assigned_to_user_id FK "nullable"
  }
  complaint_evidence {
    bigint evidence_id PK
    bigint complaint_id FK
    bigint uploaded_by_user_id FK
  }
  complaint_history {
    bigint history_id PK
    bigint complaint_id FK
    bigint actor_user_id FK "nullable"
  }
  users ||..o{ rate_requests : "user_id"
  rate_requests ||..o| parcels : "rate_request_id"
  parcels ||..o{ parcel_items : "parcel_id"
  carriers ||..o{ carrier_services : "carrier_id"
  rate_requests ||..o{ quote_attempts : "rate_request_id"
  carriers ||..o{ quote_attempts : "carrier_id"
  quote_attempts ||..o{ rates : "quote_attempt_id, carrier_id"
  carrier_services ||..o{ rates : "service_id, carrier_id"
  rates ||..o| shipments : "rate_id, carrier_id"
  users ||..o{ shipments : "user_id"
  shipment_statuses |o..o{ shipments : "shipment_status"
  shipments ||..o{ booking_attempts : "shipment_id"
  shipments ||..o{ tracking_events : "shipment_id"
  shipment_statuses |o..o{ tracking_events : "normalized_status"
  users ||..o{ shipment_templates : "user_id"
  users ||..o{ repeat_plans : "user_id"
  shipment_templates ||..o{ repeat_plans : "template_id, user_id"
  repeat_plans ||..o{ repeat_occurrences : "repeat_plan_id"
  rate_requests |o..o{ repeat_occurrences : "rate_request_id"
  shipments |o..o| repeat_occurrences : "shipment_id"
  shipments ||..o{ complaint_tickets : "shipment_id"
  users ||..o{ complaint_tickets : "created_by_user_id"
  users |o..o{ complaint_tickets : "assigned_to_user_id"
  complaint_tickets ||..o{ complaint_evidence : "complaint_id"
  users ||..o{ complaint_evidence : "uploaded_by_user_id"
  complaint_tickets ||..o{ complaint_history : "complaint_id"
  users |o..o{ complaint_history : "actor_user_id"
```

## Báo giá và so sánh phí (UC-01, P0)

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#ffffff','primaryTextColor':'#000000','primaryBorderColor':'#000000','lineColor':'#000000','background':'#ffffff','tertiaryColor':'#ffffff','edgeLabelBackground':'#ffffff'}}}%%
erDiagram
  direction LR
  users {
    bigint user_id PK
    varchar(100) full_name
    varchar(255) email UK
    varchar(255) password_hash
    varchar(20) phone
    varchar(10) role
    timestamp created_at
  }
  rate_requests {
    bigint rate_request_id PK
    bigint user_id FK
    varchar(100) sender_name
    varchar(20) sender_phone
    text sender_address
    varchar(40) sender_province_code
    varchar(40) sender_ward_code
    varchar(100) receiver_name
    varchar(20) receiver_phone
    text receiver_address
    varchar(40) receiver_province_code
    varchar(40) receiver_ward_code
    varchar(20) payer
    bigint cod_amount
    timestamp created_at
  }
  parcels {
    bigint parcel_id PK
    bigint rate_request_id FK, UK
    text item_description
    int weight_grams
    decimal(8_2) length_cm
    decimal(8_2) width_cm
    decimal(8_2) height_cm
    bigint declared_value
  }
  parcel_items {
    bigint parcel_item_id PK
    bigint parcel_id FK
    varchar(255) item_name
    int quantity
    bigint item_price
    varchar(100) item_code
  }
  carriers {
    bigint carrier_id PK
    varchar(20) carrier_code UK
    varchar(100) carrier_name
    boolean is_active
  }
  carrier_services {
    bigint service_id PK
    bigint carrier_id FK
    varchar(60) service_code
    varchar(100) service_name
    boolean is_active
  }
  quote_attempts {
    bigint quote_attempt_id PK
    bigint rate_request_id FK
    bigint carrier_id FK
    varchar(30) request_status
    varchar(60) error_code
    text error_message
    boolean is_mock
    timestamp requested_at
    timestamp completed_at
  }
  rates {
    bigint rate_id PK
    bigint quote_attempt_id FK
    bigint carrier_id FK
    bigint service_id FK
    varchar(100) carrier_rate_id
    bigint shipping_fee
    bigint surcharge_fee
    bigint service_fee
    bigint total_fee
    varchar(30) fee_data_status
    int eta_min_days
    int eta_max_days
    timestamp eta_expected_at
    varchar(60) eta_source
    text eta_raw
    boolean is_available
    timestamp quoted_at
    timestamp expires_at
  }
  users ||..o{ rate_requests : "user_id"
  rate_requests ||..o| parcels : "rate_request_id"
  parcels ||..o{ parcel_items : "parcel_id"
  carriers ||..o{ carrier_services : "carrier_id"
  rate_requests ||..o{ quote_attempts : "rate_request_id"
  carriers ||..o{ quote_attempts : "carrier_id"
  quote_attempts ||..o{ rates : "quote_attempt_id, carrier_id"
  carrier_services ||..o{ rates : "service_id, carrier_id"
```

## Tạo vận đơn, tracking và COD (UC-02–04, P0)

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#ffffff','primaryTextColor':'#000000','primaryBorderColor':'#000000','lineColor':'#000000','background':'#ffffff','tertiaryColor':'#ffffff','edgeLabelBackground':'#ffffff'}}}%%
erDiagram
  direction LR
  rates {
    bigint rate_id PK
    bigint quote_attempt_id FK
    bigint carrier_id FK
    bigint service_id FK
  }
  shipments {
    bigint shipment_id PK
    varchar(100) booking_key UK
    bigint user_id FK
    bigint rate_id FK, UK
    bigint carrier_id FK
    varchar(100) vietgo_tracking_code UK
    varchar(100) carrier_tracking_code
    varchar(30) booking_status
    varchar(30) shipment_status FK "nullable"
    varchar(100) sender_name
    varchar(20) sender_phone
    text sender_address
    varchar(40) sender_province_code
    varchar(40) sender_ward_code
    varchar(100) receiver_name
    varchar(20) receiver_phone
    text receiver_address
    varchar(40) receiver_province_code
    varchar(40) receiver_ward_code
    varchar(20) payer
    jsonb parcel_snapshot
    bigint cod_amount
    varchar(30) cod_data_status
    varchar(40) cod_status
    varchar(100) cod_carrier_status
    varchar(50) cod_source
    timestamp cod_updated_at
    bigint confirmed_shipping_fee
    bigint confirmed_total_fee
    varchar(30) tracking_sync_status
    timestamp tracking_last_checked_at
    text tracking_last_error
    timestamp status_updated_at
    timestamp created_at
    timestamp updated_at
  }
  users {
    bigint user_id PK
  }
  shipment_statuses {
    varchar(30) status_code PK
    varchar(100) status_name
    boolean is_final
  }
  booking_attempts {
    bigint attempt_id PK
    bigint shipment_id FK
    int attempt_no
    varchar(30) attempt_status
    varchar(100) carrier_reference
    varchar(60) error_code
    text error_message
    timestamp attempted_at
    timestamp completed_at
  }
  tracking_events {
    bigint tracking_event_id PK
    bigint shipment_id FK
    varchar(100) carrier_event_id
    varchar(128) event_fingerprint
    varchar(100) carrier_status
    varchar(30) normalized_status FK "nullable"
    text description
    timestamp event_time
    timestamp received_at
  }
  rates ||..o| shipments : "rate_id, carrier_id"
  users ||..o{ shipments : "user_id"
  shipment_statuses |o..o{ shipments : "shipment_status"
  shipments ||..o{ booking_attempts : "shipment_id"
  shipments ||..o{ tracking_events : "shipment_id"
  shipment_statuses |o..o{ tracking_events : "normalized_status"
```

## RepeatBox (UC-05, P1)

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#ffffff','primaryTextColor':'#000000','primaryBorderColor':'#000000','lineColor':'#000000','background':'#ffffff','tertiaryColor':'#ffffff','edgeLabelBackground':'#ffffff'}}}%%
erDiagram
  direction LR
  users {
    bigint user_id PK
  }
  shipment_templates {
    bigint template_id PK
    bigint user_id FK
    varchar(150) template_name
    varchar(100) sender_name
    varchar(20) sender_phone
    text sender_address
    varchar(40) sender_province_code
    varchar(40) sender_ward_code
    varchar(100) receiver_name
    varchar(20) receiver_phone
    text receiver_address
    varchar(40) receiver_province_code
    varchar(40) receiver_ward_code
    text item_description
    jsonb items_snapshot
    int weight_grams
    decimal(8_2) length_cm
    decimal(8_2) width_cm
    decimal(8_2) height_cm
    bigint declared_value
    varchar(20) payer
    bigint cod_amount
    boolean is_active
    timestamp created_at
    timestamp updated_at
  }
  repeat_plans {
    bigint repeat_plan_id PK
    bigint template_id FK
    bigint user_id FK
    varchar(150) plan_name
    varchar(20) frequency
    int day_of_week
    int day_of_month
    date start_date
    date end_date
    date next_run_date
    varchar(20) plan_status
    timestamp created_at
    timestamp updated_at
  }
  repeat_occurrences {
    bigint occurrence_id PK
    bigint repeat_plan_id FK
    date scheduled_for
    varchar(30) occurrence_status
    jsonb draft_snapshot
    bigint rate_request_id FK "nullable"
    bigint shipment_id FK, UK "nullable"
    timestamp created_at
    timestamp updated_at
  }
  rate_requests {
    bigint rate_request_id PK
    bigint user_id FK
  }
  shipments {
    bigint shipment_id PK
    bigint user_id FK
    bigint rate_id FK, UK
    bigint carrier_id FK
    varchar(30) shipment_status FK "nullable"
  }
  users ||..o{ shipment_templates : "user_id"
  users ||..o{ repeat_plans : "user_id"
  shipment_templates ||..o{ repeat_plans : "template_id, user_id"
  repeat_plans ||..o{ repeat_occurrences : "repeat_plan_id"
  rate_requests |o..o{ repeat_occurrences : "rate_request_id"
  shipments |o..o| repeat_occurrences : "shipment_id"
```

## Complaint (UC-06, P1)

```mermaid
%%{init: {'theme':'base','themeVariables':{'primaryColor':'#ffffff','primaryTextColor':'#000000','primaryBorderColor':'#000000','lineColor':'#000000','background':'#ffffff','tertiaryColor':'#ffffff','edgeLabelBackground':'#ffffff'}}}%%
erDiagram
  direction LR
  shipments {
    bigint shipment_id PK
    bigint user_id FK
    bigint rate_id FK, UK
    bigint carrier_id FK
    varchar(30) shipment_status FK "nullable"
  }
  complaint_tickets {
    bigint complaint_id PK
    bigint shipment_id FK
    bigint created_by_user_id FK
    bigint assigned_to_user_id FK "nullable"
    varchar(50) complaint_code UK
    varchar(40) category
    varchar(200) subject
    text description
    varchar(30) status
    varchar(20) forwarding_method
    varchar(30) forwarding_status
    varchar(100) carrier_ticket_id
    varchar(150) carrier_reference
    varchar(100) idempotency_key UK
    timestamp last_forwarded_at
    timestamp resolved_at
    timestamp closed_at
    timestamp created_at
    timestamp updated_at
  }
  users {
    bigint user_id PK
  }
  complaint_evidence {
    bigint evidence_id PK
    bigint complaint_id FK
    bigint uploaded_by_user_id FK
    varchar(255) file_name
    varchar(100) mime_type
    bigint file_size_bytes
    text storage_key UK
    varchar(64) checksum_sha256
    text evidence_note
    timestamp uploaded_at
  }
  complaint_history {
    bigint history_id PK
    bigint complaint_id FK
    bigint actor_user_id FK "nullable"
    varchar(20) actor_type
    varchar(40) event_type
    varchar(30) from_status
    varchar(30) to_status
    text message
    jsonb event_metadata
    timestamp occurred_at
  }
  shipments ||..o{ complaint_tickets : "shipment_id"
  users ||..o{ complaint_tickets : "created_by_user_id"
  users |o..o{ complaint_tickets : "assigned_to_user_id"
  complaint_tickets ||..o{ complaint_evidence : "complaint_id"
  users ||..o{ complaint_evidence : "uploaded_by_user_id"
  complaint_tickets ||..o{ complaint_history : "complaint_id"
  users |o..o{ complaint_history : "actor_user_id"
```
