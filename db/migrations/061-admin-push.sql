-- Notifications on the admin app, from 2026-12-18.
--
-- Alex: the admin saved as an app on the iPhone should be allowed to "send me
-- notifications whenever people send me an email or a new message or there's
-- a new client or anything that needs my attention", with the settings inside
-- the admin itself.
--
-- Run once BY HAND against production Neon, BEFORE deploying the code that
-- uses it. Safe to re-run. ADDITIVE ONLY: one new table and one new column
-- with a default, nothing existing changes.
--
-- ─── admin_push_subscriptions ────────────────────────────────────────────
--
-- One row per device that said yes. A Web Push subscription is an endpoint
-- URL at Apple's (or Google's, or Mozilla's) push service plus two keys the
-- payload is encrypted to. Permission is per device: Vero's iPhone and her
-- laptop are two rows, and turning one off leaves the other alone.
--
--   endpoint         unique: the same device subscribing again (or signing in
--                    as someone else) updates its row instead of doubling up.
--   lang             the language the admin was showing on that device when it
--                    subscribed, so Vero's phone gets Russian and Alex's gets
--                    English without a server-side language setting.
--   last_success_at  the last time the push service accepted a notification.
--   failures         consecutive failures. A 404 or 410 from the push service
--                    means the subscription is gone and the row is deleted at
--                    once; anything else is counted, and a row that keeps
--                    failing is dropped (api/_push.ts).
CREATE TABLE IF NOT EXISTS admin_push_subscriptions (
  id               BIGSERIAL PRIMARY KEY,
  user_id          UUID NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  endpoint         TEXT NOT NULL UNIQUE,
  p256dh           TEXT NOT NULL,
  auth             TEXT NOT NULL,
  user_agent       TEXT,
  lang             TEXT NOT NULL DEFAULT 'en' CHECK (lang IN ('en', 'ru')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_success_at  TIMESTAMPTZ,
  failures         INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS admin_push_subscriptions_user_idx ON admin_push_subscriptions (user_id);

-- ─── admin_users.notification_prefs ──────────────────────────────────────
--
-- Which kinds of notification this person wants, on every device they have
-- turned notifications on. A missing key means ON, so '{}' is "everything",
-- and a kind added later starts on for everybody without a backfill.
--
--   messages   a new message from a person, in any channel
--   leads      a new enquiry from the contact form
--   bookings   a signed-in client asking for another session
--   contracts  a client signed their contract
--   payments   a card payment arrived
--   attention  a payment or contract problem that needs a person
--   quiet      true = nothing between 10 pm and 7 am (Eastern). Off by default.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
