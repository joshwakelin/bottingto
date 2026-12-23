# bots.sc dashboard API

The dashboard at `/panel/` is a static page. Everything it shows comes from the
JSON API below; it holds no data of its own. Until the API answers, the page shows
loading rows, then a "Couldn't reach bots.sc" banner with a Try again button.

## Basics

- **Base URL:** `/api/v1` on the same origin as the page. To use another one, set
  it before the dashboard script runs:
  `<script>window.BOTS_CONFIG = { api: 'https://api.bots.sc/v1', signIn: '/login/' }</script>`.
- **Auth:** a session cookie. Requests are sent with `credentials: 'include'`.
  Any `401` sends the browser to `signIn` (default `/login/`).
- **Format:** JSON in and out, `Content-Type: application/json`.
- **Money:** whole US cents (`124050` is $1,240.50).
- **Times:** ISO 8601 in UTC (`2026-12-12T18:05:00Z`). The page shows them in the
  viewer's time zone.
- **Countries:** ISO 3166-1 alpha-2, lowercase (`us`, `gb`). The page has flags for
  au, br, ca, de, es, fr, gb, in, jp, kr, mx, nl, pl and us; others get a plain marker.
- **Errors:** any non-2xx status, with a body like
  `{ "error": { "code": "insufficient_balance", "message": "Your balance is too low." } }`.
  The page shows `message` in a toast when it has one.

## Signing up and logging in

The pages at `/signup/` and `/login/` share `auth/auth.js`. They use the same base URL,
cookies and error format as the dashboard. Three ways in: Discord, Google, email.

An account exists only once `POST /auth/signup` succeeds. Until then, a person who has
proved an email address, or come back from Discord or Google, is a **pending sign-up**:
keep it on the server for about 30 minutes, tied to a short-lived `HttpOnly; Secure;
SameSite=Lax` cookie. It isn't a login, and it can't reach any dashboard endpoint.

| Request | Does | Answers |
| --- | --- | --- |
| `GET /auth/discord?intent=&next=` `GET /auth/google?intent=&next=` | A page visit, not a fetch: sends the browser to Discord or Google. `intent` is `signup` or `login` | On return: existing account, log in and redirect to `next`. New person, redirect to `/signup/?step=username`. Trouble, redirect to `/signup/?error=` or `/login/?error=` with `access_denied`, `no_account`, `email_in_use` or `expired` |
| `POST /auth/code` `{email, intent}` | Emails a 6-digit code and a link. `intent` is `signup` or `reset` | `{resend_in: 30}` in seconds. **Answer the same whether or not the email has an account**, and say which in the email itself |
| `POST /auth/verify` `{email, code, intent}` or `{token}` | Checks the code, or the token from the link | `{email, method: "email", needs_password: true}`, or `{logged_in: true}` when that email already has an account. `400` with a `message` when it's wrong or expired |
| `GET /auth/pending` | The pending sign-up in this browser | `{email, method, needs_password, suggested_username}`. `method` is `email`, `discord` or `google`. `404` when there is none |
| `GET /auth/username?name=` | Is this name free? Called about 0.3 s after typing stops | `{available: true}` or `{available: false, reason}`. `reason` is optional and shown as is; without it the page says "*name* is taken" |
| `POST /auth/signup` `{username, password}` | **Makes the account** and logs in. `password` is left out for Discord and Google | `200`. `409 username_taken`, `400 weak_password`, `401` when the pending sign-up has run out |
| `POST /auth/login` `{login, password}` | `login` is an email or a username | `200` and the session cookie. `401` with one message for every wrong pair |
| `POST /auth/password` `{password}` | Sets a new password after `verify` with `intent: "reset"` | `200`, and logs in |

- **Link in the email:** `/signup/?token=…` for a sign-up, `/login/?token=…` for a reset. The page
  takes the token out of the address bar and sends it with `POST /auth/verify`, so a mail
  scanner that opens the link doesn't use it up. Single use, 15 minutes.
- **Usernames:** 3 to 20 letters, numbers or underscores. Compare without case, and check again
  inside `POST /auth/signup` with a unique index: two people can both be told a name is free.
- **Passwords:** at least 10 characters, up to 128, any characters. Refuse known leaked
  passwords with `weak_password`; don't ask for symbols or capitals.
- **Limits:** codes run out after 10 minutes and 5 wrong tries. Limit `code`, `verify`, `login` and
  `username` by address and by email, and answer `429`.
- **`next`:** only ever redirect to a path on this site.

## Objects

### Account

```json
{
  "id": "acc_8f2k",
  "username": "novabuilds22",
  "display_name": "Nova",
  "avatar_url": "https://cdn.bots.sc/avatars/acc_8f2k.png",
  "bio": "",
  "followers": 1240,
  "location": { "country_code": "us", "country": "United States", "city": "Los Angeles" },
  "created_at": "2026-12-09T14:02:11Z",
  "delivered_at": "2026-12-12T18:05:42Z"
}
```

Accounts are made ahead of time: `created_at` is when the account was made,
`delivered_at` when it was delivered to this customer. My accounts shows and sorts by
`delivered_at`.

`avatar_url` may be `null`; the page then shows a plain silhouette. Serve avatar
images from your own servers or CDN: the page never calls Roblox itself.

### Order

```json
{
  "id": "ord_7Kc2",
  "type": "followers",
  "title": "500 followers to @obbyqueen_44",
  "location": null,
  "note": null,
  "status": "sending",
  "progress": { "done": 320, "total": 500 },
  "created_at": "2026-12-21T10:40:00Z",
  "downloadable": false,
  "cancellable": false,
  "target": "obbyqueen_44"
}
```

| Field | Notes |
| --- | --- |
| `type` | `accounts`, `followers`, `friend_requests`, `game_likes` or `customize` |
| `title` | Shown as is, for example `100 accounts`, `1,000 game likes on place 4829105`, `Randomize 3 avatars` |
| `location` | Accounts orders only: `{ country_code, country, city }`. `city` may be `null` (whole country). `null` means any location |
| `note` | Optional line under the title, for example `Place is private. Refunded to your balance.` |
| `status` | `queued`, `sending`, `delivered`, `sent`, `done`, `failed`, `waitlist` or `cancelled` |
| `progress` | `{ done, total }` while `queued` or `sending`, otherwise `null` |
| `downloadable` | `true` shows CSV and TXT buttons (delivered accounts orders) |
| `cancellable` | `true` shows Cancel (waitlist orders) |
| `target` | Username or place ID for followers, friend requests and game likes; used by Try again on failed orders |

The page treats `queued`, `sending` and `waitlist` as active, and refreshes every
5 seconds while any order is active.

### Log

```json
{
  "id": "log_31",
  "at": "2026-12-09T14:02:11Z",
  "message": "Created on device fingerprint 9f3ac21e7b04d618 from Los Angeles, United States"
}
```

Each account has a log the backend writes; the page shows `message` as it is, with
the time to the second, newest first, grouped by day. For example: `Created on device
fingerprint … from …`, then `Delivered`, then `Cookie copied`, `Cookie downloaded as
CSV`, `Avatar randomized`, `Display name changed to Nova Ray`, `Bio changed`.

## Reading

| Method and path | Returns | Used for |
| --- | --- | --- |
| `GET /me` | `{ username, balance_cents, platforms: [{ id, name, accounts }] }` | Sidebar, balance, platform menu, account counts. `platforms` lists `roblox`, `discord` and `instagram` |
| `GET /roblox/catalog` | See below | Buy accounts, prices, stock, amount limits |
| `GET /roblox/accounts?q=&page=1&per_page=8&sort=newest` | `{ total, page, per_page, accounts: [Account] }` | My accounts, Newest accounts. `q` matches display name or username (a leading `@` is stripped before sending). `sort` is `newest` or `oldest`, by `delivered_at`. `total` counts matches |
| `GET /roblox/accounts/{id}` | `Account` | Account page, at `/panel/#account/{id}`. A `404` takes the page back to My accounts |
| `GET /roblox/accounts/{id}/logs` | `{ logs: [Log] }`, newest first | Logs on the account page |
| `GET /roblox/accounts/{id}/cookie` | `{ cookie }` | Copy cookie. Log it on the account |
| `GET /orders?type=&status=&page=1&per_page=50` | `{ total, orders: [Order] }`, newest first | Orders (filter by `type`), In progress (`status=active&per_page=3`), the Recent list on each action page (`type=followers&per_page=3`). An empty `type` or `status` means all; `status=active` means `queued`, `sending` or `waitlist` |
| `GET /roblox/profile-preview?avatar=1&display_name=1&bio=0&country_code=us&city=Los%20Angeles&n=0` | `{ display_name, username, bio, avatar_url }` | The example account on Buy accounts. `n` changes with each Another click |

### Catalog

```json
{
  "pricing": {
    "account_cents_per_100": 40,
    "country_cents_per_100": 10,
    "city_cents_per_100": 20,
    "followers_cents_per_100": null,
    "friend_requests_cents_per_100": null,
    "game_likes_cents_per_100": null,
    "customize_cents_per_account": { "avatar": 1, "display_name": 1, "bio": 1, "rotate": 1 }
  },
  "limits": {
    "accounts": [10, 10000],
    "followers": [100, 100000],
    "friend_requests": [10, 10000],
    "game_likes": [100, 100000]
  },
  "locations": [
    { "code": "us", "name": "United States", "cities": [{ "name": "Los Angeles", "stock": 2400 }] }
  ]
}
```

A `null` price shows as a dash, and that order's total is shown as a dash too.
`customize_cents_per_account` prices each change per account: a random avatar, a new
display name (random or set), a new bio, and turning on rotation. The Customize panel
adds up the changes chosen; Randomize avatars uses `avatar`.
`stock` is how many accounts are ready now; a city or country with none shows
Waitlist.

## Downloads

Plain links, so answer with the file and a `Content-Disposition: attachment` header.
Log the download on each account included.

| Path | File |
| --- | --- |
| `GET /roblox/accounts/{id}/cookie?format=csv` or `format=txt` | One account |
| `GET /roblox/accounts/export?format=csv` | Every account. Add `&ids=acc_1,acc_2` for a selection, or `&q=` for a search |
| `GET /orders/{id}/cookies?format=csv` or `format=txt` | The accounts in one order |
| `GET /orders/export?format=csv` | The order list |

CSV columns: `display_name,username,city,country,cookie`. TXT lines:
`username | display_name | city | cookie`.

## Actions

Each returns `201` with the new `Order`, or an error. After a success the page
reloads `/me` (balance), the orders lists and whatever view is open.

| Method and path | Body |
| --- | --- |
| `POST /roblox/orders/accounts` | `{ quantity, location: { country_code, city } or null, profile: { avatar, display_name, bio, rotate }, waitlist }` |
| `POST /roblox/orders/followers` | `{ target, quantity, spread }` |
| `POST /roblox/orders/friend_requests` | `{ target, quantity, spread }` |
| `POST /roblox/orders/game_likes` | `{ place, quantity, spread }` |
| `POST /roblox/orders/customize` | `{ account_ids, all, avatar, display_name: { mode, value }, bio, rotate }` |
| `POST /orders/{id}/cancel` | none |

- **Accounts:** `location.city` is `null` for a whole country; `location` is `null`
  for any location. `profile` flags say what each account gets: a random avatar, a
  natural display name, a short bio, and whether avatar and name rotate every few
  weeks. `waitlist: true` places a waitlist order when stock is short: fill it within
  48 hours or cancel it. Answer `402` with code `insufficient_balance` when the
  balance is too low, and `409` with code `out_of_stock` when stock has changed.
- **Followers, friend requests, game likes:** for any Roblox profile or game. `target`
  is a username (no `@`) or a profile link; `place` is a place ID or game link. `spread` is `1d`, `3d`, `7d` or
  `30d`.
- **Customize** (also Randomize avatars): send `account_ids`, or `all: true` for every
  account. `avatar` is `keep` or `randomize`. `display_name.mode` is `keep`,
  `randomize` or `set`; with `set` and several accounts, number the name for each one.
  `bio` is the new bio, or `null` to keep each one. `rotate` turns on rotation.
  Charge the prices in `customize_cents_per_account`, and log each change on each account.

## Adding funds

The Add funds page, at `/panel/#add-funds`. The page never sees a card number: it asks the
API to start a payment, then shows an address to pay, or sends the person to the payment
company's own page. Amounts, ways to pay, fees and extras all come from the API, so any
payment company can sit behind it.

| Method and path | Returns | Used for |
| --- | --- | --- |
| `GET /billing/options` | See below | The amounts, ways to pay and fees |
| `POST /billing/payments` `{ amount_cents, method, coin }` | `201` with the new `Payment` | Pay. `method` is an `id` from the options. `coin` is the chosen coin's `id`, or `null` |
| `GET /billing/payments?page=1&per_page=10` | `{ total, payments: [Payment] }`, newest first | The Payments list. Show more asks for a larger `per_page` |
| `GET /billing/payments/{id}` | `Payment` | One payment, at `/panel/#add-funds/{id}`. A `404` goes back to Add funds |
| `GET /billing/payments/{id}/receipt` | A file, with `Content-Disposition: attachment` | Receipt, for `paid` and `refunded` payments |

### Options

```json
{
  "min_cents": 500,
  "max_cents": 200000,
  "default_cents": 2500,
  "presets": [{ "amount_cents": 2500, "bonus_cents": 0 }],
  "methods": [
    { "id": "card", "kind": "redirect", "name": "New card", "note": "Credit or debit", "icon": "card",
      "brands": ["visa", "mastercard", "amex"], "provider": "Name of the payment company",
      "fee_percent": 0, "fee_cents": 0 },
    { "id": "crypto", "kind": "crypto", "name": "Crypto", "note": null, "icon": "crypto",
      "coins": [{ "id": "btc", "name": "Bitcoin", "network": "Bitcoin" }] }
  ]
}
```

- **`presets`:** each one is a stamp. Four fit best: there are four boats, smallest to largest.
- **`default_cents`:** picked when the page opens, unless an order is waiting for money. Then the
  page suggests what that order still needs, or `min_cents` if that is more.
- **`bonus_cents`:** extra balance you give at that amount. It shows on the stamp and in the
  summary. Leave it at `0` for none. The API decides the real extra when it takes the payment.
- **`methods`:** shown in this order, and the first is picked. Put the fastest one first. With
  more than five, the rest sit behind More ways to pay.
- **`kind`:** `saved` charges a card on file, `redirect` goes to `url`, `crypto` shows an address.
- **`icon`:** `card`, `apple_pay`, `google_pay`, `paypal`, `crypto`, `visa`, `mastercard` or `amex`.
  Anything else gets the plain card. Apple Pay is only shown on devices that have it.
- **Fees:** paid on top of the amount, and always shown before paying. Work out the real fee on
  the server as `round(amount_cents * fee_percent / 100) + fee_cents`, so the two always agree.

### Payment

```json
{
  "id": "pay_1",
  "amount_cents": 2500,
  "fee_cents": 0,
  "bonus_cents": 0,
  "method": { "id": "crypto", "name": "Bitcoin", "icon": "crypto" },
  "status": "waiting",
  "message": null,
  "url": null,
  "crypto": {
    "coin": "BTC", "network": "Bitcoin", "amount": "0.000258", "received": "0",
    "address": "...", "uri": "bitcoin:...?amount=0.000258", "expires_at": "2026-12-23T18:20:00Z"
  },
  "balance_after_cents": null,
  "created_at": "2026-12-23T18:00:00Z"
}
```

| `status` | Means | The page |
| --- | --- | --- |
| `waiting` | Not paid yet | Goes to `url`, or shows the address, a code to scan and the time left |
| `confirming` | Paid, not certain yet | Says so, and looks again by itself |
| `paid` | On the balance | Shows the new balance, and the waiting order as one button |
| `failed` | Declined | Goes back to the form with the amount kept and `message` shown |
| `expired`, `cancelled` | Nothing was paid | Says so, with Add funds again |
| `refunded` | Sent back | Says so, with the receipt |

- **`message`:** a plain sentence for the person, such as why a card was declined. Optional.
- **`amount` and `received`** are strings, in the coin. Part paid shows how much is still missing.
  Leave the payment `waiting` for a while after `expires_at`: transfers can arrive late.
- **Coming back:** have the payment company return to `/panel/#add-funds/{id}`, whether or not the
  payment worked. The page reads the status from the API, never from the address.
- **When to add the money:** only when the payment company's signed webhook says it is paid, once
  per payment, however often the webhook repeats. Never because the browser came back.
- **An order that is waiting** stays in the browser, not on the server. Nothing is bought until the
  person presses the button after paying.
- **How often it looks:** every 5 s while a payment is open, and every 1.5 s while a card is being
  checked.

## Testing without the API

The page sends every request through one small object. A script that runs before the
dashboard script can replace it with a stand-in:

```js
window.BOTS_MOCK = {
  request(method, path, body) { /* return a Promise of the JSON the API would send */ },
  file(path) { /* return a URL for a download link, such as a data: URL */ },
  opened(url) { /* a download was opened */ }
};
```

`path` is relative to the base URL, for example `/orders?status=active&per_page=3`. A
rejected promise should carry `status`, `code` and `message` like an API error. The live
page never sets this.

## Not wired yet

- **Discord and Instagram** appear in the platform menu with their counts from `/me`;
  their dashboards are not built yet.
