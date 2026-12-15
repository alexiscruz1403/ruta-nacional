-- A frequency schedule may run past midnight: a last departure earlier than the first one
-- belongs to the next day. Only the same time for both stays invalid.
ALTER TABLE "schedules" DROP CONSTRAINT "schedules_frequency_check";
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_frequency_check" CHECK (
  (last_departure IS NULL) = (frequency_minutes IS NULL)
  AND (last_departure IS NULL OR last_departure <> first_departure)
  AND (frequency_minutes IS NULL OR frequency_minutes BETWEEN 5 AND 1440)
);
