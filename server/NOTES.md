# Notes on `panel/API.md`

Things found while building accounts and login against the contract: places where it is silent, where two lines
disagree, and where the server does something the contract does not say. Nothing in `panel/API.md` was changed. Each
note says what the server does today, so the pages and the contract can be brought in line with a decision either way.

## Where the contract is unclear or disagrees with itself

1. **Discord or Google, `intent=login`, and nobody has that login yet.** The row for `GET /auth/discord` says "New
   person, redirect to `/signup/?step=username`", and also lists `no_account` as an error. The server takes the intent
   at its word: `intent=signup` starts a pending sign-up, and `intent=login` answers `/login/?error=no_account` without
   making anything. Logging in should never create an account by accident.

2. **`POST /me/confirm` "Never `401`".** Taken literally, this covers the case where the session is already gone. The
   server answers `400 signed_out` there, with a message, and the page shows it in the dialog. The next request the page
   makes gets its `401` and goes to the login page in the usual way.

3. **Which actions need "Confirm it's you".** The contract lists them. The server asks in a few more places. The
   settings page already handles `confirm_first` in every one of them, so nothing needs to change:
   - `POST /me/sessions/end-others` and `POST /me/sessions/:id/end` for another device (ending the current one is
     logging out and needs nothing). Either could lock the owner out or keep a thief in.
   - `PATCH /me/settings` with a `username`. The name is how others know whose account it is, and a name that is let
     go is free for someone else after 30 days.
   - The finishing steps, `POST /me/email/verify` and `POST /me/two-step/verify`, when the 10 minutes ran out between
     starting and finishing. Otherwise a change set going by someone else could be finished later.
   - `POST /me/password` when the account has a password already checks `current` instead, as the contract says. When
     it has none, it asks, as the contract says for "adding a password".
   A confirmation that has been used for one of the 10-minute actions no longer counts for the three "one request"
   actions (two-step off, new recovery codes, deleting): those ask again.

4. **Usernames.** "Limit how often one account can change" has no code. The server answers `400 too_soon` with a
   message: one change every 14 days. Changing only the capitals, or going back to a name the account still holds, is
   always allowed, so a change someone else made can be undone at once. An account holds two old names at most; a
   third lets go of the one it left longest ago. The owner is emailed when the name changes, which the contract's list
   of security emails does not mention. Names that read as staff (`admin_1`, `bots_support`) answer `409
   username_taken` like any name that is gone.

5. **Turning two-step on ends every other session.** The contract does not say. They got in with the password alone,
   which from then on is not enough. The page's list of sessions shows them gone on its next load.

6. **Link lifetime.** The page's text says a code works for 10 minutes and a link for 15, and the server does that.
   OWASP ASVS 5.0 (6.5.5) asks for 10 minutes for both. Worth making both 10 in the page's text and here.

7. **Email addresses** must be plain ASCII (`name@example.com`). An address with accented or non-Latin letters is
   answered `400 bad_email`. The contract does not say. This avoids look-alike addresses until there is a need.

8. **Passwords.** The page allows up to 128 characters and asks for at least 10, and the server matches it. NIST
   SP 800-63B-4 asks for 15 when a password is the only factor. Worth raising in the page (see `SECURITY.md`).

9. **`GET /me/sessions` `location`.** Always `null` for now: no address-to-place lookup is installed. `accounts({ geo })`
   takes one.

10. **Recovery codes** are 10 letters and digits shown as `xxxxx-xxxxx`, because the page's box takes 11 characters.
   Longer codes would be stronger (see `SECURITY.md`); that needs the page's `maxlength` raised.

## Error codes the server uses that the contract does not list

All of them come with a `message` the page can show as it is.

| Code | Status | Where | Meaning |
| --- | --- | --- | --- |
| `signed_out` | 401 (400 on `/me/confirm`) | any endpoint that needs a session | Nobody is logged in |
| `other_site` | 403 | every write, and a `GET` fetched by another site's page | `Origin` is not this site. For a `GET`: `Sec-Fetch-Site` says another site and it is not a person arriving by a link |
| `logged_in` | 409 | `POST /auth/verify` with a `token` | The link belongs to a different account from the one this browser is logged in to (or is a sign-up link). It is left unused: log out, then open it again. The page shows its "that link has run out" text here, which is close enough but not right |
| `not_json`, `too_big`, `bad_json`, `bad_request` | 415, 413, 400, 400 | every write | The body is not JSON, is over 8 KB, does not parse, or has a field that is missing, wrong or unknown |
| `too_slow` | 408 | every write | The body did not finish arriving within 10 seconds. A browser on a working connection never sees this |
| `bad_email`, `bad_username`, `wrong_code`, `wrong_password` | 400 | where those are sent | The contract gives these a `400` with a `message`; these are the codes that come with it |
| `wrong_login` | 401 | `POST /auth/login` | The one answer for every wrong pair |
| `signup_expired`, `login_expired`, `reset_expired` | 401 | `POST /auth/signup`, `/auth/two-step`, `/auth/password` | The step before this one has run out. The contract asks for `401` here |
| `too_many_codes` | 401 | `POST /auth/two-step` | Five wrong codes ended this login. It starts again from the password |
| `no_signup` | 404 | `GET /auth/pending` | No sign-up is waiting in this browser |
| `try_again` | 409 | any write under `/me`; `POST /auth/login`, `/auth/verify`, `/auth/two-step`, and the return from Discord or Google as `?error=failed` | Under `/me`: while the request was on its way, its session's cookie was replaced (two requests crossed, or "Confirm it's you" in another tab), or the account's password, address or two-step changed. Nothing was done; sending it once more works, or answers `401` if the session has ended. At login: the account's password, address or two-step changed while the login was on its way; logging in again works |
| `slow_down` | 429 | anywhere | Too many tries. `Retry-After` says how many seconds to wait, which can be as long as a day for wrong passwords and codes. For a typed code the message says to open the link in the email instead, which always works |
| `not_found`, `not_allowed` | 404, 405 | anywhere | No such address, or not that method (`Allow` lists them) |
| `broken` | 500 | anywhere | Our fault. Nothing else is said |
| `not_set_up` | 400, or `?error=not_set_up` | Discord and Google | That login is not configured on this server |
| `failed` | `?error=failed` | Discord and Google return | The provider answered with something we could not accept |
| `already_linked` | `?error=already_linked` | connecting a login | That Discord or Google account belongs to another bots.sc account |
| `already_connected`, `not_connected` | 409 | connect, disconnect | Nothing to do |
| `only_way_in` | 409 | disconnect | Removing it would leave no way to log in. The page hides the button in this case already |
| `same_email` | 400 | `POST /me/email` | That is the address the account has now |
| `no_email` | 400 | `POST /me/confirm/code` | The account has no email address to send a code to |
| `setup_expired` | 400 | `POST /me/two-step/verify` | The key shown is more than 15 minutes old. Start again |
| `already_on`, `not_on` | 409 | two-step | Nothing to do |
| `too_soon` | 400 | `PATCH /me/settings` | The username was changed in the last 14 days |
| `wrong_username` | 400 | `POST /me/deletion` | What was typed is not the account's username |
| `insufficient_balance`, `out_of_stock`, `price_changed` | 402, 409, 409 | `POST /{platform}/orders/accounts` | As `panel/API.md` says. Nothing was bought |
| `busy` | 409 | `POST /{platform}/orders/accounts` | So many people are taking the last ones there that its turn didn't come within 3 seconds. Sending it again works |
| `not_for_sale` | 409 | placing an order | An admin has taken it, or part of it, off sale |
| `bad_quantity`, `bad_place`, `bad_target`, `key_used` | 400, 400, 400, 409 | placing an order | Under or over what one order can have; a place we never had accounts in; not a username, profile link, game link or place ID; a key used for another order |
| `bad_price`, `no_price` | 400, 409 | `POST /admin/prices` | Not a price it can have; put on sale before it has one |
| `bad_presence` | 400 | `POST /discord/orders/presence` | A status, time or line of text that makes no sense: the message says which |
| `still_joining`, `still_changing` | 409 | `POST /discord/orders/presence` | Not all of them have joined yet; or a change of them is under way |
| `not_monthly` | 409 | `POST /orders/{id}/renew` | Nothing in that order is paid for by the month |
| `nothing_to_change`, `long_name`, `bad_bio` | 400 | `POST /{platform}/orders/customize` | Nothing chosen; a name that is over 20 letters with its number after it; a bio over 1,000 |
| `kept` | 409 | an admin moving or removing an account | It is set aside for an order on the waitlist |
| `too_late` | 409 | `POST /orders/:id/cancel` | It was filled a moment ago |
| `not_ready`, `bad_format` | 409, 400 | the files of an order | Nothing delivered in it; neither CSV nor TXT |
| `payments_down` | 503 | `/billing/*` | BTCPay couldn't be reached. Nothing was charged |
| `bad_amount`, `bad_method`, `bad_coin` | 400 | `POST /billing/payments` | Under or over what can be added; a way to pay or a coin that isn't there |
| `not_paid` | 409 | a receipt | The payment isn't paid |
| `bad_signature` | 401 | `POST /billing/hooks/:way` | A call that isn't from who it says |
| `not_built` | 501 | other `POST`s under `/orders` and `/roblox` | See below |

## Three things only the pages can fix

The server cannot close these, and this work was not allowed to touch the pages. `SECURITY.md` lists them as open.

1. **`next` on the sign-up and login page can leave the site.** `auth/auth.js` line 11 tests the text of `next` and
   then uses what the address parser made of it. `/login/?next=/.//evil.example/x` passes the test, the parser turns
   it into `//evil.example/x`, and after a real login `location.href = next` goes to `evil.example`. A link like that
   in a message makes a convincing phishing page: the person has just logged in to the real site. The fix is to test
   the result instead: `/^\/(?![/\\])/.test(u.pathname)`. The server's own redirects (after Discord and Google) had the
   same fault and are fixed.

2. **A link from an email is used the moment the page loads** (`auth/auth.js` line 148). So anyone who can get a
   person to open a link can put that person's browser into the *sender's* account, or start a sign-up there on the
   sender's email address, which the sender can later reset. The server refuses a link in a browser that is logged in
   to another account, but cannot tell a logged-out victim from a person opening their own email on a second device,
   which has to work. The fix is one screen: "Log in as j***@example.com?" or "Finish signing up as j***@example.com?"
   with a button, before the token is posted. `GET /auth/pending` already gives the address for the second.

3. **Every refusal of a link reads "that link has run out"**, including `409 logged_in`, whose message says what to
   do. Showing the server's `message` for a `409` would be enough.

## How millions of accounts are kept

One row for each account and one for each thing that happened to it, not a file for each customer. The top of
`migrations/006_activity.sql` says what each table is for. What matters when adding to it:

- **Buying** is `accounts/orders.js`. In one transaction it holds the person's row, writes the order, takes the accounts
  with `app.handOver` and takes the money, so none of those is ever there without the others. An account's whole history
  goes with it, because it belongs to the account.
- **Anything done to an account here** goes in its history with `app.did(q, ids, action, now, fields)`, in the same
  transaction. The words for it are in `DID` in `accounts/activity.js`.
- **Where a city is** (`city_points`) comes from the `lat` and `lon` in uploaded files: the middle one of the first file that
  has them. The pages get it to a tenth of a degree. The countries' outlines are `account/shapes.js`, made by
  `design/shapes/make.mjs`; the pages load it when a choice of location is first opened.
- **The small maps of cities** are drawn by `accounts/citymaps.js`, once each, and kept in `city_points.map`. `api.maps()`
  draws what is missing, on a timer in `index.js`. It reads a few squares of OpenStreetMap's data out of one big file on
  Source Cooperative (`CITY_MAPS`, read by `accounts/openmap.js`), looks up the middle of the city by its name there, and
  picks the city's biggest roads. Visitors' browsers never ask anyone but us. To draw one again, set its `map` to NULL and
  `map_tries` to 0. At this size, 40 by 30 pixels, the maps need no credit (OSMF's attribution
  guidelines: "Small thumbnails/icons do not require attribution"). Shown any bigger than a thumbnail, they do.
- **Never count accounts.** `pool_counts`, `stock_counts` and `owned_counts` are kept for you by a trigger.
- **Lists go on with `after`**, the last id of the page before, not with a page number.
- **An account has one state**: `available` (for sale, or for our actions), `kept` (set aside for an order), `delivered` (a
  customer's), `held` (its customer deleted their bots.sc account) or `retired` (ours, and a file said it stopped working). The database itself refuses to put a sold or held one back on sale.

## What is not built yet

- **Discord's and Instagram's work.** Their orders are taken, paid for and handed out as jobs like Roblox's, each with its
  `platform`. A tool that only knows Roblox should leave the others alone, and say nothing about them.
- **Cards and other ways to pay.** Only crypto is there. Another one is a second file like `accounts/btcpay.js`; the top of
  `accounts/payments.js` says what it has to do. The page already knows cards.
- **Refunds.** Crypto can't be pulled back, so there is nothing that sends money back to a payer: it is sent by hand from
  the wallet, and an admin takes it off the balance.
- **An account's history for admins** (`accountLogs` in `admin/FRONTEND.md`), and **the balances and Vast.ai servers** on the
  panel's first page (`/admin/services`, `/admin/instances`). Their cards are there and empty.
- **Tags and ban checks** (`/tags`, `/{platform}/accounts/tags` and `/{platform}/ban-checks` in `panel/API.md`). The pages are
  there and show none.

## Orders and money

- **The balance is what `balance_changes` adds up to.** The API's role can add to that table and not change or remove a
  line. The database lets an order be paid for once, and lets nothing be delivered that wasn't paid for.
- **Sent twice, bought once.** Each order comes with a `key` the page made for it (`panel/API.md`). A key we have seen
  gives back the order it made. The same key with something else in it is `409 key_used`.
- **The last few of a place.** Buying passes over accounts someone else is taking at that moment. When that leaves a
  person short though there were enough, it tries once more and takes its turn, so the last one is always sold.
- **The waitlist goes first.** Accounts that come into stock are set aside for whoever has waited longest (`status = 'kept'`)
  before anyone else can buy them, in the place they asked for. The order is delivered and paid for once it has all it
  asked for, at the price it was ordered for. That happens after every upload, before every sale while someone is
  waiting, and every minute (`api.fill()` in `index.js`). Accounts are only set aside for an order its owner's balance
  covers, so nobody can hold stock back from others without the money for it; someone whose balance is too low when
  there are enough is told once. After 48 hours the order is cancelled and what was set aside goes to the next.
- **To an admin, an account that is set aside is still ours**: it is in the list and the count of the ones for sale, and it
  can't be moved or removed.
- **What an order costs** is worked out in `accounts/prices.js`, never taken from the page. The page sends the total it
  showed, and a different one is `409 price_changed`, so nobody pays a price they didn't see.
- **Prices are in the table `prices`**, with a switch for whether each thing is for sale. Admins change both on the Prices
  page, and each change is in the audit log (`price_changed`: who, what, from, to). It counts from the next order on.
  Anything about an account is priced for each account, to a hundredth of a cent ($0.018 is `1.8`), and an order's total is
  in whole cents. Actions are priced for 100, and Roblox's and Instagram's start at $1.00, which is only a first guess.
- **Which platforms are open** follows from that: `/me` gives each one `open`, which is true while anything of it is for sale,
  and for someone with accounts or orders there. `PLATFORMS`, `SENT` and `LIMITS` at the top of `accounts/prices.js`, and `TO` in
  `accounts/orders.js` (what an action may be sent to), are where a new platform goes, with its prices in a migration.
- **What is off sale** is left out of `selling` in `/me`, and is `null` in the catalog, and ordering it is `409 not_for_sale`.
  A city can't be sold while countries aren't. While accounts are off, nobody on the waitlist is sold any either, and their
  48 hours go on. Orders already paid for are finished as usual.
- **Actions** (followers, likes, server members and the rest) are paid for when they are ordered, and are one job for the tool.
  The server never asks a platform whether a profile, game, server or post exists: what can't be sent is paid back.

## Adding funds

- **BTCPay Server** takes the money (`accounts/btcpay.js`, `README.md` "Taking payments"). The coins on the page are
  Bitcoin, Litecoin and Monero, those of them that are turned on in its store. On this computer, with none set up, a stand-in answers instead: a payment made with it is
  "paid" after 25 seconds and nothing is sent (`accounts/practice.js`). A real site never uses it, and answers `501`.
- **A call from BTCPay is only a nudge.** It has to be signed, and even then only makes us ask BTCPay what has arrived. The
  same is asked while the payment's page is open, and by `api.collect()` every minute, so a call that is lost, repeated
  or out of order changes nothing. The balance goes up in the transaction that marks the payment paid, once.
- **What arrives is what is added.** Too much is all added. Too little is added when the 30 minutes are up and the network
  has confirmed it. Money is looked for until a day after that. Late money counts at the rate that was promised or the
  rate now, whichever is less, so waiting for the price to fall buys nothing.
- **A second transfer to a payment that is finished** isn't seen here. BTCPay shows it as overpaid; an admin adds it by hand.
- **The amounts, the least and the most** are `FUNDS` in `accounts/prices.js`.

## What the account tool and the server need from each other

The tool that makes and looks after the accounts (`rbxm_*.py`) runs on its own machine, with its own files. The site
reaches it in two ways: files going in, and work coming out.

- **Files in** work now: Upload in the admin page, in the form `admin/FRONTEND.md` gives. The server is the one record
  of who owns what. The tool should ask it, not keep a list of its own: `GET /admin/accounts?status=sold` and
  `status=held`, going on with `after`.
- **Work out** is a table of jobs: one for each account that has a change paid for (Buy accounts' profile options and
  Customize), or whose rotation is due (every three weeks, while the month is paid for: `renewals` in orders.js takes the next one from the balance each hour that any is up). `npm run --silent jobs -- out > jobs.json` gives the next
  5,000, oldest first:

  ```json
  [{ "job": 12, "platform": "roblox", "uuid": "…", "roblox_id": 7700000001, "username": "PlumOtter1", "todo": { "avatar": null, "display_name": "Nova 1", "bio": null } }]
  ```

  A key in `todo` is something to do, and `null` means "choose one at random". `npm run --silent jobs -- in results.json`
  says what came of them:

  ```json
  [{ "job": 12, "ok": true, "display_name": "Nova 1", "bio": "…", "activity": [{ "utc": "…", "action": "set_display", "new_name": "Nova 1", "ip": "…", "city": "…", "country": "US" }] },
   { "job": 13, "ok": false, "why": "…" }]
  ```

  `display_name` and `bio` are what was chosen, when it was at random. `activity` is optional, in the form of an uploaded
  file; without it, the change goes in the account's history as done now. A job that isn't answered within an hour is
  given out again, so doing one twice has to be harmless. A result sent twice counts once. What failed goes back on the
  customer's balance by itself.
- **A change of presence** (members of a Discord server, `accounts/members.js`) is one job for each order too: `"todo": { "presence": { "orders": [{ "order", "target",
  "members" }], "show", "between", "every", "hours", "text", "clashes" } }`, in the words of `panel/API.md`, "Server members". Say how far it is with `sent`, as below.
  One account can be in the servers of several customers, but Discord shows one status for it everywhere. `clashes` is the accounts in these orders
  that another customer has showing something else: `[{ "order", "uuid", "username" }]`. Leave those as they are, put another account in that server in place of each, and
  say so in the result: `"swaps": [{ "order": "ord_…", "out": { "username": "…" }, "in": { "username": "…" } }]`. When you choose accounts for a new order, take ones that show the same already, or nothing.
- **Followers, likes, server members and the rest** are in the same file, one job for each order, and about no account of a
  customer's:

  ```json
  [{ "job": 14, "platform": "roblox", "todo": { "followers": { "target": "PlumOtter1", "quantity": 500, "days": 3 } }, "sent": 0 }]
  ```

  `target` is a username, `roblox.com/users/…` or, for `game_likes`, a place ID; `discord.gg/…`; or `instagram.com/p/…`. The `quantity` is to be sent over that many
  days, by the accounts kept for actions; how it is spread is up to the tool. Say how far it has got as it goes, and at
  least once a day, counting from the start: `{ "job": 14, "sent": 180 }`. The customer sees it on the order. At the full
  number it is over. If it can't go on, `{ "job": 14, "ok": false, "sent": 400, "why": "The profile is private" }` ends it, and
  the rest is paid back. After a day without a word it is given out again, with `sent` at how far it had got.

  Say which accounts did it, too, since the last time: `{ "job": 14, "sent": 180, "by": [{ "roblox_id": 7700000009, "utc": "…" }] }`,
  each by its `uuid`, `roblox_id` or `username`. That is what Newest actions on the customer's Overview is made of; without it
  only what they bought is there. Who may be named to them is decided in `accounts/actions.js`, not by the tool.
- **`why` is shown to the customer**, so write it for them. An address in it is taken out.
- **Nothing waits for ever.** A job nobody has finished a week after it should have been is over, and paid back.
- **An account that has stopped working** goes off sale when a file says so: `{ "roblox_id": 7700000001, "status": "retired", "reason": "Cookie refused (401)" }`.
  `admin/FRONTEND.md` has the rest. It is in Accounts, under Retired.
- **A sold account's login** is its customer's. A file never changes it here, so if the tool renews the cookie of a sold
  account, the customer's copy stops working and they never see the new one.

## Things the pages do that are worth knowing

- The pages send `<meta name="referrer" content="no-referrer">`. Browsers still send `Origin` on every `POST` and
  `PATCH`, which is what the server checks, so nothing needs to change.
- The settings page shows "Unknown place" for every session until `geo` is supplied.
- After Discord or Google, a person with two-step on lands on `/login/?step=two-step` (with `next` kept), which the login
  page already handles.
- Disconnecting Discord does not revoke anything at Discord: the server never keeps a provider's tokens, so there is
  nothing to revoke. The person can remove the app in Discord's or Google's own settings.
