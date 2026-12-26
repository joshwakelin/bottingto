-- Buying: what an order holds, how a waitlist is read, and the rules about money that no code can get around.
--
-- An order for accounts is one of three things. Delivered at once: paid, with its accounts. On the waitlist: not paid,
-- until the accounts are there. Or cancelled: never paid, or paid and given back. `paid_at` is what says money was taken,
-- so what somebody has spent is what their paid orders come to. :"app" is the role the API connects as.

ALTER TABLE orders
  ADD COLUMN num            bigint GENERATED ALWAYS AS IDENTITY, -- the order they were placed in
  ADD COLUMN type           text NOT NULL DEFAULT 'accounts' CHECK (type IN ('accounts', 'followers', 'friend_requests', 'game_likes', 'customize')),
  ADD COLUMN includes       text[],       -- what was put on each account
  ADD COLUMN paid_at        timestamptz,
  ADD COLUMN refunded_cents bigint,
  ADD COLUMN finished_at    timestamptz,
  ADD COLUMN fill_by        timestamptz,  -- waitlist: filled by then, or cancelled
  ADD COLUMN asked_at       timestamptz,  -- waitlist: the accounts were there and the balance was too low; they were told
  ADD COLUMN message        text,         -- what happened, for a cancelled or failed one
  ADD COLUMN key            text CHECK (key ~ '^[A-Za-z0-9_-]{16,64}$'); -- the page's own name for it, so sending it twice buys once
UPDATE orders SET paid_at = created_at, finished_at = created_at;
ALTER TABLE orders
  DROP CONSTRAINT orders_status_check,
  ADD CONSTRAINT orders_status CHECK (status IN ('queued', 'sending', 'delivered', 'sent', 'done', 'failed', 'waitlist', 'cancelled')),
  -- nothing is in progress or handed over that wasn't paid for, and nobody pays to wait
  ADD CONSTRAINT orders_paid CHECK (CASE status WHEN 'waitlist' THEN paid_at IS NULL WHEN 'cancelled' THEN true ELSE paid_at IS NOT NULL END),
  ADD CONSTRAINT orders_refunded CHECK (refunded_cents IS NULL OR (paid_at IS NOT NULL AND refunded_cents BETWEEN 1 AND total_cents)),
  ADD CONSTRAINT orders_fill_by CHECK (status <> 'waitlist' OR fill_by IS NOT NULL);

-- One person's orders, newest first; the same order sent twice; and everyone waiting, in the order they came.
DROP INDEX orders_user;
CREATE INDEX orders_user ON orders (user_id, num DESC);
CREATE UNIQUE INDEX orders_key ON orders (user_id, key) WHERE key IS NOT NULL;
CREATE INDEX orders_waiting ON orders (num) WHERE status = 'waitlist';

-- Each move of a balance says which order it was for, and an order can only be paid for once.
ALTER TABLE balance_changes ADD COLUMN order_id text,
  ADD CONSTRAINT balance_changes_order FOREIGN KEY (order_id, user_id) REFERENCES orders (id, user_id) ON DELETE SET NULL (order_id);
CREATE UNIQUE INDEX balance_changes_paid ON balance_changes (order_id) WHERE cents < 0;

-- The record of money only grows, and an order is never removed: both go only when their person does.
REVOKE UPDATE, DELETE ON balance_changes FROM :"app";
REVOKE DELETE ON orders FROM :"app";
