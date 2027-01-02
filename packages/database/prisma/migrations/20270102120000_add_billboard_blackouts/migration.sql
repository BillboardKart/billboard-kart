-- Owner-blocked dates (direct/off-platform bookings) for a billboard.
-- Mirrors booking_items: date-only range + generated daterange column +
-- exclusion constraint so one billboard's blackouts can never overlap.

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE "billboard_blackouts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "billboard_id" UUID NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "billboard_blackouts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "billboard_blackouts_billboard_id_fkey"
        FOREIGN KEY ("billboard_id") REFERENCES "billboards"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "billboard_blackouts_valid_range"
        CHECK ("end_date" >= "start_date")
);

-- Generated (not inserted by Prisma) — same pattern as booking_items.date_range.
ALTER TABLE "billboard_blackouts" ADD COLUMN "date_range" DATERANGE
  GENERATED ALWAYS AS (daterange("start_date", "end_date", '[]')) STORED;

CREATE INDEX "billboard_blackouts_billboard_id_idx"
    ON "billboard_blackouts"("billboard_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'billboard_blackout_no_overlap'
  ) THEN
    ALTER TABLE "billboard_blackouts"
      ADD CONSTRAINT "billboard_blackout_no_overlap"
      EXCLUDE USING gist (
        "billboard_id" WITH =,
        "date_range" WITH &&
      );
  END IF;
END $$;
