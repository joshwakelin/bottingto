-- Who may use the admin panel.
--
-- One flag on the account. It is off for everyone by default, so a new sign-up is never an admin; it is turned on
-- only by hand — by an existing admin, or by a line like the one below. More than one account can carry it, so the
-- panel's "add admin" can grow the set later. The table grant in 001 is table-wide, so the API role can already
-- read and set this new column; no further GRANT is needed.

ALTER TABLE users ADD COLUMN is_admin boolean NOT NULL DEFAULT false;

-- The reserved "admin" account, if it already exists, is the first admin.
UPDATE users SET is_admin = true WHERE username_key = 'admin';
