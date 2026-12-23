// Accounts, login, sessions and account settings: the part of the API in panel/API.md that everything else stands on.
//
// accounts({ config, mail, ... }) gives a handler that takes a web Request and answers with a Response, or null when
// the address is not its own, so it mounts next to blog() in any Node server:
//
//   const handle = await accounts({ config: readConfig(process.env) });
//   const response = await handle(request, { ip });      // ip: the visitor's address, from your server or proxy
//
// SECURITY.md says what this defends against and why each choice was made.
import { readConfig, ConfigError, wanted } from './accounts/config.js';
import { connect, inspect } from './accounts/db.js';
import { keyring, token, pick } from './accounts/secrets.js';
import { Refused, headers, readCookies, cookie, cookieName, readBody, fields, addressKey, cleanIp, clientIp, agent, maskEmail } from './accounts/http.js';
import { passwords, hibp, leakedFile } from './accounts/passwords.js';
import { consoleMail, letters } from './accounts/mail.js';
import { shared } from './accounts/shared.js';
import { authRoutes } from './accounts/auth.js';
import { oauthRoutes, discord, google } from './accounts/oauth.js';
import { meRoutes } from './accounts/me.js';
import { notBuiltRoutes } from './accounts/notbuilt.js';

export { readConfig, ConfigError, wanted, clientIp };

const AT = '/api/v1', MIN = 60_000, DAY = 86_400_000, ID = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
// How long things last. sessions: 14 days without use, 30 days in all (SECURITY.md, "Sessions").
export const TIMES = {
  idle: 14 * DAY, total: 30 * DAY, grace: 10_000, seen: MIN,
  code: 10 * MIN, link: 15 * MIN, resend: 30_000, tries: 5,
  pendingSignup: 30 * MIN, pendingLogin: 10 * MIN, oauth: 10 * MIN,
  confirm: 10 * MIN, confirmOnce: MIN, twoStepSetup: 15 * MIN,
  nameHold: 30 * DAY, nameChange: 14 * DAY, deletion: 14 * DAY, device: 365 * DAY,
};
// Limits: [tries, in this many seconds, then wait this long, doubling up to this long]. `who` is what each is counted against.
export const RULES = {
  address: [300, 60, 30, 600],       // every request from one address
  codeAddress: [10, 600, 60, 3600],  // emails asked for, by address
  codeEmail: [5, 3600, 300, 3600],   // emails asked for, to one email address
  verifyAddress: [30, 600, 60, 3600],
  loginAddress: [30, 600, 60, 3600],
  loginAccount: [10, 3600, 30, 3600], // wrong passwords for one account from browsers it has never logged in on
  loginDevice: [10, 3600, 30, 3600],  // and from one browser it has
  twoStepAccount: [10, 3600, 30, 3600],
  twoStepDevice: [10, 3600, 30, 3600],
  nameAddress: [60, 60, 30, 600],
  signupAddress: [10, 3600, 300, 3600],
  oauthAddress: [30, 600, 60, 3600],
  confirm: [5, 600, 30, 3600],        // wrong passwords and codes inside one session. 20 in all end the session (me.js)
  emailChange: [10, 3600, 300, 3600],
  exportAccount: [5, 3600, 300, 3600],
};
const slowDown = (seconds) => seconds < 90 ? 'Too many tries. Wait a minute, then try again.' : `Too many tries. Wait ${Math.ceil(seconds / 60)} minutes, then try again.`;

export async function accounts({ config, mail, providers, leaked, now = () => new Date(), geo = async () => null, log = console, db: givenDb } = {}) {
  const cfg = config || readConfig();
  if (!mail && cfg.secure) throw new ConfigError('The accounts API will not start:\n  - no email sender. accounts({ mail }) needs one on a real site: the built-in one prints codes to the log.\nSee server/README.md.');
  const db = givenDb || connect(cfg.databaseUrl);
  try { await inspect(db); } catch (e) { if (!givenDb) await db.end().catch(() => {}); throw e; }
  const { hash, seal, open } = keyring(cfg.tokenKey, cfg.secretsKey);
  const pw = passwords({ pepper: cfg.pepper, oldPeppers: cfg.oldPeppers, leaked: leaked || (cfg.leaked === 'hibp' ? hibp({ log: (m) => log.warn(m) }) : cfg.leaked.startsWith('file:') ? leakedFile(cfg.leaked.slice(5)) : async () => false) });
  await pw.ready;
  const post = mail || consoleMail(), letter = letters(cfg.origin), HEAD = headers(cfg.secure);
  const given = providers || {};
  const idps = { discord: given.discord || (cfg.discord ? discord(cfg.discord, { agent: `DiscordBot (${cfg.origin}, 1)` }) : null), google: given.google || (cfg.google ? google(cfg.google) : null) };

  // ---- shared by every route
  // Sends an email without making the request wait for it, so how long an answer takes says nothing about who has an account.
  const send = (to, message) => { if (!to) return; const failed = (e) => log.error(`mail: could not send "${message.subject.replace(/\d{6}/, '******')}" to ${maskEmail(to)} (${e && e.name})`); try { const p = post({ to, ...message }); if (p && p.catch) p.catch(failed); } catch (e) { failed(e); } };
  // The audit record: what happened, to which account, from where. Never a password, code, token or whole email address.
  const audit = (q, c, event, { user = null, session = null, ...detail } = {}) => q('INSERT INTO audit_log (at, event, user_id, session_id, ip, detail) VALUES ($1, $2, $3, $4, $5, $6)', [c.now, event, user, session, cleanIp(c.ip), JSON.stringify(detail)]);

  // Takes one try from a limit, or refuses with 429. The count is kept in the database and taken before the work is
  // done, so tries sent at the same moment cannot all get through. A try that turns out right is given back.
  async function take(c, rule, who, account = c.user ? c.user.id : null) {
    const [most, per, wait, longest] = RULES[rule], key = hash('limit', rule, who);
    const r = await db.q.one('SELECT take_limit($1, $2, make_interval(secs => $3), make_interval(secs => $4), make_interval(secs => $5), $6) AS wait', [key, most, per, wait, longest, c.now]);
    if (r.wait === 0) return key;
    if (r.wait > 0) await audit(db.q, c, 'limit_reached', { rule, user: account });
    throw new Refused(429, 'slow_down', slowDown(Math.abs(r.wait)), { retry: Math.abs(r.wait) });
  }
  const giveBack = (key) => db.q('UPDATE limits SET used = greatest(used - 1, 0) WHERE key = $1', [key]);

  // Has this browser logged in to this account before? (A long-lived cookie says so; see devices in the migration.)
  const deviceHash = (c) => { const d = c.cookie('device'); return d && /^[\w-]{20,64}$/.test(d) ? hash('device', d) : null; };
  const known = async (c, userId) => { const h = deviceHash(c); return !!(await db.q.one('SELECT 1 AS yes FROM devices WHERE token_hash = $1 AND user_id = $2', [h || Buffer.alloc(0), userId || ''])); };

  // Logs this browser in: a new session with a new cookie, whatever it had before.
  async function logIn(q, c, user, via, { first = false } = {}) {
    const before = c.cookie('session'); if (before) await q('DELETE FROM sessions WHERE token_hash = $1 OR old_token_hash = $1', [hash('session', before)]);
    const t = token(), id = 'ses_' + pick(ID, 12), a = agent(c.ua);
    let where = null; try { where = await geo(c.ip); } catch { where = null; }
    await q(`INSERT INTO sessions (id, user_id, token_hash, created_at, last_active_at, expires_at, method, ip, user_agent, kind, browser, os, location)
             VALUES ($1, $2, $3, $4, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [id, user.id, hash('session', t), c.now, new Date(+c.now + TIMES.total), via, cleanIp(c.ip), String(c.ua || '').slice(0, 400), a.kind, a.browser, a.os, where ? JSON.stringify(where) : null]);
    await q('DELETE FROM sessions WHERE user_id = $1 AND id NOT IN (SELECT id FROM sessions WHERE user_id = $1 ORDER BY last_active_at DESC LIMIT 30)', [user.id]);
    c.setCookie('session', t, TIMES.total / 1000);
    let d = c.cookie('device'); if (!d || !/^[\w-]{20,64}$/.test(d)) d = token();
    const seen = await q.one('SELECT 1 AS yes FROM devices WHERE token_hash = $1 AND user_id = $2', [hash('device', d), user.id]);
    await q('INSERT INTO devices (token_hash, user_id, seen_at) VALUES ($1, $2, $3) ON CONFLICT (token_hash, user_id) DO UPDATE SET seen_at = EXCLUDED.seen_at', [hash('device', d), user.id, c.now]);
    await q('DELETE FROM devices WHERE user_id = $1 AND token_hash NOT IN (SELECT token_hash FROM devices WHERE user_id = $1 ORDER BY seen_at DESC LIMIT 20)', [user.id]);
    c.setCookie('device', d, TIMES.device / 1000);
    for (const n of ['pending', 'login', 'code']) if (c.cookie(n)) c.dropCookie(n);
    await audit(q, c, first ? 'signup' : 'login', { user: user.id, session: id, via, new_device: !seen });
    if (!seen && !first) send(user.email, letter.newDevice({ browser: a.browser, os: a.os, when: c.now.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' }));
    c.session = { id, user_id: user.id, fresh: true, created_at: c.now, confirmed_at: null, expires_at: new Date(+c.now + TIMES.total) }; c.user = user;
    return id;
  }
  // A new cookie for the same session, after anything that changes what it may do. The old one works for a few
  // seconds more, for requests already on their way, but never counts as confirmed.
  async function rotate(q, c) {
    const t = token();
    await q('UPDATE sessions SET token_hash = $2, old_token_hash = token_hash, old_token_until = $3 WHERE id = $1', [c.session.id, hash('session', t), new Date(+c.now + TIMES.grace)]);
    c.setCookie('session', t, Math.max(1, (+new Date(c.session.expires_at) - +c.now) / 1000));
  }
  async function findSession(c) {
    const t = c.cookie('session'); if (!t || !/^[\w-]{20,64}$/.test(t)) return false;
    const h = hash('session', t), s = await db.q.one('SELECT s.*, (s.token_hash = $1) AS fresh FROM sessions s WHERE s.token_hash = $1 OR (s.old_token_hash = $1 AND s.old_token_until > $2)', [h, c.now]);
    if (!s) return false;
    if (s.expires_at <= c.now || +s.last_active_at + TIMES.idle <= +c.now) { await db.q('DELETE FROM sessions WHERE id = $1', [s.id]); await audit(db.q, c, 'session_expired', { user: s.user_id, session: s.id }); return false; }
    const user = await db.q.one('SELECT * FROM users WHERE id = $1', [s.user_id]); if (!user) return false;
    if (+c.now - +s.last_active_at > TIMES.seen) await db.q('UPDATE sessions SET last_active_at = $2 WHERE id = $1', [s.id, c.now]);
    c.session = s; c.user = user; return true;
  }

  // "Confirm it's you". 'window': confirmed in the last 10 minutes. 'once': confirmed in the last minute, and not
  // yet used for anything; the database gives it out one time only, whatever arrives at the same moment.
  const methodFor = (u) => (u.two_step_secret ? 'app' : u.password_hash ? 'password' : 'email');
  const confirmFirst = (c) => new Refused(403, 'confirm_first', "Confirm it's you first.", { method: methodFor(c.user) });
  async function needConfirm(c, how, q = db.q) {
    const s = c.session, u = c.user;
    if (!s.fresh) throw confirmFirst(c);
    // An account with no password, no two-step login and no email (it came with Discord and gave none) has nothing
    // to confirm with. For it, having just logged in is the check.
    if (!u.two_step_secret && !u.password_hash && !u.email) { if (+c.now - +s.created_at > TIMES.confirm) throw confirmFirst(c); return; }
    if (how === 'once') { if (!(await q.one('UPDATE sessions SET confirm_once_until = NULL WHERE id = $1 AND confirm_once_until > $2 RETURNING id', [s.id, c.now]))) throw confirmFirst(c); }
    else if (!s.confirmed_at || +c.now - +s.confirmed_at > TIMES.confirm) throw confirmFirst(c);
  }

  const routes = [];
  // on('POST /me/email', { body, auth }, fn). auth: 'session' (the default), 'maybe' or 'none'. body: the fields it takes.
  // A path that ends in /* takes everything under it that no other route does.
  const on = (what, opts, fn) => { const [method, path] = what.split(' '), parts = path.split('/').filter(Boolean), rest = parts.at(-1) === '*'; routes.push({ method, parts: rest ? parts.slice(0, -1) : parts, rest, fn, auth: opts.auth || 'session', body: opts.body || null }); };
  const app = { cfg, db, hash, seal, open, pw, send, letter, audit, take, giveBack, known, deviceHash, logIn, rotate, needConfirm, methodFor, on, idps, log, TIMES, ID };
  shared(app); authRoutes(app); oauthRoutes(app); meRoutes(app); notBuiltRoutes(app);
  const mine = new Set(routes.map((r) => r.parts[0]));

  const answer = (c, status, body, extra = {}) => {
    const h = new Headers({ ...HEAD, ...extra });
    for (const s of c.out) h.append('set-cookie', s);
    if (body === null || body === undefined) return new Response(null, { status, headers: h });
    if (body instanceof Uint8Array) return new Response(body, { status, headers: h });
    h.set('content-type', 'application/json; charset=utf-8');
    return new Response(JSON.stringify(body), { status, headers: h });
  };

  async function handle(req, info = {}) {
    let url; try { url = new URL(req.url); } catch { return null; }
    if (url.pathname !== AT && !url.pathname.startsWith(AT + '/')) return null;
    let parts; try { parts = url.pathname.slice(AT.length).split('/').filter(Boolean).map(decodeURIComponent); } catch { parts = ['']; }
    if (!mine.has(parts[0])) return null;
    const cookies = readCookies(req.headers.get('cookie')), ip = info.ip || null;
    const c = {
      req, url, ip, who: addressKey(ip), ua: req.headers.get('user-agent') || '', now: now(), out: [], later: [], params: {}, body: {}, session: null, user: null,
      cookie: (name) => cookies.get(cookieName(cfg.secure, name)) || null,
      setCookie(name, value, seconds) { this.out = this.out.filter((s) => !s.startsWith(cookieName(cfg.secure, name) + '=')); this.out.push(cookie(cfg.secure, name, value, seconds)); },
      dropCookie(name) { this.setCookie(name, '', 0); },
      redirect(to) { return answer(this, 303, null, { location: to }); },
      file(bytes, type, name) { return answer(this, 200, bytes, { 'content-type': type, 'content-disposition': `attachment; filename="${name}"` }); },
    };
    try {
      const starts = (r) => r.parts.every((p, i) => p.startsWith(':') || p === parts[i]);
      let fits = routes.filter((r) => !r.rest && r.parts.length === parts.length && starts(r));
      if (!fits.length) fits = routes.filter((r) => r.rest && r.parts.length < parts.length && starts(r));
      if (!fits.length) throw new Refused(404, 'not_found', 'There is nothing here.');
      const route = fits.find((r) => r.method === req.method);
      if (!route) throw new Refused(405, 'not_allowed', 'Not that way.', { allow: [...new Set(fits.map((r) => r.method))].join(', ') });
      route.parts.forEach((p, i) => { if (p.startsWith(':')) c.params[p.slice(1)] = parts[i]; });
      await take(c, 'address', c.who);
      if (req.method !== 'GET') {
        // A change must come from our own pages. The browser says where a request came from, and another site cannot fake it.
        const from = req.headers.get('origin'), site = req.headers.get('sec-fetch-site');
        if ((site && site !== 'same-origin') || (from ? from !== cfg.origin : site !== 'same-origin')) { await audit(db.q, c, 'other_site_refused', {}); throw new Refused(403, 'other_site', `That came from another site. Open ${cfg.origin} and try again.`); }
      }
      if (route.auth !== 'none' && !(await findSession(c)) && route.auth === 'session') throw new Refused(401, 'signed_out', 'Log in to go on.');
      // only now is anything the request carries read: JSON, of a sensible size, with the fields this endpoint takes and no others
      if (req.method !== 'GET' && route.body !== 'any') c.body = fields(await readBody(req), route.body || {});
      const r = await route.fn(c);
      for (const f of c.later) f(); // emails about a change go out once the change has really been made
      if (r instanceof Response) return r;
      return r === undefined || r === null ? answer(c, 204, null) : answer(c, 200, r);
    } catch (e) {
      if (e instanceof Refused) { const { retry, allow, ...more } = e.more || {}; return answer(c, e.status, { error: { code: e.code, message: e.message, ...more } }, { ...(retry ? { 'retry-after': String(retry) } : {}), ...(allow ? { allow } : {}) }); }
      // ours to fix: say so, and keep what went wrong to ourselves
      log.error('api:', req.method, parts.slice(0, 2).join('/'), e && (e.code || e.name), e && String(e.message).slice(0, 200));
      return answer(c, 500, { error: { code: 'broken', message: 'Something went wrong on our side. Try again.' } });
    }
  }

  // Clears out what has run its course, and deletes accounts whose time is up. Run it every hour or so.
  handle.sweep = async (at = now()) => {
    const due = await db.q('SELECT id FROM users WHERE deletes_at <= $1', [at]), c = { now: at, ip: null };
    for (const { id } of due) await db.tx(async (q) => {
      const u = await q.one('SELECT id FROM users WHERE id = $1 AND deletes_at <= $2 FOR UPDATE', [id, at]); if (!u) return;
      // the name stays out of reach for a while, so nobody can pass for the person who had it
      await q('UPDATE usernames SET user_id = NULL, held_until = $2 WHERE user_id = $1 AND held_until IS NULL', [id, new Date(+at + TIMES.nameHold)]);
      await q('DELETE FROM users WHERE id = $1', [id]);
      await audit(q, c, 'account_deleted', { user: id });
    });
    await db.q('DELETE FROM sessions WHERE expires_at <= $1 OR last_active_at <= $2', [at, new Date(+at - TIMES.idle)]);
    await db.q('DELETE FROM email_codes WHERE code_until <= $1 AND (token_until IS NULL OR token_until <= $1)', [at]);
    for (const t of ['pending_signups', 'pending_logins', 'oauth_states']) await db.q(`DELETE FROM ${t} WHERE expires_at <= $1`, [at]);
    await db.q('DELETE FROM usernames WHERE held_until <= $1', [at]);
    await db.q('DELETE FROM devices WHERE seen_at <= $1', [new Date(+at - TIMES.device)]);
    await db.q("DELETE FROM limits WHERE touched_at <= $1 AND (blocked_until IS NULL OR blocked_until <= $2)", [new Date(+at - 2 * DAY), at]);
    await db.q("UPDATE users SET two_step_setup = NULL, two_step_setup_at = NULL WHERE two_step_setup_at <= $1", [new Date(+at - TIMES.twoStepSetup)]);
    return { deleted: due.length };
  };
  handle.close = () => db.end();
  handle.routes = routes.map((r) => ({ method: r.method, path: '/' + r.parts.join('/') + (r.rest ? '/*' : ''), auth: r.auth }));
  return handle;
}
