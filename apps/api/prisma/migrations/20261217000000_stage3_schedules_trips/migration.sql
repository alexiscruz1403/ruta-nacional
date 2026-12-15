-- CreateEnum
CREATE TYPE "trip_status" AS ENUM ('SCHEDULED', 'IN_PROGRESS', 'FINISHED', 'CANCELLED');

-- CreateTable
CREATE TABLE "schedules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "route_id" UUID NOT NULL,
    "first_departure" TIME(0) NOT NULL,
    "last_departure" TIME(0),
    "frequency_minutes" INTEGER,
    "days_of_week" SMALLINT NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE NOT NULL,
    "default_vehicle_id" UUID,
    "default_driver_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "route_id" UUID NOT NULL,
    "schedule_id" UUID,
    "vehicle_id" UUID,
    "driver_id" UUID,
    "service_date" DATE NOT NULL,
    "departure_at" TIMESTAMPTZ(6) NOT NULL,
    "arrival_at" TIMESTAMPTZ(6) NOT NULL,
    "status" "trip_status" NOT NULL DEFAULT 'SCHEDULED',
    "actual_departure_at" TIMESTAMPTZ(6),
    "actual_arrival_at" TIMESTAMPTZ(6),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "schedules_route_id_idx" ON "schedules"("route_id");

-- CreateIndex
CREATE INDEX "trips_route_id_departure_at_idx" ON "trips"("route_id", "departure_at");

-- CreateIndex
CREATE INDEX "trips_driver_id_service_date_idx" ON "trips"("driver_id", "service_date");

-- CreateIndex
CREATE INDEX "trips_departure_at_idx" ON "trips"("departure_at");

-- CreateIndex
CREATE UNIQUE INDEX "trips_schedule_id_departure_at_key" ON "trips"("schedule_id", "departure_at");

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_default_vehicle_id_fkey" FOREIGN KEY ("default_vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_default_driver_id_fkey" FOREIGN KEY ("default_driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─── SQL only (Prisma cannot model it) ───────────────────────────────────────

-- Fixed departure (no last departure, no frequency) or every N minutes between first and last.
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_days_check" CHECK (days_of_week BETWEEN 1 AND 127);
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_validity_check" CHECK (valid_to >= valid_from);
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_frequency_check" CHECK (
  (last_departure IS NULL) = (frequency_minutes IS NULL)
  AND (last_departure IS NULL OR last_departure > first_departure)
  AND (frequency_minutes IS NULL OR frequency_minutes BETWEEN 5 AND 1440)
);

ALTER TABLE "trips" ADD CONSTRAINT "trips_arrival_check" CHECK (arrival_at > departure_at);

-- Search of scheduled trips by day (SPEC §5.3).
CREATE INDEX "trips_scheduled_service_date_idx" ON "trips"("service_date") WHERE status = 'SCHEDULED';

-- A driver or a vehicle cannot be on two trips at the same time. Ranges are [departure, arrival),
-- so a trip may start the minute the previous one arrives. Cancelled trips free their range.
ALTER TABLE "trips" ADD CONSTRAINT "trips_no_driver_overlap" EXCLUDE USING gist (
  driver_id WITH =,
  tstzrange(departure_at, arrival_at, '[)') WITH &&
) WHERE (status <> 'CANCELLED' AND driver_id IS NOT NULL);

ALTER TABLE "trips" ADD CONSTRAINT "trips_no_vehicle_overlap" EXCLUDE USING gist (
  vehicle_id WITH =,
  tstzrange(departure_at, arrival_at, '[)') WITH &&
) WHERE (status <> 'CANCELLED' AND vehicle_id IS NOT NULL);
