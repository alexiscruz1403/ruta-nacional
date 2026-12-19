-- Real path of a route: waypoints per pair of consecutive stops (see RouteLeg).
-- CreateEnum
CREATE TYPE "RoutePathSource" AS ENUM ('AUTO', 'MANUAL');



-- CreateTable
CREATE TABLE "route_legs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "route_id" UUID NOT NULL,
    "from_stop_id" UUID NOT NULL,
    "to_stop_id" UUID NOT NULL,
    "points" JSONB NOT NULL,
    "source" "RoutePathSource" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_legs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "route_legs_route_id_from_stop_id_to_stop_id_key" ON "route_legs"("route_id", "from_stop_id", "to_stop_id");

-- AddForeignKey
ALTER TABLE "route_legs" ADD CONSTRAINT "route_legs_route_id_fkey" FOREIGN KEY ("route_id") REFERENCES "routes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_legs" ADD CONSTRAINT "route_legs_from_stop_id_fkey" FOREIGN KEY ("from_stop_id") REFERENCES "stops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "route_legs" ADD CONSTRAINT "route_legs_to_stop_id_fkey" FOREIGN KEY ("to_stop_id") REFERENCES "stops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

