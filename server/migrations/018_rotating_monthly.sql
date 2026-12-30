-- A rotating profile is paid for by the month: the first one with the order that turns it on, and each one after that from the
-- balance, until it is stopped or there hasn't been the money for a week. The price is the one it was turned on at.
-- :"app" is the role the API connects as.
ALTER TABLE accounts
  ADD COLUMN rotate_paid_to  timestamptz,   -- paid up to. None, with a rotate_at: bought when it was paid for once, and stays on
  ADD COLUMN rotate_cents    numeric(9,2) CHECK (rotate_cents >= 0), -- what each month costs
  ADD COLUMN rotate_ends     boolean NOT NULL DEFAULT false, -- stopped: it goes on until rotate_paid_to, and isn't paid for again
  ADD COLUMN rotate_asked_at timestamptz,   -- the balance was too low for the next month: when they were told
  ADD CONSTRAINT accounts_rotate_paid CHECK (rotate_paid_to IS NULL OR (rotate_at IS NOT NULL AND rotate_cents IS NOT NULL));
CREATE INDEX accounts_rotate_paid_to ON accounts (rotate_paid_to) WHERE rotate_paid_to IS NOT NULL;
CREATE OR REPLACE FUNCTION account_state() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.owner_id IS NOT NULL AND NEW.owner_id IS NULL THEN
    NEW.status := 'held'; NEW.held_at := coalesce(NEW.held_at, now()); NEW.order_id := NULL;
    NEW.rotate_at := NULL; NEW.rotate_paid_to := NULL; NEW.rotate_cents := NULL; NEW.rotate_ends := false; NEW.rotate_asked_at := NULL;
  END IF;
  IF OLD.status IN ('delivered', 'held') AND NEW.status IN ('available', 'kept') THEN RAISE EXCEPTION 'account % was sold: it can never be for sale again', OLD.id USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;

ALTER TABLE orders
  ADD COLUMN rotate_each numeric(9,2) CHECK (rotate_each >= 0), -- what a month of it costs for each account, for an order that turns it on
  ADD COLUMN renewal     boolean NOT NULL DEFAULT false;        -- one more month of it, made here and not by them
