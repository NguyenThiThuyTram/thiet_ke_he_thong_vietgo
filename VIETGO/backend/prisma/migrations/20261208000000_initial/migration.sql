BEGIN;

CREATE TABLE "users" (
  "user_id" bigserial NOT NULL,
  CONSTRAINT "users_pkey" PRIMARY KEY ("user_id"),
  "full_name" varchar(100) NOT NULL,
  "email" varchar(255) NOT NULL,
  "password_hash" varchar(255) NOT NULL,
  "phone" varchar(20),
  "role" varchar(10) NOT NULL DEFAULT 'USER',
  "created_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "chk_user_role" CHECK (role IN ('USER', 'ADMIN'))
);

CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");

CREATE TABLE "rate_requests" (
  "rate_request_id" bigserial NOT NULL,
  CONSTRAINT "rate_requests_pkey" PRIMARY KEY ("rate_request_id"),
  "user_id" bigint NOT NULL,
  "sender_name" varchar(100) NOT NULL,
  "sender_phone" varchar(20) NOT NULL,
  "sender_address" text NOT NULL,
  "sender_province_code" varchar(40) NOT NULL,
  "sender_ward_code" varchar(40) NOT NULL,
  "receiver_name" varchar(100) NOT NULL,
  "receiver_phone" varchar(20) NOT NULL,
  "receiver_address" text NOT NULL,
  "receiver_province_code" varchar(40) NOT NULL,
  "receiver_ward_code" varchar(40) NOT NULL,
  "payer" varchar(20) NOT NULL DEFAULT 'SHOP',
  "cod_amount" bigint NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "rate_requests_user_id_created_at_idx" ON "rate_requests" ("user_id", "created_at");

CREATE TABLE "parcels" (
  "parcel_id" bigserial NOT NULL,
  CONSTRAINT "parcels_pkey" PRIMARY KEY ("parcel_id"),
  "rate_request_id" bigint NOT NULL,
  "item_description" text,
  "weight_grams" int NOT NULL,
  "length_cm" decimal(8,2),
  "width_cm" decimal(8,2),
  "height_cm" decimal(8,2),
  "declared_value" bigint
);

CREATE UNIQUE INDEX "parcels_rate_request_id_key" ON "parcels" ("rate_request_id");

CREATE TABLE "parcel_items" (
  "parcel_item_id" bigserial NOT NULL,
  CONSTRAINT "parcel_items_pkey" PRIMARY KEY ("parcel_item_id"),
  "parcel_id" bigint NOT NULL,
  "item_name" varchar(255) NOT NULL,
  "quantity" int NOT NULL,
  "item_price" bigint,
  "item_code" varchar(100)
);

CREATE INDEX "parcel_items_parcel_id_idx" ON "parcel_items" ("parcel_id");

CREATE TABLE "carriers" (
  "carrier_id" bigserial NOT NULL,
  CONSTRAINT "carriers_pkey" PRIMARY KEY ("carrier_id"),
  "carrier_code" varchar(20) NOT NULL,
  "carrier_name" varchar(100) NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE UNIQUE INDEX "carriers_carrier_code_key" ON "carriers" ("carrier_code");

CREATE TABLE "carrier_services" (
  "service_id" bigserial NOT NULL,
  CONSTRAINT "carrier_services_pkey" PRIMARY KEY ("service_id"),
  "carrier_id" bigint NOT NULL,
  "service_code" varchar(60) NOT NULL,
  "service_name" varchar(100) NOT NULL,
  "is_active" boolean NOT NULL DEFAULT true
);

CREATE UNIQUE INDEX "carrier_services_carrier_id_service_code_key" ON "carrier_services" ("carrier_id", "service_code");

CREATE UNIQUE INDEX "carrier_services_service_id_carrier_id_key" ON "carrier_services" ("service_id", "carrier_id");

CREATE TABLE "quote_attempts" (
  "quote_attempt_id" bigserial NOT NULL,
  CONSTRAINT "quote_attempts_pkey" PRIMARY KEY ("quote_attempt_id"),
  "rate_request_id" bigint NOT NULL,
  "carrier_id" bigint NOT NULL,
  "request_status" varchar(30) NOT NULL,
  "error_code" varchar(60),
  "error_message" text,
  "is_mock" boolean NOT NULL DEFAULT false,
  "requested_at" timestamp NOT NULL DEFAULT now(),
  "completed_at" timestamp
);

CREATE INDEX "quote_attempts_rate_request_id_carrier_id_requested_at_idx" ON "quote_attempts" ("rate_request_id", "carrier_id", "requested_at");

CREATE UNIQUE INDEX "quote_attempts_quote_attempt_id_carrier_id_key" ON "quote_attempts" ("quote_attempt_id", "carrier_id");

CREATE TABLE "rates" (
  "rate_id" bigserial NOT NULL,
  CONSTRAINT "rates_pkey" PRIMARY KEY ("rate_id"),
  "quote_attempt_id" bigint NOT NULL,
  "carrier_id" bigint NOT NULL,
  "service_id" bigint NOT NULL,
  "carrier_rate_id" varchar(100),
  "shipping_fee" bigint,
  "surcharge_fee" bigint,
  "service_fee" bigint,
  "total_fee" bigint,
  "fee_data_status" varchar(30) NOT NULL DEFAULT 'UNAVAILABLE',
  "eta_min_days" int,
  "eta_max_days" int,
  "eta_expected_at" timestamp,
  "eta_source" varchar(60),
  "eta_raw" text,
  "is_available" boolean NOT NULL DEFAULT false,
  "quoted_at" timestamp NOT NULL DEFAULT now(),
  "expires_at" timestamp
);

CREATE UNIQUE INDEX "rates_quote_attempt_id_service_id_key" ON "rates" ("quote_attempt_id", "service_id");

CREATE INDEX "rates_service_id_carrier_id_idx" ON "rates" ("service_id", "carrier_id");

CREATE UNIQUE INDEX "rates_rate_id_carrier_id_key" ON "rates" ("rate_id", "carrier_id");

CREATE TABLE "shipment_statuses" (
  "status_code" varchar(30) NOT NULL,
  CONSTRAINT "shipment_statuses_pkey" PRIMARY KEY ("status_code"),
  "status_name" varchar(100) NOT NULL,
  "is_final" boolean NOT NULL DEFAULT false
);

CREATE TABLE "shipments" (
  "shipment_id" bigserial NOT NULL,
  CONSTRAINT "shipments_pkey" PRIMARY KEY ("shipment_id"),
  "booking_key" varchar(100) NOT NULL,
  "user_id" bigint NOT NULL,
  "rate_id" bigint NOT NULL,
  "carrier_id" bigint NOT NULL,
  "vietgo_tracking_code" varchar(100) NOT NULL,
  "carrier_tracking_code" varchar(100),
  "booking_status" varchar(30) NOT NULL DEFAULT 'PENDING',
  "shipment_status" varchar(30),
  "sender_name" varchar(100) NOT NULL,
  "sender_phone" varchar(20) NOT NULL,
  "sender_address" text NOT NULL,
  "sender_province_code" varchar(40) NOT NULL,
  "sender_ward_code" varchar(40) NOT NULL,
  "receiver_name" varchar(100) NOT NULL,
  "receiver_phone" varchar(20) NOT NULL,
  "receiver_address" text NOT NULL,
  "receiver_province_code" varchar(40) NOT NULL,
  "receiver_ward_code" varchar(40) NOT NULL,
  "payer" varchar(20) NOT NULL,
  "parcel_snapshot" jsonb NOT NULL,
  "cod_amount" bigint NOT NULL DEFAULT 0,
  "cod_data_status" varchar(30) NOT NULL DEFAULT 'NOT_APPLICABLE',
  "cod_status" varchar(40),
  "cod_carrier_status" varchar(100),
  "cod_source" varchar(50),
  "cod_updated_at" timestamp,
  "confirmed_shipping_fee" bigint,
  "confirmed_total_fee" bigint,
  "tracking_sync_status" varchar(30),
  "tracking_last_checked_at" timestamp,
  "tracking_last_error" text,
  "status_updated_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp
);

CREATE INDEX "shipments_user_id_created_at_idx" ON "shipments" ("user_id", "created_at");

CREATE UNIQUE INDEX "shipments_carrier_id_carrier_tracking_code_key" ON "shipments" ("carrier_id", "carrier_tracking_code");

CREATE UNIQUE INDEX "shipments_rate_id_carrier_id_key" ON "shipments" ("rate_id", "carrier_id");

CREATE UNIQUE INDEX "shipments_booking_key_key" ON "shipments" ("booking_key");

CREATE UNIQUE INDEX "shipments_rate_id_key" ON "shipments" ("rate_id");

CREATE UNIQUE INDEX "shipments_vietgo_tracking_code_key" ON "shipments" ("vietgo_tracking_code");

CREATE TABLE "booking_attempts" (
  "attempt_id" bigserial NOT NULL,
  CONSTRAINT "booking_attempts_pkey" PRIMARY KEY ("attempt_id"),
  "shipment_id" bigint NOT NULL,
  "attempt_no" int NOT NULL,
  "attempt_status" varchar(30) NOT NULL,
  "carrier_reference" varchar(100),
  "error_code" varchar(60),
  "error_message" text,
  "attempted_at" timestamp NOT NULL DEFAULT now(),
  "completed_at" timestamp
);

CREATE UNIQUE INDEX "booking_attempts_shipment_id_attempt_no_key" ON "booking_attempts" ("shipment_id", "attempt_no");

CREATE TABLE "tracking_events" (
  "tracking_event_id" bigserial NOT NULL,
  CONSTRAINT "tracking_events_pkey" PRIMARY KEY ("tracking_event_id"),
  "shipment_id" bigint NOT NULL,
  "carrier_event_id" varchar(100),
  "event_fingerprint" varchar(128) NOT NULL,
  "carrier_status" varchar(100) NOT NULL,
  "normalized_status" varchar(30),
  "description" text,
  "event_time" timestamp,
  "received_at" timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX "tracking_events_shipment_id_event_fingerprint_key" ON "tracking_events" ("shipment_id", "event_fingerprint");

CREATE INDEX "tracking_events_shipment_id_event_time_idx" ON "tracking_events" ("shipment_id", "event_time");

CREATE TABLE "shipment_templates" (
  "template_id" bigserial NOT NULL,
  CONSTRAINT "shipment_templates_pkey" PRIMARY KEY ("template_id"),
  "user_id" bigint NOT NULL,
  "template_name" varchar(150) NOT NULL,
  "sender_name" varchar(100) NOT NULL,
  "sender_phone" varchar(20) NOT NULL,
  "sender_address" text NOT NULL,
  "sender_province_code" varchar(40),
  "sender_ward_code" varchar(40),
  "receiver_name" varchar(100) NOT NULL,
  "receiver_phone" varchar(20) NOT NULL,
  "receiver_address" text NOT NULL,
  "receiver_province_code" varchar(40),
  "receiver_ward_code" varchar(40),
  "item_description" text,
  "items_snapshot" jsonb NOT NULL,
  "weight_grams" int NOT NULL,
  "length_cm" decimal(8,2),
  "width_cm" decimal(8,2),
  "height_cm" decimal(8,2),
  "declared_value" bigint,
  "payer" varchar(20) NOT NULL DEFAULT 'SHOP',
  "cod_amount" bigint NOT NULL DEFAULT 0,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp
);

CREATE UNIQUE INDEX "shipment_templates_template_id_user_id_key" ON "shipment_templates" ("template_id", "user_id");

CREATE INDEX "shipment_templates_user_id_created_at_idx" ON "shipment_templates" ("user_id", "created_at");

CREATE TABLE "repeat_plans" (
  "repeat_plan_id" bigserial NOT NULL,
  CONSTRAINT "repeat_plans_pkey" PRIMARY KEY ("repeat_plan_id"),
  "template_id" bigint NOT NULL,
  "user_id" bigint NOT NULL,
  "plan_name" varchar(150) NOT NULL,
  "frequency" varchar(20) NOT NULL,
  "day_of_week" int,
  "day_of_month" int,
  "start_date" date NOT NULL,
  "end_date" date,
  "next_run_date" date,
  "plan_status" varchar(20) NOT NULL DEFAULT 'ACTIVE',
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp
);

CREATE UNIQUE INDEX "repeat_plans_repeat_plan_id_user_id_key" ON "repeat_plans" ("repeat_plan_id", "user_id");

CREATE INDEX "repeat_plans_user_id_plan_status_idx" ON "repeat_plans" ("user_id", "plan_status");

CREATE TABLE "repeat_occurrences" (
  "occurrence_id" bigserial NOT NULL,
  CONSTRAINT "repeat_occurrences_pkey" PRIMARY KEY ("occurrence_id"),
  "repeat_plan_id" bigint NOT NULL,
  "scheduled_for" date NOT NULL,
  "occurrence_status" varchar(30) NOT NULL DEFAULT 'DRAFT_READY',
  "draft_snapshot" jsonb NOT NULL,
  "rate_request_id" bigint,
  "shipment_id" bigint,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp
);

CREATE UNIQUE INDEX "repeat_occurrences_repeat_plan_id_scheduled_for_key" ON "repeat_occurrences" ("repeat_plan_id", "scheduled_for");

CREATE UNIQUE INDEX "repeat_occurrences_shipment_id_key" ON "repeat_occurrences" ("shipment_id");

CREATE TABLE "complaint_tickets" (
  "complaint_id" bigserial NOT NULL,
  CONSTRAINT "complaint_tickets_pkey" PRIMARY KEY ("complaint_id"),
  "shipment_id" bigint NOT NULL,
  "created_by_user_id" bigint NOT NULL,
  "assigned_to_user_id" bigint,
  "complaint_code" varchar(50) NOT NULL,
  "category" varchar(40) NOT NULL,
  "subject" varchar(200) NOT NULL,
  "description" text NOT NULL,
  "status" varchar(30) NOT NULL DEFAULT 'OPEN',
  "forwarding_method" varchar(20) NOT NULL,
  "forwarding_status" varchar(30) NOT NULL DEFAULT 'NOT_SENT',
  "carrier_ticket_id" varchar(100),
  "carrier_reference" varchar(150),
  "idempotency_key" varchar(100) NOT NULL,
  "last_forwarded_at" timestamp,
  "resolved_at" timestamp,
  "closed_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT now(),
  "updated_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "chk_complaint_status" CHECK (status IN ('OPEN', 'IN_REVIEW', 'WAITING_CUSTOMER', 'WAITING_CARRIER', 'RESOLVED', 'REJECTED', 'CLOSED')),
  CONSTRAINT "chk_complaint_category" CHECK (category IN ('DELAYED', 'LOST', 'DAMAGED', 'OTHER')),
  CONSTRAINT "chk_complaint_forwarding_status" CHECK (forwarding_status IN ('NOT_SENT', 'PENDING', 'SENT', 'UNKNOWN', 'FAILED')),
  CONSTRAINT "chk_complaint_forwarding_method" CHECK (forwarding_method IN ('GHN_API', 'GHTK_MANUAL'))
);

CREATE INDEX "complaint_tickets_shipment_id_created_at_idx" ON "complaint_tickets" ("shipment_id", "created_at");

CREATE INDEX "complaint_tickets_created_by_user_id_created_at_idx" ON "complaint_tickets" ("created_by_user_id", "created_at");

CREATE INDEX "complaint_tickets_assigned_to_user_id_status_idx" ON "complaint_tickets" ("assigned_to_user_id", "status");

CREATE INDEX "complaint_tickets_status_created_at_idx" ON "complaint_tickets" ("status", "created_at");

CREATE UNIQUE INDEX "complaint_tickets_forwarding_method_carrier_ticket_id_key" ON "complaint_tickets" ("forwarding_method", "carrier_ticket_id");

CREATE UNIQUE INDEX "complaint_tickets_complaint_code_key" ON "complaint_tickets" ("complaint_code");

CREATE UNIQUE INDEX "complaint_tickets_idempotency_key_key" ON "complaint_tickets" ("idempotency_key");

CREATE TABLE "complaint_evidence" (
  "evidence_id" bigserial NOT NULL,
  CONSTRAINT "complaint_evidence_pkey" PRIMARY KEY ("evidence_id"),
  "complaint_id" bigint NOT NULL,
  "uploaded_by_user_id" bigint NOT NULL,
  "file_name" varchar(255) NOT NULL,
  "mime_type" varchar(100) NOT NULL,
  "file_size_bytes" bigint NOT NULL,
  "storage_key" text NOT NULL,
  "checksum_sha256" varchar(64),
  "evidence_note" text,
  "uploaded_at" timestamp NOT NULL DEFAULT now()
);

CREATE INDEX "complaint_evidence_complaint_id_uploaded_at_idx" ON "complaint_evidence" ("complaint_id", "uploaded_at");

CREATE UNIQUE INDEX "complaint_evidence_storage_key_key" ON "complaint_evidence" ("storage_key");

CREATE TABLE "complaint_history" (
  "history_id" bigserial NOT NULL,
  CONSTRAINT "complaint_history_pkey" PRIMARY KEY ("history_id"),
  "complaint_id" bigint NOT NULL,
  "actor_user_id" bigint,
  "actor_type" varchar(20) NOT NULL,
  "event_type" varchar(40) NOT NULL,
  "from_status" varchar(30),
  "to_status" varchar(30),
  "message" text,
  "event_metadata" jsonb,
  "occurred_at" timestamp NOT NULL DEFAULT now(),
  CONSTRAINT "chk_complaint_history_from_status" CHECK (from_status IS NULL OR from_status IN ('OPEN', 'IN_REVIEW', 'WAITING_CUSTOMER', 'WAITING_CARRIER', 'RESOLVED', 'REJECTED', 'CLOSED')),
  CONSTRAINT "chk_complaint_history_to_status" CHECK (to_status IS NULL OR to_status IN ('OPEN', 'IN_REVIEW', 'WAITING_CUSTOMER', 'WAITING_CARRIER', 'RESOLVED', 'REJECTED', 'CLOSED'))
);

CREATE INDEX "complaint_history_complaint_id_occurred_at_idx" ON "complaint_history" ("complaint_id", "occurred_at");

CREATE INDEX "complaint_history_actor_user_id_occurred_at_idx" ON "complaint_history" ("actor_user_id", "occurred_at");

ALTER TABLE "rate_requests" ADD CONSTRAINT "rate_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "parcels" ADD CONSTRAINT "parcels_rate_request_id_fkey" FOREIGN KEY ("rate_request_id") REFERENCES "rate_requests" ("rate_request_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "parcel_items" ADD CONSTRAINT "parcel_items_parcel_id_fkey" FOREIGN KEY ("parcel_id") REFERENCES "parcels" ("parcel_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "carrier_services" ADD CONSTRAINT "carrier_services_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers" ("carrier_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quote_attempts" ADD CONSTRAINT "quote_attempts_rate_request_id_fkey" FOREIGN KEY ("rate_request_id") REFERENCES "rate_requests" ("rate_request_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "quote_attempts" ADD CONSTRAINT "quote_attempts_carrier_id_fkey" FOREIGN KEY ("carrier_id") REFERENCES "carriers" ("carrier_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_shipment_status_fkey" FOREIGN KEY ("shipment_status") REFERENCES "shipment_statuses" ("status_code") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "booking_attempts" ADD CONSTRAINT "booking_attempts_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("shipment_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "tracking_events" ADD CONSTRAINT "tracking_events_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("shipment_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "tracking_events" ADD CONSTRAINT "tracking_events_normalized_status_fkey" FOREIGN KEY ("normalized_status") REFERENCES "shipment_statuses" ("status_code") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "rates" ADD CONSTRAINT "rates_quote_attempt_id_carrier_id_fkey" FOREIGN KEY ("quote_attempt_id", "carrier_id") REFERENCES "quote_attempts" ("quote_attempt_id", "carrier_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "rates" ADD CONSTRAINT "rates_service_id_carrier_id_fkey" FOREIGN KEY ("service_id", "carrier_id") REFERENCES "carrier_services" ("service_id", "carrier_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "shipments" ADD CONSTRAINT "shipments_rate_id_carrier_id_fkey" FOREIGN KEY ("rate_id", "carrier_id") REFERENCES "rates" ("rate_id", "carrier_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "shipment_templates" ADD CONSTRAINT "shipment_templates_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "repeat_plans" ADD CONSTRAINT "repeat_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "repeat_occurrences" ADD CONSTRAINT "repeat_occurrences_repeat_plan_id_fkey" FOREIGN KEY ("repeat_plan_id") REFERENCES "repeat_plans" ("repeat_plan_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "repeat_occurrences" ADD CONSTRAINT "repeat_occurrences_rate_request_id_fkey" FOREIGN KEY ("rate_request_id") REFERENCES "rate_requests" ("rate_request_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "repeat_occurrences" ADD CONSTRAINT "repeat_occurrences_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("shipment_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "repeat_plans" ADD CONSTRAINT "repeat_plans_template_id_user_id_fkey" FOREIGN KEY ("template_id", "user_id") REFERENCES "shipment_templates" ("template_id", "user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_tickets" ADD CONSTRAINT "complaint_tickets_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments" ("shipment_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_tickets" ADD CONSTRAINT "complaint_tickets_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_tickets" ADD CONSTRAINT "complaint_tickets_assigned_to_user_id_fkey" FOREIGN KEY ("assigned_to_user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_evidence" ADD CONSTRAINT "complaint_evidence_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "complaint_tickets" ("complaint_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_evidence" ADD CONSTRAINT "complaint_evidence_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_history" ADD CONSTRAINT "complaint_history_complaint_id_fkey" FOREIGN KEY ("complaint_id") REFERENCES "complaint_tickets" ("complaint_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "complaint_history" ADD CONSTRAINT "complaint_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users" ("user_id") ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE UNIQUE INDEX booking_attempts_unresolved_shipment_key ON booking_attempts (shipment_id) WHERE attempt_status IN ('PENDING', 'UNKNOWN');

COMMIT;
