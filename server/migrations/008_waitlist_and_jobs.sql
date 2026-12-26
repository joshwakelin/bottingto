-- Two things. What comes into stock goes to whoever is waiting before anyone else can buy it. And a list of the work
-- that has been paid for and is done to an account, for the tool that looks after the accounts.
-- :"app" is the role the API connects as.

-- ---- set aside
-- kept: taken out of the pool for an order on the waitlist (order_id), which has all it asked for once enough are kept.
-- Nobody's yet: it is delivered with the rest, or goes back on sale if the order is cancelled.
ALTER TABLE accounts DROP CONSTRAINT accounts_status, DROP CONSTRAINT accounts_delivered, DROP CONSTRAINT accounts_order;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_status CHECK (status IN ('available', 'kept', 'delivered', 'held')),
  ADD CONSTRAINT accounts_delivered CHECK ((delivered_at IS NULL) = (status IN ('available', 'kept'))),
  ADD CONSTRAINT accounts_order CHECK (order_id IS NULL OR status IN ('kept', 'delivered')),
  ADD CONSTRAINT accounts_kept CHECK (status <> 'kept' OR (order_id IS NOT NULL AND purpose = 'sale')),
  ADD CONSTRAINT accounts_kept_for FOREIGN KEY (order_id) REFERENCES orders (id) ON DELETE SET NULL,
  ADD COLUMN rotate_at timestamptz;       -- its avatar and name change every few weeks: when they next do
CREATE INDEX accounts_rotate ON accounts (rotate_at) WHERE rotate_at IS NOT NULL;
ALTER TABLE account_vault ADD COLUMN bio text;
CREATE OR REPLACE FUNCTION account_state() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.owner_id IS NOT NULL AND NEW.owner_id IS NULL THEN NEW.status := 'held'; NEW.held_at := coalesce(NEW.held_at, now()); NEW.order_id := NULL; NEW.rotate_at := NULL; END IF;
  IF OLD.status IN ('delivered', 'held') AND NEW.status IN ('available', 'kept') THEN RAISE EXCEPTION 'account % was sold: it can never be for sale again', OLD.id USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;

-- How far an order is: accounts kept for it while it waits, and after that, how many had their changes made or not
ALTER TABLE orders ADD COLUMN done integer NOT NULL DEFAULT 0 CHECK (done >= 0), ADD COLUMN failed integer NOT NULL DEFAULT 0 CHECK (failed >= 0),
  ADD COLUMN told_at timestamptz;         -- when they were emailed that it was finished, for work that finishes elsewhere
CREATE INDEX orders_untold ON orders (num) WHERE type = 'customize' AND finished_at IS NOT NULL AND told_at IS NULL;

-- ---- the work
-- One row for each account that has something to be changed. `todo` holds what: a key that is there is to be done, and
-- null means "choose one at random". The tool takes the oldest ones, does them, and says of each whether it worked.
CREATE TABLE jobs (
  num        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id   text REFERENCES orders (id) ON DELETE CASCADE, -- none for a rotation that came due
  account    bigint NOT NULL REFERENCES accounts (num) ON DELETE CASCADE,
  todo       jsonb NOT NULL,
  cents      integer NOT NULL DEFAULT 0 CHECK (cents >= 0), -- what was paid for it: it goes back if it can't be done
  state      text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'out', 'done', 'failed')),
  created_at timestamptz NOT NULL,
  out_at     timestamptz,                 -- handed to the tool. Handed out again if nothing is heard for an hour
  done_at    timestamptz,
  why        text,                        -- why it couldn't be done
  UNIQUE (order_id, account)
);
CREATE INDEX jobs_waiting ON jobs (num) WHERE state = 'waiting';
CREATE INDEX jobs_out ON jobs (out_at) WHERE state = 'out';
CREATE INDEX jobs_account ON jobs (account);
GRANT SELECT, INSERT, UPDATE ON jobs TO :"app";
