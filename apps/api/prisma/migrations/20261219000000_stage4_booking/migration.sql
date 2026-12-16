-- CreateEnum
CREATE TYPE "sale_channel" AS ENUM ('ONLINE', 'BOX_OFFICE');

-- CreateEnum
CREATE TYPE "purchase_status" AS ENUM ('PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "ticket_status" AS ENUM ('HELD', 'CONFIRMED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "boarding_status" AS ENUM ('PENDING', 'BOARDED', 'ALIGHTED', 'NO_SHOW');

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(12) NOT NULL,
    "user_id" UUID,
    "seller_id" UUID,
    "branch_id" UUID,
    "channel" "sale_channel" NOT NULL DEFAULT 'ONLINE',
    "buyer_email" CITEXT,
    "buyer_name" VARCHAR(150),
    "access_token_hash" VARCHAR(64),
    "total" DECIMAL(12,2) NOT NULL,
    "status" "purchase_status" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "mp_order_id" VARCHAR(64),
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(12) NOT NULL,
    "purchase_id" UUID NOT NULL,
    "trip_id" UUID NOT NULL,
    "seat_number" INTEGER NOT NULL,
    "from_order" SMALLINT NOT NULL,
    "to_order" SMALLINT NOT NULL,
    "origin_stop_id" UUID NOT NULL,
    "destination_stop_id" UUID NOT NULL,
    "passenger_first_name" VARCHAR(75),
    "passenger_last_name" VARCHAR(75),
    "doc_type" VARCHAR(20),
    "doc_number" VARCHAR(20),
    "price" DECIMAL(12,2) NOT NULL,
    "status" "ticket_status" NOT NULL DEFAULT 'HELD',
    "hold_expires_at" TIMESTAMPTZ(6),
    "boarding_status" "boarding_status" NOT NULL DEFAULT 'PENDING',
    "boarded_at" TIMESTAMPTZ(6),
    "alighted_at" TIMESTAMPTZ(6),
    "qr_nonce" VARCHAR(32),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "purchases_code_key" ON "purchases"("code");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_code_key" ON "tickets"("code");

-- CreateIndex
CREATE INDEX "tickets_purchase_id_idx" ON "tickets"("purchase_id");

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_origin_stop_id_fkey" FOREIGN KEY ("origin_stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_destination_stop_id_fkey" FOREIGN KEY ("destination_stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── SQL only (Prisma cannot model it) ───────────────────────────────────────

ALTER TABLE "purchases" ADD CONSTRAINT "purchases_total_check" CHECK (total >= 0);
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_price_check" CHECK (price >= 0);
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_segment_check" CHECK (from_order < to_order);

-- The stops a ticket covers, half open: A→B (1,2) and B→C (2,3) do not overlap (SPEC §5.4).
ALTER TABLE "tickets"
  ADD COLUMN "segment" int4range
  GENERATED ALWAYS AS (int4range(from_order, to_order, '[)')) STORED;

-- A seat of a trip cannot have two active tickets on overlapping segments. This is the
-- guarantee: the service only maps the 23P01 it raises to a 409.
ALTER TABLE "tickets" ADD CONSTRAINT "no_double_booking" EXCLUDE USING gist (
  trip_id WITH =,
  seat_number WITH =,
  segment WITH &&
) WHERE (status IN ('HELD', 'CONFIRMED'));

-- Partial indexes (SPEC §5.3).
CREATE INDEX "tickets_active_trip_idx" ON "tickets"("trip_id") WHERE status IN ('HELD', 'CONFIRMED');
CREATE INDEX "tickets_held_expiry_idx" ON "tickets"("hold_expires_at") WHERE status = 'HELD';
CREATE INDEX "purchases_pending_expiry_idx" ON "purchases"("expires_at") WHERE status = 'PENDING_PAYMENT';
CREATE INDEX "purchases_user_created_idx" ON "purchases"("user_id", "created_at" DESC);
CREATE INDEX "purchases_buyer_email_idx" ON "purchases"("buyer_email");
