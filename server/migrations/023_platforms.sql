-- The platforms we sell, as a registry rather than a hard-coded list, so new ones (Discord, Instagram, and beyond)
-- are added without a code change: a row here, a folder + golden on the farm side. `enabled` gates whether a platform
-- can take uploads and show in the catalogue; a disabled one keeps its accounts but is off. accounts/orders/jobs
-- already carry `platform`; this gives it config (which actions it supports, its golden image, default prices).
--
-- (The app still hard-codes PLATFORMS in prices.js for now; switching those reads to this table is the one-time change
--  when a real second platform lands -- see deploy-vast platforms/_template/README.md.)
CREATE TABLE platforms (
  name           text PRIMARY KEY CHECK (name ~ '^[a-z][a-z0-9_]{1,30}$'),
  enabled        boolean NOT NULL DEFAULT false,
  label          text,
  golden_id      text,
  apk_package    text,
  actions        text[] NOT NULL DEFAULT '{}',
  price_defaults jsonb,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);

INSERT INTO platforms (name, enabled, label, apk_package, actions) VALUES
  ('roblox',    true,  'Roblox',    'com.roblox.client',      ARRAY['follow', 'favorite', 'like', 'play', 'change_avatar']),
  ('discord',   true,  'Discord',   'com.discord',            ARRAY[]::text[]),
  ('instagram', false, 'Instagram', 'com.instagram.android',  ARRAY[]::text[]);

GRANT SELECT, INSERT, UPDATE ON platforms TO :"app";
