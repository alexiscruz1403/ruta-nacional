-- Last daily reset of the public demo (one row). The reset itself leaves this table alone.
CREATE TABLE "demo_state" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "reset_day" DATE NOT NULL,
    "reset_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "demo_state_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "demo_state_single_row" CHECK ("id" = 1)
);
