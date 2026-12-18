-- CreateEnum
CREATE TYPE "incident_type" AS ENUM ('DELAY', 'MECHANICAL', 'ACCIDENT', 'ROAD', 'PASSENGER', 'OTHER');

-- CreateTable
CREATE TABLE "trip_stop_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trip_id" UUID NOT NULL,
    "route_stop_id" UUID NOT NULL,
    "scheduled_arrival" TIMESTAMPTZ(6) NOT NULL,
    "actual_arrival" TIMESTAMPTZ(6),
    "actual_departure" TIMESTAMPTZ(6),
    "skipped" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "trip_stop_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "trip_id" UUID NOT NULL,
    "reported_by" UUID NOT NULL,
    "type" "incident_type" NOT NULL,
    "description" TEXT NOT NULL,
    "delay_minutes" INTEGER,
    "route_stop_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_attachments" (
    "incident_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,

    CONSTRAINT "incident_attachments_pkey" PRIMARY KEY ("incident_id","file_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trip_stop_events_trip_id_route_stop_id_key" ON "trip_stop_events"("trip_id", "route_stop_id");

-- CreateIndex
CREATE INDEX "incidents_trip_id_created_at_idx" ON "incidents"("trip_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "incidents_created_at_idx" ON "incidents"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "trip_stop_events" ADD CONSTRAINT "trip_stop_events_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_stop_events" ADD CONSTRAINT "trip_stop_events_route_stop_id_fkey" FOREIGN KEY ("route_stop_id") REFERENCES "route_stops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incidents" ADD CONSTRAINT "incidents_route_stop_id_fkey" FOREIGN KEY ("route_stop_id") REFERENCES "route_stops"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_attachments" ADD CONSTRAINT "incident_attachments_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_attachments" ADD CONSTRAINT "incident_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Open incidents, for the counter in the backoffice rail.
CREATE INDEX "incidents_open_idx" ON "incidents"("created_at" DESC) WHERE resolved_at IS NULL;

ALTER TABLE "incidents" ADD CONSTRAINT "incidents_delay_check"
  CHECK (delay_minutes IS NULL OR delay_minutes BETWEEN 0 AND 1440);

-- A departure needs an arrival first, and a skipped stop has neither.
ALTER TABLE "trip_stop_events" ADD CONSTRAINT "trip_stop_events_times_check"
  CHECK (
    (skipped AND actual_arrival IS NULL AND actual_departure IS NULL)
    OR (NOT skipped AND (actual_departure IS NULL OR actual_arrival IS NOT NULL))
  );
