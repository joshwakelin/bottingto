-- What everything costs, and whether it is for sale. Admins change both on the Prices page.
-- :"app" is the role the API connects as.
CREATE TABLE prices (
  id         text PRIMARY KEY CHECK (id ~ '^(roblox|discord|instagram)\.[a-z_]{2,30}$'), -- what is sold: accounts/prices.js
  cents      integer CHECK (cents BETWEEN 0 AND 1000000),  -- for 100, or for one: prices.js says which. None: not decided yet
  selling    boolean NOT NULL,
  changed_at timestamptz,
  changed_by text,                                          -- the admin's username, as it was then
  CONSTRAINT prices_decided CHECK (NOT selling OR cents IS NOT NULL)
);
INSERT INTO prices (id, cents, selling) VALUES
  ('roblox.accounts', 40, true), ('roblox.country', 10, true), ('roblox.city', 20, true),
  ('roblox.avatar', 1, true), ('roblox.display_name', 1, true), ('roblox.bio', 1, true), ('roblox.rotate', 1, true),
  ('roblox.followers', 100, true), ('roblox.friend_requests', 100, true), ('roblox.game_likes', 100, true),
  ('discord.accounts', 35, true), ('discord.online_members', 85, true), ('discord.offline_members', 45, true),
  ('instagram.likes', NULL, false), ('instagram.followers', NULL, false), ('instagram.comments', NULL, false), ('instagram.views', NULL, false);
GRANT SELECT, UPDATE ON prices TO :"app";

-- Orders for something that is sent to a profile or a game: who it is for, and over how many days
ALTER TABLE orders ADD COLUMN each_cents integer NOT NULL DEFAULT 0, -- what the tool's work on one account cost, for paying it back
  ADD COLUMN target text, ADD COLUMN days integer CHECK (days BETWEEN 1 AND 30),
  ADD CONSTRAINT orders_target CHECK ((type IN ('followers', 'friend_requests', 'game_likes')) = (target IS NOT NULL AND days IS NOT NULL));
DROP INDEX orders_untold;
CREATE INDEX orders_untold ON orders (num) WHERE type <> 'accounts' AND finished_at IS NOT NULL AND told_at IS NULL;
-- and the one job each of them is, which is about no account of anybody's
ALTER TABLE jobs ALTER COLUMN account DROP NOT NULL, ADD CONSTRAINT jobs_about CHECK (account IS NOT NULL OR order_id IS NOT NULL);
CREATE UNIQUE INDEX jobs_order ON jobs (order_id) WHERE account IS NULL;
CREATE INDEX jobs_open ON jobs (created_at) WHERE state IN ('waiting', 'out');
