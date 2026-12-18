-- Stage 8: reports. Sales are read by payment date (SPEC RF35); holds never paid have no
-- paid_at, so the index leaves them out.
CREATE INDEX "purchases_paid_at_idx" ON "purchases" ("paid_at") WHERE "paid_at" IS NOT NULL;
