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
| B | **The accounts people bought** (their login cookies) | They can be resold. Whoever holds the bots.sc account holds them |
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
| `POST /auth/login` | **Leaked passwords tried in bulk** (1) | argon2id makes each guess cost ~19 MiB and tens of ms of our CPU, so limits come first: 30 tries per address per 10 min, and 10 wrong passwords a day for one email or username from browsers its account has never used, with waits between single tries after that which double from 30 seconds to a day (at most 16 in the first hour, 21 on the first day and 10 a day after: measured, see Limits). Passwords known to be leaked are refused when they are set, so a list rarely contains a working one. Two-step login where it is on. A "new login" email on a new browser. Every failure is in the audit log |
| | **Locking the owner out** by failing on purpose (9) | Failures from unknown browsers are counted apart from each browser the owner has logged in on (a device cookie the server made for that account, never one the browser offered). A stranger can block strangers; the owner's own browser, the link in an email, Discord, Google and reset still work. The real password starts the count again |
| | **Is this email registered?** (8) | One answer, `401 wrong_login`, for every wrong pair, and a password hash is computed even when there is no account, so the time is the same |
| `POST /auth/code`, `/auth/verify` | **Guessing the 6-digit code** | 5 tries per code, counted before the comparison, then the code is dead. The code only works in the browser that asked for it. 30 verifies per address per 10 min. And wrong codes are counted against the email address across every code sent to it: 10 a day from browsers the account has never used (17 on the first day at most), so asking for code after code buys nothing. That is under one chance in 50,000 on the worst day. The link is not a guess and is never blocked |
| | **Stealing the link** | 256 random bits, single use, 15 minutes, stored as a keyed hash. Pages send `Referrer-Policy: no-referrer` and take the token out of the address bar at once |
| | **Mail-bombing a stranger** (9) | 5 emails an hour to one address whoever asks and whatever for (sign-up, reset, or an account changing its email to it), then waits that double up to 4 hours: at most 8 in the first hour, 43 on the first day and 30 a day after. 10 per 10 minutes from one address, 30 seconds between any two. One account can ask to change its email 5 times an hour, then 5 a day |
| | **Logging someone into the attacker's account** with the attacker's own link (4) | A link opened in a browser that is logged in to a different account is refused and left unused. See "Still open" for a browser that is logged out |
| | **Is this email registered?** (8) | Same answer and same work either way. The email is sent after the answer. An existing account asking to sign up gets an email saying it already has an account; the page sees nothing different |
| Reset (`intent=reset`, `POST /auth/password`) | **Taking over through reset** (2) | Needs the inbox: the code or link goes only to the address stored on the account. It never skips two-step: with two-step on, the new password is held and only saved after the app code or a recovery code. The new password is checked like any other. Every session ends, a login that was on its way is refused, and the old address is told. A code or link for an address the account has since left opens nothing |
| `POST /auth/signup` | **An account for an email you do not own** | Only reachable with a `pending` cookie from a verified code, link or provider login. The account is made in that one request |
| | **Two people, one username** | A unique row per name, claimed inside the transaction. The database picks the winner |
| `GET /auth/discord`, `/auth/google` and callbacks | **Linking the attacker's login to the victim** / **logging the victim into the attacker's account** (2, 4) | `state` is random, single use, 10 minutes, and tied to a cookie in the browser that started. PKCE. The return address is fixed. `iss` is checked. Connecting is only possible from a logged-in session that has just confirmed. A login is **never** joined to an account because the emails match |
| | **A forged identity from the provider** (7) | Google's ID token is checked in full: signature against Google's keys, `iss`, `aud`, `azp`, `exp`, `iat`, `nonce`, `sub`. Discord's answer comes straight from Discord over TLS with our client secret. An email is believed only when the provider says it is verified |
| | **Open redirect through `next`** | `next` must be a path on this site. It is judged after the address parser has had its say (`/.//evil.example` becomes `//evil.example` only then), when it arrives and again when it is used |
| The session cookie | **A stolen session** (3) | `HttpOnly` and `Secure`, so page script and plain HTTP never see it. Dies after 14 days unused or 30 days in all. The owner can see and end every session. Changing or resetting the password, or turning two-step on, ends all the others. **Anything that could hand the account over asks again** for the app code, password or an emailed code: email, username, password, two-step, connected logins, ending other sessions, deletion. Finishing one of those needs the confirmation that started it to still stand. A cookie that has been replaced only reads, for 10 seconds, and changes nothing. A stolen cookie alone cannot lock the owner out |
| | **Planting a session** (fixation) | The server only accepts tokens it made, and makes a new one at login and after every confirmation or change of rights. `__Host-` stops a sister site setting it |
| Any write | **Forged requests from another site** (4) | `SameSite=Lax` cookies, and every `POST` and `PATCH` must carry this site's `Origin` (or `Sec-Fetch-Site: same-origin`). Bodies must be JSON, which a plain form cannot send. No `GET` changes anything except finishing a login that the same browser started. A `GET` that another site's page makes (a picture, a frame, a script) is refused before it is counted, so a page cannot spend a visitor's allowance |
| | **Framing a page to trick a click** | `frame-ancestors 'none'` and `X-Frame-Options: DENY` on every answer |
| Every `/me/...` endpoint | **Reading or changing someone else's data** (5) | There are no user ids in any address or body. Every query takes the user id from the session. The one id that appears, a session id, is looked up together with the owner's id and answers `404` otherwise |
| `POST /roblox/orders/accounts` | **Buying more than the balance covers**, by sending many orders at the same moment (5) | Every order holds the person's row first, so theirs are taken one at a time, and the money is taken with "only if there is enough" in the same statement. The database refuses a balance below zero |
| | **Paying another price** (5) | The total is worked out here. The one the page sends is only compared. The same goes for every other order |
| | **Getting an account without paying, or paying and getting none** | The order, the accounts and the money are one transaction. The database refuses a delivered order that has no payment, a second payment for one order, and an account in two orders |
| | **The same order twice** after a dropped connection | A key for each order, unique for each person in the database |
| `POST /admin/prices` | **Someone changing what things cost** (5) | Admins only, checked in the database for each request. One thing at a time, between nothing and $10,000, and what is sold whole can't cost nothing. Who, what, from and to are in the audit log. The API's role can't add or remove a price |
| `GET /prices` | **Learning what isn't out yet** | Only what is for sale is in it |
| `POST /billing/hooks/:way` | **"This payment is paid"**, from someone who isn't BTCPay | The call has to carry BTCPay's signature over its exact bytes, compared in constant time. And it is not believed even then: it only makes us ask BTCPay, with our own key, what has arrived |
| | **The same payment twice**: a repeated call, or many at once | The payment and the balance change in one transaction that holds the person's row, and the database allows one credit for each payment |
| `POST /billing/payments` | **Paying at an old rate** once the price has fallen | The rate is promised for 30 minutes. Money that comes later counts at the lower of the two rates |
| | **A link that runs in the page**, from a payment server that has been broken into | A wallet link is only passed on when it is a plain `coin:` address. Anything a browser would run or fetch is dropped |
| | **Wearing BTCPay out** (9) | 20 payments started per account per 10 minutes, and a payment is asked about once in 10 seconds however many pages look |
| `GET /orders/:id`, its accounts and files | **Reading someone else's order** (5) | Every query has the person's id from the session in it, and answers `404` otherwise. Each file of logins is limited, and is a line in the audit log and in each account's history |
| `POST /me/email` | **Taking over by changing the email** (3) | Needs a fresh confirmation, then a code sent to the new address, entered in the same session. The old address is told. A pending change does not move where codes are sent |
| | **Is this email registered?** (8) | Same answer either way; an address that is taken gets a note instead of a code |
| `POST /readers`, and the links in new-post emails | **Signing a stranger up** (9) | Nothing but the question goes to an address until the link in it has been opened and answered with a press, so a program that checks links answers nothing. 3 emails a day to one address, 10 tries per visitor's address per 10 min. One that nobody confirms is deleted after three days |
| | **Is this email on the list?** (8) | Same answer and the same work whether it is new, waiting or on it. Only the email says which |
| | **Taking someone else off, or a forged link** | Each link carries an HMAC over the reader, their address and what the link is for. A confirming link cannot stop, a stopping link cannot confirm, and neither works on another reader |
| `POST /readers/stop/:token` | **A write with no `Origin`** (4) | Mail programs call it from their own servers ([RFC 8058](https://www.rfc-editor.org/rfc/rfc8058)). All it can do is take the one reader named in its signed address off the list |
| Two-step | **Guessing codes** | Whoever is guessing already has the password. 10 wrong codes a day per account from unknown browsers, then single tries between waits that double from 5 minutes to a day (at most 13 in the first hour, 18 on the first day, 10 a day after). The owner is emailed when the day's tries are used up. A code works once: the time step it was for is recorded |
| | **A thief turning it off, or on with their own app** (3) | Both ask for a fresh confirmation; turning it off and new recovery codes ask every single time, and a confirmation that was used for something else does not count for them. Turning it on ends every other session |
| The database | **SQL injection** | Every query is parameterised. The API's role cannot create, alter or drop anything, so one bug cannot become a new table, a trigger or a file read |
| | **A leaked copy** (6) | Passwords: argon2id with a pepper that is not in the database. Sessions, codes, links, device cookies: keyed hashes, useless without `TOKEN_KEY`. Two-step secrets: AES-256-GCM under `SECRETS_KEY`. Recovery codes: argon2id with the pepper. What does leak: email addresses, usernames, devices and the audit log |
| Logs and errors | **Secrets in logs, hints in errors** | Logs carry an event name, an error code and a masked address (`j***@example.com`). Never a password, code, token, cookie or whole email. Errors carry a code and a sentence: never a stack or SQL |
| The network | **Listening in, or stripping HTTPS** (7) | Refuses to start on a non-localhost `http` origin. `Secure` cookies with the `__Host-` prefix, HSTS for two years |
| Start-up | **Running with a weak or default secret** | Refuses to start unless each secret is 32 bytes that do not look typed or counted out, and all three differ. Refuses a database role that has anything beyond rows to read and write: see Database |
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
  of password, email or two-step. The old token still **reads** for 10 seconds, for a page that was loading when the
  cookie changed. It changes nothing: every write with it answers `409 try_again`, it cannot log out, confirm, or be
  turned back into a live one.
- **Every change made from a session is one transaction that looks at the cookie again.** It holds the account's row,
  then the session's, and goes on only if the cookie the request came with is still the live one and the account's
  password, address and second step are what they were when the request was read. The confirmation is checked and
  spent inside it too. So a request that was already past the door when the cookie was replaced, the session ended
  or the password changed does nothing and answers `409 try_again`; the first check at the door is never the last.
- **A request's body is taken in before its session is looked up, and within 10 seconds.** A request that sent its
  headers and then held its body back used to be judged on arrival and acted on whenever the body came. Now there is
  nothing to wait for between judging and acting; a body that does not arrive in time answers `408`.
- **The account's row is the first thing any transaction locks**, before a session, a code or a half-done login, so
  two changes to one account can never each hold what the other is waiting for. The lock is `FOR NO KEY UPDATE`
  ([explicit locking](https://www.postgresql.org/docs/16/explicit-locking.html#LOCKING-ROWS)): it makes changes to
  one account take turns without holding up the rows that merely point at it.
- **Logging in holds the account's row and checks it has not changed** since the password or code was judged: the same
  password hash, address and second step. Whatever changes one of those takes the same lock and then ends sessions and
  half-done logins. So a login that is on its way while the password is changed is either ended by the change or
  refused; there is no moment in between.
- **Turning two-step on, and changing or resetting the password, end every other session**, forget every other
  browser's standing as a known one, and drop half-done logins (ASVS 7.4.3).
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
- **Wrong codes are counted against the address, not the code.** Five tries per code is not a limit when a new code
  can be asked for every 30 seconds, so there is a second count, across codes: 10 wrong a day from browsers the account
  has never used, then single tries between growing waits. The link is exempt, because 256 bits cannot be guessed, so
  the owner of the inbox is never held up by someone else's guessing.
- **A link is not used in a browser that is logged in to a different account.** It answers `409 logged_in` and stays
  valid, so the attacker's own link cannot swap the account under someone, and its real owner can still open it.
- **A code belongs to the address it was sent to.** If the account's address has changed since, the code opens nothing.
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
- **Ten wrong second steps a day.** A wrong second step means the first was right, so this is the tightest limit there
  is, and the owner gets an email when it is reached ("Someone has your bots.sc password").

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
  An admin's upload of accounts (8 MB, a minute) and change to many accounts at once (256 KB) are the exceptions. Those
  bodies are only waited for once the session is known to be an admin's, and the session is checked again when they arrive.
- **`next`** must start with one `/`, hold no backslash or control character, and resolve to this origin
  ([Unvalidated Redirects Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Unvalidated_Redirects_and_Forwards_Cheat_Sheet.html)).
  What is kept is what the address parser made of it, and that result is judged again: `/.//evil.example/x` is a
  harmless-looking path until the parser removes the dot.
- **A `GET` fetched by another site is refused, uncounted.** Browsers say what a request is for
  ([Fetch Metadata](https://www.w3.org/TR/fetch-metadata/), and the CSRF cheat sheet's section on it). A `GET` whose
  `Sec-Fetch-Site` is another site is let through only when it is a person arriving (`Sec-Fetch-Mode: navigate`,
  `Sec-Fetch-Dest: document`), which the links in our emails and the return from Discord and Google are. Anything else
  is turned away before the per-address count, so a page full of `<img>` tags cannot use up a visitor's allowance.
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
- **Growing waits, never a permanent lock** (ASVS 6.1.1 says limits must not let an attacker lock an account; NIST
  §3.2.2 lists waiting "for a period of time that increases" among the ways to avoid that). Each limit is so many
  tries in a period. Going over starts a wait, and each wait is twice the last, up to a ceiling. **A wait does not
  hand the tries back**: when it ends there is one more try, and the next wait if that is wasted too. A day without
  use after the last wait forgives the doubling.
- **The real password or code starts its count again** (NIST §3.2.2: "the verifier SHOULD disregard any previous
  failed attempts") **where the count is one only its owner can add to**: a known browser's, or a session's. A count
  that strangers share with the owner (a username typed in a browser the account has never seen) only gets that one
  try back. Wiped, it would hand whoever is guessing ten new tries each time the owner logged in.
- **Asking to change an account's email has a count of its own for the address it names**, apart from the one for
  login and reset codes, so what other accounts do there uses up none of the codes the address's owner can ask for.
  The note an address gets when it already has an account ("someone tried to use this address") goes once a day.
- **What that comes to**, measured by trying every 10 seconds for three days against the database function:

  | Limit | Counted against | Rule | First hour | First day | Each day after |
  | --- | --- | --- | --- | --- | --- |
  | Wrong passwords | the email or username typed (unknown browser), or account and browser (known) | 10 a day, waits 30 s to a day | 16 | 21 | 10 |
  | Wrong second steps | the account (unknown browser), or account and browser | 10 a day, waits 5 min to a day | 13 | 18 | 10 |
  | Wrong emailed codes | the address (unknown browser), or address and browser | 10 a day, waits 10 min to a day | 12 | 17 | 10 |
  | Emails to one address | the address (unknown browser), or address and browser | 5 an hour, waits 5 min to 4 hours | 8 | 43 | 30 |
  | Email changes asked for | the account | 5 an hour, waits 5 min to a day | 8 | 33 | 5 |
  | Wrong tries at "Confirm it's you" | the session | 5 in 10 min, waits 30 s to an hour | 19 | 20 in all end the session | |

- **Counted against what was typed.** Wrong passwords from unknown browsers are counted for the email or username as
  typed, not for the account behind it. One shared count would tell anyone who filled it by username whether a given
  email belongs to the same person.
- **Known browsers get their own count** for login and two-step, the
  [device cookie pattern](https://owasp.org/www-community/Slow_Down_Online_Guessing_Attacks_with_Device_Cookies) from
  OWASP, so a stranger's failures do not block the owner. A browser becomes known only by logging in, and the cookie
  that marks it is one the server made at that login for that account: a value the browser arrived with is replaced.
- **By address** means the IPv4 address, or the /64 for IPv6. Behind proxies the address is read a fixed number of
  steps from the right of `X-Forwarded-For` (`TRUST_PROXY`), never from the left, which the client controls. An
  address that arrives with a port (`203.0.113.7:51234`) is read as that address. One that cannot be read at all
  shares a single allowance with every other such request, and the log says so once.

### Database

- **Two roles** ([PostgreSQL privileges](https://www.postgresql.org/docs/16/ddl-priv.html), ASVS 13.2.2). The owner
  runs migrations. The API's role has `SELECT, INSERT, UPDATE, DELETE` on its tables, `INSERT` and `SELECT` on the
  audit log, and may run one function. On `balance_changes`, the record of every move of money, it has only `INSERT` and
  `SELECT`, and it cannot delete an order. `CREATE` on the schema and `TEMPORARY` on the database are revoked from `PUBLIC`
  (schema `CREATE` is already off by default since PostgreSQL 15).
- **Checked at start-up**: the server refuses to run as a role with anything beyond that. Superuser, `CREATEROLE`,
  `CREATEDB`, `BYPASSRLS` or `REPLICATION`; membership of any other role (the built-in ones read files and run
  programs on the database machine); `CREATE` or `TEMPORARY` on the database or `CREATE` on the schema; owning any
  table or function; `TRUNCATE`, `TRIGGER` or `REFERENCES` on any table; any right on a sequence; any write to
  `migrations`; `UPDATE` or `DELETE` on the audit log; or `session_replication_role` set, which switches triggers off.
- **Each connection carries its own settings**, sent as start-up options with the connection: where names are looked
  up (`search_path=public`), that writes are allowed and kept (`default_transaction_read_only=off`,
  `default_transaction_isolation=read committed`, `synchronous_commit=on`), and how dates, times and bytes are written
  out, which is what the driver reads them by (`DateStyle`, `IntervalStyle`, `TimeZone`, `bytea_output`,
  `standard_conforming_strings`). [The manual](https://www.postgresql.org/docs/16/config-setting.html) describes both
  these and the values stored on a role with `ALTER ROLE`, but does not say which wins, so a test settles it: with
  both set, the connection's own are the ones in force. A role may always change its own stored settings; these no
  longer follow it into a connection. **The server checks at start-up that all nine took**, and refuses to run if
  something on the way (a pooler, an address it could not add them to) dropped them.
- **Constraints carry the rules**: unique usernames, unique emails, one login per provider identity, one code per
  purpose. The code catches the constraint error and turns it into the right answer.

### Audit log

- **Append-only.** The API's role has no `UPDATE` or `DELETE` on it, and triggers refuse `UPDATE`, `DELETE` and
  `TRUNCATE` from anyone, the owner included (ASVS 16.4.2).
- **A line's number and time are the database's.** A trigger gives each new line the next number from a sequence
  the API's role has no right to, and the time on the database's own clock (`recorded`), whatever the one adding it
  asked for. So a line cannot be slipped in among older ones, dated in the past, or put on the numbers the log is
  about to use. The API's `at` (its own clock) is kept beside it. The numbers are the order lines were written in,
  not the order they became visible: see "Still open" 12 before copying the log by number.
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

When everything worked, three reviewers who had not written the code attacked a local copy, each from one side:
getting in, what a logged-in attacker or a stolen session can do, and the edges (Discord and Google, requests, the
database). None found a way for a stranger to take an account. They did find the weaknesses below. Each was fixed at
its cause, has a test in `tests/attack.test.js` (or the file named), and their own scripts were run again afterwards.

| Found | How bad | Fix |
| --- | --- | --- |
| **A cookie that had just been replaced could climb back.** A thief with a copy of the cookie could set up an email change during the owner's confirmation, and later, as the "old" cookie, finish it: that gave them a live cookie carrying the owner's next confirmation, enough to turn two-step off and reset the password | High, but narrow: needs the cookie and good timing | A replaced cookie only reads. Every write with it answers `409`, and it cannot log out or confirm |
| **Finishing a change did not check the confirmation still stood.** Email change, two-step set-up and connecting a login could be completed 20 minutes after confirming, or after two-step had been turned on by a confirmation made with the password alone | Medium | The finishing step asks for the same standing confirmation as the starting one |
| **One confirmation answered two questions**: used for an email change, it was still there for turning two-step off | Medium | Using a confirmation for anything spends its "once" |
| **A login already on its way survived a password change.** Login read the account, spent 35 ms on the hash, then made its session after the change had ended all sessions (10 of 10 tries) | Medium | Logging in holds the account's row and refuses if the password, address or second step changed since it was judged |
| **Waits handed the tries back.** Each time a wait ended the full allowance returned, so "10 an hour" was 70 in the first hour, and an emailed code could be guessed at about 100 times in the first hour and 630 times a day by asking for new codes | Medium | A wait is followed by one try, not a new allowance. Wrong emailed codes are counted per address across codes. Wrong passwords and second steps are 10 a day. The numbers are in section 2, measured |
| **The attacker's own link logged the victim's browser into the attacker's account**, ending the victim's session, when the victim opened it | Medium | A link is refused, unused, in a browser logged in to a different account. The logged-out case is in "Still open" |
| **`next` could leave the site**: `/.//evil.example/x` passed the check and the parser then made it `//evil.example/x` | Medium | Judged after parsing, and again when used. The sign-up and login page has the same fault in its own script: see `NOTES.md` |
| **A username could be changed with the cookie alone**, with no email to the owner, and the owner could not change it back for 14 days | Medium | It asks for confirmation (the page was already built for that), emails the owner, and going back to a name the account still holds is always allowed. An account holds two old names at most |
| **A stale cookie could end the owner's session**: logging in to any account while carrying an old, replaced cookie deleted the session it once belonged to | Low | Only a live cookie's session is ended |
| **Turning two-step on left the other sessions in**, and browsers known from before kept their own count for guessing codes | Low | Turning it on ends every other session and forgets every other browser |
| **The "known browser" cookie could be planted**: the server kept whatever value the browser arrived with | Low | The value is made here at login, for that account |
| **Login told emails and usernames apart**: both spellings of one account shared a count, so filling it by username and trying an email answered `429` or `401` | Low | Counted against what was typed |
| **A reset code for the old address could outlive an email change** when the two were asked for at the same moment | Low (it needed the old inbox too) | A code is refused unless it is for the address the account has now |
| **The second step could be guessed at quietly**: the owner was only told after 5 misses in one login | Low | The owner is told when the day's tries are used up |
| **Another site could spend a visitor's allowance** with `<img>` tags pointing here: 31 stopped "Log in with Discord" for them, 301 stopped everything | Low | A `GET` fetched by another site is refused before it counts |
| **An address that arrived with a port could not be read**, and all such requests shared one allowance | Low | Read as the address. If nothing can be read, the log says so |
| **The audit log could be forged in the past**: the API's role could choose a line's number and date, and could sit on the numbers ahead so that later lines failed | Low (needs SQL as the API's role) | The database numbers and times each line itself, from a sequence that role cannot touch |
| **The start-up check was narrower than this document said**: it missed membership of the built-in file and program roles, `TRIGGER`, `TRUNCATE`, sequences and more | Low | It now refuses everything listed under Database |
| **The API's role could leave settings on itself** (`search_path`, read-only) that every new connection picked up | Low (needs SQL as that role) | Each connection sends its own |
| **A weak secret passed** if it was long and looked like base64 | Low | Refused when it has few different bytes, counts up, or has no capital, small letter or digit |
| **A zero byte in a session id gave `500`**; so did changing only a name's capitals at the same moment as a real change | Low | Ids are checked before the database sees them; both changes happen under one lock |
| **Wrong codes while setting two-step up used the tries for "Confirm it's you"**, and one device could use up the emailed confirmation codes of another | Low | Counts of their own |
| **An account could keep any number of names from everyone else** by going to and fro between them | Low | Two old names at most |
| **Names like `Admin_`, `bots_support` and `billing_` were free** | Low | Kept back, however they are dressed |
| **Logging out left a half-done login usable** from a copy of its cookie | Low | Logging out removes what the browser had half done |
| The development server answered `/.//panel` with a redirect to `//panel/`, and its check that keeps `server/` private missed `/Server/` on a disk that ignores capitals | Low | Both fixed in `index.js` (`server.test.js`) |

### Found by a last look, at the fixes themselves

A fourth reviewer then attacked the fixes in the table above, and nothing else. One of them had a hole in it.

| Found | How bad | Fix |
| --- | --- | --- |
| **A request already past the session check kept going after the cookie was replaced or the session ended.** The session was read once at the door; the confirmation was then spent, and the cookie replaced, by session id. With only a copy of the cookie, a request for "turn two-step off" or "new recovery codes" sent just as the owner confirmed went through on the owner's confirmation, and was handed the live cookie, logging the owner out. Ordinary requests 2 ms apart did it in 7 of 30 tries. A request that sent its headers and held its body back could wait minutes: someone with the old password and a session of their own could undo the owner's password change or reset that way | **High** | Every change from a session is now one transaction that holds the account and the session and looks at the cookie, the confirmation and the account again (Sessions, above). The body is read first, within 10 seconds. Logging out is tied to the cookie too. One test overtakes every endpoint that changes something, three ways, at the exact moment between the check and the change |
| **Other accounts could lock an owner out of login and reset emails.** The fix that capped mail to one address counted "change my email to this address" against the same count as that address's own login and reset codes. Eight accounts kept it full: the owner, in a browser the account did not know, could get no code, and the notes the attackers caused carried no link | Medium | The email-change count for an address is its own. The note goes once a day |
| **Two changes to one account could wait for each other** until PostgreSQL ended one: a second step or an emailed link, against an email change, answered `500` in 5 to 8 of 40 tries, and the code just typed was spent on the login that failed | Low | The account is the first lock in every transaction. A second-step code is used up in the same transaction as the login it lets in |
| **A right password from an unknown browser wiped the count strangers share**, so each of the owner's logins gave a guesser ten more tries | Low | Only a count nobody else can add to starts again; the shared one gets the one try back |
| **The limit function could trip** (an error, or a try that was not counted) if its row was cleared away between two of its statements | Low | It holds the row before it reads it, and makes it again if it has gone |
| **Logins arriving together just after the pepper changed**: one got in, the others were told to try again | Low | A login that loses that race is judged again by what is kept now |
| **Settings left on the API's role still reached the driver**: only two were sent with each connection, so `DateStyle` stored on the role made every session read as run out. A database address with a socket folder and options of its own lost even those two | Low (needs SQL as that role, or an unusual address) | Nine settings are sent, the address is handled whatever its form, and the server checks at start-up that they took |
| **A login by Discord or Google that was on its way when the owner disconnected it still got in**, and so did one waiting at the second step. Found in the reviewer's script output, not in the report | Low | The link is looked at again with the account held, and disconnecting ends the half-done logins that came that way |

What the fourth reviewer tried that held: a replaced cookie on any new request, the single use of a confirmation under
40 rounds of requests sent together, the cookie that marks a known browser, an owner in a known browser through a day
of hammering, `/auth/verify` with and without an account, usernames under races, every header combination on a write,
41 `next` values, and 1,849 malformed requests across every route with no `500`. Their scripts were run again after
these fixes: each attack now fails.

What the first three tried that held: two-step on every way in, single use of every code under requests sent together, the tie
between a code and its purpose, address and browser, no telling who has an account by answer or by time on
`/auth/code`, `/auth/login` and `/auth/verify`, the limits against parallel requests and forged `X-Forwarded-For`,
planting a session, `state`, PKCE, `iss` and the return address, every check on Google's ID token, never joining by
email, `Origin` and `Sec-Fetch-Site`, body and path handling, cookies, SQL, logs, and walking out of the site's folder.

## 4. Where we differ from the standards

Each of these is a choice, mostly set by the contract the pages were built to. None is hidden.

| Standard | What it asks | What we do | Why, and what would close it |
| --- | --- | --- | --- |
| ASVS 6.3.3 (L2) | Two-step login for everyone | Optional | The pages make it a choice. Everything is built so it can be required: turn it on for accounts above a balance, or for all |
| NIST 800-63B-4 §3.1.1.2, ASVS 6.2.1 | 15 characters when a password is the only factor (8 with two-step) | 10 | The sign-up page says 10. The leak check and the limits carry the weight. Raise the number in the page and in `passwords.js` together |
| ASVS 6.3.6 (L3), NIST §3.1.3.1 | Email is not a way to log in | A code or link by email logs you in, and resets a password | The contract's sign-up and reset are built on it. It makes the inbox as strong as the account, like most sites. Two-step still applies after it |
| ASVS 6.5.5 | Codes and links last 10 minutes | Codes 10, links 15 | The page's text promises 15. Make both 10 |
| NIST §4.2.1.1 | Saved recovery codes of at least 64 random bits | About 49.5 bits (10 characters from 31) | The page's box takes 11 characters. They are hashed with argon2id, a salt and the pepper, which is what ASVS 6.5.2 asks of codes under 112 bits, and guessing is limited to 10 tries a day. Lengthen the box and the codes together |
| NIST §2.1.3 and §2.2.3, ASVS 7.1.1 | Log in again within 30 days at NIST's first level; within a day, or after an hour idle, at its second | 30 days in all, 14 days idle | This meets the first level and not the second. People expect a shop to keep them logged in. The sensitive actions ask again every time instead, which is where the risk is |
| NIST, session bindings | Session cookies "SHOULD NOT be persistent" across a browser restart | A cookie that lasts as long as the session | Same reason. The server-side limits apply either way |
| CSRF Cheat Sheet | A token as the main defence, `Origin` as depth | `Origin` and `Sec-Fetch-Site`, `SameSite=Lax`, JSON only | The pages send no token and may not be changed. The cheat sheet accepts this pair where every browser sends the headers, which all current ones do. ASVS 3.5.1 is met by requiring `Content-Type: application/json`, which another site cannot send without a preflight we never answer |
| NIST §3.2.2 | After a right password or code, "disregard any previous failed attempts" | Done for a known browser's count and a session's. The count for a name typed in an unknown browser only gets the one try back | That count is shared with whoever is guessing: wiped on each of the owner's logins, it gave a guesser ten more tries every time. An owner is never worse off for it than a stranger's guesses already made them |
| NIST §3.2.2 | No more than 100 failed tries in a row with one password or code: after that it is disabled and must be set up again | Never disabled. 10 wrong a day, then waits up to a day | The brief asks that a stranger can never lock someone out, and disabling a password is a lock a stranger can cause. At 10 a day, 100 wrong tries take over a week, and each is a guess at a password that is not on any leaked list. To close it: after 100 in a row from unknown browsers, refuse the password from unknown browsers until the owner has come in by a link |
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
4. **Payments have not been tried with a real BTCPay Server.** They were built from its documentation, and tested against a
   stand-in whose every request and answer was checked against its API description.
5. **Secrets are environment variables.** That is what was asked for, and they never reach the database or the logs,
   but anyone who can read the process's environment has them. A secrets manager, and `SECRETS_KEY` in a KMS, are the
   next step, with a written way to rotate `SECRETS_KEY` (today that needs a migration).
6. **The leak check fails open.** When Have I Been Pwned cannot be reached in 2.5 seconds, the password is accepted on
   the other checks alone and a line is logged. Use `LEAKED_PASSWORDS=file:` to remove the dependency.
7. **A determined stranger can be a nuisance without getting in.** From browsers the account has never used they can
   use up the code emails for an address (5 an hour, then waits up to 4 hours), replace a pending code by asking for
   another once 30 seconds have passed, use up the day's 10 wrong passwords for a username or email, and use up the
   day's 10 wrong codes so that a typed code waits. None of these lets them in. The owner's own browsers have counts
   of their own, the link in an email is never blocked, and Discord and Google are untouched. **The weak spot is an
   owner with no browser the account knows** (a new phone, cleared cookies) while someone keeps this up: the password
   waits, and a new email can be held off for up to 4 hours at a time. Every email the attacker causes carries a link
   that lets the owner in, and that is the only way round. Separately, other accounts can keep an address from being
   the *target* of an email change, for up to 4 hours at a time, by asking to change to it themselves; that locks
   nobody out of anything they have.
8. **Bulk attacks from very many addresses** are slowed by the limit on each username and email, not stopped: 10
   guesses a day against each, and an account has two names to guess at, its username and its email, so 20 a day.
   There is no CAPTCHA and no check of logins against breach lists as they happen. Refusing leaked passwords when
   they are set is what makes those guesses miss.
9. **A link from an email is used without asking.** The pages post the token the moment they load. In a browser that
   is logged out, an attacker's own link therefore logs that browser into the attacker's account; and an attacker's
   own *sign-up* link, sent to someone who then chooses a username and password, makes an account on the attacker's
   address that the attacker can later reset. The server cannot tell these from a person opening their own email on
   another device, which the brief requires to work. The cure is in the page: show "Continue as j***@example.com?"
   and wait for a click (`NOTES.md`).
10. **The login page's own `next` can still leave the site** after a real login (`/login/?next=/.//evil.example/x`):
   the fault is in `auth/auth.js`, which this work may not change. The server's redirects are fixed. `NOTES.md` has
   the two lines.
11. **Someone holding the live cookie when its owner confirms shares that confirmation**, for up to 10 minutes: the
   server cannot tell two holders of one live cookie apart. They still need the new address's inbox, the app code
   every time for two-step and deletion, and the owner is emailed about each change. Tying a session to the device
   it was made on, which browsers are only beginning to offer, is what would close this.
12. **With SQL as the API's own role**, which no route gives, an attacker could add false lines to the audit log (not
   alter or backdate them), and change that role's password, which PostgreSQL always allows and which would stop the
   server connecting. Rows they could read and write in any case. They could also write a line inside a transaction
   they keep open: it takes its number and time then, and shows up later, behind lines with higher numbers. So
   whatever copies the log elsewhere must not go by "numbers above the last one I saw" alone: read by commit time
   (`track_commit_timestamp` and `pg_xact_commit_timestamp(xmin)`), or re-read a window. And they could store settings
   on the role other than the nine the server sends; after any such break-in, drop the role and make it again.
13. **Browsers that do not send `Sec-Fetch-Site`** (Safari before 16.4) get no protection from another site spending
   their allowance with `GET`s. Writes are still refused for them, by `Origin`.
14. **The data download is given to any live session without asking again.** Today it holds only the account's own
   settings and history. Before it holds the accounts someone bought, it must ask for confirmation, or leave them out.
15. **One "known browser" cookie per browser.** When a second person logs in on a shared browser, the first loses
   that browser's standing, and is treated there as a stranger (their password count is the shared one, and a new
   login emails them) until they log in again.
16. **Accounts made through Discord with no email** have no second proof for sensitive actions beyond a login in the
   last 10 minutes. They cannot recover the account if they lose Discord. The page should push them to add an email.
17. **`index.js` is a development server.** It trusts `localhost`, the blog editor is open on it, and it does not send
   HSTS. Production needs its own front, with the headers in `README.md`.
18. **The pages' own headers** (a content security policy for the HTML) are the static host's job and are not set here.
19. **Usernames are compared in lower case only.** Look-alike names made from different characters (`rn` for `m`, or
    a `1` for an `l`) are not caught. Names are limited to ASCII letters, digits and `_`, which removes the worst of it.
    Staff words are kept back when they stand alone or between underscores (`admin_1`, `bots_support`), not when they
    are run into another word (`supportjohn`). Nothing on the site shows one person's name to another yet; when
    something does, tighten this first.
20. **Deleting an account** removes the person's rows and keeps the audit lines, with the user id and masked address,
    as the record of what happened. Whether that fits the privacy law that applies is a question for the terms.

## 6. Before going live

- [ ] `ORIGIN` is the `https` address, and the pages and `/api/v1` are served from that one origin.
- [ ] `DATABASE_URL` is the API's own role, over TLS (`sslmode=verify-full`) if the database is on another machine.
      `MIGRATE_DATABASE_URL` is not in the running server's environment.
- [ ] Three fresh secrets, never used in development, stored where only the server can read them.
- [ ] `accounts({ mail })` is given a real sender that logs nothing.
- [ ] `TRUST_PROXY` is the true number of proxies, and the outermost one overwrites `X-Forwarded-For`.
- [ ] Discord and Google have exactly the two return addresses registered, and no others.
- [ ] `api.sweep()` runs hourly, and `api.fill()`, `api.collect()` and `api.letters()` every minute.
- [ ] The sender passes on the `headers` of an email, so that new posts carry an unsubscribe button.
- [ ] The BTCPay key is for one store and has only the three permissions in `README.md`, and a small real payment has gone
      through from start to finish.
- [ ] The audit log is copied somewhere the server cannot write.
- [ ] Backups of the database are encrypted, and the three secrets are backed up separately from it.
