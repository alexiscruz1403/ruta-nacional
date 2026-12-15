-- CreateEnum
CREATE TYPE "seat_type" AS ENUM ('SEMI_CAMA', 'CAMA', 'EJECUTIVO');

-- CreateEnum
CREATE TYPE "vehicle_status" AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "route_direction" AS ENUM ('OUTBOUND', 'RETURN');

-- CreateTable
CREATE TABLE "driver_profiles" (
    "user_id" UUID NOT NULL,
    "license_number" VARCHAR(30) NOT NULL,
    "license_category" VARCHAR(20),
    "license_expires_at" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_profiles_pkey" PRIMARY KEY ("user_id")
);

-- CreateTable
CREATE TABLE "seat_layouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "decks" SMALLINT NOT NULL,
    "rows" SMALLINT NOT NULL,
    "cols" SMALLINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seat_layouts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "layout_seats" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "layout_id" UUID NOT NULL,
    "seat_number" INTEGER NOT NULL,
    "deck" SMALLINT NOT NULL,
    "row" SMALLINT NOT NULL,
    "col" SMALLINT NOT NULL,
    "seat_type" "seat_type" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "layout_seats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plate" VARCHAR(10) NOT NULL,
    "internal_number" VARCHAR(10),
    "brand" VARCHAR(60) NOT NULL,
    "model" VARCHAR(60) NOT NULL,
    "year" SMALLINT NOT NULL,
    "photo_file_id" UUID,
    "layout_id" UUID NOT NULL,
    "capacity" INTEGER NOT NULL,
    "status" "vehicle_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(10) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "routes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "line_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "direction" "route_direction" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "routes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(100) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "address" VARCHAR(200),
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    "terminal_id" UUID,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_stops" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "route_id" UUID NOT NULL,
    "stop_id" UUID NOT NULL,
    "stop_order" SMALLINT NOT NULL,
    "minutes_from_start" INTEGER NOT NULL,
    "dwell_minutes" SMALLINT NOT NULL DEFAULT 0,
    "fare_from_start" DECIMAL(12,2) NOT NULL,
    "boarding_allowed" BOOLEAN NOT NULL DEFAULT true,
    "alighting_allowed" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_stops_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "driver_profiles_license_number_key" ON "driver_profiles"("license_number");

-- CreateIndex
CREATE UNIQUE INDEX "layout_seats_layout_id_seat_number_key" ON "layout_seats"("layout_id", "seat_number");

-- CreateIndex
CREATE UNIQUE INDEX "layout_seats_layout_id_deck_row_col_key" ON "layout_seats"("layout_id", "deck", "row", "col");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_plate_key" ON "vehicles"("plate");

-- CreateIndex
CREATE INDEX "vehicles_status_idx" ON "vehicles"("status");

-- CreateIndex
CREATE UNIQUE INDEX "lines_code_key" ON "lines"("code");

-- CreateIndex
CREATE UNIQUE INDEX "routes_line_id_direction_key" ON "routes"("line_id", "direction");

-- CreateIndex
CREATE INDEX "route_stops_stop_id_route_id_idx" ON "route_stops"("stop_id", "route_id");

-- CreateIndex
CREATE UNIQUE INDEX "route_stops_route_id_stop_id_key" ON "route_stops"("route_id", "stop_id");

-- AddForeignKey
ALTER TABLE "driver_profiles" ADD CONSTRAINT "driver_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "layout_seats" ADD CONSTRAINT "layout_seats_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "seat_layouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "seat_layouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "routes" ADD CONSTRAINT "routes_line_id_fkey" FOREIGN KEY ("line_id") REFERENCES "lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stops" ADD CONSTRAINT "stops_terminal_id_fkey" FOREIGN KEY ("terminal_id") REFERENCES "terminals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_stop_id_fkey" FOREIGN KEY ("stop_id") REFERENCES "stops"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Manual SQL: what Prisma does not model ───────────────────────────────────

-- Reordering stops swaps stop_order values inside one transaction, so the uniqueness
-- of the order is checked at commit time (SPEC §5.2).
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_route_id_stop_order_key"
  UNIQUE ("route_id", "stop_order") DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_stop_order_check" CHECK ("stop_order" > 0);
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_minutes_check" CHECK ("minutes_from_start" >= 0);
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_dwell_check" CHECK ("dwell_minutes" >= 0);
ALTER TABLE "route_stops" ADD CONSTRAINT "route_stops_fare_check" CHECK ("fare_from_start" >= 0);

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_capacity_check" CHECK ("capacity" > 0);

ALTER TABLE "seat_layouts" ADD CONSTRAINT "seat_layouts_size_check"
  CHECK ("decks" BETWEEN 1 AND 2 AND "rows" BETWEEN 1 AND 30 AND "cols" BETWEEN 1 AND 8);

-- Stop autocomplete (SPEC §5.3).
CREATE INDEX "stops_name_trgm_idx" ON "stops" USING gin ("name" gin_trgm_ops);
CREATE INDEX "stops_city_trgm_idx" ON "stops" USING gin ("city" gin_trgm_ops);
