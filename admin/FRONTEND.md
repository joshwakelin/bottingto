# Admin panel — what the backend now offers

What's wired on the backend and exposed through `admin/data.js` (`AdminData`). This is a list of capabilities and
their shapes so the frontend knows what it can build on — not a design. Talk to `AdminData`, never `fetch` directly.

## Conventions
- Calls go to `/api/v1` with the session cookie. Admin = any account with `is_admin` (made by `server/make-admin.js`).
- Every call rejects with `{ status, code, message }`; `message` is written for a person. `status 0` = server unreachable.
- Money is whole **cents**; times are ISO strings or `null`.
- **No credential ever comes down.** Accounts expose only `has_cookie` / `has_password` booleans — never a cookie,
  token or password.

## What changed vs the old stubs
- `me()` now also tells you nothing new, but `user()`/`users()` etc. are **live** (were `not_connected` stubs before).
- `upload()` gained a **`purpose`** choice: `'sale'` vs `'action'` (see below).
- New: the **account pool** calls (`accounts`, `accountsSummary`, `accountPurpose`, `accountRemove`, `accountsBulk`).
- New: full **user management** (`users`, `user`, `orders`, `changes`, `balance`, `suspend`, `restore`).

---

## `AdminData` methods

### Identity
- `me()` → `{ id, username, picture }`. 401 = not logged in; 403 = logged in but not an admin.

### Upload
- `upload(platform, accounts, { purpose, onProgress })` → `{ added, already, action }`.
  - `platform`: `'roblox' | 'discord' | 'instagram'`. `accounts`: the parsed JSON array (format below).
  - `purpose`: `'sale'` (default) or `'action'` — **the two kinds of upload** (below). The admin chooses; pass it.
  - `onProgress(fraction)` optional; sent in batches of 500 for you.
  - `added` = newly stored, `already` = skipped (duplicate / non-`success` Roblox line), `action` = how many went to the action pool.

### Stock counts (for-sale only)
- `stock()` → `{ roblox: Stock, discord: Stock, instagram: Stock }`, all platforms.
  `Stock = { total, ungrouped, countries: [{ code, name, stock, cities: [{ name, stock }] }] }`.

### Account pool (both kinds; changing it)
- `accounts({ platform, purpose, status, page })` → `{ accounts: [Account], total, page, per_page }` (50/page). Filters optional; `status` is `'available'|'sold'`.
- `accountsSummary()` → `{ roblox: { sale: { available, sold }, action: { available, sold } }, discord: …, instagram: … }`.
- `accountPurpose(id, 'sale'|'action')` → the `Account`. Moves one between pools (only while not sold).
- `accountRemove(id)` → `{ removed, id }`. Permanent; only while not sold.
- `accountsBulk(ids, 'purpose'|'remove', purpose?)` → `{ changed, skipped }`. Up to 5000; sold/missing are skipped.

### Users
- `users({ q, sort, page })` → `{ users: [UserRow], total, page, per_page }` (25/page). `sort`: `'newest'|'active'|'spent'`; `q` matches username + email.
- `user(id)` → `User`.
- `orders(id, page)` → `{ orders: [Order], total, page, per_page }` (20/page).
- `changes(id, page)` → `{ changes: [Change], total, page, per_page }` (20/page).
- `balance(id, cents, note)` → `User`. `cents` is **signed** (negative charges); a charge past zero rejects `409 insufficient`.
- `suspend(id, note)` → `User`. Logs them out and keeps them out until restored (an admin can't be suspended → `409 is_admin`).
- `restore(id)` → `User`.

### Admins
- `admins()` → `[{ id, username, email, picture, two_step, last_active_at }]`.
- `add(username)` → new admin (promotes an existing account; 404 if none).
- `remove(id)` → demote (409 if yourself).

---

## Shapes
**Account**: `{ id, platform, purpose:'sale'|'action', status:'available'|'sold', sold_to, country, city, region, roblox_id, birth_year, tz, device, proxy_session, has_cookie, has_password, made_at, added_at, sold_at }`
**UserRow**: `{ id, username, email, picture, balance_cents, spent_cents, orders, suspended:bool, last_active_at }`
**User**: `{ …UserRow fields…, created_at, logins:['Password','Google',…], two_step:bool, admin:bool, suspended: null | { at, by, note } }`
**Order**: `{ platform, title, total_cents, status:'delivered'|'failed', location, created_at }`
**Change**: `{ title, note, cents (signed), created_at }`

> `orders` / `spent_cents` are real reads but stay `0`/empty until the Buy flow exists (no one has bought yet).
> `balance_cents` and balance `changes` are live now — an admin credit shows immediately.

---

## The two kinds of upload (`purpose`)
- **`sale`** — whole accounts sold to customers as a cookie. Go into the public stock and count as stock.
- **`action`** — accounts we keep for our own likes / follows / favourites. **Never sold, never counted as stock.**

The admin picks one per upload (a single line may also carry its own `"purpose"` to override, but normally not).

## Upload file format (Roblox)
An array of mint records. Fields used: `cookie` (required unless `uuid`), `uuid` (fallback dedupe), `outcome` (only
`'success'` is taken), `country`, `city`, `region`, `roblox_id`, `birth_year`, `tz`, `proxy_session`, `device{…}`,
`utc_created`, `password`. Discord sends `token` instead of `cookie`; Instagram sends `cookie`.
