-- Stage 9: indexes found with scripts/explain.ts (SPEC Etapa 9, performance).

-- Back office purchase list: newest first, and its date filter, without sorting the table.
CREATE INDEX "purchases_created_at_idx" ON "purchases"("created_at" DESC);

-- Back office trip list by day and the occupancy and punctuality reports (any status).
CREATE INDEX "trips_service_date_idx" ON "trips"("service_date");

-- Search: the scheduled trips of a route on the searched days, instead of every trip of it.
CREATE INDEX "trips_scheduled_route_date_idx" ON "trips"("route_id", "service_date") WHERE status = 'SCHEDULED';
