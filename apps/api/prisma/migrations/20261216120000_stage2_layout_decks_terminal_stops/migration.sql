-- Seat types: "Ejecutivo" becomes "Especial"; existing seats keep their place.
ALTER TYPE "seat_type" RENAME VALUE 'EJECUTIVO' TO 'ESPECIAL';

-- Each deck of a plan has its own number of rows and columns.
CREATE TABLE "seat_layout_decks" (
    "layout_id" UUID NOT NULL,
    "deck" SMALLINT NOT NULL,
    "rows" SMALLINT NOT NULL,
    "cols" SMALLINT NOT NULL,

    CONSTRAINT "seat_layout_decks_pkey" PRIMARY KEY ("layout_id","deck")
);

ALTER TABLE "seat_layout_decks" ADD CONSTRAINT "seat_layout_decks_layout_id_fkey" FOREIGN KEY ("layout_id") REFERENCES "seat_layouts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "seat_layout_decks" ADD CONSTRAINT "seat_layout_decks_size_check"
  CHECK (deck BETWEEN 1 AND 2 AND rows BETWEEN 1 AND 30 AND cols BETWEEN 1 AND 8);

INSERT INTO "seat_layout_decks" ("layout_id", "deck", "rows", "cols")
SELECT l."id", d.deck, l."rows", l."cols"
FROM "seat_layouts" l
CROSS JOIN LATERAL generate_series(1, l."decks") AS d(deck);

ALTER TABLE "seat_layouts" DROP CONSTRAINT "seat_layouts_size_check";
ALTER TABLE "seat_layouts" DROP COLUMN "cols",
DROP COLUMN "decks",
DROP COLUMN "rows";

-- Every terminal is a stop: create the missing ones, then one stop per terminal at most.
INSERT INTO "stops" ("name", "city", "province", "address", "lat", "lng", "terminal_id", "active")
SELECT t."name", t."city", t."province", t."address", t."lat", t."lng", t."id", t."active"
FROM "terminals" t
WHERE NOT EXISTS (SELECT 1 FROM "stops" s WHERE s."terminal_id" = t."id");

CREATE UNIQUE INDEX "stops_terminal_id_key" ON "stops"("terminal_id");
