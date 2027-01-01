# alts.sc dashboard API

The dashboard at `/panel/` is a static page. Everything it shows comes from the
JSON API below; it holds no data of its own. Until the API answers, the page shows
loading rows, then a "Couldn't reach alts.sc" banner with a Try again button.

## Basics

- **Base URL:** `/api/v1` on the same origin as the page. To use another one, set
  it before the dashboard script runs:
  `<script>window.BOTS_CONFIG = { api: 'https://api.alts.sc/v1', signIn: '/login/' }</script>`.
- **Auth:** a session cookie. Requests are sent with `credentials: 'include'`.
  Any `401` sends the browser to `signIn` (default `/login/`) with
  `?next=` set to where they were.
- **Format:** JSON in and out, `Content-Type: application/json`.
- **Money:** whole US cents (`124050` is $1,240.50).
- **Times:** ISO 8601 in UTC (`2026-12-12T18:05:00Z`). The page shows them in the
  viewer's time zone.
- **Countries:** ISO 3166-1 alpha-2, lowercase (`us`, `gb`). The page has flags for
  au, br, ca, de, es, fr, gb, in, jp, kr, mx, nl, pl and us; others get a plain marker.
- **Errors:** any non-2xx status, with a body like
  `{ "error": { "code": "insufficient_balance", "message": "Your balance is too low." } }`.
  The page shows `message` in a toast when it has one.

## Who sees what

Everything here belongs to one person. Every request answers for whoever the session cookie says is logged in, and for nobody else.

- **Before a purchase, accounts are anonymous.** The only things anyone can learn about stock are its price and how many are ready in each
  country and city (`GET /{platform}/catalog`), and how many are ready on each platform (`GET /stock`). Never send a username, ID, picture, log or
  anything else from an account that isn't sold.
- **Once an account is delivered, its buyer sees all of it** (username, cookie, log, location), and nobody else does. An order that is still
  `queued` or on the `waitlist` has no accounts to show yet.
- **Someone else's account, order, payment or session answers `404`**, the same as one that doesn't exist. This holds for lists, downloads,
  exports, and for every ID sent in a body, such as `account_ids`.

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
| `POST /auth/login` `{login, password}` | `login` is an email or a username | `200` and the session cookie, or `{two_step: true}` and no session yet. `401` with one message for every wrong pair |
| `POST /auth/two-step` `{code}` | The code from the authenticator app, or a recovery code | `200` and the session cookie. `400` with a `message` when it's wrong. `401` when the login it belongs to has run out, or after five wrong codes. The page shows its `message` |
| `POST /auth/password` `{password}` | Sets a new password after `verify` with `intent: "reset"` | `200`, and logs in, or `{two_step: true}` |
| `POST /auth/logout` | Ends this session and clears its cookie | `204`. The page then goes to `signIn` |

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
- **Two-step login:** for an account that has it on, `login`, `verify` and `password` answer
  `{two_step: true}` instead of logging in, and Discord and Google come back to
  `/login/?step=two-step`. Remember the half-finished login for 10 minutes in a short-lived cookie,
  and allow 5 wrong codes. A reset password must not get past it.

## Objects

### Account

```json
{
  "id": "acc_8f2k",
  "username": "novabuilds22",
  "display_name": "Nova",
  "avatar_url": "https://cdn.alts.sc/avatars/acc_8f2k.png",
  "bio": "",
  "location": { "country_code": "us", "country": "United States", "city": "Los Angeles" },
  "device": { "name": "Pixel 8", "android": "15", "screen": "1080 × 2400", "graphics": "Mali-G715", "fingerprint": "9f3ac21e7b04d618" },
  "tags": ["tag_Kd82mQ4xTz1b"],
  "checked_at": "2026-12-25T21:54:02Z",
  "created_at": "2026-12-09T14:02:11Z",
  "delivered_at": "2026-12-12T18:05:42Z"
}
```

`tags` is the ids of the tags its owner has put on it (see Tags), and `checked_at` when a ban check last looked at it, or `null`.

Accounts are made ahead of time: `created_at` is when the account was made,
`delivered_at` when it was delivered to this customer. My accounts shows and sorts by
`delivered_at`.

`device` is the device the account was made on, shown on the account page. `name` is what
people call it; every other field may be `null` and is then left out. So may `device`
itself. Never send its `android_id`, or the connection it used.

`avatar_url` may be `null`; the page then shows the picture every account starts with
(`account/photos/roblox.webp`), and does the same if the image doesn't load. Serve avatar
images from your own servers or CDN: the page never calls Roblox itself.

### Order

```json
{
  "id": "ord_7Kc2",
  "platform": "roblox",
  "type": "followers",
  "title": "500 followers to @obbyqueen_44",
  "location": null,
  "note": null,
  "status": "sending",
  "progress": { "done": 320, "total": 500 },
  "created_at": "2026-12-21T10:40:00Z",
  "downloadable": false,
  "cancellable": false,
  "target": "obbyqueen_44",
  "quantity": 500,
  "spread": "3d",
  "finishes_at": "2026-12-24T10:40:00Z",
  "finished_at": null,
  "fill_by": null,
  "includes": null,
  "total_cents": 210,
  "refunded_cents": null,
  "message": null
}
```

The same object everywhere: in the lists, on the order's own page, and in the answer to a new order.

| Field | Notes |
| --- | --- |
| `platform` | `roblox`, `discord` or `instagram` |
| `type` | `accounts`, `customize`, or one of the platform's actions: `followers`, `friend_requests`, `game_likes`; `online_members`, `offline_members`; `likes`, `followers`, `comments`, `views` |
| `title` | The full name, for example `100 accounts`, `1,000 game likes on place 4829105`, `Customize 3 accounts`. The order's own page shows it as is. Lists show followers, friend requests and game likes without who they are for, made from `quantity` and `type`, with a Details link |
| `location` | Accounts orders only: `{ country_code, country, city }`. `city` may be `null` (whole country). `null` means any location |
| `note` | Optional line under the title, for example `Place is private. Refunded to your balance.` |
| `status` | `queued`, `sending`, `delivered`, `sent`, `done`, `failed`, `waitlist` or `cancelled` |
| `progress` | `{ done, total }` while `queued` or `sending`, and when followers and the like are over with only part of them sent. Otherwise `null` |
| `downloadable` | `true` shows CSV and TXT buttons (delivered accounts orders) |
| `cancellable` | `true` shows Cancel (waitlist orders) |
| `target` | Username or place ID for followers, friend requests and game likes; used by Send again and Try again |
| `quantity` | How many were ordered. Fills in the form for Order again, Send again and Try again |
| `spread` | `1d`, `3d`, `7d` or `30d` for followers, friend requests and game likes, otherwise `null` |
| `finishes_at` | When you expect it to be done, while `queued` or `sending`. Move it if things run late |
| `finished_at` | When it was delivered, sent, done, failed or cancelled |
| `fill_by` | Waitlist orders: 48 hours after `created_at` |
| `monthly_cents` | What it comes to each month after the first, or `null` when nothing in it is by the month |
| `renewal` | `true` for an order that is another month of something, made by us and not by them |
| `renews` | Only from `GET /orders/{id}` and `POST /orders/{id}/renew`, and `null` when nothing is by the month: `{ state, accounts, cents, at }`. `on`: `cents` is taken on `at`. `unpaid`: the balance is too low, and they wait. `stopped`: they go on until `at`, and then it is off. `off` |
| `presence` | What an order's server members show now, or what a change of presence changes them to. See Server members |
| `about` | A change of presence: the ids of the orders whose members it is for |
| `includes` | What was put on each account (accounts) or changed (customize): any of `avatar`, `display_name`, `bio`, `rotate` |
| `total_cents` | The price of the order. `null` hides it. The waitlist shows it as "Total if filled", so charge when it's filled |
| `refunded_cents` | What went back to the balance, or `null` |
| `message` | On the order's page, for `failed` and `cancelled`, for one that could only be done in part, and for a `waitlist` order that has some accounts set aside or needs more balance: what happened, what to do about it and where the money is, in plain words. `note` is the short version for the list |

The page treats `queued`, `sending` and `waitlist` as active, and refreshes every
5 seconds while any order is active.

### Log

```json
{
  "id": "log_31",
  "at": "2026-12-09T14:02:11Z",
  "action": "keepwarm",
  "message": "Kept warm",
  "place": { "country_code": "us", "country": "United States", "region": "California", "city": "Los Angeles" },
  "new_ip": true,
  "outcome": null,
  "note": null
}
```

Everything that has happened to the account, from before it was sold and after, newest first.
The page shows `message` as it is, with the time to the second in Eastern time, grouped by
day. The same `message` three times in a row or more is one line that opens.

| Field | Notes |
| --- | --- |
| `action` | The kind of entry, such as `mint`, `keepwarm`, `rotate`, `set_display`, `delivered` or `cookie_copied` |
| `message` | What happened, in words: `Account created`, `Display name changed to Nova Ray`, `Cookie renewed`, `Delivered`, `Cookie downloaded as CSV` |
| `place` | Where it was done from, or `null` |
| `new_ip` | `true` when it was a different IP from the entry before. **Never send the IP itself.** `null` when none was used |
| `outcome` | How it went, when it wasn't a plain success. `null` otherwise |
| `note` | One more line, or `null`. Take any IP out of it |
| `device` | Only on `device` entries: `{ name, fingerprint }` |

What a customer does with an account on this site goes in the same log: a cookie copied or
downloaded, and each change they pay for.

## Platforms

`{platform}` in a path is `roblox`, `discord` or `instagram`. Each has its own accounts, places, stock, prices and actions, and
they all answer in the same way. The admin panel's Prices page decides what is for sale on each. A platform with anything on is
open in the dashboard; with everything off it isn't there at all, except for someone who has accounts or orders on it.

The page's own addresses are `#accounts`, `#order/ord_7Kc2` and so on for Roblox, and have the platform in front for the others:
`#discord`, `#discord/accounts`, `#instagram/likes`. `#order/{id}` finds the platform by itself, from `platform` in the order.

A new platform needs its prices in the database, its line in `PLAT` and its actions in `GR` in `index.html`, its logo next to
`i-roblox`, and a banner in `assets/`.

## Tags

A customer's own words for their accounts, each in a color. One set for each person, the same on every platform, and nobody else sees it.

```json
{ "id": "tag_Kd82mQ4xTz1b", "name": "Client A", "color": "purple", "accounts": 137, "built_in": false }
```

| Field | Notes |
| --- | --- |
| `name` | Up to 24 letters. One person has each name once, whatever the capitals: compare it normalized (NFKC) and in lower case |
| `color` | `gray`, `red`, `orange`, `yellow`, `green`, `teal`, `blue`, `purple`, `pink` or `brown`. **`deep_red` is ours**: only the built-in tag has it. Refuse it in what somebody sends |
| `accounts` | How many of their accounts have it, on every platform together |
| `built_in` | `true` for Moderated, in `deep_red`, which everybody has from the start. It can be put on accounts and taken off like any other, but not changed or deleted, and it doesn't count towards `most` |

| Method and path | Answers | Used for |
| --- | --- | --- |
| `GET /tags` | `{ tags: [Tag], most: 100 }` | Every tag they have, and how many of their own there can be |
| `POST /tags` `{ name, color }` | `201` with the `Tag`. `409 tag_exists` | Make one |
| `PATCH /tags/{id}` `{ name, color }` | The `Tag`. `409 tag_exists` | Change one |
| `POST /tags/{id}/remove` | `204` | Delete one. It comes off every account; the accounts stay as they are |
| `GET /{platform}/accounts/tags?q=&country=&city=&tags=&match=&order=` | `{ total, untagged, tags: [{ id, n }] }` | How many have each tag, of what the list shows for the same address |
| `POST /{platform}/accounts/tags` `{ account_ids, all, add, remove }` | `{ accounts: n }` | Puts tags on accounts and takes them off. `add` and `remove` are tag ids. With `all: true`, `account_ids` is empty and it is every account the list shows for the same address: the page adds that `?country=…&tags=…` to this one. Sending it twice does no harm |

**What a list is narrowed to.** `GET /{platform}/accounts`, `/accounts/places` and `/accounts/export` take `tags` as well: ids with commas between
them, or `none` for the accounts without any. An account with any of them is in it, or with `match=all` only one with all of them. `sort=tags` goes by
the names of an account's tags, the ones without any last. `order=ord_7Kc2` is the accounts of one order (Tag all, on its page). Refuse
what can't be read, and never pass over it: a list that is wider than what was asked for could be sent on to be changed.

`POST /{platform}/orders/customize` with `all: true` can have `tags` (a list of ids, or `"none"`) and `match` (`any` or `all`) beside `location`, and is then
for those accounts only.

## Ban check

Roblox only for now (`manage` in `PLAT`). Goes through the accounts somebody picks, or every one they have, and tags the moderated ones. It is always in
the menu. It costs `ban_check_cents` in the catalog's `pricing` for **each account**, in cents, with parts of a cent like `account_cents`. The admin
panel sets it on its Prices page, as `roblox.ban_check`. Without `ban_check` in `selling` in `/me`, its page says that it isn't for sale right now.

```json
{
  "id": "chk_31", "pick": "tags", "tags": ["tag_Kd82mQ4xTz1b"], "match": "any",
  "status": "running", "progress": { "done": 300, "total": 414 },
  "moderated": 10, "new": 4, "unknown": 0, "tag": "tag_Kd82mQ4xTz1b", "total_cents": 41,
  "created_at": "2026-12-27T19:04:11Z", "finished_at": null, "message": null
}
```

| Method and path | Answers |
| --- | --- |
| `GET /{platform}/ban-checks?per_page=4` | `{ tag, checks: [Check] }`, newest first, again every 2 seconds while one is running. `tag` is the tag that goes on: Moderated until they pick another, and again if that one is deleted |
| `GET /{platform}/accounts/ids?q=&tags=&match=&checked=&sort=&limit=` | `{ ids: [...] }`: the accounts the list shows for the same address, by id alone, all of them or the first `limit`. The window for picking accounts by hand uses it to select many at once |
| `POST /{platform}/ban-checks` `{ pick, …, total_cents, key }` | `201` with the `Check`. Which accounts it is for is under this table. `total_cents` and `key` as for orders, and `402 insufficient_balance`, `409 price_changed` and `409 not_for_sale` too. One at a time for each person and platform |
| `POST /{platform}/ban-checks/tag` `{ tag }` | `{ tag }`. Counts from the next check on |

**Which accounts**, in the body of a new check. The `Check` says the same, without the ids:

| `pick` | With | Checks |
| --- | --- | --- |
| `all` | nothing | Every account they have there |
| `newest` | `newest`: how many | The ones delivered last |
| `tags` | `tags` and `match`, as for customizing | The ones with those tags, or with none |
| `ids` | `account_ids` | The ones picked by hand. That can be thousands, so this body needs more room than the 8 KB other requests get |

Accounts have `checked_at` for it: when a check last looked at them, or `null`. The lists of accounts, and `/accounts/ids`, take two more things because of it:
`sort=checked` is the last checked first and `sort=stale` the ones not checked for longest first, with the never checked before them; `checked=never` is only those.

- **`status`** is `running`, `done` or `failed`. A failed one is paid back, and `message` says what happened.
- **`moderated`** is how many were found, **`new`** how many of those didn't have the tag yet, and **`unknown`** how many couldn't be found on Roblox at all.
- **Tags put on by a check** come off by themselves when a later one finds the account back. One that a person put on stays, so remember which is which.
- **Where it can come from:** Roblox says it publicly, without a login. `POST https://users.roblox.com/v1/users` `{ userIds, excludeBannedUsers }`
  takes up to 100 ids. Asked once with `true` and once with `false`, an id that is only in the second answer is banned, and one in neither is `unknown`.
  This shows accounts that are terminated; whether it shows ones that are only suspended for a while hasn't been checked. Never use the account's cookie for it: that login is its customer's.

## Server resolution

Roblox only for now (`manage` in `PLAT`). One of the customer's accounts joins a public server of a game and reports that server back: its
job ID, region, how full it is, and when. It takes no person to find — there is no "follow a user", and the result carries no server IP. It is
public server metadata only, the same a game's own server browser shows.

```json
{
  "id": "res_8Zk2", "status": "running",
  "account": { "id": "acc_1", "username": "player1" },
  "place": 920587237, "requested_job": null,
  "job_id": "835e3f41-9c2a-4d7b-a1e8-6f0b2c9d7a44", "region": "US-East",
  "players": 23, "max_players": 50,
  "created_at": "2026-12-29T19:04:11Z", "finished_at": null, "message": null
}
```

| Method and path | Answers |
| --- | --- |
| `GET /{platform}/resolutions?per_page=6` | `{ resolutions: [Resolution] }`, newest first, again every 2 seconds while one is running |
| `POST /{platform}/resolutions` `{ account, place, job }` | `201` with the `Resolution` |

**The body.** `account` is one account's id, or `null` for a random account. `place` is the game's place ID. `job` is an optional job ID to
join that one server; `null` or absent joins a random public server. Nothing else is accepted: there is no field for a user to follow.

- **`status`** is `running`, `done` or `failed`. A failed one puts the reason in `message`.
- **`job_id`** is the server the account landed in, or `null` when the game had no public server to join. **`region`** is where that server runs,
  **`players`** and **`max_players`** how full it is. There is no IP: the result never includes a network address.
- **`account`** is the one that joined (the random pick, when none was given), by id and username.

## Server members

Discord only. What a member can be given is on the admin panel's Prices page, off until somebody switches it on, and the page leaves out what is off. Members are accounts of ours that joined a customer's server. They stay ours, so nothing here has a login or an id of ours in it. They are ordered on one
page, Server members, as `online_members`, `offline_members` or `dynamic_members`, listed under My accounts beside the customer's own, and changed in the presence manager.

| Method and path | Answers |
| --- | --- |
| `GET /discord/members?q=&page=1&per_page=8` | `{ total, page, per_page, members: [{ id, username, display_name, avatar_url, server, order, show, joined_at }] }`, the last to join first. `q` matches names and servers |
| `GET /discord/members/orders` | `{ orders: [{ order, server, members, joining, changing, presence, month, created_at }] }`, newest first: every order that somebody has joined from. `month` is as `renews` on an `Order`. Asked again every 5 seconds while one is `joining` or `changing`, and those can't be picked |
| `POST /discord/orders/presence` `{ orders, presence, total_cents, key }` | `201` with the `Order`, of type `presence`. `orders` are ids from the list above |
| `GET /orders?type=members` | The three kinds of order together, for Recent and the filter in Orders |

```json
{
  "show": "dynamic", "between": ["online", "idle", "dnd"], "every": [60, 240],
  "hours": { "zone": "own", "slots": [{ "days": [1, 2, 3, 4, 5], "from": "16:00", "to": "23:00" }, { "days": [6, 7], "from": "20:00", "to": "02:00" }] },
  "text": { "mode": "own", "lines": ["at work", "brb"] }
}
```

- **`show`** is `online`, `idle`, `dnd`, `offline` or `dynamic`. With `offline` there is nothing else in it.
- **`between`** and **`every`** are for `dynamic`: at least two statuses, and how long one lasts, from so many minutes to so many: whole hours, 60 to 10,080. Nobody's status changes more than once an hour. Each member moves at random, at its own times.
- **`hours`** is `null` for all the time. Otherwise they are offline outside 1 to 20 `slots`. A day is 1 (Monday) to 7. A slot that ends before it starts goes on into the next day, and Sunday's
  into Monday. One that ends when it starts is a whole day. No two may be on at once, each is at least an hour long, and there is at least an hour between two that don't touch: going offline is a change as well. `zone` is `own`, the clock of the place each member lives, or a name like `Europe/London`.
- **`text`** is `null`, `{ "mode": "ours" }` for lines you write, or `own` with 1 to 50 `lines` of up to 128 characters.
- **What it costs:** `presence_cents_per_member.change` for each member, once, with `text` and `hours` added when it has them. Members that were offline and now have to be signed in pay their first month with it: the price for 100 of `online_members`, or of
  `dynamic_members`, for each order, rounded by itself. Ones that are signed in already go over to the new price with their next month. Made offline, they aren't paid for any more. `total_cents` is all of that.
- **Shared members.** One account can be in the servers of several customers. Everything here is what this customer asked for, kept with their order: never say what somebody else has, or that there is
  anybody else. Discord shows one status for an account in every server, so when two want different ones the tool puts another account in one of the servers (`server/NOTES.md`).
- The page checks all of these before it sends anything. Check them again, and refuse what isn't right.

## Reading

| Method and path | Returns | Used for |
| --- | --- | --- |
| `GET /me` | `{ username, picture, balance_cents, deletes_at, platforms: [{ id, name, accounts, selling, open }] }` | Account menu, sidebar, balance, platform menu, account counts. `selling` is what is for sale on that platform: any of `accounts`, `country`, `city`, `avatar`, `display_name`, `bio`, `rotate`, its own actions, and `ban_check`. What isn't there leaves the menus, except Ban check. `open` is whether the platform is in the dashboard. `picture` can be left out for now: everybody has the same one (see Account settings). `deletes_at` is `null`, or the day the account goes. `platforms` lists `roblox`, `discord` and `instagram` |
| `GET /stock` | `{ "roblox": 17175, "discord": 7546, "instagram": 4018 }` | How many accounts are ready on each platform: the three platform cards on the homepage. Only the ones that are to sell: accounts kept for actions aren't in it. **Public**: it works without a session, takes no cookie and returns nothing but the counts. Count the same accounts as `stock` in the catalog, and cache it for a minute. Leave a platform out, or answer with an error, and its line isn't shown |
| `GET /prices` | `{ "roblox.accounts": 1.8, "discord.accounts": 1.8, "discord.online_members": 85, … }`, in cents: for one account, and for 100 of an action | The prices on the homepage. Only what is for sale is in it. **Public**, like `/stock`. Accounts that aren't in it say "Not for sale right now"; with an error, no price is shown |
| `GET /{platform}/catalog` | See below | Buy accounts, prices, stock, amount limits |
| `GET /{platform}/accounts?q=&country=&city=&page=1&per_page=8&sort=newest` | `{ total, page, per_page, accounts: [Account] }`, only the ones this person has bought | My accounts. `q` matches display name or username (a leading `@` is stripped before sending). `country` is a two-letter code and `city` a city in it; without them, everywhere. `sort` is `newest` or `oldest`, by `delivered_at`, `name`, by display name, `place`, along the countries by name and then their cities, the ones with no place last, or `tags`. `tags` and `match` are under Tags. `total` counts matches |
| `GET /{platform}/actions?per_page=4` | `{ actions: [Action] }`, newest first | Newest actions on the overview, again every 5 seconds while something is sending. See below for who may be named |
| `GET /{platform}/accounts/places?q=` | `{ total, places: [{ code, name, n, cities: [{ name, n, at }] }] }`, the places with the most first | The choice of location over My accounts: where this person's accounts are, and how many in each. `at` is `[latitude, longitude]` of the city, to a tenth of a degree: it puts the dot on the small map beside its name. One point for the city, never an account's own. Leave it out when it isn't known, and there is no map. With `q`, only the ones it finds |
| `GET /places/maps?city=us:Miami&city=jp:Osaka` | `{ maps: [{ country, city, map: { water, park, road } }] }` | The small map of each city itself, for up to 60 of them. Each is the `d` of an SVG path in a square of 64, and may be empty: the colours are the page's. `road` is the biggest roads the city has. A city that has no map, or none yet, is left out, and shows its country with the dot instead. |
| `GET /{platform}/accounts/{id}` | `Account`, one of theirs | Account page, at `/panel/#account/{id}`. A `404` takes the page back to My accounts |
| `GET /{platform}/accounts/{id}/logs` | `{ logs: [Log] }`, newest first | Logs on the account page |
| `GET /{platform}/accounts/{id}/cookie` | `{ cookie }`, or for Discord `{ login }`: the username and password, as `name:password` | Copy cookie. Log it on the account |
| `GET /orders?platform=&type=&status=&page=1&per_page=50` | `{ total, orders: [Order] }`, newest first | Orders (filter by `type`), In progress (`status=active&per_page=3`), Recent orders on the overview (`per_page=12`, showing the newest four that are finished), the Recent list on each action page (`type=followers&per_page=3`). The dashboard always sends the `platform` it is on. An empty `platform`, `type` or `status` means all; `status=active` means `queued`, `sending` or `waitlist` |
| `GET /orders/{id}` | `Order` | The order's page, at `/panel/#order/{id}`, again every 5 seconds while it is active. A `404` goes back to Orders |
| `GET /orders/{id}/accounts?page=1&per_page=8` | `{ total, page, per_page, accounts: [Account] }` | The accounts in one order: the ones delivered, or the ones a customize order changed |

### Newest actions

```json
{ "id": "act_Zk3mW8qLr0Ta", "type": "likes", "at": "2026-12-27T19:04:11Z", "order": "ord_7Kc2", "target": "instagram.com/p/Cx1",
  "account": { "username": "reef.fern", "display_name": "Fern", "avatar_url": null } }
```

One for each account that followed, liked, joined, commented or viewed, and one for each account bought (`type` is `accounts`, with
the whole `Account`, and no more than three from one order).

**`account` is only there when the platform itself shows who it was**: Roblox followers and friend requests, Discord members, and
Instagram likes, followers and comments. For Roblox game likes and Instagram views it is `null`, and so it is for an account that
has since become somebody's. Then send nothing else about it either: no name, no picture (blurred ones included), no ID of yours, and
the time only to the minute. `id` must not come from the account. The page shows one of its own blurred pictures
(`account/photos/hidden/`: Roblox's plain head, and stock photos for the others) and a made-up name.

### Catalog

```json
{
  "pricing": {
    "account_cents": 1.8,
    "country_cents": 0.1,
    "city_cents": 0.2,
    "followers_cents_per_100": 100,
    "friend_requests_cents_per_100": 100,
    "game_likes_cents_per_100": 100,
    "customize_cents_per_account": { "avatar": 1, "display_name": 1, "bio": 1, "rotate": 1 },
    "monthly": ["rotate", "online_members", "dynamic_members"],
    "presence_cents_per_member": { "change": 1, "text": 0.5, "hours": 0.5 },
    "ban_check_cents": 0.1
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

`account_cents`, `country_cents`, `city_cents`, `customize_cents_per_account` and `ban_check_cents` are for **each account**, in cents, and can have
parts of a cent: `1.8` is $0.018. The actions are for 100, in whole cents. What an order comes to is in whole cents: the accounts,
their place and what goes on them are each worked out for all of the accounts, made round, and added up.

The actions in `pricing` and `limits` are the platform's own: `online_members`, `offline_members` and `dynamic_members` for Discord; `likes`,
`followers`, `comments` and `views` for Instagram.

A `null` price is something that isn't for sale. For accounts and actions
their page says so instead of showing the form. With no country price there is no choice of place, and with no city
price only countries can be picked. A change to an account that has none isn't offered. `0` is free.
`presence_cents_per_member` is for Discord only: what a `change` of presence costs for each member, and what is added when it has `text` or set `hours`. Each is `null` while an admin has it switched off, and the page doesn't offer it then.
`customize_cents_per_account` prices each change per account: a random avatar, a new
display name (random or set), a new bio, and turning on rotation. The Customize panel
adds up the changes chosen, and Buy accounts charges the same prices for the profile
options picked there. None is picked until the buyer picks it.
`stock` is how many accounts are ready now. Buy accounts shows it on every country and
city, the ones with the most first; a place with none shows Waitlist. So keep a place in the list when
it runs out.

## Downloads

Plain links, so answer with the file and a `Content-Disposition: attachment` header.
Log the download on each account included.

| Path | File |
| --- | --- |
| `GET /{platform}/accounts/{id}/cookie?format=csv` or `format=txt` | One account |
| `GET /{platform}/accounts/export?format=csv` | Every account. Add `&ids=acc_1,acc_2` for a selection, or `&q=`, `&country=`, `&city=` and `&sort=` for what the list shows |
| `GET /orders/{id}/cookies?format=csv` or `format=txt` | The accounts in one order |
| `GET /orders/export?format=csv` | The order list |

CSV columns: `display_name,username,city,country,cookie`. TXT lines:
`username | display_name | city | cookie`.

## Actions

Each returns `201` with the new `Order`, or an error. After a success the page
reloads `/me` (balance), the orders lists and whatever view is open.

After accounts, followers, friend requests and game likes the page leaves the form, empties who
it was for, and shows a confirmation: what was ordered, who or where it's for, when it finishes,
the total and the balance left. It's made from the `Order` in the answer (`id`, `type`, `status`,
`quantity`, `target`, `spread`, `location`, `includes`, `finishes_at`, `fill_by`, `total_cents`) and
from `/me`, so answer with the whole order. Seven seconds later it opens the order's page.

| Method and path | Body |
| --- | --- |
| `POST /{platform}/orders/accounts` | `{ quantity, location: { country_code, city } or null, profile: { avatar, display_name, bio, rotate }, waitlist, total_cents, key }` |
| `POST /roblox/orders/followers` | `{ target, quantity, spread, total_cents, key }` |
| `POST /roblox/orders/friend_requests` | `{ target, quantity, spread, total_cents, key }` |
| `POST /roblox/orders/game_likes` | `{ place, quantity, spread, total_cents, key }` |
| `POST /discord/orders/online_members`, `…/offline_members`, `…/dynamic_members` | `{ target, quantity, spread, total_cents, key }` |
| `POST /instagram/orders/likes`, `…/followers`, `…/comments`, `…/views` | `{ target, quantity, spread, total_cents, key }` |
| `POST /{platform}/orders/customize` | `{ account_ids, all, location, avatar, display_name: { mode, value }, bio, rotate, total_cents, key }` |
| `POST /orders/{id}/cancel` | none |
| `POST /orders/{id}/renew` | `{ on }`: `false` stops paying for another month, `true` goes on after all. `200` with the `Order` |

- **Accounts:** `location.city` is `null` for a whole country; `location` is `null`
  for any location. `profile` flags say what each account gets: a random avatar, a
  natural display name, a short bio, and whether avatar and name rotate every few
  weeks. Each one that is on adds its price in `customize_cents_per_account` for every
  account; with none on, accounts come with the platform's default avatar and their username
  as display name. `waitlist: true` places a waitlist order when stock is short: fill it within
  48 hours or cancel it. Answer `402` with code `insufficient_balance` when the
  balance is too low, and `409` with code `out_of_stock` when stock has changed.
- **By the month.** What is in the catalog's `pricing.monthly` (`rotate`, and for Discord `online_members` and `dynamic_members`, which are kept signed in) is paid for again each month. The
  first month is in the order's total; `monthly_cents` on the `Order` is what each one after comes to, at the price it was bought at. Each
  is taken from the balance as an order of its own (`renewal: true`, type `customize`), so it is in their list. When the balance is too
  low the accounts stop changing, they are emailed, and it goes on by itself once there is enough; after a week it is turned off.
- **`key` and `total_cents`** (all of them): `key` is made by the page, once for each order, and is the same when that
  order is sent again because the answer never came. Answer a key you have seen with the order it made, and
  charge nothing. `total_cents` is the total that was on the screen: when it isn't yours, answer `409` with
  code `price_changed` and buy nothing. Answer `409` with code `not_for_sale` for something that was taken off sale. After those, `out_of_stock` and `bad_place` the page gets the catalog again.
- **Actions:** `target` is who or what it is for. For a Roblox or Instagram profile, a username (no `@`) or a profile link;
  for likes, comments and views, a link to the post or reel; for Discord members, an invite link. `place`, for game likes, is a
  place ID or game link. Something else is `400 bad_target`. `spread` is `1d`, `3d`, `7d` or
  `30d`. The order is `queued`, then `sending` with its `progress`, then `sent`. What couldn't be sent is refunded; when
  nothing was, it is `failed`.
- **Customize:** send `account_ids`, or `all: true` for every
  account. From an order (Customize, in Orders) it is that order's accounts by id, asked for from `/orders/{id}/accounts`, or past 400 of them `all: true` with `order`, its id, for only those. With `all`, `location: { country_code, city }` means every account in that place; it is left out for all of them. `avatar` is `keep` or `randomize`. `display_name.mode` is `keep`,
  `randomize` or `set`; with `set` and several accounts, number the name for each one.
  `bio` is the new bio, or `null` to keep each one. `rotate` turns on rotation, for a month at a time; for accounts it is on for already, it adds a month.
  Charge the prices in `customize_cents_per_account`, and log each change on each account. The order is
  `queued`, then `sending` with its `progress`, then `done`. What couldn't be changed is refunded; when none
  could, it is `failed`.

## Adding funds

The Add funds page, at `/add-funds/`. It is a page of its own, outside the dashboard. The page never sees a card number: it asks the
API to start a payment, then shows an address to pay, or sends the person to the payment
company's own page. Amounts, ways to pay, fees and extras all come from the API, so any
payment company can sit behind it.

| Method and path | Returns | Used for |
| --- | --- | --- |
| `GET /billing/options` | See below | The amounts, ways to pay and fees |
| `POST /billing/payments` `{ amount_cents, method, coin }` | `201` with the new `Payment` | Pay. `method` is an `id` from the options. `coin` is the chosen coin's `id`, or `null` |
| `GET /billing/payments?page=1&per_page=10` | `{ total, payments: [Payment] }`, newest first | The Payments list. Show more asks for a larger `per_page` |
| `GET /billing/payments/{id}` | `Payment` | One payment, at `/add-funds/#payment/{id}`. A `404` goes back to Add funds |
| `GET /billing/payments/{id}/receipt` | A file, with `Content-Disposition: attachment` | Receipt, for `paid` and `refunded` payments |

### Options

```json
{
  "min_cents": 500,
  "max_cents": 200000,
  "default_cents": 2500,
  "presets": [{ "amount_cents": 2500, "bonus_cents": 0 }],
  "methods": [
    { "id": "card_1", "kind": "saved", "name": "Visa", "last4": "4715", "expires": "02/31", "icon": "visa",
      "fee_percent": 0, "fee_cents": 0 },
    { "id": "card", "kind": "redirect", "name": "Add a card", "icon": "card",
      "provider": "Name of the payment company", "fee_percent": 0, "fee_cents": 0 },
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
- **`last4` and `expires`:** only on a saved card, as `"4715"` and `"02/31"`. Never send more of a card
  than that. The page writes them as Visa •••• 4715, with Expires 02/31 under it.
- **`note`:** an optional short second line, such as which coins you take.
- **`icon`:** `visa`, `mastercard`, `amex`, `discover`, `diners`, `jcb`, `unionpay`, `apple_pay`,
  `google_pay`, `paypal` or `crypto`. `card` is only for Add a card: the empty tile with a plus.
  Apple Pay is only shown on devices that have it.
- **Fees:** paid on top of the amount, and always shown before paying. Work out the real fee on
  the server as `round(amount_cents * fee_percent / 100) + fee_cents`, so the two always agree.

### Payment

```json
{
  "id": "pay_1",
  "amount_cents": 2500,
  "fee_cents": 0,
  "bonus_cents": 0,
  "method": { "id": "crypto", "name": "Bitcoin", "last4": null, "icon": "crypto" },
  "status": "waiting",
  "message": null,
  "url": null,
  "crypto": {
    "coin": "BTC", "network": "Bitcoin", "amount": "0.000258", "received": "0", "due": "0.000258",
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

- **`method`:** what was really used. A card payment carries that card's own brand and last four digits,
  such as `{ "id": "card_2", "name": "Amex", "last4": "1009", "icon": "amex" }`, also when it was
  declined. Never send a card as just "Card". Until someone has typed a card in, send
  `{ "id": "card", "name": "New card", "last4": null, "icon": "card" }`.
- **`message`:** a plain sentence for the person, such as why a card was declined. Optional.
- **`amount`, `received` and `due`** are strings, in the coin. When part of it has arrived, `due` is what is still missing:
  the page then asks for only that, so `uri` has to be for that amount too.
  Leave the payment `waiting` for a while after `expires_at`: transfers can arrive late.
- **Coming back:** have the payment company return to `/add-funds/#payment/{id}`, whether or not the
  payment worked. The page reads the status from the API, never from the address.
- **When to add the money:** only when the payment company's signed webhook says it is paid, once
  per payment, however often the webhook repeats. Never because the browser came back.
- **An order that is waiting** stays in the browser, not on the server. Nothing is bought until the
  person presses the button after paying.
- **How often it looks:** every 5 s while a payment is open, and every 1.5 s while a card is being
  checked.

## Account settings

A page of its own, `/settings/`, because the account is the same on every part of the site: `/settings/`,
`/settings/#security` and `/settings/#emails`. Every account menu links to it.

### The account menu

`/account/menu.js` puts the menu (picture, balance, Dashboard, Add funds, Account settings, Log out) in the
header of any page, in place of Log in and Sign up. The homepage, the blog and the settings have it; a new page
needs the three lines at the top of that file. The dashboard has the same links at the foot of its sidebar.

- It uses `GET /me` and `POST /auth/logout`. Here a `401` from `/me` only means nobody is logged in.
- Visitors who never logged in cause no request. The dashboard and the settings leave a note in the browser
  (`bots.me`: username and picture) that tells other pages to show the menu and check `/me`. Logging out
  removes it, in every open tab.

| Method and path | Returns | Used for |
| --- | --- | --- |
| `GET /me/settings` | `Settings`, below | The whole page |
| `PATCH /me/settings` `{ picture }`, `{ username }` or `{ emails: { news: true } }` | `Settings` | Saves one thing at a time. `409 username_taken` for a name that's gone |
| `POST /me/email` `{ email }` | `{ resend_in: 30 }` | Emails a 6-digit code to the new address. Until it's entered, the old address stays and the new one is `pending_email`. Answer the same when the address belongs to someone else |
| `POST /me/email/verify` `{ code }` | `Settings` | The new address takes over. Tell the old one |
| `POST /me/password` `{ current, password }` | `Settings` | Change a password. `current` is left out by accounts that have none yet. `400 wrong_password` or `weak_password`. Ends every other session |
| `POST /me/logins/{discord or google}/connect` `{ next }` | `{ url }` | The page goes to `url`, the provider's own page. Come back to `next` (`/settings/#security`); when it fails, with `?error=access_denied` or `already_linked` before the `#` |
| `POST /me/logins/{discord or google}/disconnect` | `Settings` | Refuse with `409` when it's the only way in |
| `POST /me/two-step` | `{ key, uri }` | Starts set-up: the secret, and its `otpauth://` address. The page draws the QR code itself. Nothing is on yet |
| `POST /me/two-step/verify` `{ code }` | `{ codes: [8 strings] }` | Turns it on. The recovery codes, shown this once |
| `POST /me/two-step/codes` | `{ codes }` | New recovery codes; the old ones stop working |
| `POST /me/two-step/off` | `Settings` | Turns it off |
| `GET /me/sessions` | `{ sessions: [Session] }`, this one first, then the last used | Where you're logged in. Each can be logged out |
| `POST /me/sessions/{id}/end` | `204` | Log one out |
| `POST /me/sessions/end-others` | `204` | Log out all but this one |
| `GET /me/export` | A zip, with `Content-Disposition: attachment` | Download a copy: orders, payments, accounts, logs and logins |
| `GET /me/deletion` | `{ balance_cents, accounts, active_orders, grace_days }` | What goes, shown before asking |
| `POST /me/deletion` `{ username }` | `{ deletes_at }` | Deletes the account at the end of `grace_days`. Until then the dashboard and the settings show the day |
| `POST /me/deletion/cancel` | `204` | Keep my account |

### Settings

```json
{
  "id": "usr_7Kd2Qm",
  "username": "username",
  "picture": "tortoise",
  "created_at": "2026-11-09T15:20:00Z",
  "email": "you@example.com",
  "pending_email": null,
  "has_password": true,
  "password_changed_at": "2026-11-09T15:20:00Z",
  "logins": [{ "id": "discord", "name": "username" }],
  "two_step": { "on": false, "codes_left": 0 },
  "emails": { "orders": true, "waitlist": true, "low_balance": true, "low_balance_cents": 1000, "news": false }
}
```

Everybody has the same picture for now (`/account/photos/default.svg`): the pages show it whatever
`picture` says, and nothing sends a new one. Later it can be `tortoise`, `sailboat`, `palm`, `lighthouse`,
`balloon`, `tent`, `windmill` or `iceberg` again (in `/account/photos/`, drawn by `account/photos.mjs`). `id` is for support: make
it short and keep it for good, since the username can change. `email` is `null` for someone who came
with Discord and gave none.

### Session

```json
{
  "id": "ses_1",
  "kind": "computer",
  "browser": "Chrome",
  "os": "Windows",
  "location": { "country_code": "us", "country": "United States", "city": "Los Angeles" },
  "created_at": "2026-12-21T09:12:00Z",
  "last_active_at": "2026-12-23T10:00:00Z",
  "current": true
}
```

`kind` is `computer`, `phone` or `tablet`. `location` is a guess from the address, or `null`.

### Confirm it's you

Anything that could hand the account to someone else needs a fresh check. When there hasn't been one,
answer `403` and say how to do it; the page asks, then sends the same request again.

```json
{ "error": { "code": "confirm_first", "method": "password" } }
```

- **`method`** is `app` when two-step login is on, else `password`, else `email` for accounts without
  one. For `email` the page calls `POST /me/confirm/code`, which sends a 6-digit code and answers
  `{ resend_in: 30 }`.
- **`POST /me/confirm`** takes `{ password }` or `{ code }` (an app code or a recovery code for `app`).
  Answer `204`, or `400` with a `message`. Never `401`: that logs the page out.
- **Good for 10 minutes** for changing the email, adding a password, connecting or disconnecting, and
  starting two-step login. **Good for one request, within a minute,** for turning two-step off, new
  recovery codes and deleting the account.

### Rules the page counts on

- **Emails:** `orders`, `waitlist`, `low_balance` and `news` can be turned off. Receipts and security
  emails can't. Send `low_balance` once when the balance crosses the amount, not on every order after.
- **Security emails:** a new device, a changed email (to the old address too), a changed password, a
  login method added or removed, two-step on or off, and a deletion asked for.
- **Usernames** follow the sign-up rules. Hold an old name for 30 days so nobody can pose as its owner,
  and limit how often one account can change; the page shows your `message`.
- **Recovery codes** work once each. Store them hashed, and leave out `0`, `o`, `1`, `l` and `i`.
- **Deleting:** what happens to the balance is a decision for your terms, and may be set by law where
  the person lives. The page only shows the number you send.
- **Light or dark** is kept in the browser (`bots.theme`), not on the server, and holds on every page. Until
  someone chooses, every page is light. "Match my device" is in the settings.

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
rejected promise should carry `status`, `code` and `message` like an API error (and `method` with
`confirm_first`). The live
page never sets this.

The settings page and the account menu use the same stand-in, so load it before `/account/menu.js`.
