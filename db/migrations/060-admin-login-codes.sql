-- Sign in to the admin with a code sent by email, from 2026-12-17.
--
-- Alex: "no username password combos. Put in your email, get a code to that
-- email, put in that code, and then you're in." One row per code sent.
--
--   code_hash   SHA-256 of "<user_id>:<code>". The code itself exists only in
--               the email.
--   expires_at  ten minutes after it was sent.
--   attempts    wrong codes typed against it; five and it is spent.
--   used_at     set when it signs someone in, or when a newer code replaces
--               it. A code works once.
--
-- The sessions it opens are the same admin_sessions rows as before.
CREATE TABLE IF NOT EXISTS admin_login_codes (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES admin_users (id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at  TIMESTAMPTZ NOT NULL,
  attempts    INT NOT NULL DEFAULT 0,
  used_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS admin_login_codes_user_idx ON admin_login_codes (user_id, created_at DESC);
