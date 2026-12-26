-- Adding funds. One row for each payment somebody started, whoever takes the money. The balance goes up once for each,
-- whatever is asked or said however many times. :"app" is the role the API connects as.
CREATE TABLE payments (
  num                 bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id                  text NOT NULL UNIQUE CHECK (id ~ '^pay_[A-Za-z0-9]{6,16}$'),
  user_id             text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider            text NOT NULL,       -- who takes the money, and
  ref                 text NOT NULL,       -- what they call this payment
  method              jsonb NOT NULL,      -- how it was paid, as the page shows it: { id, name, last4, icon }
  asked_cents         bigint NOT NULL CHECK (asked_cents > 0),
  amount_cents        bigint NOT NULL CHECK (amount_cents > 0),   -- what goes on the balance: what was asked for, or what arrived
  fee_cents           bigint NOT NULL DEFAULT 0 CHECK (fee_cents >= 0),
  bonus_cents         bigint NOT NULL DEFAULT 0 CHECK (bonus_cents >= 0),
  status              text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'confirming', 'paid', 'failed', 'expired', 'cancelled', 'refunded')),
  message             text,
  url                 text,                -- where to pay, when that is another site's page
  crypto              jsonb,               -- or what to send: { coin, network, amount, address, uri }
  received            text NOT NULL DEFAULT '0', -- how much of the coin has been seen
  expires_at          timestamptz,
  watch_until         timestamptz NOT NULL, -- money can arrive late: it is looked for until then
  open                boolean NOT NULL DEFAULT true, -- it may still change
  next_at             timestamptz NOT NULL, -- when to ask about it again
  checked_at          timestamptz,
  created_at          timestamptz NOT NULL,
  paid_at             timestamptz,
  balance_after_cents bigint,
  UNIQUE (provider, ref),
  UNIQUE (id, user_id),
  CONSTRAINT payments_paid CHECK ((paid_at IS NOT NULL) = (status IN ('paid', 'refunded'))),
  CONSTRAINT payments_over CHECK (NOT open OR status NOT IN ('paid', 'refunded', 'cancelled'))
);
CREATE INDEX payments_user ON payments (user_id, num DESC);
CREATE INDEX payments_open ON payments (next_at) WHERE open;

ALTER TABLE balance_changes ADD COLUMN payment_id text,
  ADD CONSTRAINT balance_changes_payment FOREIGN KEY (payment_id, user_id) REFERENCES payments (id, user_id) ON DELETE SET NULL (payment_id);
CREATE UNIQUE INDEX balance_changes_once ON balance_changes (payment_id) WHERE cents > 0;

GRANT SELECT, INSERT, UPDATE ON payments TO :"app";
