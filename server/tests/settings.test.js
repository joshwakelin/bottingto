// Account settings: every row of that table in panel/API.md, and "Confirm it's you".
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must, viaProvider, unzip, unbase32, PASSWORD, PASSWORD2, LEAKED } from './kit.js';
import { codeAt, stepAt } from '../accounts/twostep.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000, DAY = 86_400_000;
const confirmFirst = (r, method) => { assert.equal(r.status, 403, JSON.stringify(r.body)); assert.equal(r.error, 'confirm_first'); assert.equal(r.body.error.method, method); };
// Someone who signed up with Discord: no password, and an email only if Discord vouches for one.
let people = 0;
async function viaDiscord({ email = null, username } = {}) {
  const b = t.browser(), n = ++people, name = username || `discord_person_${n}`, subject = String(880000000000 + n);
  const back = await viaProvider(t, b, 'discord', { subject, name: 'D ' + n, email, handle: '' }, { intent: 'signup' });
  assert.equal(back.location, '/signup/?step=username');
  must(await b.post('/auth/signup', { username: name }), 200);
  return Object.assign(b, { username: name, email, subject, id: (await t.user(name)).id });
}

test('GET /me/settings: the whole page, in the shape the contract gives', async () => {
  const b = await t.signup({ email: 'shape@example.com', username: 'shape_of_it' });
  const s = must(await b.get('/me/settings'), 200).body;
  assert.deepEqual(s, {
    id: b.id, username: 'shape_of_it', admin: false, picture: s.picture, created_at: s.created_at, email: 'shape@example.com', pending_email: null, has_password: true, password_changed_at: s.created_at,
    logins: [], two_step: { on: false, codes_left: 0 }, emails: { orders: true, waitlist: true, low_balance: true, low_balance_cents: 1000, news: false },
  });
  assert.match(s.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/); assert.match(s.id, /^usr_/);
});

test('PATCH /me/settings: a picture, or which emails to get, one thing at a time', async () => {
  const b = await t.signup();
  assert.equal(must(await b.patch('/me/settings', { picture: 'iceberg' }), 200).body.picture, 'iceberg');
  assert.equal(must(await b.get('/me'), 200).body.picture, 'iceberg');
  assert.deepEqual(must(await b.patch('/me/settings', { emails: { news: true } }), 200).body.emails, { orders: true, waitlist: true, low_balance: true, low_balance_cents: 1000, news: true });
  assert.deepEqual(must(await b.patch('/me/settings', { emails: { orders: false, waitlist: false, low_balance: false, low_balance_cents: 2500 } }), 200).body.emails, { orders: false, waitlist: false, low_balance: false, low_balance_cents: 2500, news: true });
  for (const body of [{}, { picture: 'dragon' }, { picture: 5 }, { picture: 'iceberg', emails: { news: false } }, { emails: {} }, { emails: { security: false } }, { emails: { news: 'yes' } }, { emails: { low_balance_cents: 99 } }, { emails: { low_balance_cents: 1000001 } }, { emails: { low_balance_cents: 10.5 } }, { emails: [true] }, { emails: null },
    { balance_cents: 100000 }, { id: 'usr_other' }, { email: 'x@example.com' }, { two_step: { on: false } }, { has_password: false }, { deletes_at: null }])
    assert.equal((await b.patch('/me/settings', body)).status, 400, JSON.stringify(body));
  assert.equal(must(await b.get('/me/settings'), 200).body.emails.low_balance_cents, 2500, 'none of that changed anything');
});

test('PATCH /me/settings: a new username, and the old one held for 30 days', async () => {
  const b = await t.signup({ username: 'Old_Name' }), other = await t.signup({ username: 'someone_else' });
  // a name nobody can have is refused straight away, and the name it has already is no change at all
  let r = await b.patch('/me/settings', { username: 'no' }); assert.equal(r.status, 400); assert.equal(r.error, 'bad_username');
  r = await b.patch('/me/settings', { username: 'support' }); assert.equal(r.status, 409);
  assert.equal(must(await b.patch('/me/settings', { username: 'Old_Name' }), 200).body.username, 'Old_Name', 'the name it has');
  // any change, even of the capitals alone, is asked for like the other changes that matter: the cookie is not enough
  confirmFirst(await b.patch('/me/settings', { username: 'New_Name' }), 'password'); confirmFirst(await b.patch('/me/settings', { username: 'OLD_name' }), 'password');
  assert.equal(must(await b.get('/me'), 200).body.username, 'Old_Name');
  await t.confirm(b);
  r = await b.patch('/me/settings', { username: 'Someone_Else' }); assert.equal(r.status, 409); assert.equal(r.error, 'username_taken');
  assert.equal(must(await b.patch('/me/settings', { username: 'OLD_name' }), 200).body.username, 'OLD_name', 'only the capitals: no wait before the next change');

  assert.equal(must(await b.patch('/me/settings', { username: 'New_Name' }), 200).body.username, 'New_Name');
  assert.equal(must(await b.get('/me'), 200).body.username, 'New_Name');
  must(await t.browser().post('/auth/login', { login: 'new_name', password: PASSWORD }), 200);
  assert.equal((await t.browser().post('/auth/login', { login: 'old_name', password: PASSWORD })).status, 401);
  // nobody else can have the old name yet
  assert.deepEqual(must(await other.get('/auth/username?name=old_name'), 200).body, { available: false });
  await t.confirm(other); assert.equal((await other.patch('/me/settings', { username: 'Old_Name' })).status, 409);
  const fresh = t.browser(); must(await fresh.post('/auth/code', { email: 'wants-old-name@example.com', intent: 'signup' }), 200); must(await fresh.post('/auth/verify', { token: t.link('wants-old-name@example.com') }), 200);
  assert.equal((await fresh.post('/auth/signup', { username: 'old_name', password: PASSWORD })).status, 409);

  // and one account cannot change again for 14 days
  r = await b.patch('/me/settings', { username: 'Third_Name' }); assert.equal(r.status, 400); assert.equal(r.error, 'too_soon'); assert.match(r.body.error.message, /again in 14 days/);
  t.tick(13 * DAY); await t.confirm(b); r = await b.patch('/me/settings', { username: 'Third_Name' }); assert.equal(r.error, 'too_soon'); assert.match(r.body.error.message, /again in 1 day\./);
  t.tick(DAY + MIN); await t.confirm(b);
  assert.equal(must(await b.patch('/me/settings', { username: 'Old_Name' }), 200).body.username, 'Old_Name', 'its own old name is its to take back');
  // 30 days after it was let go, a held name is free
  t.tick(30 * DAY + MIN);
  const back = await t.login(other); await t.confirm(back); // a month on, the old session has run out
  assert.deepEqual(must(await back.get('/auth/username?name=new_name'), 200).body, { available: true });
  assert.equal(must(await back.patch('/me/settings', { username: 'New_Name' }), 200).body.username, 'New_Name');
  assert.deepEqual((await t.events(b.id)).filter((e) => e.event === 'username_changed').map((e) => e.detail.to), ['New_Name', 'Old_Name']);
});

test('PATCH /me/settings: two people changing to one username at the same moment', async () => {
  const people = await Promise.all(Array.from({ length: 4 }, () => t.signup())); for (const p of people) await t.confirm(p);
  const answers = await Promise.all(people.map((p, i) => p.patch('/me/settings', { username: i % 2 ? 'contested' : 'Contested' })));
  assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409, 409, 409]);
  assert.equal((await t.sql("SELECT count(*)::int AS n FROM users WHERE username_key = 'contested'"))[0].n, 1);
  for (const [i, p] of people.entries()) if (answers[i].status === 409) assert.equal(must(await p.get('/me'), 200).body.username, p.username, 'the others keep the names they had');
});

test('"Confirm it\'s you": asked for first, by the method the account has', async () => {
  const b = await t.signup();
  confirmFirst(await b.post('/me/email', { email: 'new-address@example.com' }), 'password');
  confirmFirst(await b.post('/me/two-step'), 'password');
  let r = await b.post('/me/confirm', { password: 'not-my-password' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_password'); assert.ok(r.body.error.message);
  for (const body of [{}, { password: PASSWORD, code: '123456' }, { password: 5 }, { password: PASSWORD, extra: 1 }]) assert.equal((await b.post('/me/confirm', body)).status, 400, JSON.stringify(body));
  r = await b.post('/me/confirm', { code: '123456' }); assert.equal(r.status, 400, 'a code, for an account that confirms by password');
  r = await b.post('/me/confirm/code'); assert.equal(r.status, 400, 'and no code is sent to it');
  const before = b.cookie('session');
  r = must(await b.post('/me/confirm', { password: PASSWORD }), 204); assert.equal(r.raw.length, 0);
  assert.notEqual(b.cookie('session'), before, 'confirming gives the session a new cookie');
  must(await b.post('/me/email', { email: 'new-address@example.com' }), 200);
  assert.deepEqual((await t.events(b.id)).filter((e) => /confirm/.test(e.event)).map((e) => e.event), ['confirm_failed', 'confirmed']);
});

test('"Confirm it\'s you": never 401, whoever asks', async () => {
  const nobody = t.browser();
  for (const body of [{ password: PASSWORD }, { code: '123456' }, {}]) { const r = await nobody.post('/me/confirm', body); assert.equal(r.status, 400, JSON.stringify(body)); assert.ok(r.body.error.message); }
  const stale = t.browser(); stale.setCookie('session', 'B'.repeat(43));
  assert.equal((await stale.post('/me/confirm', { password: PASSWORD })).status, 400);
  const gone = await t.signup(), copy = gone.copy(); must(await gone.post('/auth/logout'), 204);
  assert.equal((await copy.post('/me/confirm', { password: PASSWORD })).status, 400, 'a session that has ended');
  assert.equal((await copy.get('/me')).status, 401, 'while everything else does say so');
});

test('"Confirm it\'s you": good for 10 minutes for some things, for one request within a minute for others', async () => {
  const b = await t.twoStep(await t.signup());
  // one confirmation, one use
  confirmFirst(await b.post('/me/two-step/codes'), 'app');
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  assert.equal(must(await b.post('/me/two-step/codes'), 200).body.codes.length, 8);
  confirmFirst(await b.post('/me/two-step/codes'), 'app');
  confirmFirst(await b.post('/me/two-step/off'), 'app');
  confirmFirst(await b.post('/me/deletion', { username: b.username }), 'app');
  // but the same confirmation still stands for the 10-minute things
  must(await b.post('/me/email', { email: 'ten-minutes@example.com' }), 200);
  t.tick(9 * MIN);
  must(await b.post('/me/logins/discord/connect', { next: '/settings/#security' }), 200);
  t.tick(MIN + 1000);
  confirmFirst(await b.post('/me/logins/discord/connect', { next: '/settings/#security' }), 'app');
  // within a minute: after that the one use is gone
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  t.tick(61_000);
  confirmFirst(await b.post('/me/two-step/off'), 'app');
  // sent twice at once, it is still one use
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  const both = await Promise.all([b.post('/me/two-step/codes'), b.post('/me/two-step/codes')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 403]);
});

test('"Confirm it\'s you": with two-step login on, only the app or a recovery code will do', async () => {
  const b = await t.twoStep(await t.signup());
  let r = await b.post('/me/confirm', { password: PASSWORD }); assert.equal(r.status, 400, 'the password is not enough any more');
  confirmFirst(await b.post('/me/two-step/off'), 'app');
  r = await b.post('/me/confirm', { code: '000000' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code');
  const code = t.appCode(b); must(await b.post('/me/confirm', { code }), 204);
  must(await b.post('/me/two-step/codes'), 200);
  r = await b.post('/me/confirm', { code }); assert.equal(r.status, 400, 'an app code confirms once');
  const fresh = must(await b.get('/me/settings'), 200).body.two_step.codes_left; assert.equal(fresh, 8);
  const codes = (await (async () => { must(await b.post('/me/confirm', { code: t.appCode(b) }), 204); return must(await b.post('/me/two-step/codes'), 200).body.codes; })());
  must(await b.post('/me/confirm', { code: codes[0] }), 204);
  assert.equal(must(await b.get('/me/settings'), 200).body.two_step.codes_left, 7, 'a recovery code confirms, and is used up');
  assert.equal((await b.post('/me/confirm', { code: codes[0] })).status, 400);
});

test('"Confirm it\'s you": by a code in an email, for an account with no password', async () => {
  const b = await viaDiscord({ email: 'discord-owner@example.com' });
  confirmFirst(await b.post('/me/password', { password: PASSWORD }), 'email');
  assert.equal((await b.post('/me/confirm', { password: PASSWORD })).status, 400);
  assert.deepEqual(must(await b.post('/me/confirm/code'), 200).body, { resend_in: 30 });
  const sent = t.inbox(b.email).length, code = t.code(b.email);
  t.tick(10_000);
  assert.deepEqual(must(await b.post('/me/confirm/code'), 200).body, { resend_in: 20 }, 'asked again too soon: wait, and the first code still stands');
  assert.equal(t.inbox(b.email).length, sent);
  // the code belongs to the session that asked
  const second = t.browser(); await viaProvider(t, second, 'discord', { subject: b.subject, name: 'D' }, { intent: 'login' }); must(await second.get('/me'), 200);
  assert.equal((await second.post('/me/confirm', { code })).status, 400, 'not in another session of the same account');
  let r = await b.post('/me/confirm', { code: code === '111111' ? '222222' : '111111' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code');
  must(await b.post('/me/confirm', { code }), 204);
  assert.equal((await b.post('/me/confirm', { code })).status, 400, 'once');
  const s = must(await b.post('/me/password', { password: PASSWORD }), 200).body; assert.equal(s.has_password, true);
  assert.match(t.letter(b.email).subject, /password was added/);
  // from here on it confirms by password
  t.tick(11 * MIN); confirmFirst(await b.post('/me/two-step'), 'password');
  assert.equal((await b.post('/me/confirm/code')).status, 400);
});

test('"Confirm it\'s you": an account with nothing to confirm with can act only just after logging in', async () => {
  const b = await viaDiscord();
  assert.equal(must(await b.get('/me/settings'), 200).body.email, null);
  must(await b.post('/me/email', { email: 'first-address@example.com' }), 200), 'it has just logged in';
  t.tick(10 * MIN + 1000);
  confirmFirst(await b.post('/me/email', { email: 'first-address@example.com' }), 'email');
  const r = await b.post('/me/confirm/code'); assert.equal(r.status, 400); assert.equal(r.error, 'no_email'); assert.match(r.body.error.message, /Log out, log in again/);
  confirmFirst(await b.post('/me/password', { password: PASSWORD }), 'email');
  confirmFirst(await b.post('/me/deletion', { username: b.username }), 'email');
});

test('"Confirm it\'s you": wrong tries are limited, and twenty end the session', async () => {
  const b = await t.signup(), other = await t.login(b);
  for (let i = 0; i < 5; i++) assert.equal((await b.post('/me/confirm', { password: 'wrong-guess-' + i })).status, 400);
  const r = await b.post('/me/confirm', { password: PASSWORD }); assert.equal(r.status, 429); assert.equal(r.headers.get('retry-after'), '30');
  must(await other.post('/me/confirm', { password: PASSWORD }), 204), 'the limit is on the session that guessed, not the account';
  let last, tries = 5;
  while (tries < 20) { t.tick(61 * MIN); for (let i = 0; i < 5 && tries < 20; i++, tries++) last = await b.post('/me/confirm', { password: 'wrong-guess-' + tries }); }
  assert.equal(last.status, 400); assert.equal(last.error, 'signed_out'); assert.match(last.body.error.message, /logged out/);
  assert.equal((await b.get('/me')).status, 401, 'the session that kept guessing is over');
  must(await other.get('/me'), 200);
  assert.ok((await t.events(b.id)).some((e) => e.event === 'session_ended_for_guessing'));
});

test('"Confirm it\'s you": the cookie from before a confirmation is not confirmed, and soon stops working', async () => {
  const b = await t.signup(), old = b.copy();
  must(await b.post('/me/confirm', { password: PASSWORD }), 204);
  must(await b.post('/me/two-step'), 200);
  must(await old.get('/me'), 200), 'for requests already on their way';
  // it reads, and that is all: every change it asks for is turned away, whether or not the change needs confirming
  for (const [method, path, body] of [['POST', '/me/two-step'], ['PATCH', '/me/settings', { picture: 'tent' }], ['PATCH', '/me/settings', { username: 'taken_by_a_copy' }], ['POST', '/me/email/verify', { code: '123456' }], ['POST', '/me/deletion/cancel'], ['POST', '/me/sessions/end-others']]) {
    const r = await old.send(method, path, body); assert.equal(r.status, 409, path); assert.equal(r.error, 'try_again');
  }
  assert.equal((await old.post('/me/confirm', { password: PASSWORD })).status, 400, 'nor can it confirm itself');
  must(await old.copy().post('/auth/logout'), 204); must(await b.get('/me'), 200), 'nor log the real one out';
  assert.equal(must(await b.get('/me/settings'), 200).body.username, b.username);
  t.tick(11_000);
  assert.equal((await old.get('/me')).status, 401);
  must(await b.get('/me'), 200);
  // long after, carried into someone else's login, it still ends nothing
  const thief = await t.signup(); const carrier = t.browser(); carrier.setCookie('session', old.cookie('session'));
  t.tick(60 * MIN); must(await b.get('/me'), 200);
  must(await carrier.post('/auth/login', { login: thief.username, password: PASSWORD }), 200);
  must(await b.get('/me'), 200), 'the session it once belonged to is still there';
  // confirming in one place confirms nothing anywhere else
  const second = await t.login(b);
  confirmFirst(await second.post('/me/two-step'), 'password');
});

test('POST /me/email and /me/email/verify: the new address takes over once its code is entered', async () => {
  const b = await t.signup({ email: 'old-address@example.com' }), elsewhere = await t.login(b);
  t.tick(MIN); await t.confirm(b);
  for (const body of [{}, { email: 'not-an-address' }, { email: 'a@example.com', extra: 1 }, { email: 5 }]) assert.equal((await b.post('/me/email', body)).status, 400);
  let r = await b.post('/me/email', { email: 'OLD-address@example.com' }); assert.equal(r.status, 400, 'the one it has');
  assert.deepEqual(must(await b.post('/me/email', { email: 'New-Address@example.com' }), 200).body, { resend_in: 30 });
  let s = must(await b.get('/me/settings'), 200).body; assert.equal(s.email, 'old-address@example.com'); assert.equal(s.pending_email, 'New-Address@example.com');
  const code = t.code('new-address@example.com');
  assert.equal(t.inbox('old-address@example.com').filter((m) => /\d{6}/.test(m.subject) && m.at === t.time).length, 0, 'the code goes to the new address only');
  r = await b.post('/me/email/verify', { code: code === '111111' ? '222222' : '111111' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code');
  await t.confirm(elsewhere); assert.equal((await elsewhere.post('/me/email/verify', { code })).status, 400, 'only in the session that asked');
  for (const body of [{}, { code: 5 }, { code, email: 'x@example.com' }]) assert.equal((await b.post('/me/email/verify', body)).status, 400);
  const before = b.cookie('session');
  s = must(await b.post('/me/email/verify', { code }), 200).body;
  assert.equal(s.email, 'New-Address@example.com'); assert.equal(s.pending_email, null); assert.notEqual(b.cookie('session'), before);
  assert.match(t.letter('old-address@example.com').subject, /email address was changed/); assert.match(t.letter('old-address@example.com').text, /New-Address@example\.com/);
  assert.match(t.letter('new-address@example.com').subject, /now your bots\.sc email/);
  assert.equal((await b.post('/me/email/verify', { code })).status, 400, 'once');
  must(await t.browser().post('/auth/login', { login: 'new-address@example.com', password: PASSWORD }), 200);
  assert.equal((await t.browser().post('/auth/login', { login: 'old-address@example.com', password: PASSWORD })).status, 401);
  const log = (await t.events(b.id)).find((e) => e.event === 'email_changed'); assert.deepEqual(log.detail, { from: 'o***@example.com', to: 'N***@example.com' });
});

test('POST /me/email: a code runs out, a newer one cancels the older, and five wrong tries end it', async () => {
  const b = await t.signup(); await t.confirm(b);
  must(await b.post('/me/email', { email: 'first-try@example.com' }), 200); const first = t.code('first-try@example.com');
  assert.equal((await b.post('/me/email', { email: 'second-try@example.com' })).status, 429, 'not within 30 seconds');
  t.tick(31_000);
  must(await b.post('/me/email', { email: 'second-try@example.com' }), 200);
  assert.equal((await b.post('/me/email/verify', { code: first })).status, 400);
  assert.equal(must(await b.get('/me/settings'), 200).body.pending_email, 'second-try@example.com');
  t.tick(10 * MIN + 1000);
  // by now the confirmation has run out too, and finishing needs one that still stands
  confirmFirst(await b.post('/me/email/verify', { code: t.code('second-try@example.com') }), 'password'); await t.confirm(b);
  assert.equal((await b.post('/me/email/verify', { code: t.code('second-try@example.com') })).status, 400, 'after 10 minutes');
  assert.equal(must(await b.get('/me/settings'), 200).body.pending_email, null);
  await t.confirm(b); must(await b.post('/me/email', { email: 'third-try@example.com' }), 200); const third = t.code('third-try@example.com');
  for (let i = 0; i < 5; i++) assert.equal((await b.post('/me/email/verify', { code: third === '000000' ? '000001' : '000000' })).status, 400);
  assert.equal((await b.post('/me/email/verify', { code: third })).status, 400);
  assert.equal(must(await b.get('/me/settings'), 200).body.email, b.email);
});

test('POST /me/email: the same answer when the address belongs to someone else, who is told', async () => {
  const owner = await t.signup({ email: 'belongs-to-owner@example.com' }), b = await t.signup(), c = await t.signup();
  await t.confirm(b); await t.confirm(c);
  const taken = await b.post('/me/email', { email: 'Belongs-To-Owner@example.com' }), free = await c.post('/me/email', { email: 'belongs-to-nobody@example.com' });
  assert.equal(taken.status, 200); assert.deepEqual(taken.body, free.body); assert.deepEqual([...taken.headers.keys()].sort(), [...free.headers.keys()].sort());
  assert.equal(must(await b.get('/me/settings'), 200).body.pending_email, 'Belongs-To-Owner@example.com', 'and the page looks the same afterwards');
  assert.match(t.letter(owner.email).subject, /already has a bots\.sc account/); assert.doesNotMatch(t.letter(owner.email).text, /\b\d{6}\b/, 'no code is sent, so none can be right');
  for (const code of ['000000', '123456']) assert.equal((await b.post('/me/email/verify', { code })).status, 400);
  assert.equal((await t.user(b.username)).email, b.email);
  // taken between asking and entering the code: the database decides
  const d = await t.signup(); await t.confirm(d);
  must(await d.post('/me/email', { email: 'snapped-up@example.com' }), 200); const code = t.code('snapped-up@example.com');
  await t.signup({ email: 'snapped-up@example.com' });
  const r = await d.post('/me/email/verify', { code }); assert.equal(r.status, 409); assert.equal(r.error, 'email_in_use');
  assert.equal((await t.user(d.username)).email, d.email);
});

test('POST /me/email: once the address has changed, a reset sent to the old one is dead', async () => {
  const b = await t.signup({ email: 'leaving@example.com' });
  const thief = t.browser(); must(await thief.post('/auth/code', { email: 'leaving@example.com', intent: 'reset' }), 200);
  const link = t.link('leaving@example.com'), code = t.code('leaving@example.com');
  await t.confirm(b); must(await b.post('/me/email', { email: 'arrived@example.com' }), 200); must(await b.post('/me/email/verify', { code: t.code('arrived@example.com') }), 200);
  assert.equal((await t.browser().post('/auth/verify', { token: link })).status, 400);
  assert.equal((await thief.post('/auth/verify', { email: 'leaving@example.com', code, intent: 'reset' })).status, 400);
  must(await t.browser().post('/auth/login', { login: b.username, password: PASSWORD }), 200);
});

test('POST /me/password: the current one is the check, and every other session ends', async () => {
  const b = await t.signup(), elsewhere = await t.login(b), third = await t.login(b);
  let r = await b.post('/me/password', { current: 'not-my-password', password: PASSWORD2 }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_password');
  r = await b.post('/me/password', { password: PASSWORD2 }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_password', 'current left out by an account that has one');
  r = await b.post('/me/password', { current: PASSWORD, password: 'short' }); assert.equal(r.status, 400); assert.equal(r.error, 'weak_password');
  r = await b.post('/me/password', { current: PASSWORD, password: LEAKED }); assert.equal(r.error, 'weak_password'); assert.match(r.body.error.message, /data leak/);
  r = await b.post('/me/password', { current: PASSWORD, password: PASSWORD }); assert.equal(r.error, 'weak_password', 'the same one again');
  r = await b.post('/me/password', { current: PASSWORD, password: b.username + b.username }); assert.equal(r.error, 'weak_password');
  for (const body of [{}, { current: PASSWORD }, { current: 5, password: PASSWORD2 }, { current: PASSWORD, password: PASSWORD2, logout: false }]) assert.equal((await b.post('/me/password', body)).status, 400);
  must(await elsewhere.get('/me'), 200);

  t.tick(MIN); const before = b.cookie('session');
  const s = must(await b.post('/me/password', { current: PASSWORD, password: PASSWORD2 }), 200).body;
  assert.equal(s.has_password, true); assert.equal(Date.parse(s.password_changed_at), t.time); assert.notEqual(b.cookie('session'), before);
  must(await b.get('/me'), 200); assert.equal((await elsewhere.get('/me')).status, 401); assert.equal((await third.get('/me')).status, 401);
  assert.equal(must(await b.get('/me/sessions'), 200).body.sessions.length, 1);
  assert.equal((await t.browser().post('/auth/login', { login: b.username, password: PASSWORD })).status, 401);
  must(await t.browser().post('/auth/login', { login: b.username, password: PASSWORD2 }), 200);
  assert.match(t.inbox(b.email).find((m) => /password was changed/.test(m.subject)).text, /every other device was logged out/);
  assert.deepEqual((await t.events(b.id)).filter((e) => /^password/.test(e.event)).map((e) => e.event), ['password_change_failed', 'password_changed']);
});

test('POST /me/password: a changed password ends logins that were half done, and resets on their way', async () => {
  const b = await t.twoStep(await t.signup());
  const half = t.browser(); must(await half.post('/auth/login', { login: b.username, password: PASSWORD }), 200);
  const reset = t.browser(); must(await reset.post('/auth/code', { email: b.email, intent: 'reset' }), 200); const link = t.link(b.email);
  must(await b.post('/me/password', { current: PASSWORD, password: PASSWORD2 }), 200);
  assert.equal((await half.post('/auth/two-step', { code: t.appCode(b) })).status, 401);
  assert.equal((await t.browser().post('/auth/verify', { token: link })).status, 400);
});

test('two-step login: turning it on', async () => {
  const b = await t.signup(), elsewhere = await t.login(b); await t.confirm(elsewhere);
  confirmFirst(await b.post('/me/two-step'), 'password');
  let r = await b.post('/me/two-step/verify', { code: '123456' }); assert.equal(r.status, 400, 'nothing was started'); assert.equal(r.error, 'setup_expired');
  await t.confirm(b);
  const s = must(await b.post('/me/two-step'), 200).body;
  assert.match(s.key, /^[A-Z2-7]{32}$/); assert.equal(new URL(s.uri).searchParams.get('secret'), s.key); assert.match(s.uri, new RegExp('^otpauth://totp/bots\\.sc:' + b.username + '\\?'));
  // nothing is on yet
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.two_step, { on: false, codes_left: 0 });
  assert.deepEqual(must(await t.browser().post('/auth/login', { login: b.username, password: PASSWORD }), 200).body, { logged_in: true });
  const secret = unbase32(s.key);
  r = await b.post('/me/two-step/verify', { code: '12345' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code');
  r = await b.post('/me/two-step/verify', { code: codeAt(secret, stepAt(t.time) + 5) }); assert.equal(r.status, 400);
  for (const body of [{}, { code: 123456 }, { code: '123456', secret: 'x' }]) assert.equal((await b.post('/me/two-step/verify', body)).status, 400);
  const code = codeAt(secret, stepAt(t.time)), cookie = b.cookie('session');
  const on = must(await b.post('/me/two-step/verify', { code }), 200).body;
  assert.equal(on.codes.length, 8); assert.equal(new Set(on.codes).size, 8); for (const c of on.codes) { assert.match(c, /^[a-z2-9]{5}-[a-z2-9]{5}$/); assert.doesNotMatch(c, /[0o1li]/); }
  assert.notEqual(b.cookie('session'), cookie);
  assert.deepEqual(must(await b.get('/me/settings'), 200).body.two_step, { on: true, codes_left: 8 });
  assert.match(t.letter(b.email).subject, /Two-step login is on/);
  r = await b.post('/me/two-step'); assert.equal(r.status, 409, 'it is on already');
  r = await b.post('/me/two-step/verify', { code }); assert.equal(r.status, 409);
  // the code that turned it on is spent: it cannot also log someone in
  const c2 = t.browser(); assert.deepEqual(must(await c2.post('/auth/login', { login: b.username, password: PASSWORD }), 200).body, { two_step: true });
  assert.equal((await c2.post('/auth/two-step', { code })).status, 400);
  // every other session got in with the password alone, which is no longer enough: they are ended
  assert.equal((await elsewhere.get('/me')).status, 401); assert.equal((await t.sql('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [b.id]))[0].n, 1);
  // and a confirmation made by password no longer counts, here either
  confirmFirst(await b.post('/me/email', { email: 'x@example.com' }), 'app');
  // the secret is locked in the database
  const row = await t.user(b.username); assert.match(row.two_step_secret, /^v1\./); assert.ok(!row.two_step_secret.includes(s.key) && !row.two_step_secret.includes(secret.toString('base64url')) && !row.two_step_secret.includes(secret.toString('hex')));
  assert.equal(row.two_step_setup, null);
});

test('two-step login: set-up that is left for 15 minutes has to start again', async () => {
  const b = await t.signup(); await t.confirm(b);
  const first = must(await b.post('/me/two-step'), 200).body, again = must(await b.post('/me/two-step'), 200).body;
  assert.notEqual(first.key, again.key, 'starting again makes a new secret');
  assert.equal((await b.post('/me/two-step/verify', { code: codeAt(unbase32(first.key), stepAt(t.time)) })).status, 400, 'and the first one is nothing now');
  t.tick(15 * MIN + 1000);
  const r = await b.post('/me/two-step/verify', { code: codeAt(unbase32(again.key), stepAt(t.time)) }); assert.equal(r.status, 400); assert.equal(r.error, 'setup_expired');
  assert.equal(must(await b.get('/me/settings'), 200).body.two_step.on, false);
});

test('two-step login: new recovery codes, and turning it off', async () => {
  const b = await t.twoStep(await t.signup()), old = b.codes;
  assert.equal((await t.signup().then((x) => x.post('/me/two-step/codes'))).status, 409, 'codes, for an account with two-step off');
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  const fresh = must(await b.post('/me/two-step/codes'), 200).body.codes;
  assert.equal(fresh.length, 8); assert.ok(fresh.every((c) => !old.includes(c)));
  assert.match(t.letter(b.email).subject, /New recovery codes/);
  const c = t.browser(); must(await c.post('/auth/login', { login: b.username, password: PASSWORD }), 200);
  assert.equal((await c.post('/auth/two-step', { code: old[0] })).status, 400, 'the old ones stop working');
  must(await c.post('/auth/two-step', { code: fresh[0] }), 200);

  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  const cookie = b.cookie('session'), s = must(await b.post('/me/two-step/off'), 200).body;
  assert.deepEqual(s.two_step, { on: false, codes_left: 0 }); assert.equal(s.id, b.id); assert.notEqual(b.cookie('session'), cookie);
  assert.match(t.letter(b.email).subject, /Two-step login is off/);
  assert.deepEqual(must(await t.browser().post('/auth/login', { login: b.username, password: PASSWORD }), 200).body, { logged_in: true });
  const row = await t.user(b.username); assert.equal(row.two_step_secret, null); assert.equal(row.recovery_salt, null);
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1', [b.id]))[0].n, 0);
  assert.equal((await b.post('/me/two-step/off')).status, 409);
  assert.deepEqual((await t.events(b.id)).filter((e) => /two_step|recovery/.test(e.event)).map((e) => e.event), ['two_step_started', 'two_step_on', 'recovery_codes_new', 'two_step_failed', 'recovery_code_used', 'two_step_off']);
});

test('sessions: where you are logged in, this one first', async () => {
  const b = await t.signup();
  t.tick(MIN); t.places.set('198.51.100.7', { country_code: 'us', country: 'United States', city: 'Los Angeles' });
  const phone = await t.login(b, { ip: '198.51.100.7', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  t.tick(MIN); const tablet = await t.login(b, { ua: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' });
  t.tick(5 * MIN); must(await phone.get('/me'), 200);
  const list = must(await b.get('/me/sessions'), 200).body.sessions;
  assert.deepEqual(list.map((s) => [s.kind, s.browser, s.os, s.current]), [['computer', 'Chrome', 'Windows', true], ['phone', 'Safari', 'iOS', false], ['tablet', 'Safari', 'iOS', false]], 'this one, then the last used');
  assert.deepEqual(Object.keys(list[0]), ['id', 'kind', 'browser', 'os', 'location', 'created_at', 'last_active_at', 'current']);
  assert.deepEqual(list[1].location, { country_code: 'us', country: 'United States', city: 'Los Angeles' }); assert.equal(list[0].location, null);
  for (const s of list) { assert.match(s.id, /^ses_[A-Za-z0-9]{12}$/); assert.match(s.created_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/); assert.match(s.last_active_at, /Z$/); }
  assert.deepEqual(must(await phone.get('/me/sessions'), 200).body.sessions.map((s) => s.current), [true, false, false]);
  assert.ok(tablet.cookie('session'));
});

test('sessions: logging one out, and logging out all the others', async () => {
  const b = await t.signup(), phone = await t.login(b), tablet = await t.login(b), laptop = await t.login(b);
  const ids = Object.fromEntries(await Promise.all([['phone', phone], ['tablet', tablet], ['laptop', laptop], ['b', b]].map(async ([k, x]) => [k, must(await x.get('/me/sessions'), 200).body.sessions[0].id])));
  confirmFirst(await b.post(`/me/sessions/${ids.phone}/end`), 'password');
  confirmFirst(await b.post('/me/sessions/end-others'), 'password');
  await t.confirm(b);
  let r = must(await b.post(`/me/sessions/${ids.phone}/end`), 204); assert.equal(r.raw.length, 0);
  assert.equal((await phone.get('/me')).status, 401, 'really ended'); must(await tablet.get('/me'), 200);
  assert.equal((await b.post(`/me/sessions/${ids.phone}/end`)).status, 404, 'it is gone');
  for (const id of ['ses_doesNotExist', 'nonsense', '%00', '../users', "x' OR '1'='1"]) assert.equal((await b.post(`/me/sessions/${encodeURIComponent(id)}/end`)).status, 404, id);
  must(await b.post('/me/sessions/end-others'), 204);
  assert.equal((await tablet.get('/me')).status, 401); assert.equal((await laptop.get('/me')).status, 401); must(await b.get('/me'), 200);
  assert.deepEqual(must(await b.get('/me/sessions'), 200).body.sessions.map((s) => s.id), [ids.b]);
  // ending the one you are in needs no confirming: it is logging out
  const again = await t.login(b), mine = must(await again.get('/me/sessions'), 200).body.sessions[0].id;
  must(await again.post(`/me/sessions/${mine}/end`), 204); assert.equal(again.cookie('session'), null); assert.equal((await again.get('/me')).status, 401);
  assert.deepEqual((await t.events(b.id)).filter((e) => /^session/.test(e.event)).map((e) => [e.event, e.detail.ended || e.detail.count]), [['session_ended', ids.phone], ['sessions_ended', 2], ['session_ended', mine]]);
});

test('GET /me/export: a zip of everything, with no secrets in it', async () => {
  const b = await t.twoStep(await t.signup({ email: 'exporter@example.com', username: 'exporter' }));
  const r = must(await b.get('/me/export'), 200);
  assert.equal(r.headers.get('content-type'), 'application/zip'); assert.equal(r.headers.get('content-disposition'), 'attachment; filename="bots-sc-exporter.zip"'); assert.equal(r.headers.get('cache-control'), 'no-store');
  const files = Object.fromEntries(unzip(r.raw).map((f) => [f.name, f.data]));
  assert.deepEqual(Object.keys(files).sort(), ['README.txt', 'account.json', 'accounts.json', 'balance.json', 'logins.json', 'logs.json', 'orders.json', 'payments.json']);
  const account = JSON.parse(files['account.json']); assert.equal(account.id, b.id); assert.equal(account.email, 'exporter@example.com'); assert.equal(account.two_step.on, true);
  assert.deepEqual(JSON.parse(files['orders.json']), []); assert.deepEqual(JSON.parse(files['balance.json']), []); assert.deepEqual(JSON.parse(files['payments.json']), []); assert.deepEqual(JSON.parse(files['accounts.json']), []);
  const logins = JSON.parse(files['logins.json']); assert.deepEqual(logins.methods.map((m) => m.id), ['password']); assert.equal(logins.sessions.length, 1); assert.equal(logins.history[0].via, 'email');
  assert.ok(JSON.parse(files['logs.json']).some((l) => l.event === 'two_step_on'));
  const all = Object.values(files).join('\n'), row = await t.user('exporter');
  for (const secret of [PASSWORD, row.password_hash, row.two_step_secret, b.cookie('session'), b.secret.toString('hex'), ...b.codes]) assert.ok(!all.includes(secret), 'no secret: ' + String(secret).slice(0, 12));
  assert.doesNotMatch(all, /token_hash|code_hash|argon2|password_hash|pepper/);
  for (let i = 0; i < 4; i++) must(await b.get('/me/export'), 200);
  assert.equal((await b.get('/me/export')).status, 429, 'five an hour');
  assert.equal((await t.browser().get('/me/export')).status, 401);
});

test('deleting the account: asked for, shown, and cancelled', async () => {
  const b = await t.signup();
  assert.deepEqual(must(await b.get('/me/deletion'), 200).body, { balance_cents: 0, accounts: 0, active_orders: 0, grace_days: 14 });
  let r = await b.post('/me/deletion', { username: 'someone_else_entirely' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_username');
  for (const body of [{}, { username: 5 }, { username: b.username, now: true }]) assert.equal((await b.post('/me/deletion', body)).status, 400);
  confirmFirst(await b.post('/me/deletion', { username: b.username }), 'password');
  await t.confirm(b);
  const asked = must(await b.post('/me/deletion', { username: b.username.toUpperCase() }), 200).body;
  assert.equal(Date.parse(asked.deletes_at), t.time + 14 * DAY); assert.match(asked.deletes_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(must(await b.get('/me'), 200).body.deletes_at, asked.deletes_at);
  assert.match(t.letter(b.email).subject, /will be deleted/);
  t.tick(DAY);
  assert.deepEqual(must(await b.post('/me/deletion', { username: b.username }), 200).body, asked, 'asked again: the same day, and no confirming needed to hear it');
  // it can still be logged in to, which is how it is kept
  const later = await t.login(b);
  r = must(await later.post('/me/deletion/cancel'), 204); assert.equal(r.raw.length, 0);
  assert.equal(must(await b.get('/me'), 200).body.deletes_at, null);
  assert.match(t.letter(b.email).subject, /won't be deleted/);
  must(await later.post('/me/deletion/cancel'), 204), 'cancelling nothing is fine';
  t.tick(30 * DAY); assert.deepEqual(await t.handle.sweep(new Date(t.time)), { deleted: 0 });
  assert.ok(await t.user(b.username));
  assert.deepEqual((await t.events(b.id)).filter((e) => /deletion/.test(e.event)).map((e) => e.event), ['deletion_asked', 'deletion_cancelled']);
});

test('deleting the account: gone at the end of the 14 days, and its name held for 30 more', async () => {
  const b = await t.twoStep(await t.signup({ email: 'leaving-for-good@example.com', username: 'Leaving_Soon' })), elsewhere = await t.login(b);
  must(await b.post('/me/confirm', { code: t.appCode(b) }), 204);
  must(await b.post('/me/deletion', { username: 'Leaving_Soon' }), 200);
  t.tick(14 * DAY - 10 * MIN); await t.handle.sweep(new Date(t.time));
  assert.ok(await t.user('leaving_soon'), 'not a minute early');
  t.tick(11 * MIN);
  assert.deepEqual(await t.handle.sweep(new Date(t.time)), { deleted: 1 });
  assert.equal(await t.user('leaving_soon'), null);
  for (const table of ['sessions', 'logins', 'devices', 'email_codes', 'pending_logins', 'recovery_codes', 'oauth_states']) assert.equal((await t.sql(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [b.id]))[0].n, 0, table);
  assert.equal((await b.get('/me')).status, 401); assert.equal((await elsewhere.get('/me')).status, 401);
  assert.equal((await t.browser().post('/auth/login', { login: 'leaving_soon', password: PASSWORD })).status, 401);
  // the record of what happened outlives the account
  assert.ok((await t.events(b.id)).some((e) => e.event === 'account_deleted'));
  // nobody can pass for them yet
  assert.deepEqual(must(await t.browser().get('/auth/username?name=leaving_soon'), 200).body, { available: false });
  const c = await t.signup({ email: 'leaving-for-good@example.com' }); await t.confirm(c); const r = await c.patch('/me/settings', { username: 'Leaving_Soon' });
  assert.equal(r.status, 409, 'the address is free to sign up with again; the name is not');
  t.tick(30 * DAY + MIN);
  const later = await t.login(c); await t.confirm(later);
  assert.equal(must(await later.patch('/me/settings', { username: 'Leaving_Soon' }), 200).body.username, 'Leaving_Soon');
});

test('the dashboard\'s other reads: empty, because nothing exists yet', async () => {
  const b = await t.signup();
  assert.deepEqual(must(await b.get('/orders?status=active&per_page=3'), 200).body, { total: 0, orders: [] });
  assert.deepEqual(must(await b.get('/roblox/accounts?page=1&per_page=4&sort=newest'), 200).body, { total: 0, page: 1, per_page: 4, accounts: [] });
  const cat = must(await b.get('/roblox/catalog'), 200).body; assert.deepEqual(cat.locations, []); assert.equal(cat.pricing.followers_cents_per_100, null); assert.equal(cat.pricing.account_cents_per_100, 40);
  for (const path of ['/orders/ord_1', '/roblox/accounts/acc_1', '/roblox/accounts/acc_1/cookie', '/orders/ord_1/accounts']) assert.equal((await b.get(path)).status, 404, path);
  for (const path of ['/roblox/orders/followers', '/roblox/orders/friend_requests', '/roblox/orders/game_likes', '/roblox/orders/customize']) { const r = await b.post(path, { quantity: 10 }); assert.equal(r.status, 501, path); assert.equal(r.error, 'not_built'); }
  assert.deepEqual(cat.pricing.customize_cents_per_account, { avatar: null, display_name: null, bio: null, rotate: null }); assert.equal((await b.post('/orders/ord_1/cancel')).status, 404);
  for (const path of ['/orders', '/roblox/accounts', '/roblox/catalog', '/orders/ord_1']) assert.equal((await t.browser().get(path)).status, 401, path);
  assert.equal((await b.get('/billing/options')).status, 0, 'billing is not ours: the request is passed on');
});
