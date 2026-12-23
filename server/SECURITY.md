# Security of accounts and login

This is the reasoning behind `accounts.js` and `accounts/`: what we are protecting, from whom, what stops each attack,
the decisions that were not obvious and where each one comes from, what our own attack on it found, and what is still
open. The target is [OWASP ASVS 5.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en) Level 2 throughout and Level 3
for login, sessions and recovery. Section 4 lists every place we knowingly fall short of that, with the reason.

Contents: [1 Threat model](#1-threat-model) · [2 Decisions](#2-decisions-and-where-they-come-from) ·
[3 What our own attack found](#3-what-our-own-attack-found) · [4 Where we differ from the standards](#4-where-we-differ-from-the-standards) ·
[5 Still open](#5-still-open) · [6 Before going live](#6-before-going-live)

## 1. Threat model

### What is worth stealing

| | What | Why someone wants it |
| --- | --- | --- |
| A | **The balance** on an account | Money already paid in. Spend it on orders for yourself |
| B | **The accounts people bought** (their login cookies) | They can be resold. They arrive with orders, next, but whoever holds the bots.sc account will hold them |
| C | **The bots.sc account itself** | Leads to A and B. Also a password that may work on the owner's email or bank |
| D | **Who the customers are**: email addresses, devices, places, what they bought | Phishing lists, blackmail, and for a rival |
| E | **The server's secrets**: pepper, keys, Discord and Google client secrets, database password | Each one undoes a protection below |
| F | **The server's good name and resources**: its email sender, its CPU | Send mail to strangers through us, or stop the service |

### Who would try

1. **Bulk attackers** with lists of leaked passwords and thousands of addresses to send from. Not after anyone in particular.
2. **Someone after one person**: knows their email or username, may know an old password, may have got into an old inbox or a Discord account.
3. **Someone holding a stolen session**: malware, a shared computer, a browser left open.
4. **Another website** the person visits while logged in, trying to make their browser act for it.
5. **A customer** trying to read or change another customer's things.
6. **Someone with a copy of the database**: a backup left out, a later SQL bug, an insider.
7. **Someone on the network path**, or a look-alike domain.
8. **Someone curious who has an account here**, to target them or sell the list.
9. **Vandals**: flood sign-up, make us email strangers, lock people out, burn CPU.

### Every way in, and what stops each

| Way in | Attack | What stops it |
| --- | --- | --- |
| `POST /auth/login` | **Leaked passwords tried in bulk** (1) | argon2id makes each guess cost ~19 MiB and tens of ms of our CPU, so limits come first: 30 tries per address per 10 min, and 10 per account per hour from browsers that account has never used, with waits that double up to an hour. Passwords known to be leaked are refused when they are set, so a list rarely contains a working one. Two-step login where it is on. A "new login" email on a new browser. Every failure is in the audit log |
| | **Locking the owner out** by failing on purpose (9) | Failures from unknown browsers are counted apart from each browser the owner has logged in on (a device cookie). A stranger can block strangers; the owner's own browser, email code, Discord, Google and reset still work |
| | **Is this email registered?** (8) | One answer, `401 wrong_login`, for every wrong pair, and a password hash is computed even when there is no account, so the time is the same |
| `POST /auth/code`, `/auth/verify` | **Guessing the 6-digit code** | 5 tries per code, counted before the comparison, then the code is dead. The code only works in the browser that asked for it. 30 verifies per address per 10 min. At most 5 codes an hour per address for unknown browsers. That is far below one chance in a thousand per hour per victim |
| | **Stealing the link** | 256 random bits, single use, 15 minutes, stored as a keyed hash. Pages send `Referrer-Policy: no-referrer` and take the token out of the address bar at once |
| | **Mail-bombing a stranger** (9) | 5 emails an hour to one address, 10 per 10 minutes from one address, 30 seconds between any two |
| | **Is this email registered?** (8) | Same answer and same work either way. The email is sent after the answer. An existing account asking to sign up gets an email saying it already has an account; the page sees nothing different |
| Reset (`intent=reset`, `POST /auth/password`) | **Taking over through reset** (2) | Needs the inbox: the code or link goes only to the address stored on the account. It never skips two-step: with two-step on, the new password is held and only saved after the app code or a recovery code. The new password is checked like any other. Every session ends, and the old address is told |
| `POST /auth/signup` | **An account for an email you do not own** | Only reachable with a `pending` cookie from a verified code, link or provider login. The account is made in that one request |
| | **Two people, one username** | A unique row per name, claimed inside the transaction. The database picks the winner |
| `GET /auth/discord`, `/auth/google` and callbacks | **Linking the attacker's login to the victim** / **logging the victim into the attacker's account** (2, 4) | `state` is random, single use, 10 minutes, and tied to a cookie in the browser that started. PKCE. The return address is fixed. `iss` is checked. Connecting is only possible from a logged-in session that has just confirmed. A login is **never** joined to an account because the emails match |
| | **A forged identity from the provider** (7) | Google's ID token is checked in full: signature against Google's keys, `iss`, `aud`, `azp`, `exp`, `iat`, `nonce`, `sub`. Discord's answer comes straight from Discord over TLS with our client secret. An email is believed only when the provider says it is verified |
| | **Open redirect through `next`** | `next` must be a path on this site, checked when it arrives and again when it is used |
| The session cookie | **A stolen session** (3) | `HttpOnly` and `Secure`, so page script and plain HTTP never see it. Dies after 14 days unused or 30 days in all. The owner can see and end every session. Changing or resetting the password ends all the others. **Anything that could hand the account over asks again** for the app code, password or an emailed code: email, password, two-step, connected logins, ending other sessions, deletion. A stolen cookie alone cannot lock the owner out |
| | **Planting a session** (fixation) | The server only accepts tokens it made, and makes a new one at login and after every confirmation or change of rights. `__Host-` stops a sister site setting it |
| Any write | **Forged requests from another site** (4) | `SameSite=Lax` cookies, and every `POST` and `PATCH` must carry this site's `Origin` (or `Sec-Fetch-Site: same-origin`). Bodies must be JSON, which a plain form cannot send. No `GET` changes anything except finishing a login that the same browser started |
| | **Framing a page to trick a click** | `frame-ancestors 'none'` and `X-Frame-Options: DENY` on every answer |
| Every `/me/...` endpoint | **Reading or changing someone else's data** (5) | There are no user ids in any address or body. Every query takes the user id from the session. The one id that appears, a session id, is looked up together with the owner's id and answers `404` otherwise |
| `POST /me/email` | **Taking over by changing the email** (3) | Needs a fresh confirmation, then a code sent to the new address, entered in the same session. The old address is told. A pending change does not move where codes are sent |
| | **Is this email registered?** (8) | Same answer either way; an address that is taken gets a note instead of a code |
| Two-step | **Guessing codes** | 10 tries an hour per account, then doubling waits. A code works once: the time step it was for is recorded |
| | **A thief turning it off, or on with their own app** (3) | Both ask for a fresh confirmation; turning it off and new recovery codes ask every single time |
| The database | **SQL injection** | Every query is parameterised. The API's role cannot create, alter or drop anything, so one bug cannot become a new table, a trigger or a file read |
| | **A leaked copy** (6) | Passwords: argon2id with a pepper that is not in the database. Sessions, codes, links, device cookies: keyed hashes, useless without `TOKEN_KEY`. Two-step secrets: AES-256-GCM under `SECRETS_KEY`. Recovery codes: argon2id with the pepper. What does leak: email addresses, usernames, devices and the audit log |
| Logs and errors | **Secrets in logs, hints in errors** | Logs carry an event name, an error code and a masked address (`j***@example.com`). Never a password, code, token, cookie or whole email. Errors carry a code and a sentence: never a stack or SQL |
| The network | **Listening in, or stripping HTTPS** (7) | Refuses to start on a non-localhost `http` origin. `Secure` cookies with the `__Host-` prefix, HSTS for two years |
| Start-up | **Running with a weak or default secret** | Refuses to start unless each secret is 32 random bytes and all three differ. Refuses a database role that can change tables |
| Sign-up, export, codes | **Wearing the server out** (9) | 300 requests a minute per address before anything else is done, 8 KB bodies, and separate limits on everything that hashes a password or sends an email |

## 2. Decisions, and where they come from

### Passwords

- **argon2id, 19 MiB, 2 passes, 1 lane.** The first setting in the
  [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
  ("m=19456 (19 MiB), t=2, p=1"), an approved function under ASVS 11.4.2. Node 22 has no built-in Argon2, so this uses
  the `argon2` package (0.45.3, no advisories when added), which wraps the reference C code
  ([RFC 9106](https://www.rfc-editor.org/rfc/rfc9106.txt)).
- **The pepper is Argon2's own secret input**, not something glued to the password. RFC 9106 §3.1 defines a secret
  value K for this. It lives in `PASSWORD_PEPPER`, never in the database, as the cheat sheet asks ("stored separately
  from the password hashes").
- **Peppers can be changed.** Each hash records a short name worked out from the pepper it used. Old peppers are listed
  in `PASSWORD_PEPPER_OLD`, and a password is rehashed with the current settings and pepper at the next login. The same
  path upgrades hashes when the argon2 numbers are raised.
- **Leaked passwords are refused without sending the password anywhere.** The SHA-1 of the password is computed here and
  only its first 5 hex characters go to [Have I Been Pwned's range API](https://haveibeenpwned.com/API/v3#PwnedPasswords),
  with `Add-Padding: true` so the size of the answer says nothing. The match is done locally. `LEAKED_PASSWORDS=file:`
  reads a downloaded list instead, for no outside call at all. ASVS 6.2.12 and
  [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) §3.1.1.2 both require this check.
- **No composition rules**, no forced changes, up to 128 characters, nothing trimmed or cut (ASVS 6.2.5, 6.2.8, 6.2.9,
  6.2.10). Refused: fewer than 10 characters, the username or email in disguise, fewer than four different characters,
  plain runs like `1234567890`, and leaked ones. Text is normalised to NFC first so the same password typed on two keyboards matches (NIST §3.1.1.2).
- **Changing a password needs the current one** (ASVS 6.2.3), and ends every other session (ASVS 7.4.3).

### Sessions

- **The token is 32 random bytes, and the database holds only `HMAC-SHA-256(key, token)`.** ASVS 7.2.3 asks for 128
  bits; this is 256. A plain hash would do for a random token, but a keyed one means a database copy cannot even be
  used to check a guess. The key is drawn from `TOKEN_KEY` with HKDF, a different one for each kind of token.
- **Cookie: `__Host-bots_session`, `HttpOnly; Secure; SameSite=Lax; Path=/`**, no `Domain`
  ([Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html),
  ASVS 3.3.1 to 3.3.4, [rfc6265bis](https://www.ietf.org/archive/id/draft-ietf-httpbis-rfc6265bis-22.txt) §4.1.3.2).
  On `http://localhost` the prefix and `Secure` are dropped, because the prefix requires `Secure`. `Lax`, not
  `Strict`: the links in our emails and the return from Discord and Google arrive from other sites and must find the
  browser's own cookies.
- **A new token at login and after every change of rights** (ASVS 7.2.4): after "Confirm it's you", and after a change
  of password, email or two-step. The old token keeps working for 10 seconds, only for requests already on their way,
  and never counts as confirmed.
- **14 days idle, 30 days in all** (ASVS 7.3.1, 7.3.2), checked on every request against the database, so ending a
  session takes effect at once (ASVS 7.2.1, 7.4.1). See section 4 for how this compares with NIST.
- **People can see and end their sessions** (ASVS 7.5.2), after confirming.

### Codes and links

- **One row per purpose**: `signup:<email>`, `reset:<email>`, `email:<user>`, `confirm:<session>`. Asking again replaces
  the row, so a newer code cancels the older one and there is never a second code to guess.
- **Stored as keyed hashes that include the purpose and the address**, compared in constant time
  ([`crypto.timingSafeEqual`](https://nodejs.org/api/crypto.html)). A code for one purpose or address is not a code
  for another.
- **Single use is decided by the database**: the row is deleted by the statement that reads it, so two requests at the
  same moment cannot both win. The 5 tries are counted the same way, before the comparison.
- **A code is tied to the browser that asked; a link is not.** The code is 6 digits (20 bits, the ASVS 6.5.4
  minimum), so it is only accepted with the cookie set when it was asked for, and is useless to someone who only
  guesses. The link is 256 bits and works anywhere, because people open email on a different device (ASVS 6.6.2 on
  binding, [Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)).
- **An account exists only after `POST /auth/signup`.** Verifying an address makes a pending sign-up that lasts 30
  minutes and holds nothing but the address.

### Two-step login

- **TOTP as in [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238.html)**: SHA-1, 6 digits, 30 seconds, a 160-bit
  secret ([RFC 4226](https://www.rfc-editor.org/rfc/rfc4226.html) §4 R6), which is what every authenticator app
  supports. The current step and the one before are accepted, as RFC 6238 §5.2 suggests for clock drift.
- **A code works once** (RFC 6238 §5.2, ASVS 6.5.1): the last accepted step is stored, and the update only succeeds for
  a later one, so two requests with one code cannot both pass.
- **Secrets are encrypted with AES-256-GCM**
  ([NIST SP 800-38D](https://csrc.nist.gov/pubs/sp/800/38/d/final)), a random 96-bit nonce each time, with the user's
  id as associated data so one person's secret cannot be moved to another's row. The key comes from `SECRETS_KEY`.
- **No route gets past it.** Password login, email-code login, reset, Discord and Google all end in the same
  half-finished login, which only the second step completes. A reset holds the new password until then.
- **Recovery codes**: 8, shown once, each usable once, stored as argon2id hashes with the pepper
  ([MFA Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)).

### Discord and Google

- **Authorization code with PKCE (S256), though we are a confidential client.**
  [RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html) §2.1.1 recommends it for these too; it stops a stolen code
  being used elsewhere ([RFC 7636](https://www.rfc-editor.org/rfc/rfc7636.html)).
- **`state` is random, single use and tied to the browser** (RFC 9700 §4.7). Only its hash is stored. The PKCE verifier
  and the `nonce` are worked out from the state with a keyed hash rather than stored, so the database never holds
  anything that helps finish someone's login.
- **The `iss` parameter is required and checked** ([RFC 9207](https://www.rfc-editor.org/rfc/rfc9207.html), RFC 9700
  §4.4), because we talk to two providers.
- **Exact return addresses** (RFC 9700 §4.1.3): `/api/v1/auth/discord/callback` and `/api/v1/auth/google/callback` on
  `ORIGIN`, never built from the request.
- **Google's ID token is verified here in full**, as
  [Google](https://developers.google.com/identity/openid-connect/openid-connect#validatinganidtoken) and
  [OpenID Connect Core §3.1.3.7](https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation) describe:
  RS256 only, signature against Google's published keys, issuer, audience, authorized party, expiry, issue time and
  nonce. People are keyed by `sub`, never by email (ASVS 10.5.2, 6.8.1).
- **Discord** ([OAuth2 docs](https://discord.com/developers/docs/topics/oauth2)): scopes `identify email`, the token is
  used once to read [`/users/@me`](https://discord.com/developers/docs/resources/user) and then thrown away. Nothing
  from a provider is stored except the id and display name.
- **Emails never join accounts.** If a provider reports an address that already has an account, the answer is
  `email_in_use`: log in the way you did before, then connect it in settings. A provider's email is used at all only
  when the provider says it is verified (for Google, also only for `@gmail.com` or Workspace addresses, as Google
  advises).
- **The last way in cannot be removed**: disconnecting is refused when it would leave no password and no other login.

### Not saying who has an account

- `POST /auth/login`: one status, one body, and an argon2id hash is computed whether or not the account exists.
- `POST /auth/code` and `POST /me/email`: the same answer, the same database writes, and the email is sent after the
  answer has gone, so neither the result nor the time depends on the address
  ([Authentication Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html), ASVS 6.3.8).
- `GET /auth/username` does say whether a **username** is taken. Sign-up has to, usernames are public, and it is
  limited per address.

### Requests

- **`Origin` on every write**, with `Sec-Fetch-Site` as a second opinion: the
  [CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
  describes both. A request with neither header is refused. Together with `SameSite=Lax` and JSON-only bodies this is
  three independent stops. Section 4 says why there is no token.
- **JSON only, 8 KB at most, and unknown fields are refused**, so a field like `user_id` or `is_admin` is an error
  rather than something silently ignored today and honoured after a later change.
- **`next`** must start with one `/`, hold no backslash or control character, and resolve to this origin
  ([Unvalidated Redirects Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html)).
- **Headers on every answer**: `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`,
  `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer`, `Cross-Origin-Resource-Policy: same-origin`, and HSTS on https
  ([HTTP Headers Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/HTTP_Headers_Cheat_Sheet.html)). No CORS
  headers at all: no other site is invited.

### Limits

- **Kept in PostgreSQL**, in one function (`take_limit`) that counts and decides in a single statement under a row
  lock, so parallel requests cannot slip past, and several servers share one count.
- **A try is taken before the check and given back on success.** Counting only failures after the fact lets a burst of
  parallel guesses through.
- **Growing waits, never a permanent lock**: each new block doubles, up to an hour, and the count decays
  (NIST §3.2.2 allows waits "that increase", and ASVS 6.1.1 says limits must not let an attacker lock an account).
- **Known browsers get their own count** for login and two-step, the
  [device cookie pattern](https://owasp.org/www-community/Slow_Down_Online_Guessing_Attacks_with_Device_Cookies) from
  OWASP, so a stranger's failures do not block the owner. A browser becomes known only by logging in.
- **By address** means the IPv4 address, or the /64 for IPv6. Behind proxies the address is read a fixed number of
  steps from the right of `X-Forwarded-For` (`TRUST_PROXY`), never from the left, which the client controls.

### Database

- **Two roles** ([PostgreSQL privileges](https://www.postgresql.org/docs/16/ddl-priv.html), ASVS 13.2.2). The owner
  runs migrations. The API's role has `SELECT, INSERT, UPDATE, DELETE` on its tables, `INSERT` and `SELECT` on the
  audit log, and may run one function. `CREATE` on the schema and `TEMPORARY` on the database are revoked from `PUBLIC`
  (schema `CREATE` is already off by default since PostgreSQL 15).
- **Checked at start-up**: the server refuses to run as a superuser, an owner, or a role that can create things.
- **Constraints carry the rules**: unique usernames, unique emails, one login per provider identity, one code per
  purpose. The code catches the constraint error and turns it into the right answer.

### Audit log

- **Append-only.** The API's role has no `UPDATE` or `DELETE` on it, and triggers refuse `UPDATE`, `DELETE` and
  `TRUNCATE` from anyone, the owner included (ASVS 16.4.2).
- **What is in it**: every login and failure, every code sent and every wrong one, every confirmation, every change to email,
  password, two-step, connected logins and sessions, every limit reached and every refused cross-site request, with
  time, user, session, address and browser (ASVS 16.3.1, 16.3.3;
  [Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)).
- **What is not**: passwords, codes, tokens, cookies, or whole email addresses (ASVS 16.2.5).

### Dependencies

- **`pg` 8.23.1 and `argon2` 0.45.3**, the newest of each, with no known advisories when added (GitHub advisories and
  `npm audit`, 2026-12-23). Nothing else was added.
- **No email library.** `nodemailer` had a run of advisories in the weeks before this was written, most in how it
  parses addresses, and its newest major was a day old. Email is a function passed to `accounts({ mail })`, so the
  choice of sender and library is made where it is deployed, and the server will not start on a real site without one.
- **Zip, TOTP, JWT checking and base32 are written here** on Node's own `crypto` and `zlib`, each a few dozen lines with
  tests, rather than adding packages to code that guards logins.

## 3. What our own attack found

Each of these was found by attacking a local copy, fixed, and given a test so it cannot come back.

### Found while building

| Found | Fix | Test |
| --- | --- | --- |
| Sending the wrong kind of request to `/auth/two-step` or `/auth/password` threw away a live half-finished login, so a stranger's stray request could interrupt someone logging in | The cookie is kept when it belongs to a live login of the other kind | `login.test.js` |
| "Confirm it's you" codes were kept one per account, so two of the owner's devices cancelled each other's codes, and a code asked for on one device could be entered on another | One code per session, usable only in that session | `settings.test.js` |
| An account made through Discord with no email, no password and no two-step had nothing to confirm with, so the first design let it through unchecked: a stolen session could add an email and take it | Such an account passes only within 10 minutes of logging in | `oauth.test.js` |
| Wrong guesses at "Confirm it's you" were limited by time only | 20 wrong tries in one session end that session, and it is recorded | `settings.test.js` |
| The PKCE verifier and nonce were stored next to the state's hash. A database copy taken mid-login would have held them | Both are now derived from the state with a keyed hash and never stored | `oauth.test.js`, `guard.test.js` |
| AES-GCM would accept a shortened authentication tag | The tag length is fixed at 16 bytes when decrypting | `units.test.js` |
| The body of a write was read and judged before the session was checked, so a logged-out caller learned which fields an endpoint takes | The session is checked first: without one the answer is always `401` | `guard.test.js` |
| The "limit reached" audit line did not say whose account was being guessed at | It now carries the account | `login.test.js` |

### Found by the review at the end

See the end of this section in the pull request: three independent reviewers attacked a local copy, one each on
getting in, on what a logged-in attacker can do, and on the edges (Discord and Google, requests, the database).

REVIEW_FINDINGS

## 4. Where we differ from the standards

Each of these is a choice, mostly set by the contract the pages were built to. None is hidden.

| Standard | What it asks | What we do | Why, and what would close it |
| --- | --- | --- | --- |
| ASVS 6.3.3 (L2) | Two-step login for everyone | Optional | The pages make it a choice. Everything is built so it can be required: turn it on for accounts above a balance, or for all |
| NIST 800-63B-4 §3.1.1.2, ASVS 6.2.1 | 15 characters when a password is the only factor (8 with two-step) | 10 | The sign-up page says 10. The leak check and the limits carry the weight. Raise the number in the page and in `passwords.js` together |
| ASVS 6.3.6 (L3), NIST §3.1.3.1 | Email is not a way to log in | A code or link by email logs you in, and resets a password | The contract's sign-up and reset are built on it. It makes the inbox as strong as the account, like most sites. Two-step still applies after it |
| ASVS 6.5.5 | Codes and links last 10 minutes | Codes 10, links 15 | The page's text promises 15. Make both 10 |
| NIST §4.2.1.1 | Saved recovery codes of at least 64 random bits | About 49.5 bits (10 characters from 31) | The page's box takes 11 characters. They are hashed with argon2id, a salt and the pepper, which is what ASVS 6.5.2 asks of codes under 112 bits, and guessing is limited to 10 tries an hour. Lengthen the box and the codes together |
| NIST §2.1.3 and §2.2.3, ASVS 7.1.1 | Log in again within 30 days at NIST's first level; within a day, or after an hour idle, at its second | 30 days in all, 14 days idle | This meets the first level and not the second. People expect a shop to keep them logged in. The sensitive actions ask again every time instead, which is where the risk is |
| NIST, session bindings | Session cookies "SHOULD NOT be persistent" across a browser restart | A cookie that lasts as long as the session | Same reason. The server-side limits apply either way |
| CSRF Cheat Sheet | A token as the main defence, `Origin` as depth | `Origin` and `Sec-Fetch-Site`, `SameSite=Lax`, JSON only | The pages send no token and may not be changed. The cheat sheet accepts this pair where every browser sends the headers, which all current ones do. ASVS 3.5.1 is met by requiring `Content-Type: application/json`, which another site cannot send without a preflight we never answer |
| Forgot Password Cheat Sheet | Do not log in after a reset | Logs in after a reset (after the second step, when it is on) | The contract's `POST /auth/password` answers with a session |
| ASVS 16.4.3 (L2) | Logs kept on a separate system | The audit log is a table in the same database | See "Still open" |

## 5. Still open

Said plainly: these are not done.

1. **No real email sender.** By design (section 2), but until one is passed in, the server runs on localhost only.
   Whoever adds it must make sure it does not log message bodies, and should set SPF, DKIM and DMARC for the domain.
2. **The audit log can be altered by the database owner or a superuser**, by dropping the triggers. Ship it off the
   machine as it is written (a log drain, or logical replication) before relying on it after a break-in.
3. **Nobody is told when something looks wrong.** The audit log records limits reached and bursts of failures; nothing
   watches it yet. An alert on `limit_reached`, `session_ended_for_guessing` and `oauth_refused` counts would be a start.
4. **Secrets are environment variables.** That is what was asked for, and they never reach the database or the logs,
   but anyone who can read the process's environment has them. A secrets manager, and `SECRETS_KEY` in a KMS, are the
   next step, with a written way to rotate `SECRETS_KEY` (today that needs a migration).
5. **The leak check fails open.** When Have I Been Pwned cannot be reached in 2.5 seconds, the password is accepted on
   the other checks alone and a line is logged. Use `LEAKED_PASSWORDS=file:` to remove the dependency.
6. **A determined stranger can be a nuisance without getting in.** They can use up the 5 code emails an hour for an
   address (the owner's known browsers are not affected, and password, Discord and Google still work), replace a
   pending code by asking for another once 30 seconds have passed, and block password login from browsers the account
   has never used by failing 10 times an hour. None of these lets them in, and each has a way round for the owner.
7. **Bulk attacks from very many addresses** are slowed by the per-account limit, not stopped: 10 guesses an hour per
   account is still 240 a day. There is no CAPTCHA and no check of logins against breach lists as they happen.
   Refusing leaked passwords when they are set is what makes those guesses miss.
8. **Accounts made through Discord with no email** have no second proof for sensitive actions beyond a login in the
   last 10 minutes. They cannot recover the account if they lose Discord. The page should push them to add an email.
9. **`index.js` is a development server.** It trusts `localhost`, the blog editor is open on it, and it does not send
   HSTS. Production needs its own front, with the headers in `README.md`.
10. **The pages' own headers** (a content security policy for the HTML) are the static host's job and are not set here.
11. **Usernames are compared in lower case only.** Look-alike names made from different characters (`rn` for `m`, or
    a `1` for an `l`) are not caught. Names are limited to ASCII letters, digits and `_`, which removes the worst of it.
12. **Deleting an account** removes the person's rows and keeps the audit lines, with the user id and masked address,
    as the record of what happened. Whether that fits the privacy law that applies is a question for the terms.

## 6. Before going live

- [ ] `ORIGIN` is the `https` address, and the pages and `/api/v1` are served from that one origin.
- [ ] `DATABASE_URL` is the API's own role, over TLS (`sslmode=verify-full`) if the database is on another machine.
      `MIGRATE_DATABASE_URL` is not in the running server's environment.
- [ ] Three fresh secrets, never used in development, stored where only the server can read them.
- [ ] `accounts({ mail })` is given a real sender that logs nothing.
- [ ] `TRUST_PROXY` is the true number of proxies, and the outermost one overwrites `X-Forwarded-For`.
- [ ] Discord and Google have exactly the two return addresses registered, and no others.
- [ ] `api.sweep()` runs hourly.
- [ ] The audit log is copied somewhere the server cannot write.
- [ ] Backups of the database are encrypted, and the three secrets are backed up separately from it.
