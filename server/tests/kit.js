// What the tests share: a database of their own, the API running against it, a clock they can move, an inbox that
// catches every email, and browsers that keep cookies the way a real one does. Nothing here is used by the server.
//
// TEST_DATABASE_URL must be a PostgreSQL role that may create databases and roles (README.md, "Check it"). Each test
// file gets a new database with an owner role and a plain API role, exactly as README.md sets one up, and drops
// them when it is done.
import { randomBytes, generateKeyPairSync, createSign } from 'node:crypto';
import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import pg from 'pg';
import { accounts, readConfig } from '../accounts.js';
import { migrate } from '../accounts/db.js';
import { codeAt, stepAt } from '../accounts/twostep.js';

const ADMIN = process.env.TEST_DATABASE_URL;
// a secret as the README's command makes one (asked for again in the rare case the start-up check wants another)
const b64 = () => { for (;;) { const k = randomBytes(32).toString('base64'); if (/[0-9]/.test(k)) return k; } };
export const key = b64;
let made = 0, journeys = 0;

// A new, empty database with the two roles, and the addresses to reach it by.
export async function scratch() {
  if (!ADMIN) throw new Error('These tests need PostgreSQL. Set TEST_DATABASE_URL in server/.env: see server/README.md, "Check it".');
  const tag = `bots_t_${Date.now().toString(36)}${randomBytes(3).toString('hex')}_${++made}`, owner = `${tag}_owner`, app = `${tag}_app`, ownerPw = randomBytes(18).toString('hex'), appPw = randomBytes(18).toString('hex');
  const admin = new pg.Client({ connectionString: ADMIN }); await admin.connect();
  try {
    await admin.query(`CREATE ROLE "${owner}" LOGIN PASSWORD '${ownerPw}'`);
    await admin.query(`CREATE ROLE "${app}" LOGIN PASSWORD '${appPw}'`);
    await admin.query(`CREATE DATABASE "${tag}" OWNER "${owner}"`);
    await admin.query(`REVOKE ALL ON DATABASE "${tag}" FROM PUBLIC`);
    await admin.query(`GRANT CONNECT ON DATABASE "${tag}" TO "${app}"`);
  } finally { await admin.end(); }
  const at = (user, pw) => { const u = new URL(ADMIN); u.username = user; u.password = pw; u.pathname = '/' + tag; return u.href; };
  const drop = async () => {
    const c = new pg.Client({ connectionString: ADMIN }); await c.connect();
    try {
      // a connection that has been told to end takes a moment to: cutting it off then is an error nobody is there to catch
      for (let i = 0; i < 100 && (await c.query('SELECT 1 FROM pg_stat_activity WHERE datname = $1', [tag])).rowCount; i++) await new Promise((ok) => setTimeout(ok, 20));
      await c.query(`DROP DATABASE IF EXISTS "${tag}" WITH (FORCE)`); await c.query(`DROP ROLE IF EXISTS "${app}"`); await c.query(`DROP ROLE IF EXISTS "${owner}"`); } finally { await c.end(); }
  };
  return { name: tag, app, ownerUrl: at(owner, ownerPw), appUrl: at(app, appPw), drop };
}

const quiet = { warn() {}, error() {}, log() {} };
export const ORIGIN = 'http://localhost:4321';
export const PASSWORD = 'plum-harbor-quiet-83', PASSWORD2 = 'salt-meadow-lantern-27';
export const LEAKED = 'correct horse battery staple'; // the inbox of leaked passwords the tests use holds this one

// Starts the API on a new database. `t.browser()` gives a browser; `t.mail` is every email sent; `t.tick(ms)` moves the clock.
export async function start(opts = {}) {
  const base = opts.database || (await scratch());
  if (!opts.database) await migrate(base.ownerUrl, base.app);
  const env = { ORIGIN, DATABASE_URL: base.appUrl, PASSWORD_PEPPER: b64(), SECRETS_KEY: b64(), TOKEN_KEY: b64(), LEAKED_PASSWORDS: 'hibp', ...(opts.env || {}), ...(opts.origin ? { ORIGIN: opts.origin } : {}) };
  const t = { base, env, origin: env.ORIGIN, mail: [], time: opts.time || Date.parse('2026-12-23T10:00:00Z'), errors: [], places: new Map() };
  t.tick = (ms) => { t.time += ms; };
  const log = { warn: (...a) => t.errors.push(a.join(' ')), error: (...a) => t.errors.push(a.join(' ')), log() {} };
  t.providers = opts.providers === undefined ? { discord: fakeProvider('discord'), google: fakeProvider('google') } : opts.providers;
  t.config = readConfig(env);
  t.handle = await accounts({
    config: t.config, mail: async (m) => { t.mail.push({ ...m, at: t.time }); if (t.mailFails) throw new Error('no mail today'); },
    providers: t.providers || undefined, leaked: opts.leaked || (async (p) => p === LEAKED), now: () => new Date(t.time), payments: opts.payments, maps: opts.maps || { ask: async () => { throw new Error('the tests ask nobody for a map'); } }, geo: async (ip) => t.places.get(ip) || null, log: opts.loud ? console : log,
  });
  // a second connection, as the owner, for looking at what the API wrote
  const owner = new pg.Pool({ connectionString: base.ownerUrl, max: 2 });
  t.sql = async (text, values = []) => (await owner.query(text, values)).rows;
  t.appSql = async (text, values = []) => { const c = new pg.Client({ connectionString: base.appUrl }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } };
  t.close = async () => { await t.handle.close(); await owner.end(); if (!opts.database) await base.drop(); };
  t.browser = (o) => browser(t, o);
  // the emails to one address, newest last
  t.inbox = (to) => t.mail.filter((m) => m.to.toLowerCase() === to.toLowerCase());
  t.letter = (to) => { const all = t.inbox(to); if (!all.length) throw new Error(`no email was sent to ${to}`); return all.at(-1); };
  t.code = (to) => { const m = /\b(\d{6})\b/.exec(t.letter(to).subject + ' ' + t.letter(to).text); if (!m) throw new Error(`the last email to ${to} has no code: ${t.letter(to).subject}`); return m[1]; };
  t.link = (to) => { const m = /[?&]token=([\w-]+)/.exec(t.letter(to).text); if (!m) throw new Error(`the last email to ${to} has no link`); return m[1]; };
  t.events = async (user) => (await t.sql('SELECT event, detail FROM audit_log WHERE ($1::text IS NULL OR user_id = $1) ORDER BY id', [user || null]));
  t.user = async (name) => (await t.sql('SELECT * FROM users WHERE username_key = $1', [name.toLowerCase()]))[0] || null;

  // ---- whole journeys, for tests that are about something else
  // Signs up by email in a new browser and gives that browser back, logged in.
  t.signup = async (o = {}) => {
    const b = o.browser || t.browser(), i = ++journeys, email = o.email || `person${i}@example.com`, username = o.username || `person_${i}`, password = o.password || PASSWORD;
    must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
    must(await b.post('/auth/verify', { email, code: t.code(email), intent: 'signup' }), 200);
    must(await b.post('/auth/signup', { username, password }), 200);
    Object.assign(b, { email, username, password, id: (await t.user(username)).id });
    return b;
  };
  // Logs an existing person in from another browser.
  t.login = async (who, o = {}) => {
    const b = o.browser || t.browser(o);
    const r = must(await b.post('/auth/login', { login: who.username, password: o.password || who.password }), 200);
    if (r.body.two_step) must(await b.post('/auth/two-step', { code: t.appCode(who) }), 200);
    Object.assign(b, { email: who.email, username: who.username, password: o.password || who.password, id: who.id, secret: who.secret });
    return b;
  };
  // "Confirm it's you" with whatever the account uses.
  t.confirm = async (b) => {
    const s = (await b.get('/me/settings')).body;
    if (s.two_step.on) return must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
    if (s.has_password) return must(await b.post('/me/confirm', { password: b.password }), 204);
    must(await b.post('/me/confirm/code'), 200);
    return must(await b.post('/me/confirm', { code: t.code(b.email) }), 204);
  };
  // Turns two-step login on, and remembers the secret and the recovery codes on the browser.
  t.twoStep = async (b) => {
    await t.confirm(b);
    const s = must(await b.post('/me/two-step'), 200).body; b.secret = unbase32(s.key);
    t.tick(30_000);
    b.codes = must(await b.post('/me/two-step/verify', { code: codeAt(b.secret, stepAt(t.time)) }), 200).body.codes;
    t.tick(30_000); // the code that turned it on is spent: the next one is new
    return b;
  };
  // The code the person's authenticator app shows now. Each call moves the clock on, so no two are the same.
  t.appCode = (who) => { t.tick(30_000); return codeAt(who.secret, stepAt(t.time)); };
  return t;
}

// Throws with the whole answer when the status is not the one expected. Gives the answer back.
export function must(r, status) {
  if (r.status !== status) throw new Error(`expected ${status}, got ${r.status} ${JSON.stringify(r.body)} from ${r.what}`);
  return r;
}

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function unbase32(s) { let bits = ''; for (const ch of s.replace(/=+$/, '')) bits += B32.indexOf(ch.toUpperCase()).toString(2).padStart(5, '0'); return Buffer.from(bits.slice(0, bits.length - (bits.length % 8)).match(/.{8}/g).map((b) => parseInt(b, 2))); }

// Reads a zip by its central directory, checking each file's size and CRC as any unzip program would.
export function unzip(z) {
  const end = z.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])); assert.ok(end >= 0, 'has an end record');
  const count = z.readUInt16LE(end + 10), out = []; let at = z.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    assert.equal(z.readUInt32LE(at), 0x02014b50);
    const method = z.readUInt16LE(at + 10), crc = z.readUInt32LE(at + 16), packed = z.readUInt32LE(at + 20), size = z.readUInt32LE(at + 24), nameLen = z.readUInt16LE(at + 28), extra = z.readUInt16LE(at + 30), comment = z.readUInt16LE(at + 32), local = z.readUInt32LE(at + 42);
    const name = z.toString('utf8', at + 46, at + 46 + nameLen);
    assert.equal(z.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + z.readUInt16LE(local + 26) + z.readUInt16LE(local + 28), raw = z.subarray(start, start + packed), data = method === 8 ? zlib.inflateRawSync(raw) : raw;
    assert.equal(data.length, size); assert.equal(zlib.crc32(data), crc);
    out.push({ name, data: data.toString('utf8') }); at += 46 + nameLen + extra + comment;
  }
  return out;
}

let addresses = 0;
// A browser: it keeps cookies, says where its requests come from, and has an address of its own.
function browser(t, { ip, ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', origin } = {}) {
  const jar = new Map(), b = { jar, ip: ip || `203.0.113.${(++addresses % 250) + 1}`, ua, origin: origin === undefined ? t.origin : origin };
  b.send = async (method, path, body, o = {}) => {
    const headers = { 'user-agent': b.ua, ...(jar.size ? { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } : {}) };
    if (method !== 'GET' && b.origin) headers.origin = b.origin;
    let payload; if (body !== undefined) { headers['content-type'] = 'application/json'; payload = typeof body === 'string' ? body : JSON.stringify(body); }
    Object.assign(headers, o.headers || {}); for (const k in headers) if (headers[k] === null) delete headers[k];
    const res = await t.handle(new Request(t.origin + '/api/v1' + path, { method, headers, body: payload }), { ip: o.ip || b.ip });
    if (!res) return { status: 0, body: null, what: `${method} ${path}`, headers: new Headers() };
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split('; '), i = pair.indexOf('='), name = pair.slice(0, i), value = pair.slice(i + 1);
      b.lastCookies = (b.lastCookies || new Map()).set(name, line);
      if (!value || attrs.some((a) => a === 'Max-Age=0')) jar.delete(name); else jar.set(name, value);
    }
    const type = res.headers.get('content-type') || '', raw = Buffer.from(await res.arrayBuffer());
    return { status: res.status, headers: res.headers, raw, body: type.includes('json') ? JSON.parse(raw.toString()) : null, location: res.headers.get('location'), what: `${method} ${path}`, code: undefined, get error() { return this.body && this.body.error ? this.body.error.code : null; } };
  };
  b.get = (path, o) => b.send('GET', path, undefined, o);
  b.post = (path, body, o) => b.send('POST', path, body, o);
  b.patch = (path, body, o) => b.send('PATCH', path, body, o);
  b.cookie = (name) => jar.get((t.config.secure ? '__Host-bots_' : 'bots_') + name) || null;
  b.setCookie = (name, value) => { const k = (t.config.secure ? '__Host-bots_' : 'bots_') + name; if (value === null) jar.delete(k); else jar.set(k, value); };
  // a second browser holding a copy of this one's cookies: what a thief with the cookie would have
  b.copy = (o) => { const c = browser(t, o); for (const [k, v] of jar) c.jar.set(k, v); return Object.assign(c, { email: b.email, username: b.username, password: b.password, id: b.id, secret: b.secret }); };
  return b;
}

// ---- Discord and Google, played by the tests
// A stand-in for accounts({ providers }): `p.as(person)` says who the next person to arrive is.
export function fakeProvider(name) {
  const people = new Map();
  const p = {
    issuer: name === 'google' ? 'https://accounts.google.com' : 'https://discord.com', asked: [],
    url: (q) => { p.asked.push(q); return `https://${name}.test/authorize?` + new URLSearchParams({ state: q.state, redirect_uri: q.redirect, code_challenge: q.challenge, ...(q.nonce ? { nonce: q.nonce } : {}) }); },
    // gives a code to send back in place of the provider
    as: (person) => { const code = 'code_' + randomBytes(8).toString('hex'); people.set(code, person); return code; },
    identity: async ({ code, verifier, redirect, nonce }) => { p.got = { code, verifier, redirect, nonce }; const person = people.get(code); people.delete(code); if (!person) throw new Error('that code is not one this provider gave'); return { handle: '', email: null, ...person }; },
  };
  return p;
}
// Goes out to a provider and comes back, as the browser would. Gives the answer to the callback.
export async function viaProvider(t, b, provider, person, { intent = 'login', next, start, mangle = (q) => q } = {}) {
  const first = start || (await b.get(`/auth/${provider}?intent=${intent}${next ? '&next=' + encodeURIComponent(next) : ''}`));
  const out = new URL(start ? start.body.url : first.location), state = out.searchParams.get('state');
  const q = mangle({ code: t.providers[provider].as(person), state, iss: t.providers[provider].issuer });
  return b.get(`/auth/${provider}/callback?` + new URLSearchParams(q));
}

// A key pair and a signer for tokens shaped like Google's, for testing the real Google adapter against.
export function tokenMaker(kid = 'test-key-1') {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid, use: 'sig', alg: 'RS256' };
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = (claims, head = { alg: 'RS256', kid, typ: 'JWT' }, signer = privateKey) => { const body = part(head) + '.' + part(claims); return body + '.' + (signer ? createSign('RSA-SHA256').update(body).sign(signer).toString('base64url') : ''); };
  return { jwk, sign, privateKey };
}
export { quiet };
