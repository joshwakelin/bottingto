-- Room for many millions of accounts, each with everything that has ever happened to it.
--
-- How it is laid out, and why:
--   accounts          One short row for each account: which pool it is in, whose it is, where it is. Lists, sales and
--                     searches read only this, so it is kept small and nothing long is in it.
--   account_vault     The rest of the account: its login (sealed), device and proxy. Read for one account at a time.
--   account_activity  One short row for each thing that happened. A new one is added at the end; nothing is ever
--                     written over, however long a history gets. It is in 32 parts by account, so each part and its
--                     index stay small, and one account's history is always in one of them.
--   stock_counts      How many are for sale in each place, and
--   pool_counts       how many are in each pool. Moved once for each statement, not for each account: no page and no
--                     sale ever counts accounts.
-- `num` is the account's own number, used between tables because it is short. `id` is what anyone outside sees.
-- :"app" is the role the API connects as.

-- ---- one account, once
-- An account is known by what never changes, its Roblox ID or the uuid it was made under, and only then by its
-- cookie: a new cookie is the same account, not a second one to sell.
ALTER TABLE accounts
  ADD COLUMN num              bigint GENERATED ALWAYS AS IDENTITY,
  ADD COLUMN login_key        bytea,       -- a keyed hash of the cookie or token, 16 bytes
  ADD COLUMN uuid             uuid,        -- the id it was made under, in the uploaded file
  ADD COLUMN username         text,
  ADD COLUMN display_name     text,
  ADD COLUMN last_activity_at timestamptz, -- how fresh what we hold is: an older file never writes over it
  ADD COLUMN held_at          timestamptz,
  ADD COLUMN order_id         text; -- the order it was bought in
UPDATE accounts SET login_key = substring(CASE WHEN dedupe_key ~ '^[0-9a-f]{64}$' THEN decode(dedupe_key, 'hex') ELSE sha256(convert_to(dedupe_key, 'UTF8')) END FROM 1 FOR 16);
ALTER TABLE accounts ALTER COLUMN login_key SET NOT NULL;

-- Until now a new cookie made a second row for the same Roblox account. One stays: the one somebody bought, or else the
-- newest. The others still for sale go, or the account would be sold twice; one that was sold stays its buyer's.
DELETE FROM accounts WHERE id IN (SELECT id FROM (SELECT id, status, row_number() OVER (PARTITION BY platform, roblox_id ORDER BY (status = 'delivered') DESC, created_at DESC, id) AS k FROM accounts WHERE roblox_id IS NOT NULL) x WHERE k > 1 AND status = 'available');
UPDATE accounts SET roblox_id = NULL WHERE id IN (SELECT id FROM (SELECT id, status, row_number() OVER (PARTITION BY platform, roblox_id ORDER BY (status = 'delivered') DESC, created_at DESC, id) AS k FROM accounts WHERE roblox_id IS NOT NULL) x WHERE k > 1);

CREATE TABLE account_vault (
  num             bigint PRIMARY KEY,
  cookie_sealed   text,                    -- AES-256-GCM, sealed under the account's id. Never the plain cookie
  password_sealed text,
  proxy_session   text,
  birth_year      integer,
  tz              text,
  device          jsonb,
  extra           jsonb                    -- the rest of the file's line: ip, lat, lon, user_agent, warmed_at
);
-- what is sealed can't be made smaller, so no time is spent trying
ALTER TABLE account_vault ALTER COLUMN cookie_sealed SET STORAGE EXTERNAL, ALTER COLUMN password_sealed SET STORAGE EXTERNAL;
INSERT INTO account_vault (num, cookie_sealed, password_sealed, proxy_session, birth_year, tz, device) SELECT num, cookie_sealed, password_sealed, proxy_session, birth_year, tz, device FROM accounts;

DROP TRIGGER stock_count_move ON accounts;
DROP FUNCTION stock_count_move();
DROP INDEX accounts_dedupe, accounts_owner, accounts_pick, accounts_admin;
ALTER TABLE accounts DROP CONSTRAINT accounts_pkey, DROP CONSTRAINT accounts_check, DROP CONSTRAINT accounts_check1, DROP CONSTRAINT accounts_status_check,
  DROP COLUMN dedupe_key, DROP COLUMN cookie_sealed, DROP COLUMN password_sealed, DROP COLUMN proxy_session, DROP COLUMN birth_year, DROP COLUMN tz, DROP COLUMN device;
ALTER TABLE orders ADD CONSTRAINT orders_whose UNIQUE (id, user_id);
ALTER TABLE accounts ADD PRIMARY KEY (num);
ALTER TABLE account_vault ADD FOREIGN KEY (num) REFERENCES accounts(num) ON DELETE CASCADE;
CREATE UNIQUE INDEX accounts_id ON accounts (id);
CREATE UNIQUE INDEX accounts_login ON accounts (platform, login_key);
CREATE UNIQUE INDEX accounts_roblox_id ON accounts (platform, roblox_id) WHERE roblox_id IS NOT NULL;
CREATE UNIQUE INDEX accounts_uuid ON accounts (platform, uuid) WHERE uuid IS NOT NULL;

-- ---- the pools
-- available  ours: for sale, or for actions (purpose)
-- delivered  a customer's
-- held       a customer's who deleted their bots.sc account. Nobody's now, and never for sale again
ALTER TABLE accounts
  ADD CONSTRAINT accounts_status CHECK (status IN ('available', 'delivered', 'held')),
  ADD CONSTRAINT accounts_owned CHECK ((owner_id IS NOT NULL) = (status = 'delivered')),
  ADD CONSTRAINT accounts_delivered CHECK ((delivered_at IS NULL) = (status = 'available')),
  ADD CONSTRAINT accounts_held CHECK ((held_at IS NOT NULL) = (status = 'held')),
  -- an account can only be in an order of the person it belongs to
  ADD CONSTRAINT accounts_order CHECK (order_id IS NULL OR status = 'delivered'),
  ADD CONSTRAINT accounts_in_order FOREIGN KEY (order_id, owner_id) REFERENCES orders (id, user_id) ON DELETE SET NULL (order_id);
-- The rules between them are kept here, whatever code asks: losing its owner holds an account, and one that was
-- ever a customer's can't go back to being ours.
CREATE FUNCTION account_state() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  IF OLD.owner_id IS NOT NULL AND NEW.owner_id IS NULL THEN NEW.status := 'held'; NEW.held_at := coalesce(NEW.held_at, now()); NEW.order_id := NULL; END IF;
  IF OLD.status <> 'available' AND NEW.status = 'available' THEN RAISE EXCEPTION 'account % was sold: it can never be for sale again', OLD.id USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION account_state() FROM PUBLIC;
CREATE TRIGGER account_state BEFORE UPDATE OF status, owner_id ON accounts FOR EACH ROW EXECUTE FUNCTION account_state();

-- What each pool is read by. The first three hold only accounts for sale, oldest first: a sale takes the next ones of
-- a city, a country or anywhere straight from the front, however many are behind them.
CREATE INDEX accounts_pick_city ON accounts (platform, country_code, city, num) WHERE status = 'available' AND purpose = 'sale';
CREATE INDEX accounts_pick_country ON accounts (platform, country_code, num) WHERE status = 'available' AND purpose = 'sale';
CREATE INDEX accounts_ours ON accounts (platform, purpose, num) WHERE status = 'available';
CREATE INDEX accounts_gone ON accounts (platform, status, num) WHERE status <> 'available';
CREATE INDEX accounts_owner ON accounts (owner_id, platform, delivered_at, num) WHERE owner_id IS NOT NULL;
CREATE INDEX accounts_of_order ON accounts (order_id, num) WHERE order_id IS NOT NULL;

-- ---- the counts
-- How many are in each pool, and ready in each place, is kept and never counted. One number that every sale and every
-- upload changes would make them all queue for it: with a big file going up, a buyer waited half a second. So each is
-- kept in up to 16 parts. A sale or an upload takes a part nobody else is using, and the views add them up. One part on
-- its own can be below zero (added in one, sold in another); the sum never is.
CREATE TABLE pool_parts (
  platform text NOT NULL,
  purpose  text NOT NULL,
  status   text NOT NULL,
  part     smallint NOT NULL,
  n        bigint NOT NULL,
  PRIMARY KEY (platform, purpose, status, part)
) WITH (fillfactor = 50);
INSERT INTO pool_parts SELECT platform, purpose, status, 0, count(*) FROM accounts GROUP BY 1, 2, 3;
CREATE VIEW pool_counts AS SELECT platform, purpose, status, sum(n)::bigint AS n FROM pool_parts GROUP BY 1, 2, 3;

CREATE TABLE stock_parts (
  platform text NOT NULL,
  cc       text NOT NULL,
  city     text NOT NULL,
  part     smallint NOT NULL,
  n        integer NOT NULL,
  PRIMARY KEY (platform, cc, city, part)
) WITH (fillfactor = 50);
INSERT INTO stock_parts SELECT platform, cc, city, 0, n FROM stock_counts;
DROP TABLE stock_counts;
CREATE VIEW stock_counts AS SELECT platform, cc, city, sum(n)::int AS n FROM stock_parts GROUP BY 1, 2, 3;

-- How many each person has: every page asks, and only that person's own orders change it.
CREATE TABLE owned_counts (
  owner_id text NOT NULL,
  platform text NOT NULL,
  n        bigint NOT NULL CHECK (n >= 0),
  PRIMARY KEY (owner_id, platform)
) WITH (fillfactor = 50);
INSERT INTO owned_counts SELECT owner_id, platform, count(*) FROM accounts WHERE owner_id IS NOT NULL GROUP BY 1, 2;

-- Runs once after each statement that adds, changes or removes accounts, with all the rows it touched: selling ten
-- thousand accounts from one city moves one number once.
CREATE FUNCTION account_counts() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE r record; moved text; mine smallint;
BEGIN
  -- held until this transaction ends, so nobody waits for anybody, unless 16 are already at it
  FOR i IN 0..15 LOOP IF pg_try_advisory_xact_lock(6, i) THEN mine := i; EXIT; END IF; END LOOP;
  IF mine IS NULL THEN mine := pg_backend_pid() % 16; PERFORM pg_advisory_xact_lock(6, mine); END IF;
  moved := CASE TG_OP WHEN 'INSERT' THEN 'SELECT 1 AS d, * FROM came' WHEN 'DELETE' THEN 'SELECT -1 AS d, * FROM went' ELSE 'SELECT 1 AS d, * FROM came UNION ALL SELECT -1 AS d, * FROM went' END;
  FOR r IN EXECUTE 'SELECT platform, purpose, status, sum(d) AS d FROM (' || moved || ') m GROUP BY 1, 2, 3 HAVING sum(d) <> 0' LOOP
    INSERT INTO pool_parts AS c VALUES (r.platform, r.purpose, r.status, mine, r.d) ON CONFLICT (platform, purpose, status, part) DO UPDATE SET n = c.n + r.d;
  END LOOP;
  FOR r IN EXECUTE 'SELECT platform, coalesce(country_code, '''') AS cc, coalesce(city, '''') AS city, sum(d) AS d FROM (' || moved || ') m WHERE status = ''available'' AND purpose = ''sale'' GROUP BY 1, 2, 3 HAVING sum(d) <> 0' LOOP
    INSERT INTO stock_parts AS c VALUES (r.platform, r.cc, r.city, mine, r.d) ON CONFLICT (platform, cc, city, part) DO UPDATE SET n = c.n + r.d;
  END LOOP;
  FOR r IN EXECUTE 'SELECT owner_id, platform, sum(d) AS d FROM (' || moved || ') m WHERE owner_id IS NOT NULL GROUP BY 1, 2 HAVING sum(d) <> 0 ORDER BY 1, 2' LOOP
    IF r.d > 0 THEN INSERT INTO owned_counts AS c VALUES (r.owner_id, r.platform, r.d) ON CONFLICT (owner_id, platform) DO UPDATE SET n = c.n + r.d;
    ELSE UPDATE owned_counts SET n = n + r.d WHERE owner_id = r.owner_id AND platform = r.platform; DELETE FROM owned_counts WHERE owner_id = r.owner_id AND platform = r.platform AND n = 0; END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION account_counts() FROM PUBLIC;
CREATE TRIGGER account_counts_in AFTER INSERT ON accounts REFERENCING NEW TABLE AS came FOR EACH STATEMENT EXECUTE FUNCTION account_counts();
CREATE TRIGGER account_counts_move AFTER UPDATE ON accounts REFERENCING OLD TABLE AS went NEW TABLE AS came FOR EACH STATEMENT EXECUTE FUNCTION account_counts();
CREATE TRIGGER account_counts_out AFTER DELETE ON accounts REFERENCING OLD TABLE AS went FOR EACH STATEMENT EXECUTE FUNCTION account_counts();

-- ---- everything that happened
-- Each place once. The histories say its number, not its name again a hundred million times.
CREATE TABLE places (
  id      integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  country text,                            -- a two-letter code, or the name as the file had it
  region  text,
  city    text,
  UNIQUE NULLS NOT DISTINCT (country, region, city)
);

-- A thing that happened is known by which account, when, and what. That is the key, so however many files repeat it,
-- it is here once, and it is the database that says so. `n` tells apart two with the same account, moment and name.
CREATE TABLE account_activity (
  account bigint NOT NULL REFERENCES accounts(num) ON DELETE CASCADE,
  at      timestamptz NOT NULL,            -- when it happened
  place   integer REFERENCES places(id),
  n       smallint NOT NULL DEFAULT 0,
  here    boolean NOT NULL,                -- done on this site, rather than read from an uploaded file
  action  text NOT NULL CHECK (action ~ '^[a-z0-9_]{1,40}$'),   -- mint, keepwarm, set_display...
  ip      inet,                            -- never sent to a customer: they are told that it changed, and its place
  outcome text,
  detail  jsonb,                           -- the entry's other fields. Never a password, cookie, token or proxy login
  PRIMARY KEY (account, at, action, n)     -- also the order it is read in
) PARTITION BY HASH (account);
DO $$ BEGIN FOR i IN 0..31 LOOP EXECUTE format('CREATE TABLE account_activity_%s PARTITION OF account_activity FOR VALUES WITH (MODULUS 32, REMAINDER %s)', to_char(i, 'FM00'), i); END LOOP; END $$;

-- Tidy up after one row in fifty has changed, not one in five: at millions of rows, a fifth is a long wait.
ALTER TABLE accounts SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.02);
ALTER TABLE account_vault SET (autovacuum_vacuum_scale_factor = 0.02, autovacuum_analyze_scale_factor = 0.05);

-- The API adds to the history and reads it. It is not given the right to change or remove any of it; it goes only
-- when its account does. The counts it can only read.
GRANT SELECT, INSERT ON account_activity, places TO :"app";
GRANT SELECT, INSERT, UPDATE ON account_vault TO :"app";
GRANT SELECT ON pool_counts, stock_counts, owned_counts TO :"app";
