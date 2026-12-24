-- Two kinds of uploaded account. Most are for sale: a buyer gets the whole account as a cookie. Some are kept for
-- our own use — "action" accounts that like, follow or favourite — and are never sold and never shown as stock.
--
-- The one that decides it is `purpose`. Only 'sale' accounts are counted for the pages, so the moment this lands the
-- public counts mean "accounts a customer can actually buy", and action accounts sit in the table unseen by the shop.

ALTER TABLE accounts ADD COLUMN purpose text NOT NULL DEFAULT 'sale' CHECK (purpose IN ('sale', 'action'));

-- Browsing the whole table in the admin panel: by platform, kind and state, newest first. Admin-only and occasional,
-- so one ordinary index serves it; the shop never comes here.
CREATE INDEX accounts_admin ON accounts (platform, purpose, status, created_at DESC, id);

-- The summary now counts only what is for sale. Replacing the function changes what every later insert/update/delete
-- does; the table was empty until now, so no past row needs mending. Same SECURITY DEFINER as before, so the API
-- role still cannot write a count of its own.
CREATE OR REPLACE FUNCTION stock_count_move() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF (TG_OP = 'UPDATE' OR TG_OP = 'DELETE') AND OLD.status = 'available' AND OLD.purpose = 'sale' THEN
    UPDATE stock_counts SET n = n - 1 WHERE platform = OLD.platform AND cc = coalesce(OLD.country_code, '') AND city = coalesce(OLD.city, '');
  END IF;
  IF (TG_OP = 'UPDATE' OR TG_OP = 'INSERT') AND NEW.status = 'available' AND NEW.purpose = 'sale' THEN
    INSERT INTO stock_counts (platform, cc, city, n) VALUES (NEW.platform, coalesce(NEW.country_code, ''), coalesce(NEW.city, ''), 1)
      ON CONFLICT (platform, cc, city) DO UPDATE SET n = stock_counts.n + 1;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION stock_count_move() FROM PUBLIC;
