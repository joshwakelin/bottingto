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

### Overview
The panel's first page: `home.js` (the page), `sky.js` (the mountains behind the greeting) and `sample.js`. **These are asked for, and the API may not have them
yet.** While one answers `404` or `501`, `sample.js` answers it with an example, and the page says Example beside its heading. When they are all there, delete
`sample.js` and its line in `index.html`. All of them are for admins only, like the rest of `/admin`.

| Method and path | Answers | |
| --- | --- | --- |
| `GET /admin/services` | `{ services: [Service] }` | What is left with everything we pay for, in the order to show it |
| `GET /admin/instances` | `{ instances: [Instance] }` | Our servers on Vast.ai, the newest first: the ones running, and the ones that stopped and still have a file. Asked again every minute, and every 3 seconds while one is starting or stopping, or `workers` isn't `workers_wanted` yet |
| `POST /admin/instances` `{ platform }` | `201` with the `Instance`, `starting` | Starts one. The API picks which server to rent, and names it (`label`). When there is none to rent: `409`, with a `message` to show |
| `POST /admin/instances/{id}/platform` `{ platform }` | The `Instance` | Which platform it is for, when it has none. Once only: `409` when it already has one |
| `POST /admin/instances/{id}/workers` `{ workers }` | The `Instance` | How many of our instances should run on that server, all in all: `5`, not "one more". The answer has it as `workers_wanted`, and `workers` follows as they start or stop. A whole number from 0 to 999. When it can't have that many: `409`, with a `message` to show |
| `POST /admin/instances/{id}/stop` | The `Instance`, `stopping` or `stopped` | Stops it, and keeps what it made. Stopping it twice does no harm |
| `GET /admin/instances/{id}/logs` | `{ lines: [{ at, text }] }` | What it has written, the newest last, up to 1000 lines. `at` can be `null`. Asked every 4 seconds while they are open. Leave out logins, tokens and cookies |
| `GET /admin/instances/{id}/file` | The JSON file itself | Once it has stopped |
| `GET /admin/money?days=&tz=` or `?from=&to=&tz=` | `Money` | What customers paid us, by the day it was paid. `days` is 1, 7, 14, 30 or 90, up to now; `from` and `to` are days (`2026-12-01`), both of them counted; `tz` is the admin's time zone (`America/New_York`), which decides where a day starts |

**Service**: `{ id, name, about, balance_cents, day_cents, low, url }`. `about` is two or three words on what it is for. `day_cents` is what it costs a day lately, or `null`:
the page works out how long the balance lasts from it. `low: true` marks it as running low; with under 3 days left it is marked anyway. `balance_cents: null` is one that couldn't be checked.
`url` is where to top it up, or `null`.
**Instance**: `{ id, label, platform: 'roblox'|'discord'|'instagram'|null, gpu, gpus, gpu_use, workers, workers_wanted, place, status: 'starting'|'running'|'stopping'|'stopped', started_at, stopped_at, hour_cents, cost_cents, file: null | { name } }`.
`gpu_use` is a percentage, or `null`; under 5 the page says Idle, once it has run for ten minutes. `workers` is how many of our instances run on it now (the page's Instances column, not to be mixed up with the `Instance` here, which is the server), and `workers_wanted` how many it was told to have; `workers: null` when that isn't known, and then they can't be changed. `cost_cents` is what it came to, once it has stopped. `platform` is `null` for one started outside the panel, and the page then asks for it.
**Money**: `{ by: 'hour'|'day'|'week'|'month', total_cents, payments, before_cents, bars: [{ at, cents, payments }], providers: [{ id, name, cents, payments, methods: [{ name, cents }] }] }`. Paid payments only, and what they were
worth in dollars: never the balance an admin gives. `before_cents` is the same length of time before that, or `null`. `bars` has every hour (`days=1`), day or week, the empty ones too; more than about 92 are too thin, so go by week or month then.
`at` is a day (`2026-12-27`), or an ISO time for hours. `providers` is who took the money (`provider` in `payments`: `btcpay`, and whatever else there will be), and `methods` what it was paid in.

### Upload
- `upload(platform, accounts, { purpose, onProgress })` → `{ added, updated, already, missing, action, events, retired }`.
  - `platform`: `'roblox' | 'discord' | 'instagram'`. `accounts`: the parsed JSON array (format below).
  - `purpose`: `'sale'` (default) or `'action'` — **the two kinds of upload** (below). The admin chooses; pass it.
  - `onProgress(fraction)` optional; sent in batches for you, up to 500 accounts and about 4 MB each.
  - `added` = newly stored. `updated` = already here, with something new in this file (actions, a newer cookie, details). `already` = already here, nothing new. `missing` = no cookie and not here, so left out. `action` = how many of the new ones went to the action pool. `events` = actions added to histories. `retired` = ones that stopped working and are off sale.
  - The same file twice changes nothing the second time. A later file may hold the whole history again or only what is new.

### Stock counts (for-sale only)
- `stock()` → `{ roblox: Stock, discord: Stock, instagram: Stock }`, all platforms.
  `Stock = { total, ungrouped, countries: [{ code, name, stock, cities: [{ name, stock }] }] }`.

### Account pool (both kinds; changing it)
- `accounts({ platform, purpose, status, q, country, city, sort, page, after, places })` → `{ accounts: [Account], total, page, per_page }` (50/page). Filters optional.
  - `status` is `'available'|'sold'|'held'|'retired'`. `country` is a two-letter code, `city` a city in it.
  - `sort`: `'newest'` (default), `'oldest'` or `'place'`: along the countries by name, then their cities, the ones with no place last.
  - `q`: the start of a username, a Roblox ID or an account's id. The answer then also has `counts`, how many it finds in each pool, in the form of the summary.
  - `places: 1` adds `places: [{ code, name, n, cities: [{ name, n, at }] }]`: where the accounts of that list are, the most first. `at` is the city's `[latitude, longitude]`, for the small map beside it, and is left out when it isn't known.
  - `after` is the last id of the page before: with it, page 20,000 is as quick as page 1. Along the places, `page` is as quick without it.
- `accountLogs(id)` → `{ logs: [Log] }`, newest first, up to 1000. **Not built.** Until it is, the account opens without its logs. See Log below.
- `accountsSummary()` → `{ roblox: { sale: { available, sold, held, retired }, action: { … } }, discord: …, instagram: … }`.
- `accountPurpose(id, 'sale'|'action')` → the `Account`. Moves one between pools (only while not sold).
- `accountRemove(id)` → `{ removed, id }`. Permanent; only while not sold. A retired one can be removed, and can't be moved.
- `accountsBulk(ids, 'purpose'|'remove', purpose?)` → `{ changed, skipped }`. Up to 5000; sold/missing are skipped.

### Prices
- `prices()` → `{ prices: [Price] }`. `Price = { id, platform, per, may_be_free, cents, selling, changed_at, changed_by }`.
  - `id` is what is sold. Every platform has the same about its accounts: `roblox.accounts`, `.country`, `.city`, `.avatar`, `.display_name`, `.bio`, `.rotate`, and `discord.…` and `instagram.…`. Then its own actions: `roblox.followers`, `.friend_requests`, `.game_likes`, and `roblox.ban_check`, per account. An id that the API leaves out still has its row, with no price and off sale; `discord.online_members`, `.offline_members`; `instagram.likes`, `.followers`, `.comments`, `.views`. All of Instagram's start switched off.
  - `per` is how many the price is for: 1 for anything about an account, 100 for actions. `cents` is `null` until someone sets it. For one account it can have two decimals: `1.8` is $0.018. For 100 it is a whole number.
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
**Account**: `{ id, platform, purpose:'sale'|'action', status:'available'|'sold'|'held'|'retired', retired_at, retired_why, sold_to, country, city, region, roblox_id, username, birth_year, tz, device, proxy_session, has_cookie, has_password, made_at, added_at, sold_at, held_at }`. `held` = its customer deleted their bots.sc account: nobody's, and never for sale again.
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
- **The account**: `username`, `display_name`, `country`, `city`, `region`, `birth_year`, `tz`, `utc_created`, `utc_last_activity`, `proxy_session`, `device{…}`. `country` is a two-letter code or any country's name in English. `lat` and `lon`, when they are there, put its city on the small maps. `outcome`: only `'success'` is taken.
- **What happened to it**: `activity`, a list of `{ utc, action, … }`. An action we already have (same account, moment and name) isn't added twice. `ip`, `city`, `region`, `country`, `outcome`, `note`, `new_name` and `rotated` are understood; anything else is kept.

- **That it stopped working**: `"status": "retired"`, and `reason` if there is one, which admins see. It goes off sale at once, and is taken back from an order on the waitlist that it was set aside for. Only `roblox_id` or `uuid` is needed with it. `"status": "live"` brings it back, when `utc_last_activity` is newer than what we hold; an older file never does. A sold one stays its customer's either way.

A record with only `roblox_id` or `uuid` and `activity` adds those actions to an account that is already here. A sold
account gets its new actions too, but keeps the login its customer has.

Discord sends `token` instead of `cookie`; Instagram sends `cookie`.
