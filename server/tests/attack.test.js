// What our own attack on this found (SECURITY.md, section 3), one test for each, so that none of it comes back.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { start, scratch, must, viaProvider, key, PASSWORD, PASSWORD2 } from './kit.js';
import { accounts, readConfig, ConfigError } from '../accounts.js';
import { safeNext, addressKey, cleanIp } from '../accounts/http.js';
import { migrate } from '../accounts/db.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000, HOUR = 60 * MIN;
const confirmFirst = (r) => { assert.equal(r.status, 403, JSON.stringify(r.body)); assert.equal(r.error, 'confirm_first'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- sessions and "Confirm it's you"

test('a copied cookie that a confirmation has replaced cannot finish a change it started and climb back in', async () => {
  const owner = await t.twoStep(await t.signup());
  must(await owner.post('/me/confirm', { code: t.appCode(owner) }), 204);
  // someone with a copy of the cookie uses the owner's confirmation to start an email change to their own address
  const thief = owner.copy();
  must(await thief.post('/me/email', { email: 'thief-inbox@example.com' }), 200); const code = t.code('thief-inbox@example.com');
  // the owner confirms again for something of their own: the copy is now the cookie from before
  must(await owner.post('/me/confirm', { code: t.appCode(owner) }), 204);
  for (const [path, body] of [['/me/email/verify', { code }], ['/me/two-step/off'], ['/me/two-step/codes'], ['/me/sessions/end-others']]) { const r = await thief.post(path, body); assert.equal(r.status, 409, path); assert.equal(r.error, 'try_again'); }
  const s = must(await owner.get('/me/settings'), 200).body; assert.equal(s.email, owner.email); assert.equal(s.two_step.on, true);
  must(await owner.post('/me/two-step/off'), 200), 'and the owner\'s confirmation is still the owner\'s to use';
});

test('finishing a change needs the confirmation that started it to still stand', async () => {
  // changing the email
  const a = await t.signup(); await t.confirm(a); t.tick(9 * MIN);
  must(await a.post('/me/email', { email: 'late-finish@example.com' }), 200); t.tick(2 * MIN);
  confirmFirst(await a.post('/me/email/verify', { code: t.code('late-finish@example.com') }));
  assert.equal(must(await a.get('/me/settings'), 200).body.email, a.email);
  await t.confirm(a); must(await a.post('/me/email/verify', { code: t.code('late-finish@example.com') }), 200);
  // turning two-step on
  const b = await t.signup(); await t.confirm(b); t.tick(9 * MIN);
  const { key: k } = must(await b.post('/me/two-step'), 200).body; t.tick(2 * MIN);
  const { codeAt, stepAt } = await import('../accounts/twostep.js'), { unbase32 } = await import('./kit.js');
  confirmFirst(await b.post('/me/two-step/verify', { code: codeAt(unbase32(k), stepAt(t.time)) }));
  assert.equal(must(await b.get('/me/settings'), 200).body.two_step.on, false);
  // connecting Discord
  const c = await t.signup(); await t.confirm(c); t.tick(9 * MIN);
  const going = must(await c.post('/me/logins/discord/connect', {}), 200); t.tick(2 * MIN);
  const back = await viaProvider(t, c, 'discord', { subject: '770000000000000001', name: 'Late' }, { start: going });
  assert.match(back.location, /error=expired/); assert.deepEqual(must(await c.get('/me/settings'), 200).body.logins, []);
});

test('one confirmation answers one question: used for a change, it does not also turn two-step off', async () => {
  const b = await t.twoStep(await t.signup());
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  must(await b.post('/me/email', { email: 'one-question@example.com' }), 200);
  confirmFirst(await b.post('/me/two-step/off')); confirmFirst(await b.post('/me/two-step/codes')); confirmFirst(await b.post('/me/deletion', { username: b.username }));
});

test('turning two-step on ends every other session and forgets every other browser', async () => {
  const b = await t.signup(), other = await t.login(b), third = await t.login(b);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM devices WHERE user_id = $1', [b.id]))[0].n, 3);
  await t.twoStep(b);
  assert.equal((await other.get('/me')).status, 401); assert.equal((await third.get('/me')).status, 401); must(await b.get('/me'), 200);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM devices WHERE user_id = $1', [b.id]))[0].n, 1, 'a browser from before has no count of its own for guessing codes');
  // and "log out everywhere else" forgets them too
  const again = await t.login(b); must(await b.post('/me/confirm', { code: t.appCode(b) }), 204); must(await b.post('/me/sessions/end-others'), 204);
  assert.equal((await again.get('/me')).status, 401); assert.equal((await t.sql('SELECT count(*)::int AS n FROM devices WHERE user_id = $1', [b.id]))[0].n, 1);
});

// ---- getting in

test('a login that is on its way when the password changes does not outlive the change', async () => {
  for (const delay of [0, 15, 30, 40, 50, 60, 75]) {
    const owner = await t.signup(), thief = t.browser();
    const [changed] = await Promise.all([owner.post('/me/password', { current: PASSWORD, password: PASSWORD2 }), sleep(delay).then(() => thief.post('/auth/login', { login: owner.username, password: PASSWORD }))]);
    must(changed, 200);
    assert.equal((await thief.get('/me')).status, 401, `started ${delay} ms after the change began`);
    assert.equal((await t.sql('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [owner.id]))[0].n, 1);
  }
});

test('a reset that is on its way when the password is reset does not outlive it either', async () => {
  for (const delay of [0, 30, 50, 70]) {
    const owner = await t.signup(), thief = t.browser(), r = t.browser();
    must(await r.post('/auth/code', { email: owner.email, intent: 'reset' }), 200); must(await r.post('/auth/verify', { token: t.link(owner.email) }), 200);
    const [reset] = await Promise.all([r.post('/auth/password', { password: PASSWORD2 }), sleep(delay).then(() => thief.post('/auth/login', { login: owner.username, password: PASSWORD }))]);
    must(reset, 200); assert.equal((await thief.get('/me')).status, 401, `started ${delay} ms after`);
  }
});

test('a reset code sent to an address the account has since left opens nothing', async () => {
  const b = await t.signup(), old = b.email, r = t.browser();
  must(await r.post('/auth/code', { email: old, intent: 'reset' }), 200); const code = t.code(old), link = t.link(old);
  const [kept] = await t.sql("SELECT * FROM email_codes WHERE slot = $1", ['reset:' + old]);
  await t.confirm(b); must(await b.post('/me/email', { email: 'moved-away@example.com' }), 200); must(await b.post('/me/email/verify', { code: t.code('moved-away@example.com') }), 200);
  // the change removes such codes. Put this one back, as if it had been written a moment after the change went through.
  assert.equal((await t.sql("SELECT count(*)::int AS n FROM email_codes WHERE slot = $1", ['reset:' + old]))[0].n, 0);
  await t.sql('INSERT INTO email_codes (slot, purpose, user_id, email, email_key, code_hash, bound_hash, token_hash, tries, code_until, token_until, sent_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11)',
    [kept.slot, kept.purpose, kept.user_id, kept.email, kept.email_key, kept.code_hash, kept.bound_hash, kept.token_hash, kept.code_until, kept.token_until, kept.sent_at]);
  assert.equal((await r.post('/auth/verify', { email: old, code, intent: 'reset' })).status, 400);
  await t.sql("UPDATE email_codes SET tries = 0 WHERE slot = $1", ['reset:' + old]);
  assert.equal((await t.browser().post('/auth/verify', { token: link })).status, 400);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM pending_logins WHERE user_id = $1', [b.id]))[0].n, 0);
});

test('a link from an email does not swap the account a browser is logged in to', async () => {
  const victim = await t.signup(), attacker = await t.signup(), a = t.browser();
  // the attacker asks for a login link to their own account, and gets the victim to open it
  must(await a.post('/auth/code', { email: attacker.email, intent: 'signup' }), 200); const link = t.link(attacker.email);
  const r = await victim.post('/auth/verify', { token: link });
  assert.equal(r.status, 409); assert.equal(r.error, 'logged_in'); assert.match(r.body.error.message, new RegExp(victim.username));
  assert.equal(must(await victim.get('/me'), 200).body.username, victim.username); assert.equal((await t.sql('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [victim.id]))[0].n, 1);
  // nor does a sign-up link start a new account there
  must(await a.post('/auth/code', { email: 'bait-signup@example.com', intent: 'signup' }), 200);
  assert.equal((await victim.post('/auth/verify', { token: t.link('bait-signup@example.com') })).status, 409);
  assert.equal((await victim.get('/auth/pending')).status, 404);
  // the link was not used up: its owner can still open it, and so can the same person once logged out
  must(await victim.post('/auth/logout'), 204);
  assert.deepEqual(must(await t.browser().post('/auth/verify', { token: link }), 200).body, { logged_in: true });
  // a link to the account that is logged in already is fine: it is a new login, as before
  t.tick(31_000); must(await t.browser().post('/auth/code', { email: attacker.email, intent: 'signup' }), 200);
  assert.deepEqual(must(await attacker.post('/auth/verify', { token: t.link(attacker.email) }), 200).body, { logged_in: true });
  assert.equal(must(await attacker.get('/me'), 200).body.username, attacker.username);
});

test('wrong codes are counted for the address across every code sent to it, and the link still works', async () => {
  const b = await t.signup(); must(await b.post('/auth/logout'), 204); let judged = 0, last;
  t.tick(HOUR);
  for (let round = 0; round < 3; round++) {
    const g = t.browser(); must(await g.post('/auth/code', { email: b.email, intent: 'signup' }), 200); const real = t.code(b.email);
    for (let i = 0; i < 5; i++) { last = await g.post('/auth/verify', { email: b.email, code: real === '111111' ? '222222' : '111111', intent: 'signup' }); if (last.status === 400) judged++; }
    t.tick(31_000);
  }
  assert.equal(judged, 10, 'ten guesses in a day, however many codes are asked for');
  assert.equal(last.status, 429); assert.match(last.body.error.message, /link in the email/);
  // even the right code waits now, from a browser the account does not know
  const g = t.browser(); must(await g.post('/auth/code', { email: b.email, intent: 'signup' }), 200);
  assert.equal((await g.post('/auth/verify', { email: b.email, code: t.code(b.email), intent: 'signup' })).status, 429);
  // the link is 256 random bits and is not a guess: it still logs its owner in
  assert.deepEqual(must(await t.browser().post('/auth/verify', { token: t.link(b.email) }), 200).body, { logged_in: true });
  // and the owner's own browser has a count of its own
  t.tick(31_000); must(await b.post('/auth/code', { email: b.email, intent: 'signup' }), 200);
  assert.deepEqual(must(await b.post('/auth/verify', { email: b.email, code: t.code(b.email), intent: 'signup' }), 200).body, { logged_in: true });
  assert.ok((await t.events(b.id)).some((e) => e.event === 'limit_reached' && e.detail.rule === 'codeMisses'));
});

test('the second step: ten wrong codes in a day, then long waits, and the owner is told', async () => {
  const b = await t.twoStep(await t.signup()); let judged = 0; const before = t.inbox(b.email).length;
  for (let day = 0; day < 2; day++) for (let n = 0; n < 24 * 4; n++) {
    const g = t.browser(); if ((await g.post('/auth/login', { login: b.username, password: PASSWORD })).status === 200 && (await g.post('/auth/two-step', { code: '000000' })).status === 400) judged++;
    t.tick(15 * MIN);
  }
  assert.ok(judged >= 10 && judged <= 30, 'guesses judged in two days: ' + judged);
  assert.ok(t.inbox(b.email).slice(before).some((m) => /Someone has your bots\.sc password/.test(m.subject)));
});

test('the cookie that marks a known browser is only ever one made here for that account', async () => {
  const victim = await t.signup(), attacker = await t.signup();
  // planted: a value the attacker made up, and one the server gave the attacker for their own account
  for (const planted of ['P'.repeat(43), attacker.cookie('device')]) {
    const v = t.browser(); v.setCookie('device', planted);
    must(await v.post('/auth/login', { login: victim.username, password: PASSWORD }), 200);
    assert.notEqual(v.cookie('device'), planted, 'the browser is given a new one');
    // so the attacker, who knows the planted value, is still a stranger to the victim's account
    const a = t.browser(); a.setCookie('device', planted); const mails = t.inbox(victim.email).length;
    must(await a.post('/auth/login', { login: victim.username, password: PASSWORD }), 200);
    assert.match(t.inbox(victim.email).at(-1).subject, /New login/); assert.equal(t.inbox(victim.email).length, mails + 1);
  }
});

test('logging out takes what the browser had half done with it', async () => {
  const b = await t.twoStep(await t.signup()), g = t.browser();
  must(await g.post('/auth/login', { login: b.username, password: PASSWORD }), 200); const copy = g.copy();
  must(await g.post('/auth/logout'), 204);
  assert.equal((await copy.post('/auth/two-step', { code: t.appCode(b) })).status, 401);
  const p = t.browser(); must(await p.post('/auth/code', { email: 'half-done@example.com', intent: 'signup' }), 200); must(await p.post('/auth/verify', { token: t.link('half-done@example.com') }), 200);
  const pc = p.copy(); must(await p.post('/auth/logout'), 204); assert.equal((await pc.get('/auth/pending')).status, 404);
});

test('names that read as "works here" are kept back, however they are dressed', async () => {
  for (const name of ['Admin_', 'admin1', '_admin_', 'bots_support', 'support_', 'x_billing_x', 'Official_99', 'bots_sc_help', 'BotsSc', 'security_team', 'the_moderator', 'staff_1']) {
    const r = must(await t.browser().get('/auth/username?name=' + name), 200).body; assert.equal(r.available, false, name);
  }
  for (const name of ['BotsScHelp', 'botssc_1', 'bots_dotsc', 'Bots_Sc']) assert.equal(must(await t.browser().get('/auth/username?name=' + name), 200).body.available, false, name);
  for (const name of ['administer', 'supporter_9', 'robots_fan', 'modern_art', 'teammate', 'botscripter', 'bot_scout', 'bots_scripts']) assert.equal(must(await t.browser().get('/auth/username?name=' + name), 200).body.available, true, name);
});

// ---- settings

test('a changed username: the owner is told, can go straight back, and two changes at once do not break anything', async () => {
  const b = await t.signup({ username: 'WellKnownSeller' });
  // a copy of the cookie is not enough to change it
  confirmFirst(await b.copy().patch('/me/settings', { username: 'changed_by_a_copy' })); assert.equal(t.inbox(b.email).filter((m) => /username/.test(m.subject)).length, 0);
  await t.confirm(b);
  must(await b.patch('/me/settings', { username: 'changed_by_someone' }), 200);
  const mail = t.letter(b.email); assert.match(mail.subject, /username was changed/); assert.match(mail.text, /from WellKnownSeller to changed_by_someone/);
  // a third name has to wait 14 days, going back does not
  assert.equal((await b.patch('/me/settings', { username: 'yet_another_name' })).error, 'too_soon');
  assert.equal(must(await b.patch('/me/settings', { username: 'WellKnownSeller' }), 200).body.username, 'WellKnownSeller');
  must(await t.browser().post('/auth/login', { login: 'wellknownseller', password: PASSWORD }), 200);
  // going to and fro does not let an account keep a pile of names from everyone else: two old ones at most
  let d = await t.signup({ username: 'pile_one' }); const held = async () => (await t.sql('SELECT name_key FROM usernames WHERE user_id = $1 AND held_until IS NOT NULL ORDER BY name_key', [d.id])).map((r) => r.name_key);
  for (const name of ['pile_two', 'pile_three', 'pile_four']) {
    await t.confirm(d); must(await d.patch('/me/settings', { username: name }), 200); must(await d.patch('/me/settings', { username: 'pile_one' }), 200);
    t.tick(14 * 86_400_000 + MIN); d = await t.login(d); // two weeks on, the session has run out
  }
  assert.equal((await held()).length, 2); assert.equal((await t.user('pile_one')).id, d.id);
  assert.deepEqual(must(await t.browser().get('/auth/username?name=pile_two'), 200).body, { available: true }, 'the one it left longest ago is free again');
  // only the capitals, and a real change, at the same moment
  const c = await t.signup({ username: 'race_name_one' }); await t.confirm(c);
  const all = await Promise.all([c.patch('/me/settings', { username: 'Race_Name_One' }), c.patch('/me/settings', { username: 'race_name_two' }), c.patch('/me/settings', { username: 'RACE_NAME_ONE' }), c.patch('/me/settings', { username: 'race_name_three' })]);
  assert.ok(all.every((r) => r.status < 500), all.map((r) => r.status).join()); assert.equal(t.errors.length, 0);
  const row = await t.sql('SELECT username, username_key FROM users WHERE id = $1', [c.id]); assert.equal(row[0].username.toLowerCase(), row[0].username_key);
});

test('an id with a zero byte in it is not found, not an error', async () => {
  const b = await t.signup();
  for (const id of ['%00', 'ses_%00abcdefghijk', 'ses_abcdefghijk%00', "ses_'%20OR%201=1--", 'ses_' + 'a'.repeat(200)]) { const r = await b.post(`/me/sessions/${id}/end`); assert.equal(r.status, 404, id); }
  assert.equal(t.errors.length, 0);
});

test('codes to confirm by email are counted for each session, so one cannot use up another\'s', async () => {
  const b = t.browser(); assert.equal((await viaProvider(t, b, 'discord', { subject: '771000000000000001', name: 'Mailer', email: 'confirm-by-mail@example.com', handle: '' }, { intent: 'signup' })).location, '/signup/?step=username');
  must(await b.post('/auth/signup', { username: 'confirm_by_mail' }), 200);
  const other = t.browser(); await viaProvider(t, other, 'discord', { subject: '771000000000000001', name: 'Mailer', email: 'confirm-by-mail@example.com', handle: '' }, { intent: 'login' }); must(await other.get('/me'), 200);
  let r; for (let i = 0; i < 6; i++) { r = await b.post('/me/confirm/code'); t.tick(31_000); }
  assert.equal(r.status, 429, 'five an hour in one session');
  must(await other.post('/me/confirm/code'), 200); must(await other.post('/me/confirm', { code: t.code('confirm-by-mail@example.com') }), 204);
});

test('one address is only written to so often, however many accounts ask to change to it', async () => {
  const target = 'written-to-often@example.com'; let sent = 0, last;
  for (let i = 0; i < 7; i++) { const b = await t.signup(); await t.confirm(b); last = await b.post('/me/email', { email: target }); if (last.status === 200) sent++; }
  assert.equal(sent, 5); assert.equal(last.status, 429); assert.equal(t.inbox(target).length, 5);
});

test('tries at setting two-step up do not use up the tries at confirming', async () => {
  const b = await t.signup(); await t.confirm(b); must(await b.post('/me/two-step'), 200);
  for (let i = 0; i < 8; i++) assert.equal((await b.post('/me/two-step/verify', { code: '000000' })).status, 400);
  must(await b.post('/me/confirm', { password: PASSWORD }), 204);
});

// ---- requests

test('another site\'s page cannot spend a visitor\'s allowance: its fetches are turned away uncounted', async () => {
  const b = t.browser(), img = { 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'no-cors', 'sec-fetch-dest': 'image' };
  for (let i = 0; i < 320; i++) { const r = await b.send('GET', i % 2 ? '/auth/discord?intent=login' : '/me', undefined, { headers: img }); if (i < 3 || i > 317) { assert.equal(r.status, 403); assert.equal(r.error, 'other_site'); } }
  // the visitor, same address, is not held up: neither by the general limit nor by the one on Discord and Google
  assert.equal((await b.get('/me')).status, 401); assert.equal((await b.get('/auth/discord?intent=login')).status, 303);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM oauth_states'))[0].n >= 1, true);
  // frames and same-site neighbours too; a person arriving by a link, or back from Discord, is let through
  for (const h of [{ 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'iframe' }, { 'sec-fetch-site': 'same-site', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }]) assert.equal((await b.send('GET', '/me', undefined, { headers: h })).status, 403);
  for (const h of [{ 'sec-fetch-site': 'cross-site', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }, { 'sec-fetch-site': 'none', 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' }, { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty' }]) assert.equal((await b.send('GET', '/me', undefined, { headers: h })).status, 401);
});

test('next: the answer is judged after the address parser has had its say', () => {
  const o = 'https://bots.sc';
  for (const n of ['/.//evil.example/x', '/%2e//evil.example/x', '/a/..//evil.example', '/..//..//evil.example', '/x/../..//evil', '/%2e%2e//evil.example', '/.%2e//evil.example/', '/./\\evil', '//evil', '/\\evil', '/\t/evil.example', 'https://evil.example/', 'javascript:alert(1)', '', null, undefined, 7, '/' + 'a'.repeat(600)])
    assert.equal(safeNext(n, o), '/panel/', String(n));
  for (const n of ['/panel/', '/settings/?a=1#security', '/panel/#orders', '/a//b', '/a/../b']) { const to = safeNext(n, o); assert.equal(new URL(to, o).origin, o); assert.ok(!to.startsWith('//')); assert.equal(safeNext(to, o), to, 'and it is stable: cleaning it twice changes nothing'); }
  assert.equal(safeNext('/a/../b', o), '/b');
});

test('an address written with a port is still that address, not one everybody shares', () => {
  assert.equal(addressKey('203.0.113.7:51234'), '203.0.113.7'); assert.equal(cleanIp('203.0.113.7:51234'), '203.0.113.7');
  assert.equal(addressKey('[2001:db8:1:2::9]:443'), '2001:db8:1:2::/64'); assert.equal(cleanIp('[2001:db8:1:2::9]:443'), '2001:db8:1:2::9');
  assert.equal(addressKey('::FFFF:203.0.113.9'), '203.0.113.9');
  for (const junk of ['', null, 'junk', '999.1.1.1:80', '203.0.113.7:', '[]:80']) { assert.equal(addressKey(junk), 'unknown'); assert.equal(cleanIp(junk), null); }
});

test('when no address can be read the log says so, once', async () => {
  const s = await start({ database: t.base, env: t.env });
  try {
    const ask = () => s.handle(new Request('http://localhost:4321/api/v1/me'), {});
    assert.equal((await ask()).status, 401); assert.equal((await ask()).status, 401);
    assert.equal(s.errors.filter((l) => /no address that can be read/.test(l)).length, 1);
  } finally { await s.close(); }
});

// ---- the database

test('the audit log: the API\'s role cannot pick a line\'s number, date it in the past, or use up the numbers ahead', async () => {
  const b = await t.signup(), [{ top }] = await t.sql('SELECT max(id) AS top FROM audit_log');
  for (const sql of [
    `INSERT INTO audit_log (id, at, event) OVERRIDING SYSTEM VALUE VALUES (0, now() - interval '1 year', 'forged')`,
    `INSERT INTO audit_log (id, recorded, at, event) VALUES (-5, now() - interval '1 year', now() - interval '1 year', 'forged')`,
    `INSERT INTO audit_log (id, recorded, at, event) VALUES (${+top + 1}, now(), now(), 'squatting'), (${+top + 2}, now(), now(), 'squatting'), (${+top + 3}, now(), now(), 'squatting')`,
  ]) await t.appSql(sql).catch(() => {});
  const rows = await t.sql("SELECT id, recorded, event FROM audit_log WHERE event IN ('forged', 'squatting') ORDER BY id");
  for (const r of rows) { assert.ok(+r.id > +top, 'given the next number, not the one it asked for'); assert.ok(Date.now() - +r.recorded < 60_000, 'and the time on the database\'s own clock'); }
  // and the log still takes lines
  assert.equal((await t.browser().post('/auth/login', { login: b.username, password: 'a wrong password' })).status, 401); assert.equal(t.errors.length, 0);
  for (const sql of ["SELECT nextval('audit_log_ids')", "SELECT setval('audit_log_ids', 1)", 'ALTER SEQUENCE audit_log_ids RESTART', 'DROP TRIGGER audit_log_stamp ON audit_log', 'SELECT audit_log_stamp()'])
    await assert.rejects(t.appSql(sql), (e) => ['42501', '0A000', '39P01'].includes(e.code), sql);
  const order = await t.sql('SELECT id, recorded FROM audit_log ORDER BY id'); for (let i = 1; i < order.length; i++) assert.ok(order[i].recorded >= order[i - 1].recorded);
});

test('it will not start as a role that was given anything more than rows to read and write', async () => {
  const s = await scratch(), cfg = readConfig({ ...t.env, DATABASE_URL: s.appUrl }), admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL }), owner = new pg.Client({ connectionString: s.ownerUrl });
  await admin.connect(); await owner.connect();
  const starts = async () => { const h = await accounts({ config: cfg, mail: async () => {} }); await h.close(); };
  try {
    await migrate(s.ownerUrl, s.app); await starts();
    for (const [who, grant, revoke] of [
      [admin, `GRANT pg_read_server_files TO "${s.app}"`, `REVOKE pg_read_server_files FROM "${s.app}"`], [admin, `GRANT pg_execute_server_program TO "${s.app}"`, `REVOKE pg_execute_server_program FROM "${s.app}"`],
      [admin, `ALTER ROLE "${s.app}" REPLICATION`, `ALTER ROLE "${s.app}" NOREPLICATION`], [admin, `GRANT ALL ON DATABASE "${s.name}" TO "${s.app}"`, `REVOKE ALL ON DATABASE "${s.name}" FROM "${s.app}"; GRANT CONNECT ON DATABASE "${s.name}" TO "${s.app}"`],
      [owner, `GRANT TRIGGER ON users TO "${s.app}"`, `REVOKE TRIGGER ON users FROM "${s.app}"`], [owner, `GRANT TRUNCATE ON sessions TO "${s.app}"`, `REVOKE TRUNCATE ON sessions FROM "${s.app}"`],
      [owner, `GRANT USAGE ON SEQUENCE audit_log_ids TO "${s.app}"`, `REVOKE ALL ON SEQUENCE audit_log_ids FROM "${s.app}"`], [owner, `GRANT INSERT ON migrations TO "${s.app}"`, `REVOKE INSERT ON migrations FROM "${s.app}"`],
    ]) { await who.query(grant); await assert.rejects(starts(), /can do more than the API needs/, grant); await who.query(revoke); await starts(); }
  } finally { await admin.end(); await owner.end(); await s.drop(); }
});

test('settings left on the API\'s role do not follow it into a connection', async () => {
  const s = await scratch(), admin = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.connect();
  try {
    await migrate(s.ownerUrl, s.app);
    await admin.query(`ALTER ROLE "${s.app}" SET search_path = pg_temp, nowhere`); await admin.query(`ALTER ROLE "${s.app}" SET default_transaction_read_only = on`);
    const live = await start({ database: s });
    try {
      const b = await live.signup(); must(await b.get('/me'), 200);
      // a connection made any other way does get them, so the settings were really there to be ignored
      assert.equal((await live.appSql('SHOW default_transaction_read_only'))[0].default_transaction_read_only, 'on'); await assert.rejects(live.appSql('SELECT count(*) FROM users'), { code: '42P01' });
    } finally { await live.close(); }
  } finally { await admin.end(); await s.drop(); }
});

// ---- secrets

test('a secret that was typed or counted out is refused, though it is long enough and looks like base64', () => {
  const env = (v) => ({ ...t.env, TOKEN_KEY: v });
  for (const weak of ['correcthorsebatterystaplecorrecthorsebatterystaple', 'ThisIsMyVeryLongSecretPassphraseForTheTokenKeyOk', Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString('base64'), Buffer.from(Array.from({ length: 48 }, (_, i) => (i * 5) & 255)).toString('base64'), 'A'.repeat(44), 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz'])
    assert.throws(() => readConfig(env(weak)), (e) => e instanceof ConfigError && /TOKEN_KEY (is not random|has no digit)/.test(e.message) && !e.message.includes(weak), weak);
  // what the README's command makes is let through, but for the one in 1,500 or so with no digit in it, which says so
  let refused = 0;
  for (let i = 0; i < 20000; i++) try { readConfig(env(randomBytes(32).toString('base64'))); } catch (e) { refused++; assert.match(e.message, /TOKEN_KEY has no digit in it/); }
  assert.ok(refused < 60, 'refused ' + refused + ' of 20000');
});
