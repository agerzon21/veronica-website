-- Money: finished months, frozen. From 2026-12-21.
--
-- Alex wants every month he paid for to be open at any time, as it was, and
-- moves (Vercel and Neon to Cloady) to show in the months they happened. The
-- Money page used to work every month out again on each load, so typing a
-- price again rewrote last spring. Now a finished month is closed once: one
-- row per service per month, and the page reads closed months from these
-- rows only (api/_money-months.ts).
--
-- Columns, as in the shared Money standard every project's page follows:
--   month         'YYYY-MM', Eastern.
--   service_id    a key from src/data/money.ts MONEY_PROVIDERS, or
--                 'cost:<id>' for a typed line that belongs to no service.
--   revision      starts at 1. A correction is a NEW revision, never an
--                 UPDATE: only a line that was estimated gets one, once its
--                 figure is known (a synced bill, Stripe's own fee).
--   service_name  the name it had then, so the line still reads later.
--   usd           what the month came to for this service (our share).
--   known_usd     the part from a bill, a plan price or our own records; the
--                 rest was estimated.
--   basis         how it is known: bill, bill+estimate, plan, counted,
--                 estimate, included, free, paid-by (paid and counted
--                 by gerz.dev, $0 here).
--   estimated     any of usd is a guess.
--   status        the service's status IN THAT MONTH.
--   source        where the figure comes from, in a sentence.
--
-- Written by the daily money-sync job (after the provider sync) and by Run
-- now in Crons. INSERT ... ON CONFLICT DO NOTHING, so running it twice
-- writes nothing.
--
-- Run once BY HAND against production Neon (node scripts/migrate.mjs up
-- --only=065-money-closes.sql --yes, with Alex's OK), with 064 on Dec 22,
-- 2026. The page works without it: until it runs, every month is worked out
-- live and says "Not closed yet". ADDITIVE ONLY: one new table, nothing
-- existing changes. Needs nothing from 064 (the money tables).
BEGIN;

CREATE TABLE IF NOT EXISTS money_closes (
  month         TEXT NOT NULL CHECK (month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  service_id    TEXT NOT NULL CHECK (length(service_id) BETWEEN 1 AND 80),
  revision      SMALLINT NOT NULL DEFAULT 1 CHECK (revision >= 1),
  service_name  TEXT NOT NULL,
  usd           NUMERIC(10, 2) NOT NULL CHECK (usd >= 0),
  known_usd     NUMERIC(10, 2) NOT NULL CHECK (known_usd >= 0 AND known_usd <= usd),
  basis         TEXT NOT NULL CHECK (basis IN ('bill', 'bill+estimate', 'plan', 'counted', 'estimate', 'included', 'free', 'paid-by')),
  estimated     BOOLEAN NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('active', 'moving', 'cancelled')),
  source        TEXT NOT NULL DEFAULT '',
  closed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (month, service_id, revision)
);

COMMIT;

-- Undo (loses every frozen month; the page then works them out live again):
--   DROP TABLE IF EXISTS money_closes;
