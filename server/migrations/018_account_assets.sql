-- A cached look at each account, so the storefront never has to call Roblox while a page loads. The farm's asset
-- worker fills these in (POST /tool/accounts/asset): the avatar headshot and the display name as they are now. They
-- are refreshed once at ingest and again only when something changes them (e.g. right after an avatar-change action)
-- or on a slow staleness sweep -- never on the hot path. `display_name` already exists (migration 006); this adds the
-- picture and when it was last read. Public, anonymous data: no cookie, no login, never a secret.
ALTER TABLE accounts
  ADD COLUMN thumbnail_url      text,
  ADD COLUMN avatar_fetched_at  timestamptz;

-- The API's role writes these when the worker reports them. (Table-level UPDATE already covers it; this is explicit.)
GRANT UPDATE (thumbnail_url, avatar_fetched_at, display_name) ON accounts TO :"app";
