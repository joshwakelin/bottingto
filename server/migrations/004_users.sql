-- Managing the people who buy: a balance, suspension, and the orders and balance history the admin panel shows.
--
-- `orders` stays empty until the Buy flow lands, and that is on purpose: with a real table here, the "spent" and
-- "orders" an admin sees under a user are true reads from the start, not placeholders that later have to be swapped
-- out. `balance_changes` fills the moment an admin credits or charges someone. :"app" is the role the API connects as.

-- A customer's balance, in whole cents. Admins credit and charge it; it can never fall below zero (the charge that
-- would take it under is refused, not clamped).
ALTER TABLE users ADD COLUMN balance_cents bigint NOT NULL DEFAULT 0 CHECK (balance_cents >= 0);

-- Suspension. A suspended account is logged out at once and kept out until an admin lets it back in. The admin's
-- name and a note are kept as they were, so the record reads the same even if that admin is later renamed or removed.
ALTER TABLE users ADD COLUMN suspended_at timestamptz;
ALTER TABLE users ADD COLUMN suspended_by text;
ALTER TABLE users ADD COLUMN suspend_note text;

-- Every move a balance makes, newest read first. A credit is positive, a charge negative; the two together are the
-- "balance changes" shown under a user. Kept even if the account is deleted? No — it goes with the person.
CREATE TABLE balance_changes (
  id         text PRIMARY KEY CHECK (id ~ '^bch_[A-Za-z0-9]{6,16}$'),
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  cents      bigint NOT NULL,                 -- signed: + credit, - charge
  title      text NOT NULL,                   -- e.g. 'Admin credit' / 'Admin charge'
  note       text,
  by_admin   text,                            -- the admin's username, as it was then
  created_at timestamptz NOT NULL
);
CREATE INDEX balance_changes_user ON balance_changes (user_id, created_at DESC, id);

-- Orders. One row is one purchase of one platform's accounts. Empty until the Buy flow writes to it; made now so
-- the admin's totals are real. No page counts this per user without the index below.
CREATE TABLE orders (
  id          text PRIMARY KEY CHECK (id ~ '^ord_[A-Za-z0-9]{6,16}$'),
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  platform    text NOT NULL CHECK (platform IN ('roblox', 'discord', 'instagram')),
  title       text NOT NULL,
  qty         integer NOT NULL CHECK (qty > 0),
  total_cents bigint NOT NULL CHECK (total_cents >= 0),
  status      text NOT NULL DEFAULT 'delivered' CHECK (status IN ('delivered', 'failed')),
  location    jsonb,
  created_at  timestamptz NOT NULL
);
CREATE INDEX orders_user ON orders (user_id, created_at DESC, id);

GRANT SELECT, INSERT, UPDATE, DELETE ON balance_changes TO :"app";
GRANT SELECT, INSERT, UPDATE, DELETE ON orders TO :"app";
