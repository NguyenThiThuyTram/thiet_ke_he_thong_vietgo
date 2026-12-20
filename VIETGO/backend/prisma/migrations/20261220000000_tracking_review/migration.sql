ALTER TABLE "tracking_events"
  ADD COLUMN "review_reason" VARCHAR(40),
  ADD COLUMN "reviewed_at" TIMESTAMP(6),
  ADD COLUMN "reviewed_by" VARCHAR(30);

CREATE INDEX "tracking_events_review_idx" ON "tracking_events" ("review_reason", "reviewed_at");
