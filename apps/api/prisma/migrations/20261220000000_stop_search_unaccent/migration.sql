-- Accent insensitive stop autocomplete: "cordoba" finds "Córdoba" (SPEC §5.3).
-- unaccent is a trusted extension, so the database owner can create it.
CREATE EXTENSION IF NOT EXISTS unaccent;

-- unaccent() is only STABLE (it reads the dictionary by name); with the dictionary given
-- explicitly the result is fixed, so this wrapper can be IMMUTABLE and back an index.
CREATE OR REPLACE FUNCTION immutable_unaccent(text)
  RETURNS text
  LANGUAGE sql
  IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

-- The trigram indexes move to the unaccented text. Expression indexes are not modeled by
-- Prisma: they live only here (see the comment on the Stop model).
DROP INDEX IF EXISTS "stops_name_trgm_idx";
DROP INDEX IF EXISTS "stops_city_trgm_idx";
CREATE INDEX "stops_name_unaccent_trgm_idx" ON "stops" USING gin (immutable_unaccent("name") gin_trgm_ops);
CREATE INDEX "stops_city_unaccent_trgm_idx" ON "stops" USING gin (immutable_unaccent("city") gin_trgm_ops);
CREATE INDEX "stops_province_unaccent_trgm_idx" ON "stops" USING gin (immutable_unaccent("province") gin_trgm_ops);
