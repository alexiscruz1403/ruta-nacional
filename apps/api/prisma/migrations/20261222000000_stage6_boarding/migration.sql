-- CreateEnum
CREATE TYPE "scan_result" AS ENUM ('OK', 'ALREADY_BOARDED', 'WRONG_TRIP', 'WRONG_STOP', 'CANCELLED', 'INVALID');

-- AlterTable
ALTER TABLE "tickets" ADD COLUMN     "boarded_stop_order" SMALLINT;

-- CreateTable
CREATE TABLE "ticket_scans" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "ticket_id" UUID,
    "trip_id" UUID NOT NULL,
    "scanned_by" UUID NOT NULL,
    "result" "scan_result" NOT NULL,
    "stop_order" SMALLINT,
    "scanned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ticket_scans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ticket_scans_trip_scanned_idx" ON "ticket_scans"("trip_id", "scanned_at" DESC);

-- CreateIndex
CREATE INDEX "ticket_scans_ticket_id_idx" ON "ticket_scans"("ticket_id");

-- AddForeignKey
ALTER TABLE "ticket_scans" ADD CONSTRAINT "ticket_scans_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_scans" ADD CONSTRAINT "ticket_scans_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ticket_scans" ADD CONSTRAINT "ticket_scans_scanned_by_fkey" FOREIGN KEY ("scanned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Stop orders start at 1, like route_stops.stop_order.
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_boarded_stop_check"
  CHECK (boarded_stop_order IS NULL OR boarded_stop_order >= 1);
