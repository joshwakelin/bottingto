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

3. **Which actions need "Confirm it's you".** The contract lists them. The server asks in two more places, both of
   which could lock the owner out or keep a thief in:
   - `POST /me/sessions/end-others` and `POST /me/sessions/:id/end` for another device (ending the current one is
     logging out and needs nothing). The page already handles `confirm_first` here.
   - `POST /me/password` when the account has a password already checks `current` instead, as the contract says. When
     it has none, it asks, as the contract says for "adding a password".

4. **Renaming too often.** "Limit how often one account can change" has no code. The server answers `400 too_soon`
   with a message. One change every 14 days; changing only the capitals is always allowed.

5. **Link lifetime.** The page's text says a code works for 10 minutes and a link for 15, and the server does that.
   OWASP ASVS 5.0 (6.5.5) asks for 10 minutes for both. Worth making both 10 in the page's text and here.

6. **Email addresses** must be plain ASCII (`name@example.com`). An address with accented or non-Latin letters is
   answered `400 bad_email`. The contract does not say. This avoids look-alike addresses until there is a need.

7. **Passwords.** The page allows up to 128 characters and asks for at least 10, and the server matches it. NIST
   SP 800-63B-4 asks for 15 when a password is the only factor. Worth raising in the page (see `SECURITY.md`).

8. **`GET /me/sessions` `location`.** Always `null` for now: no address-to-place lookup is installed. `accounts({ geo })`
   takes one.

9. **Recovery codes** are 10 letters and digits shown as `xxxxx-xxxxx`, because the page's box takes 11 characters.
   Longer codes would be stronger (see `SECURITY.md`); that needs the page's `maxlength` raised.

## Error codes the server uses that the contract does not list

All of them come with a `message` the page can show as it is.

| Code | Status | Where | Meaning |
| --- | --- | --- | --- |
| `signed_out` | 401 (400 on `/me/confirm`) | any endpoint that needs a session | Nobody is logged in |
| `other_site` | 403 | every write | `Origin` is not this site |
| `not_json`, `too_big`, `bad_json`, `bad_request` | 415, 413, 400, 400 | every write | The body is not JSON, is over 8 KB, does not parse, or has a field that is missing, wrong or unknown |
| `bad_email`, `bad_username`, `wrong_code`, `wrong_password` | 400 | where those are sent | The contract gives these a `400` with a `message`; these are the codes that come with it |
| `wrong_login` | 401 | `POST /auth/login` | The one answer for every wrong pair |
| `signup_expired`, `login_expired`, `reset_expired` | 401 | `POST /auth/signup`, `/auth/two-step`, `/auth/password` | The step before this one has run out. The contract asks for `401` here |
| `no_signup` | 404 | `GET /auth/pending` | No sign-up is waiting in this browser |
| `try_again` | 409 | `POST /me/password` | The request came in on a session cookie replaced a moment earlier (two requests crossed). Sending it once more works |
| `slow_down` | 429 | anywhere | Too many tries. `Retry-After` says how many seconds to wait |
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
| `not_built` | 501 | `POST /orders/*`, `POST /roblox/*` | See below |

## What is not built yet

- **`/billing/*`** is skipped, as asked. The API answers nothing there (the request falls through to a `404`).
- **Orders, stock and actions.** So that the dashboard loads for a new account, three reads answer truthfully with
  nothing in them: `GET /orders` (no orders), `GET /roblox/accounts` (no accounts) and `GET /roblox/catalog` (no prices,
  no stock, no locations). Every other `GET` under `/orders` and `/roblox` answers `404`, and every `POST` answers
  `501 not_built`. All of them need a session. These stand-ins are in `accounts/notbuilt.js` and go when orders are built.
- **Downloads** (`/roblox/accounts/export` and the per-order files) and the **profile preview** are part of orders.
- **`GET /me`** returns `balance_cents: 0` and `accounts: 0` for `roblox`, `discord` and `instagram`. That is true
  until the ledger and orders exist; it is not read from anywhere yet.
- **`GET /me/export`** has `orders.json`, `payments.json` and `accounts.json` in it as empty lists for the same reason.
- **`low_balance` and order emails** are settings the server stores and nothing sends yet.

## Things the pages do that are worth knowing

- The pages send `<meta name="referrer" content="no-referrer">`. Browsers still send `Origin` on every `POST` and
  `PATCH`, which is what the server checks, so nothing needs to change.
- The settings page shows "Unknown place" for every session until `geo` is supplied.
- After Discord or Google, a person with two-step on lands on `/login/?step=two-step` (with `next` kept), which the login
  page already handles.
- Disconnecting Discord does not revoke anything at Discord: the server never keeps a provider's tokens, so there is
  nothing to revoke. The person can remove the app in Discord's or Google's own settings.
