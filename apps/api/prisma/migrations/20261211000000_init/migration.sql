-- Extensions used by the domain model (SPEC §5): exclusion constraints on seat segments,
-- case-insensitive emails and trigram search. All three are trusted extensions, so the
-- database owner can create them without superuser rights.
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
