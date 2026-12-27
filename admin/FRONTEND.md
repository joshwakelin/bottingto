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
- `upload(platform, accounts, { purpose, onProgress })` → `{ added, updated, already, missing, action, events }`.
  - `platform`: `'roblox' | 'discord' | 'instagram'`. `accounts`: the parsed JSON array (format below).
  - `purpose`: `'sale'` (default) or `'action'` — **the two kinds of upload** (below). The admin chooses; pass it.
  - `onProgress(fraction)` optional; sent in batches for you, up to 500 accounts and about 4 MB each.
  - `added` = newly stored. `updated` = already here, with something new in this file (actions, a newer cookie, details). `already` = already here, nothing new. `missing` = no cookie and not here, so left out. `action` = how many of the new ones went to the action pool. `events` = actions added to histories.
  - The same file twice changes nothing the second time. A later file may hold the whole history again or only what is new.

### Stock counts (for-sale only)
- `stock()` → `{ roblox: Stock, discord: Stock, instagram: Stock }`, all platforms.
  `Stock = { total, ungrouped, countries: [{ code, name, stock, cities: [{ name, stock }] }] }`.

### Account pool (both kinds; changing it)
- `accounts({ platform, purpose, status, page, after })` → `{ accounts: [Account], total, page, per_page }` (50/page). Filters optional; `status` is `'available'|'sold'|'held'`. `after` is the last id of the page before: with it, page 20,000 is as quick as page 1.
- `accountLogs(id)` → `{ logs: [Log] }`, newest first, up to 1000. **Not built.** Until it is, the account opens without its logs. See Log below.
- `accountsSummary()` → `{ roblox: { sale: { available, sold, held }, action: { available, sold, held } }, discord: …, instagram: … }`.
- `accountPurpose(id, 'sale'|'action')` → the `Account`. Moves one between pools (only while not sold).
- `accountRemove(id)` → `{ removed, id }`. Permanent; only while not sold.
- `accountsBulk(ids, 'purpose'|'remove', purpose?)` → `{ changed, skipped }`. Up to 5000; sold/missing are skipped.

### Prices
- `prices()` → `{ prices: [Price] }`. `Price = { id, platform, per, may_be_free, cents, selling, changed_at, changed_by }`.
  - `id` is what is sold: `roblox.accounts`, `.country`, `.city`, `.avatar`, `.display_name`, `.bio`, `.rotate`, `.followers`, `.friend_requests`, `.game_likes`; `discord.accounts`, `.online_members`, `.offline_members`; `instagram.likes`, `.followers`, `.comments`, `.views`.
  - `per` is how many the price is for: 100, or 1 for changes to an account. `cents` is `null` until someone sets it.
- `price(id, { cents, selling })` → the `Price`. Send one or both. It counts from the next order on, and is in the audit log.
  `400 bad_price` for one it can't have, `409 no_price` when it is put on sale without one.
- The customer's pages follow by themselves: what is off sale leaves the dashboard's menus and the homepage.

### Users
- `users({ q, show, sort, page })` → `{ users: [UserRow], counts: { all, admins, suspended }, total, page, per_page }` (25/page). `show`: `'admins'|'suspended'`, or nothing for everyone. `sort`: `'newest'|'active'|'spent'|'orders'|'balance'`; `q` matches username + email. `counts` is how many of each the search finds.
- `user(id)` → `User`.
- `orders(id, page)` → `{ orders: [Order], total, page, per_page }` (20/page).
- `changes(id, page)` → `{ changes: [Change], total, page, per_page }` (20/page).
- `balance(id, cents, note)` → `User`. `cents` is **signed** (negative charges); a charge past zero rejects `409 insufficient`.
- `suspend(id, note)` → `User`. Logs them out and keeps them out until restored (an admin can't be suspended → `409 is_admin`).
- `restore(id)` → `User`.

### Admins
There is no page for admins: Users shows them with `show: 'admins'`, and each person has Make admin or Remove as admin, in the menu on their row and on their page.
- `add(username)` → new admin (promotes an existing account; 404 if none).
- `remove(id)` → demote (409 if yourself).

---

## Shapes
**Account**: `{ id, platform, purpose:'sale'|'action', status:'available'|'sold'|'held', sold_to, country, city, region, roblox_id, username, birth_year, tz, device, proxy_session, has_cookie, has_password, made_at, added_at, sold_at, held_at }`. `held` = its customer deleted their bots.sc account: nobody's, and never for sale again.
**Log**: the customer's Log (`panel/API.md`) with one more field, `ip`: `{ id, at, action, message, ip, place: { country_code, country, region, city } | null, new_ip, outcome, note }`. Everything it needs is in `account_activity` and `places`; the customer's version is in `server/accounts/activity.js`. No cookie, password or proxy session in it.
**UserRow**: `{ id, username, email, picture, balance_cents, spent_cents, orders, admin:bool, two_step:bool, suspended:bool, last_active_at }`
**User**: `{ …UserRow fields…, created_at, logins:['Password','Google',…], suspended: null | { at, by, note } }`
**Order**: `{ platform, title, total_cents, status:'delivered'|'waitlist'|'cancelled'|'queued'|'sending'|'sent'|'done'|'failed', location, created_at }`. `total_cents` is `null` until it is paid: one on the waitlist, or cancelled there, never was.
**Change**: `{ title, note, cents (signed), created_at }`

> `orders` counts every order; `spent_cents` only what was paid for, without what was given back.
> `balance_cents` and balance `changes` are live now — an admin credit shows immediately.

---

## The two kinds of upload (`purpose`)
- **`sale`** — whole accounts sold to customers as a cookie. Go into the public stock and count as stock.
- **`action`** — accounts we keep for our own likes / follows / favourites. **Never sold, never counted as stock.**

The admin picks one per upload (a single line may also carry its own `"purpose"` to override, but normally not).

## Upload file format (Roblox)
An array of records, one for each account. What finds the account, in this order: `roblox_id`, `uuid`, then `cookie`.
- **The login**: `cookie` (needed the first time an account is uploaded) and `password`. Both are encrypted as they are saved.
- **The account**: `username`, `display_name`, `country`, `city`, `region`, `birth_year`, `tz`, `utc_created`, `utc_last_activity`, `proxy_session`, `device{…}`. `outcome`: only `'success'` is taken.
- **What happened to it**: `activity`, a list of `{ utc, action, … }`. An action we already have (same account, moment and name) isn't added twice. `ip`, `city`, `region`, `country`, `outcome`, `note`, `new_name` and `rotated` are understood; anything else is kept.

A record with only `roblox_id` or `uuid` and `activity` adds those actions to an account that is already here. A sold
account gets its new actions too, but keeps the login its customer has.

Discord sends `token` instead of `cookie`; Instagram sends `cookie`.
