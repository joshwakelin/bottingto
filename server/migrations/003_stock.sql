-- The pool of accounts for sale, and the counts the site shows.
--
-- Built to hold a great many: `accounts` can run to millions of rows, so no page ever counts them. A small summary,
-- `stock_counts`, is kept beside it — one row per (platform, country, city) — and moved by one by a trigger as
-- accounts come in, go out or change. Every number the homepage, the Buy page and the admin panel show is read from
-- that summary, so a count is the same work with a hundred accounts or a hundred million. The trigger runs as the
-- owner (SECURITY DEFINER), so the API's own role may add and change accounts but can never write a wrong count.
-- :"app" is the role the API connects as.

CREATE TABLE accounts (
  id              text PRIMARY KEY CHECK (id ~ '^acc_[A-Za-z0-9]{6,16}$'),
  platform        text NOT NULL CHECK (platform IN ('roblox', 'discord', 'instagram')),
  status          text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'delivered')),
  owner_id        text REFERENCES users(id) ON DELETE SET NULL,  -- who bought it; null while it is for sale
  dedupe_key      text NOT NULL,                 -- a keyed hash of the cookie/token, or the uuid: one account, once
  country_code    text CHECK (country_code ~ '^[a-z]{2}$'),      -- null when the place is not known
  city            text,
  region          text,
  roblox_id       bigint,
  birth_year      integer,
  tz              text,
  device          jsonb,
  cookie_sealed   text,                          -- AES-256-GCM, sealed under this row's id. Never the plain cookie
  password_sealed text,
  proxy_session   text,
  made_at         timestamptz,                   -- when the account itself was made (from the upload)
  created_at      timestamptz NOT NULL,          -- when it was added to stock
  delivered_at    timestamptz,
  CHECK ((owner_id IS NULL) = (status = 'available')),
  CHECK ((status = 'delivered') = (delivered_at IS NOT NULL))
);

-- One account, once: the same cookie (or token, or uuid) can't be added twice on a platform.
CREATE UNIQUE INDEX accounts_dedupe ON accounts (platform, dedupe_key);
-- A buyer's own accounts, newest first — fast however many they hold.
CREATE INDEX accounts_owner ON accounts (owner_id, delivered_at DESC, id) WHERE owner_id IS NOT NULL;
-- Choosing what to hand over, by place, among those still for sale.
CREATE INDEX accounts_pick ON accounts (platform, country_code, city) WHERE status = 'available';

-- The counts. '' stands for "no country" (ungrouped) or "no city" (the country with no city named). A number the
-- pages show is one small read here, never a scan of the table above.
CREATE TABLE stock_counts (
  platform text NOT NULL,
  cc       text NOT NULL DEFAULT '',
  city     text NOT NULL DEFAULT '',
  n        integer NOT NULL DEFAULT 0 CHECK (n >= 0),
  PRIMARY KEY (platform, cc, city)
);

-- Moves the summary by one as an account joins, leaves or changes place or state. Only accounts that are still for
-- sale are counted. Runs as the owner, so the API role never writes a count of its own.
CREATE FUNCTION stock_count_move() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF (TG_OP = 'UPDATE' OR TG_OP = 'DELETE') AND OLD.status = 'available' THEN
    UPDATE stock_counts SET n = n - 1 WHERE platform = OLD.platform AND cc = coalesce(OLD.country_code, '') AND city = coalesce(OLD.city, '');
  END IF;
  IF (TG_OP = 'UPDATE' OR TG_OP = 'INSERT') AND NEW.status = 'available' THEN
    INSERT INTO stock_counts (platform, cc, city, n) VALUES (NEW.platform, coalesce(NEW.country_code, ''), coalesce(NEW.city, ''), 1)
      ON CONFLICT (platform, cc, city) DO UPDATE SET n = stock_counts.n + 1;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION stock_count_move() FROM PUBLIC;
CREATE TRIGGER stock_count_move AFTER INSERT OR UPDATE OR DELETE ON accounts FOR EACH ROW EXECUTE FUNCTION stock_count_move();

GRANT SELECT, INSERT, UPDATE, DELETE ON accounts TO :"app";
GRANT SELECT ON stock_counts TO :"app";
