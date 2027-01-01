# The server

Two things live here, and `npm start` runs both next to the site's pages:

- **Accounts** (`accounts.js`): signing up, logging in, account settings, the stock, buying, the waitlist, orders and adding funds, at
  `/api/v1`. It needs PostgreSQL.
- **The blog** (`blog.js`): keeps drafts, draws the pictures and publishes posts as plain files under `/blog/`.

It needs Node 22 or later, and PostgreSQL 15 or later. `SECURITY.md` says how accounts are protected and why. `NOTES.md` lists where `panel/API.md`
and this server differ.

## Start it

```bash
cd server
npm install
npm start
```

Then open http://localhost:4321/. Without a database the pages and the blog editor still work, and `/api/v1` answers only
for the blog. `index.js` is for your own computer and only answers as `localhost`: do not put it on the internet.

## Accounts and login

### 1. Make the database

Two roles, on purpose. One owns the tables and is used only to set them up. The other is the one the API runs as: it can
read and write rows, and cannot create, change or drop anything. As a PostgreSQL superuser (`psql postgres`), with two
passwords of your own:

```sql
CREATE ROLE bots_owner LOGIN PASSWORD 'a-long-random-password';
CREATE ROLE bots_api   LOGIN PASSWORD 'another-long-random-password';
CREATE DATABASE bots OWNER bots_owner;
REVOKE ALL ON DATABASE bots FROM PUBLIC;
GRANT CONNECT ON DATABASE bots TO bots_api;
```

### 2. Fill in `.env`

```bash
cp .env.example .env
```

`.env` is ignored by git. Nothing secret belongs in any other file.

| Name | What it is |
| --- | --- |
| `ORIGIN` | The address people open the site at, like `https://alts.sc`. Leave empty on your own computer: it is `http://localhost:4321`. Anything but localhost must be `https`. |
| `DATABASE_URL` | The API's role: `postgres://bots_api:password@127.0.0.1:5432/bots`. Across a network, add `?sslmode=verify-full`. |
| `MIGRATE_DATABASE_URL` | The owner: `postgres://bots_owner:password@127.0.0.1:5432/bots`. Only `npm run migrate` reads it. Leave it out of the running server's environment. |
| `PASSWORD_PEPPER` | A secret mixed into every password hash. |
| `SECRETS_KEY` | Encrypts two-step secrets in the database. |
| `TOKEN_KEY` | Hashes session tokens, codes and links. Changing it logs everyone out. |
| `PASSWORD_PEPPER_OLD` | Peppers used before, separated by commas. See "Changing a secret". |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | From the Discord developer portal. Empty turns Discord login off. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From the Google Cloud console. Empty turns Google login off. |
| `BTCPAY_URL`, `BTCPAY_STORE`, `BTCPAY_KEY`, `BTCPAY_WEBHOOK_SECRET` | Your BTCPay Server, for crypto payments. All four or none: see "Taking payments". |
| `LEAKED_PASSWORDS` | `hibp` (the default) asks Have I Been Pwned whether a password has leaked, sending only the first 5 characters of its hash. `file:/path/to/list` reads a downloaded list instead. `off` works on localhost only. |
| `CITY_MAPS` | Where the small maps of cities are drawn from. Empty is OpenStreetMap's data at `data.source.coop`, which the server must be able to reach. `off` draws none, and a city then shows its country with a dot. |
| `TRUST_PROXY` | How many proxies you run in front of the server, 0 to 5. The visitor's address is read that many steps from the end of `X-Forwarded-For`. Too high and anyone can fake their address; too low and everyone shares one. |

Make the three secrets, each different, with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

The server refuses to start, and says which name is wrong, when one is missing, shorter than 32 bytes, plainly not
random, or the same as another. About one value in 1,500 from that command has no digit in it and is refused as well,
because words run together look the same: run the command again.

For Discord and Google, register exactly these return addresses (your `ORIGIN` in place of localhost):

```
http://localhost:4321/api/v1/auth/discord/callback
http://localhost:4321/api/v1/auth/google/callback
```

### 3. Set up the tables

```bash
npm run migrate
```

It runs the files in `migrations/` that have not run yet, in order, each in one transaction, and gives the API's role
its rights. Run it again after every update: it does nothing when there is nothing new. The server refuses to start on a
database that is not set up, and also when `DATABASE_URL` is a role that could change tables.

### 4. Start

```bash
npm start
```

Sign up at http://localhost:4321/signup/. On your own computer emails are printed in this terminal: the code and the link
are there.

### Changing a secret

- **`PASSWORD_PEPPER`**: put the new value in `PASSWORD_PEPPER` and move the old one to `PASSWORD_PEPPER_OLD`. Each
  password is hashed again with the new one the next time its owner logs in. Keep the old one listed while any account
  still uses it.
- **`TOKEN_KEY`**: changing it ends every session and cancels every code and link in flight. Use that if it leaks.
- **`SECRETS_KEY`**: do not change it without a migration: two-step secrets could no longer be read, and those accounts
  would need their recovery codes.

## The blog

Open http://localhost:4321/blog/editor/.

### Let Claude choose the covers

**Off for now.** Covers are plain, and Claude is not asked. Set `COVERS` to `true` in `blog/pages.js` to bring them back.

Put your key in `server/.env`, which git ignores, and start the server again:

```
ANTHROPIC_API_KEY=your-key
```

From then on the editor asks Claude (`claude-opus-5-6`) what a cover should show when you finish a title. Claude only
chooses the scene. The picture is still drawn cell by cell by the painter in `blog/art/`, so it always looks like the
homepage. Without a key, or when Claude cannot be reached, the scene is made up from the words in the title instead.

- The key stays on the server. No page ever receives it.
- If Claude declines a title, another Claude model picks it up (`fallbacks` in `claude.js`).
- Claude Opus 5.6 needs 30-day data retention on your Anthropic account.

### Put a name on the posts

Add a username to `server/.env` and start the server again. Posts you write from then on carry it, with one of our default
pictures. This is only for your own computer: on the real site it comes from whoever is logged in (`who`, below).

```
BLOG_AUTHOR=your-username
```

### Put the blog on your own server

`blog.js` takes a web `Request` and gives a `Response`, or `null` when the address is not its own:

```js
import { blog } from './server/blog.js';
import { claude, hasKey } from './server/claude.js';

const handle = blog({
  site: '/srv/alts.sc',              // the folder with index.html in it
  data: '/srv/alts.sc-data',         // drafts and uploads, outside the site
  origin: 'https://alts.sc',         // where the editor is opened from
  isEditor: async (request) => false, // your sign-in check: true only for people who may publish
  who: async (request) => null,      // who that is: { username, picture, role, bio }. Only username is needed
  idea: hasKey() ? claude() : null,
  readers: {                         // new posts by email, kept by accounts() below. Leave it out to do without
    count: () => api.readers(), announce: (post) => api.announce(post), recall: (id) => api.recall(id),
  },
});

setInterval(() => handle.due(), 60 * 1000);        // puts out the posts whose time has come
```

Nobody can edit until `isEditor` says so. The author comes from `who` and never from the page, so nobody can sign a post as
somebody else. `index.js` is for your own computer: do not put it on the internet.

## Put accounts on your own server

`accounts()` gives a function that takes a web `Request` and answers with a `Response`, or `null` when the address is not
under `/api/v1` or belongs to something else (the blog, billing).

```js
import { accounts, readConfig, clientIp } from './server/accounts.js';

const config = readConfig();                       // reads the environment, and throws ConfigError when a secret is missing or weak
const api = await accounts({
  config,
  mail: async ({ to, subject, text, headers }) => { /* hand it to your email provider */ },
  geo: async (ip) => null,                         // optional: { city, country, country_code } for the list of sessions
});

// for each request, after the blog has had its turn:
const response = await api(request, { ip: clientIp(request.headers, socket.remoteAddress, config.trustProxy) });

setInterval(() => api.sweep(), 60 * 60 * 1000);    // deletes accounts whose 14 days are up, and expired sessions and codes
setInterval(() => api.maps(), 15 * 1000);          // draws the small maps of cities that came in with an upload
setInterval(() => api.fill(), 60 * 1000);          // fills what is on the waitlist, and cancels what has waited 48 hours
setInterval(() => api.collect(), 60 * 1000);       // asks about payments on their way, in case nobody told us
setInterval(() => api.letters(), 60 * 1000);       // sends new blog posts to the people who asked for them, 40 at a time
```

- **Email.** There is no email sender in this repo, deliberately: the usual Node mail library had a run of
  advisories when this was written, and which sender to use is a choice for where it runs (`SECURITY.md`). Pass `mail`, a function that sends one plain-text email. Without it the API refuses to start
  on anything but localhost, because the stand-in prints codes to the log. It must not log what it sends.
- **New posts by email** carry two `headers`, `List-Unsubscribe` and `List-Unsubscribe-Post`: pass them on with the email.
  They are the unsubscribe button in people's mail programs, and Gmail and Yahoo turn away bulk mail without one.
- **The pages and the API must share one origin.** Cookies are `__Host-` cookies and every write checks `Origin`.
- **The database connection.** Each connection sends nine settings of its own as start-up options (`search_path`,
  `DateStyle` and the others listed in `SECURITY.md`), so that nothing stored on the role can change them, and the
  server checks at start-up that they took. If you put a connection pooler in between, it must pass start-up options
  through: some refuse them, and then the server will say so and not start.
- **Slow uploads.** The API gives a request 10 seconds to send its body (8 KB at most) and answers `408` after that.
  An admin's upload of accounts may be 8 MB and take a minute, so a proxy in front must let 8 MB through.
  A proxy in front that buffers request bodies is still a good idea.
- **HTTPS, with these headers on the pages** (the API sets its own): `Strict-Transport-Security`,
  `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: frame-ancestors 'none'`.
- **The files in `admin/` go to admins only.** Ask `GET /api/v1/admin/me` with the visitor's cookies before handing any of
  them out, and answer `404` unless it says `200`. `index.js` does it (`mayAdmin`); in nginx it is `auth_request`, in Caddy
  `forward_auth`. A plain file host can't ask, so put `admin/` on something that can. The page also checks for itself and
  draws nothing for anyone else, but without this its files can still be read by whoever asks for them.
- **`TRUST_PROXY`** must be the real number of proxies, and the outermost one must overwrite `X-Forwarded-For`.
- **Run `api.sweep()`** every hour, and **`api.fill()`**, **`api.collect()`** and **`api.letters()`** every minute, on timers in one process. All
  are safe to run more often, or in several.
- **The blog's `isEditor`** is yours to write. Nothing here makes anyone an editor.

## Taking payments

Add funds takes crypto through [BTCPay Server](https://docs.btcpayserver.org/), free software that you run yourself. The
money goes straight to your own wallet, and the wallet's keys are on neither server. On your own computer you can leave
it out: Add funds then uses a stand-in where nothing is really paid.

1. Set up BTCPay Server, make a store in it, and connect a wallet for each coin you want to take. We take
   Bitcoin, Litecoin and Monero (`TAKEN` in `accounts/coins.js`): the page shows the ones of those that are on in the store.
2. In the store's settings, copy the **store ID** to `BTCPAY_STORE`. `BTCPAY_URL` is the server's own address.
3. Under Account, Manage account, API keys, make a key **for that store only**, with these three permissions and no others:
   `btcpay.store.cancreateinvoice`, `btcpay.store.canviewinvoices`, `btcpay.store.canviewstoresettings`. It goes in
   `BTCPAY_KEY`. With those it can't move any money.
4. In the store's settings, under Webhooks, make one to `https://your-site/api/v1/billing/hooks/btcpay` for the invoice
   events. Its secret goes in `BTCPAY_WEBHOOK_SECRET`.

How many confirmations a payment needs is the store's own setting in BTCPay. Try it with a small payment before you open.

## Check it

```bash
npm test
```

The accounts tests need a PostgreSQL to make throwaway databases in. Add this to `.env`, pointing at a superuser of a
local PostgreSQL that holds nothing you care about:

```
TEST_DATABASE_URL=postgres://postgres:password@127.0.0.1:5432/postgres
```

Each test file makes its own database and two roles, and drops them when it finishes. Without `TEST_DATABASE_URL` the
accounts tests fail and say so. They never send an email or call Discord, Google or Have I Been Pwned: stand-ins answer
in their place. The blog's tests use a stand-in for Claude, so they cost nothing and need no key.
