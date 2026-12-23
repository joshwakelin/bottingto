// Discord and Google: GET /auth/{provider}, its callback, and connecting and disconnecting from the settings.
// The first half plays the provider through accounts({ providers }). The second half tests the real adapters in
// oauth.js against stand-ins for Discord's and Google's servers, so no test ever calls either.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { start, must, viaProvider, tokenMaker, PASSWORD } from './kit.js';
import { discord, google } from '../accounts/oauth.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000;
let n = 0;
const person = (o = {}) => ({ subject: String(770000000000 + ++n), name: 'Person ' + n, email: null, handle: '', ...o });
const confirmFirst = (r, method) => { assert.equal(r.status, 403, JSON.stringify(r.body)); assert.equal(r.error, 'confirm_first'); assert.equal(r.body.error.method, method); };
// Signs up through a provider, the whole way.
async function signupVia(provider, who, username = 'via_' + provider + '_' + ++n) {
  const b = t.browser();
  assert.equal((await viaProvider(t, b, provider, who, { intent: 'signup' })).location, '/signup/?step=username');
  must(await b.post('/auth/signup', { username }), 200);
  return Object.assign(b, { username, who, id: (await t.user(username)).id });
}

test('signing up with Discord: off to Discord, back as a pending sign-up, then a username makes the account', async () => {
  const b = t.browser(), who = person({ name: 'Nova Ray', email: 'nova-discord@example.com', handle: 'nova.ray' });
  const out = await b.get('/auth/discord?intent=signup&next=%2Fpanel%2F');
  assert.equal(out.status, 303); assert.equal(out.headers.get('cache-control'), 'no-store');
  const to = new URL(out.location); assert.equal(to.searchParams.get('redirect_uri'), 'http://localhost:4321/api/v1/auth/discord/callback');
  assert.match(to.searchParams.get('state'), /^[\w-]{43}$/); assert.match(to.searchParams.get('code_challenge'), /^[\w-]{43}$/);
  assert.match(b.lastCookies.get('bots_oauth'), /Max-Age=600; HttpOnly; SameSite=Lax$/);
  assert.equal((await b.get('/auth/pending')).status, 404);

  const back = await viaProvider(t, b, 'discord', who, { intent: 'signup' });
  assert.equal(back.status, 303); assert.equal(back.location, '/signup/?step=username');
  // PKCE: what was sent out was the hash of what is now shown to the provider, and the return address is the same one
  const sent = t.providers.discord.asked.at(-1), got = t.providers.discord.got;
  assert.equal(createHash('sha256').update(got.verifier).digest('base64url'), sent.challenge); assert.match(got.verifier, /^[\w-]{43}$/); assert.equal(got.redirect, sent.redirect);
  assert.deepEqual(must(await b.get('/auth/pending'), 200).body, { email: 'nova-discord@example.com', method: 'discord', needs_password: false, suggested_username: 'nova_ray' });
  assert.equal(await t.user('nova_ray'), null, 'coming back from Discord makes no account'); assert.equal((await b.get('/me')).status, 401);

  assert.equal((await b.post('/auth/signup', { username: 'nova_ray', password: PASSWORD })).status, 400, 'no password is taken for a Discord sign-up');
  assert.deepEqual(must(await b.post('/auth/signup', { username: 'nova_ray' }), 200).body, { logged_in: true });
  const s = must(await b.get('/me/settings'), 200).body;
  assert.equal(s.email, 'nova-discord@example.com'); assert.equal(s.has_password, false); assert.equal(s.password_changed_at, null); assert.deepEqual(s.logins, [{ id: 'discord', name: 'Nova Ray' }]);
  assert.equal(must(await b.get('/me/sessions'), 200).body.sessions.length, 1);
});

test('logging in with Discord or Google: an account that has it is logged in and sent to next', async () => {
  const a = await signupVia('discord', person()), g = await signupVia('google', person({ name: 'g@example.com' }));
  for (const [provider, owner] of [['discord', a], ['google', g]]) {
    const b = t.browser(), back = await viaProvider(t, b, provider, owner.who, { intent: 'login', next: '/panel/#orders' });
    assert.equal(back.status, 303); assert.equal(back.location, '/panel/#orders');
    assert.equal(must(await b.get('/me'), 200).body.username, owner.username);
    assert.equal(b.cookie('oauth') !== null, true);
    // and from the sign-up page too: someone who already has an account is simply logged in
    const c = t.browser(); assert.equal((await viaProvider(t, c, provider, owner.who, { intent: 'signup' })).location, '/panel/');
    assert.equal(must(await c.get('/me'), 200).body.username, owner.username);
  }
  assert.ok((await t.events(a.id)).filter((e) => e.event === 'login').every((e) => e.detail.via === 'discord'));
  assert.equal(t.providers.google.asked.at(-1).nonce.length, 43, 'Google is sent a nonce');
});

test('logging in with a provider: nobody is told apart by anything but the provider\'s own id', async () => {
  const b = t.browser(), back = await viaProvider(t, b, 'discord', person(), { intent: 'login' });
  assert.equal(back.location, '/login/?error=no_account'); assert.equal((await b.get('/me')).status, 401); assert.equal((await b.get('/auth/pending')).status, 404);
  // the same id at the other provider is somebody else
  const owner = await signupVia('discord', person());
  assert.equal((await viaProvider(t, t.browser(), 'google', owner.who, { intent: 'login' })).location, '/login/?error=no_account');
});

test('an email that matches an account is never joined to it', async () => {
  const owner = await t.signup({ email: 'victim@example.com' }), before = await t.sql('SELECT count(*)::int AS n FROM users');
  for (const provider of ['discord', 'google']) {
    const b = t.browser(), back = await viaProvider(t, b, provider, person({ email: 'Victim@Example.com' }), { intent: 'signup' });
    assert.equal(back.location, '/signup/?error=email_in_use');
    assert.equal((await b.get('/me')).status, 401); assert.equal((await b.get('/auth/pending')).status, 404);
    assert.equal((await viaProvider(t, t.browser(), provider, person({ email: 'victim@example.com' }), { intent: 'login' })).location, '/login/?error=no_account');
  }
  assert.deepEqual(must(await owner.get('/me/settings'), 200).body.logins, []);
  assert.deepEqual(await t.sql('SELECT count(*)::int AS n FROM users'), before);
  // taken between coming back and choosing a username: still not joined
  const late = t.browser(); await viaProvider(t, late, 'discord', person({ email: 'in-between@example.com' }), { intent: 'signup' });
  await t.signup({ email: 'in-between@example.com' });
  const r = await late.post('/auth/signup', { username: 'in_between_2' }); assert.equal(r.status, 409); assert.equal(r.error, 'email_in_use');
});

test('one provider identity makes one account, even when two sign-ups race', async () => {
  const who = person(), a = t.browser(), b = t.browser();
  await viaProvider(t, a, 'discord', who, { intent: 'signup' }); await viaProvider(t, b, 'discord', who, { intent: 'signup' });
  const answers = await Promise.all([a.post('/auth/signup', { username: 'twin_one' }), b.post('/auth/signup', { username: 'twin_two' })]);
  assert.deepEqual(answers.map((r) => r.status).sort(), [200, 409]); assert.equal(answers.find((r) => r.status === 409).error, 'already_linked');
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM logins WHERE subject = $1', [who.subject]))[0].n, 1);
});

test('two-step login is asked for after Discord and Google too', async () => {
  const owner = await signupVia('discord', person({ email: 'two-step-discord@example.com' }));
  must(await owner.post('/me/confirm/code'), 200); must(await owner.post('/me/confirm', { code: t.code('two-step-discord@example.com') }), 204);
  must(await owner.post('/me/password', { password: PASSWORD }), 200); owner.password = PASSWORD; owner.email = 'two-step-discord@example.com';
  await t.twoStep(owner);
  const b = t.browser(), back = await viaProvider(t, b, 'discord', owner.who, { intent: 'login', next: '/settings/' });
  assert.equal(back.location, '/login/?step=two-step&next=%2Fsettings%2F');
  assert.equal(b.cookie('session'), null); assert.equal((await b.get('/me')).status, 401);
  assert.equal((await b.post('/auth/two-step', { code: '000000' })).status, 400);
  must(await b.post('/auth/two-step', { code: t.appCode(owner) }), 200);
  assert.equal(must(await b.get('/me'), 200).body.username, owner.username);
  assert.equal((await viaProvider(t, t.browser(), 'discord', owner.who, { intent: 'signup' })).location, '/login/?step=two-step');
});

test('next only ever leads to a path on this site', async () => {
  const owner = await signupVia('discord', person());
  for (const next of ['https://evil.example/', '//evil.example/x', '/\\evil.example', 'javascript:alert(1)', 'evil', '/panel/\r\nX: y']) {
    const back = await viaProvider(t, t.browser(), 'discord', owner.who, { intent: 'login', next });
    assert.equal(back.location, '/panel/', next);
  }
});

test('the state: made for one trip, one browser and ten minutes', async () => {
  const owner = await signupVia('discord', person());
  const go = async (b = t.browser()) => { const out = await b.get('/auth/discord?intent=login'); return { b, state: new URL(out.location).searchParams.get('state') }; };
  const cb = (b, state, q = {}) => b.get('/auth/discord/callback?' + new URLSearchParams({ code: t.providers.discord.as(owner.who), state, iss: 'https://discord.com', ...q }));
  // used once
  const one = await go(); assert.equal((await cb(one.b, one.state)).location, '/panel/');
  assert.equal((await cb(one.b, one.state)).location, '/login/?error=expired', 'a second time');
  // only in the browser that set off: this is what stops a login being planted on someone else
  const two = await go(), victim = t.browser();
  assert.equal((await cb(victim, two.state)).location, '/login/?error=expired'); assert.equal((await victim.get('/me')).status, 401);
  assert.equal((await cb(two.b, two.state)).location, '/login/?error=expired', 'and looking at it used it up');
  const three = await go(), other = await go(); other.b.setCookie('oauth', 'C'.repeat(43));
  assert.equal((await cb(other.b, three.state)).location, '/login/?error=expired');
  // ten minutes
  const four = await go(); t.tick(10 * MIN + 1000); assert.equal((await cb(four.b, four.state)).location, '/login/?error=expired');
  // made up, missing, or for the other provider
  const five = await go();
  assert.equal((await cb(five.b, 'D'.repeat(43))).location, '/login/?error=expired'); assert.equal((await five.b.get('/auth/discord/callback?code=x&iss=https%3A%2F%2Fdiscord.com')).location, '/login/?error=expired');
  assert.equal((await five.b.get('/auth/google/callback?' + new URLSearchParams({ code: t.providers.google.as(owner.who), state: five.state, iss: 'https://accounts.google.com' }))).location, '/login/?error=expired');
  // only a hash of it is kept
  const six = await go(), rows = await t.sql('SELECT state_hash FROM oauth_states'); assert.ok(rows.length >= 1);
  for (const r of rows) { assert.equal(r.state_hash.length, 32); assert.ok(!r.state_hash.equals(Buffer.from(six.state, 'base64url'))); }
  const why = (await t.events()).filter((e) => e.event === 'oauth_refused').map((e) => e.detail.why);
  for (const w of ['unknown_state', 'other_browser', 'expired', 'wrong_provider']) assert.ok(why.includes(w), w);
});

test('what comes back from the provider is checked before it is believed', async () => {
  const owner = await signupVia('discord', person());
  const back = (mangle, intent = 'login') => viaProvider(t, t.browser(), 'discord', owner.who, { intent, mangle }).then((r) => r.location);
  assert.equal(await back((q) => ({ state: q.state, error: 'access_denied', iss: q.iss })), '/login/?error=access_denied');
  assert.equal(await back((q) => ({ state: q.state, error: 'access_denied' }), 'signup'), '/signup/?error=access_denied');
  assert.equal(await back((q) => ({ state: q.state, error: 'server_error' })), '/login/?error=failed');
  assert.equal(await back((q) => ({ ...q, iss: 'https://evil.example' })), '/login/?error=failed', 'an answer from somebody else (RFC 9207)');
  assert.equal(await back((q) => ({ code: q.code, state: q.state })), '/login/?error=failed', 'an answer that does not say who it is from');
  assert.equal(await back((q) => ({ state: q.state, iss: q.iss })), '/login/?error=failed', 'no code');
  assert.equal(await back((q) => ({ ...q, code: 'never-issued' })), '/login/?error=failed', 'a code the provider never gave');
  assert.ok(t.errors.some((l) => /oauth: discord sign-in refused/.test(l)));
});

test('a provider that is not set up says so, and the limit on trips answers with a page too', async () => {
  const off = await start({ database: t.base, env: t.env, providers: null });
  try {
    assert.equal((await off.browser().get('/auth/discord?intent=signup')).location, '/signup/?error=not_set_up');
    assert.equal((await off.browser().get('/auth/google?intent=login')).location, '/login/?error=not_set_up');
    const b = await off.signup(); await off.confirm(b);
    const r = await b.post('/me/logins/discord/connect', { next: '/settings/#security' }); assert.equal(r.status, 400); assert.equal(r.error, 'not_set_up');
  } finally { await off.close(); }
  const b = t.browser(); let last;
  for (let i = 0; i < 31; i++) last = await b.get('/auth/discord?intent=login');
  assert.equal(last.status, 303); assert.equal(last.location, '/login/?error=slow_down');
});

test('connecting a login from the settings', async () => {
  const b = await t.signup(), who = person({ name: 'Connected Name' });
  confirmFirst(await b.post('/me/logins/discord/connect', { next: '/settings/#security' }), 'password');
  await t.confirm(b);
  for (const body of [{ next: 5 }, { next: '/settings/', provider: 'google' }]) assert.equal((await b.post('/me/logins/discord/connect', body)).status, 400);
  assert.equal((await b.post('/me/logins/twitter/connect', {})).status, 404);
  const started = must(await b.post('/me/logins/discord/connect', { next: 'https://evil.example/' }), 200);
  assert.match(started.body.url, /^https:\/\/discord\.test\/authorize\?/); assert.equal(new URL(started.body.url).searchParams.get('redirect_uri'), 'http://localhost:4321/api/v1/auth/discord/callback');
  const back = await viaProvider(t, b, 'discord', who, { start: started });
  assert.equal(back.status, 303); assert.equal(back.location, '/settings/#security', 'an address off the site becomes the settings');
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.logins, [{ id: 'discord', name: 'Connected Name' }]);
  assert.match(t.letter(b.email).subject, /Discord was connected/);
  assert.ok((await t.events(b.id)).some((e) => e.event === 'login_connected' && e.detail.provider === 'discord'));
  // and now it is a way in
  const c = t.browser(); assert.equal((await viaProvider(t, c, 'discord', who, { intent: 'login' })).location, '/panel/'); assert.equal(must(await c.get('/me'), 200).body.username, b.username);
  const r = await b.post('/me/logins/discord/connect', { next: '/settings/#security' }); assert.equal(r.status, 409); assert.equal(r.error, 'already_connected');
});

test('connecting: a login that belongs to another account, or a refusal, comes back as an error before the #', async () => {
  const other = await signupVia('google', person()), b = await t.signup(); await t.confirm(b);
  let started = must(await b.post('/me/logins/google/connect', { next: '/settings/#security' }), 200);
  assert.equal((await viaProvider(t, b, 'google', other.who, { start: started })).location, '/settings/?error=already_linked#security');
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.logins, []);
  assert.deepEqual(must(await other.get('/me/settings'), 200).body.logins.map((l) => l.id), ['google'], 'and it stays with the account that has it');
  started = must(await b.post('/me/logins/google/connect', { next: '/settings/#security' }), 200);
  assert.equal((await viaProvider(t, b, 'google', person(), { start: started, mangle: (q) => ({ state: q.state, error: 'access_denied' }) })).location, '/settings/?error=access_denied#security');
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.logins, []);
});

test('connecting: only the session that asked can finish it', async () => {
  // the attack: someone starts a connect in their own account, and gets a victim's browser to finish it with the attacker's Discord
  const attacker = await t.signup(), victim = await t.signup(); await t.confirm(attacker);
  const started = must(await attacker.post('/me/logins/discord/connect', { next: '/settings/#security' }), 200), theirs = person();
  const state = new URL(started.body.url).searchParams.get('state'), url = () => '/auth/discord/callback?' + new URLSearchParams({ code: t.providers.discord.as(theirs), state, iss: 'https://discord.com' });
  assert.equal((await victim.get(url())).location, '/login/?error=expired', 'the victim\'s browser never set off');
  assert.deepEqual(must(await victim.get('/me/settings'), 200).body.logins, []);
  // the other way round: the victim starts one, and the attacker tries to finish it from elsewhere with a copy of the oauth cookie but their own session
  await t.confirm(victim);
  const mine = must(await victim.post('/me/logins/discord/connect', { next: '/settings/#security' }), 200), state2 = new URL(mine.body.url).searchParams.get('state');
  const mixed = await t.login(attacker); mixed.setCookie('oauth', victim.cookie('oauth'));
  assert.equal((await mixed.get('/auth/discord/callback?' + new URLSearchParams({ code: t.providers.discord.as(theirs), state: state2, iss: 'https://discord.com' }))).location, '/settings/?error=expired#security');
  assert.deepEqual(must(await victim.get('/me/settings'), 200).body.logins, []); assert.deepEqual(must(await attacker.get('/me/settings'), 200).body.logins, []);
  // logged out in between: nothing is connected, and nobody is logged in by it
  const b = await t.signup(); await t.confirm(b);
  const s3 = must(await b.post('/me/logins/discord/connect', {}), 200), keep = b.cookie('oauth'); must(await b.post('/auth/logout'), 204); b.setCookie('oauth', keep);
  const back = await viaProvider(t, b, 'discord', person(), { start: s3 }); assert.match(back.location, /error=expired/); assert.equal((await b.get('/me')).status, 401);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM logins WHERE user_id = $1', [b.id]))[0].n, 0);
});

test('disconnecting: confirmed first, and never the only way in', async () => {
  const b = await t.signup(); await t.confirm(b);
  for (const provider of ['discord', 'google']) await viaProvider(t, b, provider, person(), { start: must(await b.post(`/me/logins/${provider}/connect`, {}), 200) });
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.logins.map((l) => l.id), ['discord', 'google']);
  t.tick(11 * MIN); confirmFirst(await b.post('/me/logins/discord/disconnect'), 'password'); await t.confirm(b);
  const s = must(await b.post('/me/logins/discord/disconnect'), 200).body; assert.deepEqual(s.logins.map((l) => l.id), ['google']); assert.equal(s.id, b.id);
  assert.match(t.letter(b.email).subject, /Discord was disconnected/);
  let r = await b.post('/me/logins/discord/disconnect'); assert.equal(r.status, 409); assert.equal(r.error, 'not_connected');
  must(await b.post('/me/logins/google/disconnect'), 200), 'it has a password, so this is not the only way in';

  // an account that came with Discord and has no password
  const d = await signupVia('discord', person({ email: 'only-discord@example.com' })); d.email = 'only-discord@example.com';
  must(await d.post('/me/confirm/code'), 200); must(await d.post('/me/confirm', { code: t.code(d.email) }), 204);
  r = await d.post('/me/logins/discord/disconnect'); assert.equal(r.status, 409); assert.equal(r.error, 'only_way_in'); assert.match(r.body.error.message, /Add a password first/);
  await viaProvider(t, d, 'google', person(), { start: must(await d.post('/me/logins/google/connect', {}), 200) });
  // two ways in, two disconnects at the same moment: one of them must stay
  const both = await Promise.all([d.post('/me/logins/discord/disconnect'), d.post('/me/logins/google/disconnect')]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 409]);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM logins WHERE user_id = $1', [d.id]))[0].n, 1);
  // with a password, the last one can go
  must(await d.post('/me/password', { password: PASSWORD }), 200);
  const left = (await t.sql('SELECT provider FROM logins WHERE user_id = $1', [d.id]))[0].provider;
  assert.deepEqual(must(await d.post(`/me/logins/${left}/disconnect`), 200).body.logins, []);
  must(await t.browser().post('/auth/login', { login: d.username, password: PASSWORD }), 200);
});

// ---- the real adapters, against stand-ins for the providers' servers

const ID = 'client-id-123.apps.example', SECRET = 'client-secret-xyz', REDIRECT = 'https://bots.sc/api/v1/auth/google/callback';
// A stand-in for Google: serves its keys, and answers the token request with whatever ID token the test signs.
function fakeGoogle(maker, claims, { head, signer, keys } = {}) {
  const calls = [], at = Date.parse('2026-12-23T10:00:00Z');
  const full = (c) => ({ iss: 'https://accounts.google.com', aud: ID, azp: ID, sub: '110169484474386276334', email: 'nova@gmail.com', email_verified: true, iat: at / 1000 - 5, exp: at / 1000 + 3600, nonce: 'the-nonce', ...c });
  const fetch = async (url, init = {}) => {
    calls.push({ url, init });
    if (url === 'https://www.googleapis.com/oauth2/v3/certs') return new Response(JSON.stringify({ keys: keys || [maker.jwk] }), { headers: { 'cache-control': 'public, max-age=19000, must-revalidate' } });
    if (url === 'https://oauth2.googleapis.com/token') { const c = full(typeof claims === 'function' ? claims() : claims); for (const k in c) if (c[k] === undefined) delete c[k]; return new Response(JSON.stringify({ access_token: 'ya29.x', token_type: 'Bearer', expires_in: 3599, scope: 'openid email', id_token: maker.sign(c, head, signer) })); }
    throw new Error('unexpected call to ' + url);
  };
  return { calls, g: google({ id: ID, secret: SECRET }, { fetch, now: () => at }), at };
}
const ask = (g) => g.identity({ code: 'the-code', verifier: 'the-verifier', redirect: REDIRECT, nonce: 'the-nonce' });

test('Google: where the browser is sent', () => {
  const u = new URL(google({ id: ID, secret: SECRET }).url({ redirect: REDIRECT, state: 'st', challenge: 'ch', nonce: 'no' }));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.deepEqual(Object.fromEntries(u.searchParams), { client_id: ID, redirect_uri: REDIRECT, response_type: 'code', scope: 'openid email', state: 'st', nonce: 'no', code_challenge: 'ch', code_challenge_method: 'S256', prompt: 'select_account' });
  assert.ok(!u.href.includes(SECRET));
});

test('Google: a good ID token gives the person, and the code is exchanged with the verifier', async () => {
  const maker = tokenMaker(), { g, calls } = fakeGoogle(maker, {});
  assert.deepEqual(await ask(g), { subject: '110169484474386276334', name: 'nova@gmail.com', email: 'nova@gmail.com', handle: '' });
  const token = calls.find((c) => c.url.endsWith('/token')); assert.equal(token.init.method, 'POST'); assert.equal(token.init.redirect, 'error');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(token.init.body)), { grant_type: 'authorization_code', code: 'the-code', redirect_uri: REDIRECT, client_id: ID, client_secret: SECRET, code_verifier: 'the-verifier' });
  await ask(g); await ask(g);
  assert.equal(calls.filter((c) => c.url.endsWith('/certs')).length, 1, 'the keys are kept, not fetched every time');
});

test('Google: every way an ID token can be wrong', async () => {
  const maker = tokenMaker(), other = tokenMaker('test-key-1'), at = Date.parse('2026-12-23T10:00:00Z') / 1000;
  const bad = async (claims, opts, why) => assert.rejects(ask(fakeGoogle(maker, claims, opts).g), (e) => { assert.match(e.message, why); return true; }, String(why));
  await bad({ iss: 'https://accounts.evil.example' }, {}, /wrong issuer/);
  await bad({ iss: undefined }, {}, /wrong issuer/);
  await bad({ aud: 'another-client.apps.example' }, {}, /made for someone else/);
  await bad({ aud: [ID, 'another-client.apps.example'] }, {}, /made for someone else/);
  await bad({ azp: 'another-client.apps.example' }, {}, /made for someone else/);
  await bad({ exp: at - 120 }, {}, /run out/);
  await bad({ exp: undefined }, {}, /run out/);
  await bad({ iat: at + 600 }, {}, /another time/);
  await bad({ iat: at - 3600, exp: at + 60 }, {}, /another time/);
  await bad({ nonce: 'another-nonce' }, {}, /another request/);
  await bad({ nonce: undefined }, {}, /another request/);
  await bad({ sub: undefined }, {}, /no id/);
  await bad({ sub: '' }, {}, /no id/);
  // signatures
  await bad({}, { signer: other.privateKey }, /bad signature/);
  await bad({}, { head: { alg: 'none', kid: 'test-key-1' }, signer: null }, /wrong kind of signature/);
  await bad({}, { head: { alg: 'RS256', kid: 'a-key-google-does-not-list' } }, /does not list/);
  await bad({}, { head: { alg: 'RS256' } }, /wrong kind of signature/);
  // HS256 "signed" with the public key, the classic mix-up
  const pem = (await import('node:crypto')).createPublicKey({ key: maker.jwk, format: 'jwk' }).export({ type: 'spki', format: 'pem' });
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), body = part({ alg: 'HS256', kid: 'test-key-1' }) + '.' + part({ iss: 'https://accounts.google.com', aud: ID, sub: '1', nonce: 'the-nonce', iat: at, exp: at + 60 });
  const forged = body + '.' + createHmac('sha256', pem).update(body).digest('base64url');
  const g = google({ id: ID, secret: SECRET }, { now: () => at * 1000, fetch: async (url) => (url.endsWith('/certs') ? new Response(JSON.stringify({ keys: [maker.jwk] })) : new Response(JSON.stringify({ id_token: forged }))) });
  await assert.rejects(ask(g), /wrong kind of signature/);
  // a changed payload under a real signature
  const real = maker.sign({ iss: 'https://accounts.google.com', aud: ID, sub: '1', nonce: 'the-nonce', iat: at, exp: at + 60 }), [h, , sig] = real.split('.');
  const swapped = [h, part({ iss: 'https://accounts.google.com', aud: ID, sub: '2', nonce: 'the-nonce', iat: at, exp: at + 60 }), sig].join('.');
  const g2 = google({ id: ID, secret: SECRET }, { now: () => at * 1000, fetch: async (url) => (url.endsWith('/certs') ? new Response(JSON.stringify({ keys: [maker.jwk] })) : new Response(JSON.stringify({ id_token: swapped }))) });
  await assert.rejects(ask(g2), /bad signature/);
  for (const junk of ['', 'a.b', 'not.a.token', undefined]) await assert.rejects(ask(google({ id: ID, secret: SECRET }, { now: () => at * 1000, fetch: async (url) => (url.endsWith('/certs') ? new Response(JSON.stringify({ keys: [maker.jwk] })) : new Response(JSON.stringify({ id_token: junk }))) })), /not a token/);
  // the token endpoint saying no, or sending something that is not JSON
  await assert.rejects(ask(google({ id: ID, secret: SECRET }, { fetch: async () => new Response('{"error":"invalid_grant"}', { status: 400 }) })), /answered 400/);
  await assert.rejects(ask(google({ id: ID, secret: SECRET }, { fetch: async () => new Response('<html>') })), /did not answer with JSON/);
});

test('Google: an email counts only when Google runs the mailbox', async () => {
  const maker = tokenMaker(), email = async (claims) => (await ask(fakeGoogle(maker, claims).g)).email;
  assert.equal(await email({ email: 'nova@gmail.com', email_verified: true }), 'nova@gmail.com');
  assert.equal(await email({ email: 'nova@company.example', email_verified: true, hd: 'company.example' }), 'nova@company.example', 'a Workspace domain');
  assert.equal(await email({ email: 'nova@yahoo.example', email_verified: true }), null, 'a Google account on somebody else\'s mailbox');
  assert.equal(await email({ email: 'nova@gmail.com', email_verified: false }), null);
  assert.equal(await email({ email: 'nova@gmail.com', email_verified: 'true' }), null, 'only a real true');
  assert.equal(await email({ email: 'nova@gmail.com.evil.example', email_verified: true }), null);
  assert.equal(await email({ email: undefined }), null);
});

test('Google: new signing keys are picked up, without asking more than once a minute', async () => {
  const old = tokenMaker('key-old'), next = tokenMaker('key-new'); let serving = [old.jwk], signer = old, now = Date.parse('2026-12-23T10:00:00Z'), certs = 0;
  const fetch = async (url) => { if (url.endsWith('/certs')) { certs++; return new Response(JSON.stringify({ keys: serving }), { headers: { 'cache-control': 'max-age=3600' } }); } return new Response(JSON.stringify({ id_token: signer.sign({ iss: 'accounts.google.com', aud: ID, sub: '5', nonce: 'the-nonce', iat: now / 1000, exp: now / 1000 + 600 }, { alg: 'RS256', kid: signer.jwk.kid }) })); };
  const g = google({ id: ID, secret: SECRET }, { fetch, now: () => now });
  assert.equal((await ask(g)).subject, '5'); assert.equal(certs, 1);
  serving = [next.jwk]; signer = next; now += 10_000;
  await assert.rejects(ask(g), /does not list/, 'ten seconds later: not asked again yet'); assert.equal(certs, 1);
  now += 61_000; assert.equal((await ask(g)).subject, '5'); assert.equal(certs, 2);
  signer = old; now += 61_000; await assert.rejects(ask(g), /does not list/, 'a key Google has dropped no longer signs anything');
});

test('Discord: where the browser is sent, and what is asked of Discord afterwards', async () => {
  const u = new URL(discord({ id: '1234567890', secret: SECRET }).url({ redirect: 'https://bots.sc/api/v1/auth/discord/callback', state: 'st', challenge: 'ch', nonce: 'unused' }));
  assert.equal(u.origin + u.pathname, 'https://discord.com/oauth2/authorize');
  assert.deepEqual(Object.fromEntries(u.searchParams), { client_id: '1234567890', redirect_uri: 'https://bots.sc/api/v1/auth/discord/callback', response_type: 'code', scope: 'identify email', state: 'st', code_challenge: 'ch', code_challenge_method: 'S256' });
  const calls = [], me = { id: '80351110224678912', username: 'nova.ray', global_name: 'Nova Ray', email: 'nova@example.com', verified: true };
  const fetch = (user = me, token = { access_token: 'tok', token_type: 'Bearer', scope: 'email identify' }) => async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify(url.endsWith('/token') ? token : user)); };
  const d = (f) => discord({ id: '1234567890', secret: SECRET }, { fetch: f, agent: 'DiscordBot (https://bots.sc, 1)' }).identity({ code: 'the-code', verifier: 'the-verifier', redirect: 'https://bots.sc/api/v1/auth/discord/callback' });
  assert.deepEqual(await d(fetch()), { subject: '80351110224678912', name: 'Nova Ray', email: 'nova@example.com', handle: 'nova.ray' });
  assert.equal(calls[0].url, 'https://discord.com/api/oauth2/token'); assert.equal(calls[0].init.headers.authorization, 'Basic ' + Buffer.from('1234567890:' + SECRET).toString('base64'));
  assert.deepEqual(Object.fromEntries(new URLSearchParams(calls[0].init.body)), { grant_type: 'authorization_code', code: 'the-code', redirect_uri: 'https://bots.sc/api/v1/auth/discord/callback', code_verifier: 'the-verifier' });
  assert.equal(calls[1].url, 'https://discord.com/api/v10/users/@me'); assert.equal(calls[1].init.headers.authorization, 'Bearer tok'); assert.match(calls[1].init.headers['user-agent'], /^DiscordBot \(/);
  // an address Discord has not seen proved is not kept
  assert.equal((await d(fetch({ ...me, verified: false }))).email, null); assert.equal((await d(fetch({ ...me, verified: undefined }))).email, null); assert.equal((await d(fetch({ ...me, email: null }))).email, null);
  assert.equal((await d(fetch({ ...me, email: 'n\u043eva@example.com' }))).email, null, 'nor one with look-alike letters');
  assert.equal((await d(fetch({ ...me, global_name: null }))).name, 'nova.ray');
  await assert.rejects(d(fetch({ ...me, id: undefined })), /no id/); await assert.rejects(d(fetch({ ...me, id: "1' OR '1'='1" })), /no id/);
  await assert.rejects(d(fetch(me, { access_token: 'tok', token_type: 'Bearer', scope: 'email' })), /not the token/);
  await assert.rejects(d(fetch(me, { error: 'invalid_grant' })), /not the token/);
  await assert.rejects(d(async () => new Response('{"message":"401: Unauthorized"}', { status: 401 })), /answered 401/);
});
