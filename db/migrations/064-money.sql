-- The Money page, from 2026-12-19.
--
-- Alex: "all of our expenses, right? Literally all of them. Google Ads,
-- Vercel, literally every ad, every expense, every penny we're spending, to
-- the best of our knowledge ... line by line ... And then our revenue as well
-- ... that should always be front and center." Both admins see it (Vero in
-- Russian); only the super admin adds, changes or ends a cost.
--
-- Revenue needs no table: it is payment_entries, read by the same rules as
-- the sales tax report. What was missing is the other side: what the business
-- pays for, and Google Ads' daily spend.
--
-- Run once BY HAND against production Neon, BEFORE deploying the code that
-- uses it (Dec 22, 2026, with Alex's yes to the Money release). Numbered 064,
-- not 062 as first written, so 062 (message photos) and 063 (ad clicks) keep
-- their numbers for the move to Cloady; move day's copy carries these tables
-- and their ledger rows to Cloady. Safe to re-run. ADDITIVE ONLY: three new tables, nothing existing
-- changes. NO PRICES ARE SEEDED: every price is either synced from the
-- provider's own billing API or typed by Alex on the page.
--
-- ─── business_costs ──────────────────────────────────────────────────────
--
-- One row per price. The same model as gerz.dev's Money page, so the two
-- read alike:
--   repeats  'month' counts every month from starts to ends; 'year' counts in
--            its renewal month (the month of starts) every year it runs;
--            'once' counts in the month of starts only.
--   ends     null = still running. Ending a cost sets it; nothing is deleted
--            when a cost ends, so last year's months still add up.
--   category one of the eight groups the page shows, the same names as on
--            gerz.dev: Ads, Hosting & data, Email, Domains, AI tools,
--            Software & subscriptions, Fees, Other.
--   share_percent  how much of a shared bill is ours. ElevenLabs is shared
--            with gerz.dev and is 50; everything else is 100. The page counts
--            only our share and shows the full price beside it.
--   flag     'auto'      synced from the provider's API (or our own records)
--            'typed'     Alex entered it
--            'estimated' worked out, not billed (a usage guess)
--   provider which known service the row belongs to (src/data/money.ts), or
--            null for a one-off line. When a provider's synced ('auto') rows
--            cover a month, its typed rows for that month are not counted
--            again: the typed price is the fallback, the bill is the truth.
--   external_id  for synced rows, the provider's own id for the charge
--            (an invoice id, or "<provider>:<YYYY-MM>" for a month of usage),
--            unique per provider, so a daily sync updates instead of adding.
--   synced_at / sync_note  when the sync last wrote the row, and what the
--            provider said (the plan name, the next charge date).
--   amount   NUMERIC(10, 2), dollars, like payment_entries.amount.
BEGIN;

CREATE TABLE IF NOT EXISTS business_costs (
  id             BIGSERIAL PRIMARY KEY,
  label          TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  vendor         TEXT,
  category       TEXT NOT NULL CHECK (category IN
                   ('ads', 'hosting', 'email', 'domains', 'ai', 'software', 'fees', 'other')),
  amount         NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
  repeats        TEXT NOT NULL CHECK (repeats IN ('once', 'month', 'year')),
  starts         DATE NOT NULL,
  ends           DATE CHECK (ends IS NULL OR ends >= starts),
  share_percent  INT NOT NULL DEFAULT 100 CHECK (share_percent BETWEEN 1 AND 100),
  flag           TEXT NOT NULL DEFAULT 'typed' CHECK (flag IN ('auto', 'typed', 'estimated')),
  provider       TEXT,
  external_id    TEXT,
  synced_at      TIMESTAMPTZ,
  sync_note      TEXT,
  note           TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by     TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS business_costs_provider_external_key
  ON business_costs (provider, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS business_costs_starts_idx ON business_costs (starts);

-- ─── business_cost_changes ───────────────────────────────────────────────
--
-- Who added, changed, ended or deleted a typed cost, and from what to what,
-- like money_history does for bookings. Written in the same transaction as
-- the change. Syncs are not written here: their rows carry synced_at.
-- No foreign key on purpose: a deleted cost keeps its history.
CREATE TABLE IF NOT EXISTS business_cost_changes (
  id       BIGSERIAL PRIMARY KEY,
  cost_id  BIGINT NOT NULL,
  at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor    TEXT NOT NULL,
  action   TEXT NOT NULL CHECK (action IN ('added', 'changed', 'ended', 'deleted')),
  detail   JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS business_cost_changes_cost_idx ON business_cost_changes (cost_id, at);

-- ─── ads_days ────────────────────────────────────────────────────────────
--
-- Google Ads spend, one row per day per campaign, as the Google Ads Script
-- (docs/google-ads-script.js) reports it to /api/admin/ads-report every day.
-- The script resends the last 14 days each run (Google keeps adjusting
-- yesterday's numbers for a while), and each run REPLACES the rows for the
-- days it sends, so a late correction lands without double counting.
--   cost         dollars, from cost_micros / 1e6, rounded to cents.
--   conversions  NUMERIC: Google reports fractional conversions.
--   received_at  when the script last sent this row; the page shows the
--                newest one as "last report received".
CREATE TABLE IF NOT EXISTS ads_days (
  day          DATE NOT NULL,
  campaign_id  TEXT NOT NULL,
  campaign     TEXT NOT NULL DEFAULT '',
  cost         NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (cost >= 0),
  clicks       INT NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  impressions  INT NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  conversions  NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (conversions >= 0),
  received_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (day, campaign_id)
);

COMMIT;

-- Undo (loses every typed price and every Ads report):
--   DROP TABLE IF EXISTS ads_days;
--   DROP TABLE IF EXISTS business_cost_changes;
--   DROP TABLE IF EXISTS business_costs;
