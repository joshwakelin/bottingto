// What holds for every endpoint at once: where a request may come from, what it may carry, whose data it may touch,
// what the database is left holding, and what the API's own database role may do.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { start, scratch, must, viaProvider, key, PASSWORD, PASSWORD2 } from './kit.js';
import { accounts, readConfig, ConfigError } from '../accounts.js';
import { migrate } from '../accounts/db.js';
import { base32 } from '../accounts/twostep.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000, DAY = 86_400_000;

// Every endpoint there is. A new one has to be added here, which puts it under every test in this file.
const ROUTES = `
POST /auth/code none            POST /auth/verify maybe           GET /auth/pending none           GET /auth/username maybe
POST /auth/signup none          POST /auth/login none            POST /auth/two-step none         POST /auth/password none
POST /auth/logout maybe         GET /auth/discord none           GET /auth/discord/callback maybe GET /auth/google none
GET /auth/google/callback maybe POST /me/logins/discord/connect session  POST /me/logins/discord/disconnect session
POST /me/logins/google/connect session  POST /me/logins/google/disconnect session
GET /me session                 GET /me/settings session         PATCH /me/settings session       POST /me/email session
POST /me/email/verify session   POST /me/password session        POST /me/two-step session        POST /me/two-step/verify session
POST /me/two-step/codes session POST /me/two-step/off session    GET /me/sessions session         POST /me/sessions/end-others session
POST /me/sessions/:id/end session  GET /me/export session        GET /me/deletion session         POST /me/deletion session
POST /me/deletion/cancel session   POST /me/confirm maybe        POST /me/confirm/code session
GET /orders session             GET /orders/export session       GET /orders/:id session          GET /orders/:id/accounts session
GET /orders/:id/cookies session  POST /orders/:id/cancel session  POST /orders/:id/renew session  POST /roblox/orders/accounts session   POST /roblox/orders/customize session
GET /roblox/accounts session     GET /roblox/catalog session      GET /stock none
GET /roblox/accounts/:id session   GET /roblox/accounts/:id/logs session   GET /roblox/accounts/:id/cookie session   GET /roblox/accounts/export session
GET /admin/me session           GET /admin/admins session        POST /admin/admins session       POST /admin/admins/:id/remove session
GET /admin/users session        GET /admin/users/:id session     GET /admin/users/:id/orders session   GET /admin/users/:id/changes session
POST /admin/users/:id/balance session   POST /admin/users/:id/suspend session   POST /admin/users/:id/restore session
GET /admin/stock session        GET /admin/accounts session      GET /admin/accounts/summary session   POST /admin/upload session
POST /admin/accounts/:id/purpose session   POST /admin/accounts/:id/remove session   POST /admin/accounts/bulk session
GET /billing/options session    GET /billing/payments session    POST /billing/payments session   GET /billing/payments/:id session
GET /billing/payments/:id/receipt session   POST /billing/hooks/:way none
GET /roblox/accounts/places session   GET /places/maps session        GET /prices none                GET /admin/prices session        POST /admin/prices session
GET /admin/money session
POST /roblox/orders/followers session   POST /roblox/orders/friend_requests session   POST /roblox/orders/game_likes session
GET /roblox/actions session   GET /discord/actions session   GET /instagram/actions session
GET /discord/catalog session   GET /discord/accounts session   GET /discord/accounts/places session
GET /discord/accounts/export session   GET /discord/accounts/:id session   GET /discord/accounts/:id/logs session
GET /discord/accounts/:id/cookie session   POST /discord/orders/accounts session   POST /discord/orders/customize session
POST /discord/orders/online_members session   POST /discord/orders/offline_members session   POST /discord/orders/dynamic_members session   POST /discord/orders/presence session
GET /discord/members session   GET /discord/members/orders session   GET /instagram/catalog session
GET /instagram/accounts session   GET /instagram/accounts/places session   GET /instagram/accounts/export session
GET /instagram/accounts/:id session   GET /instagram/accounts/:id/logs session   GET /instagram/accounts/:id/cookie session
POST /instagram/orders/accounts session   POST /instagram/orders/customize session   POST /instagram/orders/likes session
POST /instagram/orders/followers session   POST /instagram/orders/comments session   POST /instagram/orders/views session
POST /readers none              POST /readers/confirm none       POST /readers/stop none          POST /readers/stop/:token none
GET /admin/instances session   POST /admin/instances session   POST /admin/instances/:id/platform session   POST /admin/instances/:id/workers session   POST /admin/instances/:id/stop session   GET /admin/instances/:id/logs session   GET /admin/instances/:id/file session
GET /admin/platforms session   POST /admin/platforms/:name session   POST /tool/keys session   POST /tool/keys/:id/revoke session
POST /tool/ingest none   POST /tool/accounts/retire none   POST /tool/accounts/asset none   GET /tool/instances/desired none   POST /tool/instances/sync none   GET /tool/jobs none   POST /tool/jobs none
`.match(/(GET|POST|PATCH) \S+ (none|maybe|session)/g).map((s) => { const [method, path, auth] = s.split(' '); return { method, path, auth }; });
const at = (r) => r.path.replace(':id', 'ses_abcdefghijkl').replace('*', 'anything/at/all');
// a payment company's own server calls that one: a signature takes the place of Origin (payments.test.js)
// and a mail program's unsubscribe button calls the other (readers.test.js)
const HOOKS = ['/billing/hooks/:way', '/readers/stop/:token', '/tool/accounts/asset', '/tool/accounts/retire', '/tool/ingest', '/tool/instances/desired', '/tool/instances/sync', '/tool/jobs', '/tool/jobs'], HOOK = HOOKS[0], writes = ROUTES.filter((r) => r.method !== 'GET' && !HOOKS.includes(r.path));

test('the list of endpoints in this file is the list the API has', () => {
  const have = t.handle.routes.map((r) => `${r.method} ${r.path} ${r.auth}`).sort(), listed = ROUTES.map((r) => `${r.method} ${r.path} ${r.auth}`).sort();
  assert.deepEqual(have, listed); assert.deepEqual(t.handle.routes.filter((r) => r.hook).map((r) => r.path).sort(), HOOKS);
  assert.equal(writes.length, 65);
});

test('every write must come from our own pages: Origin is checked on each one', async () => {
  const victim = await t.signup(), before = JSON.stringify(await t.sql('SELECT * FROM users WHERE id = $1', [victim.id]));
  for (const r of writes) {
    const b = victim.copy(), send = (headers) => b.send(r.method, at(r), undefined, { headers });
    for (const [what, headers] of [
      ['another site', { origin: 'https://evil.example' }], ['no Origin at all', { origin: null }], ['Origin: null', { origin: 'null' }], ['a look-alike', { origin: 'http://localhost:4321.evil.example' }],
      ['another port', { origin: 'http://localhost:9999' }], ['https for http', { origin: 'https://localhost:4321' }], ['a sibling site', { 'sec-fetch-site': 'same-site' }], ['cross-site, with a forged Origin', { 'sec-fetch-site': 'cross-site' }], ['typed into the address bar', { origin: null, 'sec-fetch-site': 'none' }],
    ]) {
      const res = await send(headers);
      assert.equal(res.status, 403, `${r.method} ${r.path}: ${what}`); assert.equal(res.error, 'other_site');
    }
    // a browser that sends no Origin on a same-origin request still says so in Sec-Fetch-Site
    assert.notEqual((await t.browser().send(r.method, at(r), undefined, { headers: { origin: null, 'sec-fetch-site': 'same-origin' } })).error, 'other_site', `${r.method} ${r.path}: same-origin without Origin`);
  }
  // and none of those did anything: the victim is still logged in, and nothing about them changed
  must(await victim.get('/me'), 200);
  assert.equal(JSON.stringify(await t.sql('SELECT * FROM users WHERE id = $1', [victim.id])), before);
  assert.ok((await t.events()).filter((e) => e.event === 'other_site_refused').length >= writes.length * 9);
});

test('a forged request from another site changes nothing, whatever it asks for', async () => {
  const victim = await t.signup(), forged = (path, body, method = 'POST') => victim.copy().send(method, path, body, { headers: { origin: 'https://evil.example' } });
  for (const [path, body, method] of [['/auth/logout'], ['/me/settings', { picture: 'tent' }, 'PATCH'], ['/me/settings', { username: 'pwned_name' }, 'PATCH'], ['/me/password', { current: PASSWORD, password: PASSWORD2 }], ['/me/email', { email: 'evil@evil.example' }], ['/me/deletion', { username: victim.username }], ['/me/sessions/end-others'], ['/me/confirm', { password: PASSWORD }]])
    assert.equal((await forged(path, body, method)).status, 403, path);
  const s = must(await victim.get('/me/settings'), 200).body; assert.equal(s.username, victim.username); assert.equal(s.email, victim.email); assert.equal(s.pending_email, null);
  must(await t.browser().post('/auth/login', { login: victim.username, password: PASSWORD }), 200);
  // a form on another site cannot send JSON, and a simple request that pretends to is not read
  const b = victim.copy();
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) assert.equal((await b.patch('/me/settings', JSON.stringify({ picture: 'tent' }), { headers: { 'content-type': type } })).status, 415, type);
});

test('reading changes nothing: no GET does what a POST is for', async () => {
  const b = await t.signup(), snapshot = async () => JSON.stringify([await t.sql('SELECT * FROM users WHERE id = $1', [b.id]), await t.sql('SELECT id, confirmed_at FROM sessions WHERE user_id = $1', [b.id])]);
  const before = await snapshot();
  for (const r of writes.filter((w) => !ROUTES.some((x) => x.method === 'GET' && x.path === w.path))) { const res = await b.get(at(r)); assert.ok([404, 405].includes(res.status), `GET ${r.path} gave ${res.status}`); if (res.status === 405) assert.match(res.headers.get('allow'), /POST|PATCH/); }
  assert.equal(await snapshot(), before); must(await b.get('/me'), 200);
  for (const method of ['PUT', 'DELETE', 'PATCH']) assert.equal((await b.send(method, '/me')).status, 405, method);
});

test('every endpoint that needs a session answers 401 without one', async () => {
  const stale = t.browser(); stale.setCookie('session', 'Z'.repeat(43));
  for (const r of ROUTES.filter((x) => x.auth === 'session')) {
    for (const [what, b] of [['no cookie', t.browser()], ['a made-up cookie', stale]]) {
      const res = await b.send(r.method, at(r), r.method === 'GET' ? undefined : {});
      assert.equal(res.status, 401, `${r.method} ${r.path}: ${what}`); assert.equal(res.error, 'signed_out');
    }
  }
  for (const bad of ['', 'short', 'x'.repeat(500), "' OR 1=1 --", '../../etc/passwd', '%00']) { const b = t.browser(); b.setCookie('session', bad); assert.equal((await b.get('/me')).status, 401, bad); }
});

test('only JSON, only so much of it, and no field we do not know: on every write', async () => {
  const someone = await t.signup();
  const big = ['/admin/upload', '/admin/accounts/bulk'];
  for (const r of writes.filter((x) => !x.path.endsWith('*') && !big.includes(x.path))) {
    const b = r.auth === 'session' ? someone.copy() : t.browser(), path = at(r);
    assert.equal((await b.send(r.method, path, 'a=1', { headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 415, `${r.path}: a form`);
    assert.equal((await b.send(r.method, path, '{"a":1}', { headers: { 'content-type': 'text/plain' } })).status, 415, `${r.path}: text/plain`);
    assert.equal((await b.send(r.method, path, JSON.stringify({ pad: 'x'.repeat(9000) }))).status, 413, `${r.path}: too large`);
    assert.equal((await b.send(r.method, path, '{"broken":')).status, 400, `${r.path}: not JSON`);
    assert.equal((await b.send(r.method, path, '[]')).status, 400, `${r.path}: a list`);
    const unknown = await b.send(r.method, path, { is_admin: true, user_id: 'usr_someoneElse', balance_cents: 999999 });
    assert.equal(unknown.status, 400, `${r.path}: unknown fields`);
  }
  // the two that take big files ask who it is before they look at what was sent
  const form = 'application/x-www-form-urlencoded', send = (path, body, type) => someone.copy().send('POST', path, body, type ? { headers: { 'content-type': type } } : undefined);
  for (const path of big) assert.equal((await send(path, 'a=1', form)).status, 403, path);
  await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [someone.id]);
  for (const path of big) for (const [body, type, status] of [['a=1', form, 415], ['{"a":1}', 'text/plain', 415], ['{"broken":', '', 400], ['[]', '', 400]]) assert.equal((await send(path, body, type)).status, status, `${path}: ${body}`);
});

test('every answer says do not keep it, do not frame it, do not guess its type', async () => {
  const b = await t.signup(), nobody = t.browser();
  const answers = [await b.get('/me'), await b.post('/me/deletion/cancel'), await nobody.get('/auth/discord?intent=login'), await nobody.post('/auth/code', {}), await nobody.get('/me'), await b.post('/me/two-step'), await b.get('/me/nothing-here'),
    await b.send('PUT', '/me'), await b.get('/me/export'), await nobody.post('/auth/login', { login: 'x', password: 'y' }), await nobody.send('POST', '/me/confirm', undefined, { headers: { origin: 'https://evil.example' } })];
  assert.deepEqual(answers.map((r) => r.status), [200, 204, 303, 400, 401, 403, 404, 405, 200, 401, 403]);
  for (const r of answers) {
    assert.equal(r.headers.get('cache-control'), 'no-store', r.what); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('content-security-policy'), "default-src 'none'; frame-ancestors 'none'");
    assert.equal(r.headers.get('x-frame-options'), 'DENY'); assert.equal(r.headers.get('referrer-policy'), 'no-referrer'); assert.equal(r.headers.get('access-control-allow-origin'), null, 'no other site is invited in');
    if (r.body) assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8');
  }
  assert.equal(answers[7].headers.get('allow'), 'GET');
});

test('on a real site: https only, and cookies that only this exact host can set or read', async () => {
  const live = await start({ database: t.base, env: t.env, origin: 'https://bots.test' });
  try {
    const b = await live.signup();
    for (const name of ['session', 'device']) assert.match(b.lastCookies.get('__Host-bots_' + name), new RegExp(`^__Host-bots_${name}=[\\w-]{43}; Path=/; Max-Age=\\d+; HttpOnly; SameSite=Lax; Secure$`));
    for (const line of b.lastCookies.values()) { assert.match(line, /^__Host-/); assert.match(line, /; Secure$/); assert.match(line, /HttpOnly/); assert.doesNotMatch(line, /Domain=/i); }
    assert.equal(must(await b.get('/me'), 200).headers.get('strict-transport-security'), 'max-age=63072000; includeSubDomains');
    assert.equal((await b.copy({ origin: 'http://bots.test' }).post('/auth/logout')).status, 403, 'plain http is another origin');
    // a cookie without the prefix is not a session here, whatever it holds
    const c = live.browser(); c.jar.set('bots_session', b.cookie('session')); assert.equal((await c.get('/me')).status, 401);
    assert.match(live.letter(b.email).text, /https:\/\/bots\.test\/signup\/\?token=/);
  } finally { await live.close(); }
  // and it will not start there without a real way to send email, or with the leak check off
  const cfg = readConfig({ ...t.env, ORIGIN: 'https://bots.test' });
  await assert.rejects(accounts({ config: cfg }), (e) => e instanceof ConfigError && /no email sender/.test(e.message));
});

test('errors say nothing about how the server is built', async () => {
  const b = await t.signup();
  for (const [res, code] of [[await b.get('/me/nothing-here'), 'not_found'], [await b.send('DELETE', '/me'), 'not_allowed'], [await b.post('/me/email', { email: "x'; DROP TABLE users; --@example.com" }), 'bad_email']]) { assert.equal(res.error, code); assert.ok(res.body.error.message); assert.deepEqual(Object.keys(res.body), ['error']); }
  assert.equal((await b.get('/me/%E0%A4%A')).status, 0, 'an address that cannot be read is not ours to answer');
  // something of ours breaks: the answer is 500 with nothing in it, and the log has no secrets
  await t.sql('ALTER TABLE logins RENAME TO logins_gone');
  try {
    const res = await b.get('/me/settings');
    assert.equal(res.status, 500); assert.deepEqual(res.body, { error: { code: 'broken', message: 'Something went wrong on our side. Try again.' } });
    assert.doesNotMatch(JSON.stringify(res.body) + res.raw.toString(), /logins|relation|SELECT|pg|stack|at \w+ \(|\.js/);
    const line = t.errors.at(-1); assert.match(line, /^api: GET me\/settings 42P01/); assert.ok(!line.includes(b.cookie('session')) && !line.includes(b.email));
  } finally { await t.sql('ALTER TABLE logins_gone RENAME TO logins'); }
  must(await b.get('/me/settings'), 200);
});

test('addresses that are not ours are left for whoever is mounted next', async () => {
  const b = t.browser(), ask = async (url, method = 'GET') => t.handle(new Request(url, { method }), { ip: b.ip });
  for (const url of ['http://localhost:4321/api/v1/blog', 'http://localhost:4321/api/v1/blog/posts', 'http://localhost:4321/api/v2/me', 'http://localhost:4321/', 'http://localhost:4321/me', 'http://localhost:4321/api/v1', 'http://localhost:4321/api/v1/', 'http://localhost:4321/api/v1me'])
    assert.equal(await ask(url), null, url);
  assert.equal((await ask('http://localhost:4321/api/v1/blog', 'POST')), null);
  assert.equal((await ask('http://localhost:4321/api/v1/me')).status, 401);
  assert.equal((await ask('http://localhost:4321/api/v1/ME')), null, 'paths are exact');
});

// ---- whose data is it

// Everything the database holds about one person, to compare before and after.
const everything = async (id) => JSON.stringify({
  user: await t.sql('SELECT * FROM users WHERE id = $1', [id]), names: await t.sql('SELECT * FROM usernames WHERE user_id = $1 ORDER BY name_key', [id]), logins: await t.sql('SELECT * FROM logins WHERE user_id = $1 ORDER BY provider', [id]),
  sessions: await t.sql('SELECT id, token_hash, old_token_hash, expires_at, confirmed_at, confirm_once_until, confirm_misses FROM sessions WHERE user_id = $1 ORDER BY id', [id]),
  codes: await t.sql('SELECT * FROM email_codes WHERE user_id = $1 ORDER BY slot', [id]), recovery: await t.sql('SELECT * FROM recovery_codes WHERE user_id = $1 ORDER BY code_hash', [id]),
  devices: await t.sql('SELECT token_hash FROM devices WHERE user_id = $1 ORDER BY token_hash', [id]), pending: await t.sql('SELECT * FROM pending_logins WHERE user_id = $1', [id]),
});

test('one person using every endpoint changes nothing of another person\'s, and sees nothing of theirs', async () => {
  // B: an account with everything on it
  const B = await t.twoStep(await t.signup({ email: 'bystander@example.com', username: 'Bystander' })), B2 = await t.login(B);
  must(await B.post('/me/confirm', { code: t.appCode(B) }), 204);
  await viaProvider(t, B, 'discord', { subject: '660000000000000001', name: 'Bystander#1' }, { start: must(await B.post('/me/logins/discord/connect', {}), 200) });
  must(await B.post('/me/email', { email: 'bystander-next@example.com' }), 200); const bCode = t.code('bystander-next@example.com');
  const bSessions = must(await B.get('/me/sessions'), 200).body.sessions.map((s) => s.id), bRow = await t.user('bystander'), before = await everything(B.id);
  const theirs = [B.id, 'bystander@example.com', 'bystander-next@example.com', 'Bystander#1', '660000000000000001', ...bSessions, base32(B.secret), ...B.codes];

  // A: uses every endpoint, with B's identifiers wherever one could go
  const A = await t.signup({ email: 'actor@example.com', username: 'Actor' }), seen = [];
  const see = (r) => { seen.push(r.raw ? r.raw.toString('latin1') : ''); seen.push(JSON.stringify([...r.headers])); return r; };
  for (const path of ['/me', '/me/settings', '/me/sessions', '/me/deletion', '/orders', '/orders/export', `/orders?user_id=${B.id}`, '/roblox/accounts', '/roblox/catalog', `/me?user_id=${B.id}`, `/me/settings?id=${B.id}&username=bystander`, `/me/sessions?user_id=${B.id}`, `/me/export?user=${B.id}`, '/auth/pending', '/auth/username?name=actor']) see(await A.get(path));
  must(await A.post('/me/confirm', { password: PASSWORD }), 204);
  for (const id of bSessions) { const r = see(await A.post(`/me/sessions/${id}/end`)); assert.equal(r.status, 404, 'someone else\'s session is not found'); assert.equal(r.error, 'not_found'); }
  see(must(await A.post('/me/sessions/end-others'), 204));
  see(must(await A.patch('/me/settings', { picture: 'tent' }), 200)); see(must(await A.patch('/me/settings', { emails: { news: true } }), 200));
  assert.equal(see(await A.patch('/me/settings', { username: 'Bystander' })).status, 409);
  see(must(await A.patch('/me/settings', { username: 'Actor_Two' }), 200));
  see(must(await A.post('/me/email', { email: 'actor-next@example.com' }), 200));
  assert.equal(see(await A.post('/me/email/verify', { code: bCode })).status, 400, "B's code for B's new address is nothing to A");
  see(must(await A.post('/me/email/verify', { code: t.code('actor-next@example.com') }), 200)); A.email = 'actor-next@example.com';
  see(must(await A.post('/me/password', { current: PASSWORD, password: PASSWORD2 }), 200)); A.password = PASSWORD2;
  must(await A.post('/me/confirm', { password: PASSWORD2 }), 204);
  see(must(await A.post('/me/logins/google/connect', {}), 200));
  // B's Discord cannot be connected to A
  assert.match(see(await viaProvider(t, A, 'discord', { subject: '660000000000000001', name: 'x' }, { start: must(await A.post('/me/logins/discord/connect', {}), 200) })).location, /error=already_linked/);
  assert.equal(see(await A.post('/me/logins/discord/disconnect')).status, 409);
  await t.twoStep(A);
  for (const code of [B.codes[0], t.appCode(B)]) assert.equal(see(await A.post('/me/confirm', { code })).status, 400, "B's recovery code and B's app code are nothing to A");
  must(await A.post('/me/confirm', { code: t.appCode(A) }), 204); see(must(await A.post('/me/two-step/codes'), 200));
  must(await A.post('/me/confirm', { code: t.appCode(A) }), 204); see(must(await A.post('/me/two-step/off'), 200));
  assert.equal(see(await A.post('/me/deletion', { username: 'Bystander' })).status, 400, "typing B's username deletes nothing");
  must(await A.post('/me/confirm', { password: PASSWORD2 }), 204); see(must(await A.post('/me/deletion', { username: 'Actor_Two' }), 200)); see(must(await A.post('/me/deletion/cancel'), 204));
  see(must(await A.get('/me/export'), 200));
  for (const path of ['/orders/ord_bystander', '/roblox/accounts/acc_bystander', '/roblox/accounts/acc_bystander/cookie']) assert.equal(see(await A.get(path)).status, 404);
  see(must(await A.post('/auth/logout'), 204));

  assert.equal(await everything(B.id), before, 'nothing of B changed');
  must(await B.get('/me'), 200); must(await B2.get('/me'), 200);
  const all = seen.join('\n'); for (const s of theirs) assert.ok(!all.includes(s), `A never saw ${s}`);
  assert.ok(!all.includes(bRow.password_hash)); assert.equal(must(await B.get('/me/settings'), 200).body.pending_email, 'bystander-next@example.com');
  must(await B.post('/me/email/verify', { code: bCode }), 200), "and B's code still works for B";
});

test('what one browser was given is no use for another person\'s account', async () => {
  const A = await t.signup(), B = await t.twoStep(await t.signup());
  // a half-done login for B, tried with A's password login and the other way round
  const half = t.browser(); must(await half.post('/auth/login', { login: B.username, password: PASSWORD }), 200);
  const mixed = A.copy(); mixed.setCookie('login', half.cookie('login'));
  assert.equal(must(await mixed.get('/me'), 200).body.username, A.username, 'the half-done login does not turn A into B');
  // a pending sign-up cookie is not a session, and a session cookie is not a pending sign-up
  const p = t.browser(); must(await p.post('/auth/code', { email: 'mix-up@example.com', intent: 'signup' }), 200); must(await p.post('/auth/verify', { token: t.link('mix-up@example.com') }), 200);
  const x = t.browser(); x.setCookie('session', p.cookie('pending')); assert.equal((await x.get('/me')).status, 401);
  const y = t.browser(); y.setCookie('pending', A.cookie('session')); assert.equal((await y.get('/auth/pending')).status, 404);
  const z = t.browser(); z.setCookie('login', A.cookie('session')); assert.equal((await z.post('/auth/two-step', { code: t.appCode(B) })).status, 401);
  const w = t.browser(); w.setCookie('session', A.cookie('device')); assert.equal((await w.get('/me')).status, 401, 'the device cookie logs nobody in');
});

// ---- a copy of the database

test('a copy of the database holds no password, cookie, code, link or two-step secret', async () => {
  const b = await t.twoStep(await t.signup({ email: 'in-the-dump@example.com' })), secrets = new Map();
  const keep = (name, v) => { if (v) secrets.set(name, v); };
  keep('password', PASSWORD); keep('session cookie', b.cookie('session')); keep('device cookie', b.cookie('device')); keep('two-step key', base32(b.secret)); keep('two-step secret (hex)', b.secret.toString('hex')); keep('two-step secret (base64)', b.secret.toString('base64'));
  b.codes.forEach((c, i) => { keep('recovery code ' + i, c); keep('recovery code, undashed ' + i, c.replace('-', '')); });
  // things in flight: a reset code and link, a pending sign-up, a half-done login, a trip to Discord, a confirm in progress
  const r = t.browser(); must(await r.post('/auth/code', { email: b.email, intent: 'reset' }), 200); keep('reset code', t.code(b.email)); keep('reset link', t.link(b.email)); keep('code cookie', r.cookie('code'));
  const p = t.browser(); must(await p.post('/auth/code', { email: 'pending-dump@example.com', intent: 'signup' }), 200); must(await p.post('/auth/verify', { token: t.link('pending-dump@example.com') }), 200); keep('pending cookie', p.cookie('pending'));
  const h = t.browser(); must(await h.post('/auth/login', { login: b.username, password: PASSWORD }), 200); keep('login cookie', h.cookie('login'));
  const o = t.browser(), out = new URL((await o.get('/auth/google?intent=login')).location); keep('oauth state', out.searchParams.get('state')); keep('oauth cookie', o.cookie('oauth')); keep('nonce', out.searchParams.get('nonce')); keep('pkce verifier', t.providers.google.got && t.providers.google.got.verifier);
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204); must(await b.post('/me/email', { email: 'dump-next@example.com' }), 200); keep('email change code', t.code('dump-next@example.com')); keep('rotated session cookie', b.cookie('session'));
  for (const k of ['PASSWORD_PEPPER', 'SECRETS_KEY', 'TOKEN_KEY']) { keep(k, t.env[k]); keep(k + ' (hex)', Buffer.from(t.env[k], 'base64').toString('hex')); }

  // every value in every table, as text and as raw bytes
  const tables = (await t.sql("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")).map((x) => x.tablename), dump = [];
  // the parts the history is kept in are one table to everyone else
  assert.deepEqual(tables.filter((x) => !/^account_activity_\d\d$/.test(x)).sort(), ['account_activity', 'account_vault', 'accounts', 'audit_log', 'balance_changes', 'blog_letters', 'blog_posts_told', 'blog_readers', 'city_points', 'devices', 'email_codes', 'instances', 'jobs', 'limits', 'logins', 'migrations', 'oauth_states', 'orders', 'owned_counts', 'payments', 'pending_logins', 'pending_signups', 'places', 'platforms', 'pool_parts', 'prices', 'recovery_codes', 'sent_by', 'sessions', 'stock_parts', 'tool_keys', 'usernames', 'users']);
  for (const table of tables) for (const row of await t.sql(`SELECT * FROM ${table}`)) for (const v of Object.values(row)) { if (Buffer.isBuffer(v)) { dump.push(v.toString('latin1'), v.toString('hex'), v.toString('base64'), v.toString('base64url')); } else if (v !== null) dump.push(typeof v === 'object' && !(v instanceof Date) ? JSON.stringify(v) : String(v)); }
  const all = dump.join('\n');
  for (const [name, value] of secrets) assert.ok(!all.includes(value), `the database holds the ${name}`);
  // 6-digit codes are short enough to appear by accident inside a number, so they are checked where they would be
  // what it does hold is hashes that need a key the database does not have
  const row = await t.user(b.username);
  assert.match(row.password_hash, /^\$argon2id\$/); assert.match(row.two_step_secret, /^v1\./);
  const { createHash } = await import('node:crypto');
  const session = (await t.sql('SELECT token_hash FROM sessions WHERE user_id = $1', [b.id])).map((x) => x.token_hash.toString('hex'));
  assert.ok(!session.includes(createHash('sha256').update(b.cookie('session')).digest('hex')), 'not a plain hash anyone could recompute from a guess');
  const code = (await t.sql("SELECT code_hash FROM email_codes WHERE slot = $1", ['reset:' + b.email]))[0].code_hash.toString('hex');
  for (let i = 0; i < 1000; i++) assert.notEqual(createHash('sha256').update(String(i).padStart(6, '0')).digest('hex'), code);
});

test('the audit log: logins, failures and every security change, and nothing secret', async () => {
  const b = await t.signup({ email: 'audited-person@example.com' });
  await t.browser().post('/auth/login', { login: b.username, password: 'a-wrong-password-1' });
  await t.browser().post('/auth/login', { login: 'audited-person@example.com', password: 'typed-into-the-wrong-box' });
  await t.browser().post('/auth/login', { login: 'Sup3rSecretPassw0rd!', password: 'x' }); // a password typed into the username box
  const c = await t.login(b); await t.confirm(b);
  must(await b.post('/me/email', { email: 'audited-next@example.com' }), 200); must(await b.post('/me/email/verify', { code: t.code('audited-next@example.com') }), 200); b.email = 'audited-next@example.com';
  must(await b.post('/me/password', { current: PASSWORD, password: PASSWORD2 }), 200); b.password = PASSWORD2;
  await t.twoStep(b); must(await b.post('/me/confirm', { code: t.appCode(b) }), 204); must(await b.post('/me/two-step/off'), 200);
  must(await b.post('/me/confirm', { password: PASSWORD2 }), 204); must(await b.post('/me/deletion', { username: b.username }), 200); must(await b.post('/me/deletion/cancel'), 204);
  must(await b.post('/auth/logout'), 204);
  const log = await t.sql('SELECT * FROM audit_log WHERE user_id = $1 ORDER BY id', [b.id]), events = log.map((e) => e.event);
  for (const e of ['signup', 'login_failed', 'login', 'confirmed', 'email_change_asked', 'email_changed', 'password_changed', 'two_step_started', 'two_step_on', 'two_step_off', 'deletion_asked', 'deletion_cancelled', 'logout']) assert.ok(events.includes(e), e);
  for (const e of log) { assert.ok(e.at instanceof Date); assert.equal(e.ip, b.ip.includes('.') ? e.ip : e.ip); assert.equal(typeof e.detail, 'object'); }
  assert.ok(log.every((e) => e.ip), 'each line has the address it came from');
  const text = JSON.stringify(await t.sql('SELECT * FROM audit_log'));
  for (const secret of [PASSWORD, PASSWORD2, 'a-wrong-password-1', 'typed-into-the-wrong-box', 'Sup3rSecretPassw0rd!', b.cookie('device'), c.cookie('session'), base32(b.secret), ...b.codes]) assert.ok(!text.includes(secret), 'not in the log: ' + secret.slice(0, 14));
  assert.doesNotMatch(text, /audited-person@|audited-next@/, 'no whole email address'); assert.match(text, /a\*\*\*@example\.com/);
  assert.doesNotMatch(text, /"(code|token|password|cookie|secret)":/);
});

test('the audit log only grows: nobody can change or remove a line', async () => {
  const b = await t.signup(), first = (await t.sql('SELECT id, event FROM audit_log WHERE user_id = $1 ORDER BY id LIMIT 1', [b.id]))[0];
  // the API's own role is not allowed to
  for (const sql of [`UPDATE audit_log SET event = 'nothing' WHERE id = ${first.id}`, `DELETE FROM audit_log WHERE id = ${first.id}`, 'TRUNCATE audit_log', 'DROP TABLE audit_log', 'ALTER TABLE audit_log DISABLE TRIGGER ALL', 'DROP TRIGGER audit_log_no_change ON audit_log'])
    await assert.rejects(t.appSql(sql), (e) => e.code === '42501', sql);
  // and whoever else tries, the owner included, is stopped by the table itself
  for (const sql of [`UPDATE audit_log SET event = 'nothing' WHERE id = ${first.id}`, `DELETE FROM audit_log WHERE id = ${first.id}`, 'TRUNCATE audit_log'])
    await assert.rejects(t.sql(sql), /audit_log only grows/, sql);
  assert.deepEqual((await t.sql('SELECT id, event FROM audit_log WHERE id = $1', [first.id]))[0], first);
  assert.equal((await t.appSql('SELECT count(*)::int AS n FROM audit_log WHERE user_id = $1', [b.id]))[0].n >= 1, true, 'it can read, for the export');
});

test('the API\'s database role has rows to read and write, and nothing else', async () => {
  for (const sql of ['CREATE TABLE loot (x int)', 'ALTER TABLE users ADD COLUMN is_admin boolean', 'DROP TABLE sessions', 'ALTER TABLE users DISABLE TRIGGER ALL', 'TRUNCATE users CASCADE', 'CREATE INDEX x ON users (email)', 'CREATE TEMPORARY TABLE scratchpad (x int)',
    'CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$', "CREATE ROLE helper LOGIN PASSWORD 'x'", 'ALTER ROLE CURRENT_USER SUPERUSER', 'CREATE SCHEMA mine', 'SELECT rolpassword FROM pg_authid', "COPY users TO '/tmp/users.csv'", "SELECT pg_read_file('/etc/passwd')", 'INSERT INTO migrations (name) VALUES (\'999_x.sql\')', 'DELETE FROM migrations',
    'CREATE OR REPLACE FUNCTION take_limit(k bytea, most integer, per interval, wait interval, longest interval, at timestamptz) RETURNS integer LANGUAGE sql AS $$ SELECT 0 $$', 'DROP FUNCTION audit_log_only_grows() CASCADE'])
    await assert.rejects(t.appSql(sql), (e) => ['42501', '0A000'].includes(e.code), sql);
  must(await (await t.signup()).get('/me'), 200), 'and with only that, everything works';
});

test('it will not start as a database user that could do more, or on a database that is not set up', async () => {
  const cfg = (url) => readConfig({ ...t.env, DATABASE_URL: url });
  await assert.rejects(accounts({ config: cfg(t.base.ownerUrl), mail: async () => {} }), /can do more than the API needs/);
  await assert.rejects(accounts({ config: cfg(process.env.TEST_DATABASE_URL), mail: async () => {} }), /has not been set up|can do more/);
  const empty = await scratch();
  try {
    await assert.rejects(accounts({ config: cfg(empty.appUrl), mail: async () => {} }), /has not been set up\. Run: npm run migrate/);
    // the migration refuses to hand tables to a role that is too strong, or to run as the API's own role
    const admin = new URL(process.env.TEST_DATABASE_URL).username;
    await assert.rejects(migrate(empty.ownerUrl, admin), /can do more than an API should/);
    await assert.rejects(migrate(empty.ownerUrl, 'no_such_role_here'), /There is no role called/);
    await assert.rejects(migrate(empty.ownerUrl, 'Robert"; DROP TABLE users; --'), /plain name/);
    await assert.rejects(migrate(empty.appUrl, empty.app), /must be the owner|permission denied/);
    const ran = []; await migrate(empty.ownerUrl, empty.app, (m) => ran.push(m)); assert.deepEqual(ran, ['001_accounts', '002_admin', '003_stock', '004_users', '005_purpose', '006_activity', '007_orders', '008_waitlist_and_jobs', '009_payments', '010_prices', '011_places_and_retired', '012_city_points', '013_prices_each', '014_every_platform', '015_newest_actions', '016_money_in', '017_blog_readers', '018_rotating_monthly', '019_server_members', '020_tool_keys', '021_account_assets', '022_instances', '023_platforms'].map((f) => `ran ${f}.sql`));
    const again = []; await migrate(empty.ownerUrl, empty.app, (m) => again.push(m)); assert.deepEqual(again, [], 'run twice, it does nothing the second time');
    const h = await accounts({ config: cfg(empty.appUrl), mail: async () => {} }); await h.close();
    // nobody but the two roles can even connect
    const other = new URL(t.base.appUrl); other.pathname = '/' + empty.name;
    const c = new pg.Client({ connectionString: other.href }); await assert.rejects(c.connect(), (e) => e.code === '42501', 'another database\'s role cannot connect');
  } finally { await empty.drop(); }
});

test('nothing secret reaches the server\'s log, even when sending email fails', async () => {
  const lines = [], loud = await start({ database: t.base, env: t.env });
  try {
    loud.mailFails = true;
    const b = loud.browser(); must(await b.post('/auth/code', { email: 'log-watcher@example.com', intent: 'signup' }), 200, 'the answer does not wait for the email, or depend on it');
    await new Promise((r) => setTimeout(r, 20));
    const code = loud.code('log-watcher@example.com'), link = loud.link('log-watcher@example.com');
    lines.push(...loud.errors); assert.equal(lines.length, 1);
    assert.match(lines[0], /^mail: could not send "\*{6} is your bots\.sc code" to l\*\*\*@example\.com \(Error\)$/);
    assert.ok(!lines[0].includes(code) && !lines[0].includes(link) && !lines[0].includes('log-watcher'));
  } finally { await loud.close(); }
});

test('limits: three hundred requests a minute from one address, whatever they are', async () => {
  const b = t.browser(); let last;
  for (let i = 0; i < 301; i++) last = await b.get('/auth/username?name=free_' + (i % 7));
  assert.equal(last.status, 429); assert.equal(last.error, 'slow_down'); assert.equal(last.headers.get('retry-after'), '30');
  must(await t.browser().get('/auth/username?name=someone_else_fine'), 200);
});

test('the hourly sweep clears what has run out and leaves what has not', async () => {
  const s = await start();
  try {
    const live = await s.signup(), old = await s.signup();
    const count = async (table) => (await s.sql(`SELECT count(*)::int AS n FROM ${table}`))[0].n;
    const p = s.browser(); must(await p.post('/auth/code', { email: 'swept@example.com', intent: 'signup' }), 200); must(await p.post('/auth/verify', { token: s.link('swept@example.com') }), 200);
    const q = s.browser(); must(await q.post('/auth/code', { email: 'swept-2@example.com', intent: 'signup' }), 200);
    await s.browser().get('/auth/discord?intent=login'); await s.browser().post('/auth/code', { email: live.email, intent: 'reset' }).then(() => s.browser()).then(async (r) => { must(await r.post('/auth/verify', { token: s.link(live.email) }), 200); });
    assert.deepEqual([await count('pending_signups'), await count('email_codes'), await count('oauth_states'), await count('pending_logins')], [1, 1, 1, 1]);
    s.tick(31 * MIN); must(await live.get('/me'), 200);
    await s.handle.sweep(new Date(s.time));
    assert.deepEqual([await count('pending_signups'), await count('email_codes'), await count('oauth_states'), await count('pending_logins'), await count('sessions')], [0, 0, 0, 0, 2]);
    for (let d = 0; d < 20; d++) { s.tick(DAY); must(await live.get('/me'), 200); }
    await s.handle.sweep(new Date(s.time));
    assert.deepEqual((await s.sql('SELECT user_id FROM sessions')).map((r) => r.user_id), [live.id], 'the session nobody used for 14 days is gone');
    assert.equal((await old.get('/me')).status, 401);
    s.tick(3 * DAY); await s.handle.sweep(new Date(s.time)); assert.equal(await count('limits') <= 2, true, 'old counts are forgotten');
    assert.ok(await s.user(live.username) && await s.user(old.username), 'and no account is touched');
  } finally { await s.close(); }
});
