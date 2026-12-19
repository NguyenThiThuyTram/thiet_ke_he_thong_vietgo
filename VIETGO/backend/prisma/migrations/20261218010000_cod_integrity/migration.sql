-- COD is an integer VND booking snapshot. Invalid historical rows must be reviewed
-- before migrating; this migration intentionally does not rewrite amounts.
ALTER TABLE "rate_requests"
  ADD CONSTRAINT "chk_rate_request_cod_nonnegative" CHECK ("cod_amount" >= 0);
ALTER TABLE "shipments"
  ADD CONSTRAINT "chk_shipment_cod_nonnegative" CHECK ("cod_amount" >= 0),
  ADD CONSTRAINT "chk_shipment_cod_data_status" CHECK ("cod_data_status" IN ('NOT_APPLICABLE','PENDING','AVAILABLE','UNSUPPORTED','ERROR'));
ALTER TABLE "shipment_templates"
  ADD CONSTRAINT "chk_template_cod_nonnegative" CHECK ("cod_amount" >= 0);
