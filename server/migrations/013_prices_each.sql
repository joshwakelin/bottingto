-- Accounts, and everything that goes with one, are priced for each account and not for a hundred. One costs less than two
-- cents, so a price can have parts of a cent: to a hundredth of one. An order's total is still in whole cents.
ALTER TABLE prices ALTER COLUMN cents TYPE numeric(9,2);
UPDATE prices SET cents = cents / 100 WHERE id IN ('roblox.country', 'roblox.city');
-- $0.018 for each account, on every platform
UPDATE prices SET cents = 1.8, changed_at = NULL, changed_by = NULL WHERE id IN ('roblox.accounts', 'discord.accounts');
-- Every platform can sell the same things about its accounts, beside its own actions. All of Instagram's are off
INSERT INTO prices (id, cents, selling)
  SELECT p.name || '.' || x.what, x.cents, p.sells FROM (VALUES ('discord', true), ('instagram', false)) AS p(name, sells),
    (VALUES ('accounts', 1.8), ('country', 0.1), ('city', 0.2), ('avatar', 1), ('display_name', 1), ('bio', 1), ('rotate', 1)) AS x(what, cents)
  ON CONFLICT (id) DO NOTHING;
UPDATE prices SET selling = false WHERE id LIKE 'instagram.%';
-- what the tool's work on one account cost, which goes back when it can't be done
ALTER TABLE orders ALTER COLUMN each_cents TYPE numeric(9,2);
ALTER TABLE jobs ALTER COLUMN cents TYPE numeric(9,2);
