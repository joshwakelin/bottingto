// Logging in: POST /auth/login, POST /auth/two-step, POST /auth/password (after a reset), POST /auth/logout, and how
// long a session lasts.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must, key, PASSWORD, PASSWORD2, LEAKED } from './kit.js';
import { codeAt, stepAt } from '../accounts/twostep.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000, DAY = 86_400_000;
const WRONG = { error: { code: 'wrong_login', message: "That email or username and password don't match." } };
// Asks for a reset and proves the address, in a new browser.
async function resetProved(who, b = t.browser()) {
  must(await b.post('/auth/code', { email: who.email, intent: 'reset' }), 200);
  const r = must(await b.post('/auth/verify', { email: who.email, code: t.code(who.email), intent: 'reset' }), 200);
  assert.deepEqual(r.body, { email: who.email, method: 'email', needs_password: true });
  return b;
}

test('logging in with a username or an email, whatever the capitals', async () => {
  const who = await t.signup({ email: 'Mixed.Case@example.com', username: 'Mixed_Case' });
  for (const login of ['Mixed_Case', 'mixed_case', 'MIXED.case@EXAMPLE.com', '  mixed_case  ']) {
    const b = t.browser(), r = must(await b.post('/auth/login', { login, password: PASSWORD }), 200);
    assert.deepEqual(r.body, { logged_in: true });
    assert.equal(must(await b.get('/me'), 200).body.username, 'Mixed_Case');
  }
  assert.ok(who.id);
});

test('every wrong pair gets the same answer', async () => {
  const who = await t.signup();
  const viaDiscord = await t.signup(); await t.sql('UPDATE users SET password_hash = NULL, password_pepper = NULL WHERE id = $1', [viaDiscord.id]); // an account with no password
  const tries = [{ login: who.username, password: 'not-the-password' }, { login: who.email, password: 'not-the-password' }, { login: 'nobody_at_all', password: PASSWORD }, { login: 'nobody@example.com', password: PASSWORD }, { login: viaDiscord.username, password: PASSWORD }, { login: who.username, password: '' }, { login: who.username, password: PASSWORD + ' ' }];
  const answers = [];
  for (const body of tries) { const b = t.browser(), r = await b.post('/auth/login', body); assert.equal(r.status, 401, JSON.stringify(body)); assert.deepEqual(r.body, WRONG); assert.equal(b.cookie('session'), null); answers.push([...r.headers.keys()].sort().join()); }
  assert.equal(new Set(answers).size, 1, 'and the same headers');
  for (const body of [{}, { login: who.username }, { password: PASSWORD }, { login: who.username, password: PASSWORD, remember: true }, { login: 5, password: PASSWORD }, { login: who.username, password: { $ne: '' } }]) assert.equal((await t.browser().post('/auth/login', body)).status, 400, JSON.stringify(body));
});

test('a wrong login for nobody takes the work a real one does', async () => {
  const who = await t.signup(), time = async (body) => { const b = t.browser(), at = process.hrtime.bigint(); await b.post('/auth/login', body); return Number(process.hrtime.bigint() - at) / 1e6; };
  const middle = (xs) => xs.sort((a, b) => a - b)[xs.length >> 1];
  const real = [], nobody = [];
  for (let i = 0; i < 7; i++) { real.push(await time({ login: who.username, password: 'wrong-password-' + i })); nobody.push(await time({ login: 'nobody_' + i, password: 'wrong-password-' + i })); }
  const a = middle(real), b = middle(nobody);
  assert.ok(b > a * 0.6 && b < a * 1.67, `a wrong password for a real account took ${a.toFixed(1)} ms, for nobody ${b.toFixed(1)} ms`);
});

test('a new session at every login, and none that was planted beforehand', async () => {
  const who = await t.signup(), planted = 'A'.repeat(43);
  const b = t.browser(); b.setCookie('session', planted);
  must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  const first = b.cookie('session'); assert.notEqual(first, planted); assert.match(first, /^[\w-]{43}$/);
  const thief = t.browser(); thief.setCookie('session', planted); assert.equal((await thief.get('/me')).status, 401);
  assert.match(b.lastCookies.get('bots_session'), /^bots_session=[\w-]{43}; Path=\/; Max-Age=2592000; HttpOnly; SameSite=Lax$/);
  // logging in again in the same browser ends the session it had
  must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.notEqual(b.cookie('session'), first);
  const old = t.browser(); old.setCookie('session', first); assert.equal((await old.get('/me')).status, 401);
  // only hashes are kept
  const rows = await t.sql('SELECT token_hash FROM sessions WHERE user_id = $1', [who.id]);
  for (const r of rows) { assert.equal(r.token_hash.length, 32); assert.ok(!r.token_hash.equals(Buffer.from(b.cookie('session'), 'base64url'))); }
});

test('logging out ends the session for good, wherever its cookie is', async () => {
  const who = await t.signup(), thief = who.copy();
  must(await thief.get('/me'), 200);
  const r = must(await who.post('/auth/logout'), 204);
  assert.equal(r.raw.length, 0); assert.equal(who.cookie('session'), null);
  assert.match(who.lastCookies.get('bots_session'), /^bots_session=; Path=\/; Max-Age=0; HttpOnly; SameSite=Lax$/);
  assert.equal((await who.get('/me')).status, 401);
  assert.equal((await thief.get('/me')).status, 401, 'a copy of the cookie is dead too');
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [who.id]))[0].n, 0);
  must(await who.post('/auth/logout'), 204), 'logging out when logged out is fine';
  assert.ok((await t.events(who.id)).some((e) => e.event === 'logout'));
});

test('a session ends after 14 days unused, and after 30 days however much it is used', async () => {
  const idle = await t.signup();
  t.tick(13 * DAY); must(await idle.get('/me'), 200);
  t.tick(13 * DAY); must(await idle.get('/me'), 200, 'used inside every 14 days');
  t.tick(14 * DAY + MIN);
  assert.equal((await idle.get('/me')).status, 401);

  const busy = await t.signup();
  for (let day = 0; day < 29; day++) { t.tick(DAY); must(await busy.get('/me'), 200); }
  t.tick(DAY + MIN);
  assert.equal((await busy.get('/me')).status, 401, '30 days in all');
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM sessions WHERE user_id = ANY($1)', [[idle.id, busy.id]]))[0].n, 0, 'and its row is gone');
  assert.ok((await t.events(busy.id)).some((e) => e.event === 'session_expired'));
});

test('an email about a login from a browser the account has not used', async () => {
  const who = await t.signup(), before = t.inbox(who.email).length;
  must(await who.post('/auth/logout'), 204);
  must(await who.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.equal(t.inbox(who.email).length, before, 'the same browser: nothing to say');
  const phone = t.browser({ ua: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
  must(await phone.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.match(t.letter(who.email).subject, /New login/); assert.match(t.letter(who.email).text, /Chrome on Android/);
});

test('two-step login: the password alone logs nobody in', async () => {
  const who = await t.twoStep(await t.signup()), b = t.browser();
  const r = must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.deepEqual(r.body, { two_step: true });
  assert.equal(b.cookie('session'), null); assert.ok(b.cookie('login'));
  assert.match(b.lastCookies.get('bots_login'), /Max-Age=600; HttpOnly; SameSite=Lax$/);
  for (const path of ['/me', '/me/settings', '/me/sessions', '/me/export', '/orders']) assert.equal((await b.get(path)).status, 401, path);
  assert.equal((await b.post('/me/confirm', { password: PASSWORD })).status, 400);

  t.tick(30_000);
  const code = codeAt(who.secret, stepAt(t.time)), wrong = code === '111111' ? '222222' : '111111';
  const miss = await b.post('/auth/two-step', { code: wrong }); assert.equal(miss.status, 400); assert.equal(miss.error, 'wrong_code'); assert.ok(miss.body.error.message);
  assert.deepEqual(must(await b.post('/auth/two-step', { code }), 200).body, { logged_in: true });
  assert.equal(b.cookie('login'), null); assert.equal(must(await b.get('/me'), 200).body.username, who.username);

  // the same code cannot be used a second time, by anyone
  const again = t.browser();
  must(await again.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.equal((await again.post('/auth/two-step', { code })).status, 400, 'a used code');
  t.tick(30_000);
  must(await again.post('/auth/two-step', { code: codeAt(who.secret, stepAt(t.time)) }), 200);
});

test('two-step login: a code from the last 30 seconds is fine, older or newer is not', async () => {
  const who = await t.twoStep(await t.signup());
  const tryWith = async (shift) => { t.tick(90_000); const b = t.browser(); must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200); return (await b.post('/auth/two-step', { code: codeAt(who.secret, stepAt(t.time) + shift) })).status; };
  assert.equal(await tryWith(-2), 400); assert.equal(await tryWith(1), 400); assert.equal(await tryWith(-1), 200); assert.equal(await tryWith(0), 200);
});

test('two-step login: a recovery code works once', async () => {
  const who = await t.twoStep(await t.signup()), [first, second] = who.codes;
  assert.equal(who.codes.length, 8);
  const b = t.browser(); must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  must(await b.post('/auth/two-step', { code: first.toUpperCase().replace('-', ' ') }), 200, 'typed loosely');
  assert.equal(must(await b.get('/me/settings'), 200).body.two_step.codes_left, 7);
  assert.match(t.letter(who.email).subject, /recovery code was used/); assert.match(t.letter(who.email).text, /There are 7 left/);
  const c = t.browser(); must(await c.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.equal((await c.post('/auth/two-step', { code: first })).status, 400, 'used');
  must(await c.post('/auth/two-step', { code: second }), 200);
  // stored as slow hashes, never as themselves
  const rows = await t.sql('SELECT code_hash FROM recovery_codes WHERE user_id = $1', [who.id]); assert.equal(rows.length, 6);
  for (const r of rows) { assert.equal(r.code_hash.length, 32); for (const code of who.codes) assert.ok(!r.code_hash.toString('latin1').includes(code.replace('-', ''))); }
  // one person's recovery code is no use on another's account
  const other = await t.twoStep(await t.signup()), d = t.browser(); must(await d.post('/auth/login', { login: other.username, password: PASSWORD }), 200);
  assert.equal((await d.post('/auth/two-step', { code: who.codes[2] })).status, 400);
});

test('two-step login: five wrong codes end the login, and its owner is told', async () => {
  const who = await t.twoStep(await t.signup()), b = t.browser();
  must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  for (let i = 0; i < 5; i++) assert.equal((await b.post('/auth/two-step', { code: '00000' + i })).status, 400);
  assert.match(t.letter(who.email).subject, /Someone has your bots\.sc password/);
  t.tick(30_000);
  const r = await b.post('/auth/two-step', { code: codeAt(who.secret, stepAt(t.time)) });
  assert.equal(r.status, 401, 'even the right code, now'); assert.equal(r.error, 'too_many_codes'); assert.equal(b.cookie('login'), null);
  assert.equal((await b.get('/me')).status, 401);
  assert.equal((await t.events(who.id)).filter((e) => e.event === 'two_step_failed').length, 5);
});

test('two-step login: the half-done login lasts 10 minutes, and is nothing without its cookie', async () => {
  const who = await t.twoStep(await t.signup()), b = t.browser();
  must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  t.tick(10 * MIN + 1000);
  const r = await b.post('/auth/two-step', { code: codeAt(who.secret, stepAt(t.time)) }); assert.equal(r.status, 401); assert.equal(r.error, 'login_expired');
  const none = await t.browser().post('/auth/two-step', { code: codeAt(who.secret, stepAt(t.time)) }); assert.equal(none.status, 401, 'the code without the password');
  for (const body of [{}, { code: 5 }, { code: '123456', extra: 1 }]) assert.equal((await b.post('/auth/two-step', body)).status, 400);
});

test('two-step login: the same code sent twice at once logs in once', async () => {
  const who = await t.twoStep(await t.signup()), a = t.browser(), b = t.browser();
  must(await a.post('/auth/login', { login: who.username, password: PASSWORD }), 200); must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  t.tick(30_000); const code = codeAt(who.secret, stepAt(t.time));
  const answers = await Promise.all([a.post('/auth/two-step', { code }), b.post('/auth/two-step', { code }), a.copy().post('/auth/two-step', { code })]);
  assert.equal(answers.filter((r) => r.status === 200).length, 1); assert.ok(answers.every((r) => [200, 400, 401].includes(r.status)));
  // and the same recovery code
  const c = t.browser(), d = t.browser();
  must(await c.post('/auth/login', { login: who.username, password: PASSWORD }), 200); must(await d.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  const twice = await Promise.all([c.post('/auth/two-step', { code: who.codes[0] }), d.post('/auth/two-step', { code: who.codes[0] })]);
  assert.deepEqual(twice.map((r) => r.status).sort(), [200, 400]);
});

test('resetting a password: code, new password, logged in, everything else logged out', async () => {
  const who = await t.signup(), elsewhere = await t.login(who);
  const b = await resetProved(who);
  assert.equal(b.cookie('session'), null, 'proving the address logs nobody in'); assert.equal((await b.get('/me')).status, 401);
  let r = await b.post('/auth/password', { password: 'short' }); assert.equal(r.status, 400); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/password', { password: LEAKED }); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/password', { password: who.username + who.username }); assert.equal(r.error, 'weak_password');
  assert.deepEqual(must(await b.post('/auth/password', { password: PASSWORD2 }), 200).body, { logged_in: true });
  assert.equal(must(await b.get('/me'), 200).body.username, who.username);
  assert.equal((await who.get('/me')).status, 401, 'the browser it signed up in'); assert.equal((await elsewhere.get('/me')).status, 401, 'and the other one');
  assert.deepEqual((await t.browser().post('/auth/login', { login: who.username, password: PASSWORD })).body, WRONG, 'the old password is dead');
  must(await t.browser().post('/auth/login', { login: who.username, password: PASSWORD2 }), 200);
  assert.ok(t.inbox(who.email).some((m) => /password was changed/.test(m.subject)));
  assert.ok((await t.events(who.id)).some((e) => e.event === 'password_reset'));
  // the reset is spent
  r = await b.copy().post('/auth/password', { password: 'another-password-77' }); assert.equal(r.status, 401); assert.equal(r.error, 'reset_expired');
});

test('resetting a password: by the link, on another device', async () => {
  const who = await t.signup(), asker = t.browser(), phone = t.browser();
  must(await asker.post('/auth/code', { email: who.email, intent: 'reset' }), 200);
  assert.match(t.letter(who.email).text, /\/login\/\?token=/);
  must(await phone.post('/auth/verify', { token: t.link(who.email) }), 200);
  must(await phone.post('/auth/password', { password: PASSWORD2 }), 200);
  assert.equal((await asker.post('/auth/password', { password: 'another-password-77' })).status, 401, 'the browser that only asked has nothing');
});

test('resetting a password: what does not work', async () => {
  const who = await t.signup();
  let r = await t.browser().post('/auth/password', { password: PASSWORD2 }); assert.equal(r.status, 401, 'without proving the address'); assert.equal(r.error, 'reset_expired');
  const late = await resetProved(who); t.tick(10 * MIN + 1000);
  r = await late.post('/auth/password', { password: PASSWORD2 }); assert.equal(r.status, 401, 'ten minutes after proving it');
  for (const body of [{}, { password: 5 }, { password: PASSWORD2, username: 'x' }]) assert.equal((await late.post('/auth/password', body)).status, 400);
  // an address with no account: the same answer to asking, and no code that could ever be right
  const b = t.browser(); must(await b.post('/auth/code', { email: 'ghost@example.com', intent: 'reset' }), 200);
  for (const code of ['000000', '123456', '999999']) assert.equal((await b.post('/auth/verify', { email: 'ghost@example.com', code, intent: 'reset' })).status, 400);
  // two at once with the same proved reset: one new password, not two
  const c = await resetProved(await t.signup());
  const both = await Promise.all([c.post('/auth/password', { password: PASSWORD2 }), c.copy().post('/auth/password', { password: 'another-password-77' })]);
  assert.deepEqual(both.map((x) => x.status).sort(), [200, 401]);
  must(await t.browser().post('/auth/login', { login: who.username, password: PASSWORD }), 200), 'and the first person, who never finished a reset, still has their password';
});

test('a reset on an account with two-step login on does not get past it', async () => {
  const who = await t.twoStep(await t.signup()), elsewhere = await t.login(who);
  const b = await resetProved(who);
  const r = must(await b.post('/auth/password', { password: PASSWORD2 }), 200);
  assert.deepEqual(r.body, { two_step: true });
  assert.equal(b.cookie('session'), null); assert.equal((await b.get('/me')).status, 401);
  // until the second step is passed nothing has changed: the old password stands, the new one is nothing, sessions live on
  must(await elsewhere.get('/me'), 200);
  assert.deepEqual((await t.browser().post('/auth/login', { login: who.username, password: PASSWORD2 })).body, WRONG);
  assert.deepEqual(must(await t.browser().post('/auth/login', { login: who.username, password: PASSWORD }), 200).body, { two_step: true });
  const row = await t.user(who.username); assert.equal(row.password_changed_at.getTime(), (await t.user(who.username)).password_changed_at.getTime());
  assert.equal((await b.post('/auth/two-step', { code: '000000' })).status, 400);
  assert.equal((await b.post('/auth/password', { password: 'another-password-77' })).status, 401, 'the reset step is behind it');

  must(await b.post('/auth/two-step', { code: t.appCode(who) }), 200);
  assert.equal(must(await b.get('/me'), 200).body.username, who.username);
  assert.equal((await elsewhere.get('/me')).status, 401, 'now the other sessions end');
  assert.deepEqual((await t.browser().post('/auth/login', { login: who.username, password: PASSWORD })).body, WRONG);
  assert.deepEqual(must(await t.browser().post('/auth/login', { login: who.username, password: PASSWORD2 }), 200).body, { two_step: true });
  assert.equal(must(await b.get('/me/settings'), 200).body.two_step.on, true, 'and two-step login is still on');
});

test('no way in goes around two-step login', async () => {
  const who = await t.twoStep(await t.signup());
  // the sign-up form, with an address that has an account, logs its owner in: but not past the second step
  const b = t.browser(); must(await b.post('/auth/code', { email: who.email, intent: 'signup' }), 200);
  assert.deepEqual(must(await b.post('/auth/verify', { email: who.email, code: t.code(who.email), intent: 'signup' }), 200).body, { two_step: true });
  assert.equal(b.cookie('session'), null);
  t.tick(31_000);
  const c = t.browser(); must(await c.post('/auth/code', { email: who.email, intent: 'signup' }), 200);
  assert.deepEqual(must(await c.post('/auth/verify', { token: t.link(who.email) }), 200).body, { two_step: true });
  assert.equal((await c.get('/me')).status, 401);
  // a reset that is waiting for its new password cannot be passed off as a login waiting for its code
  const d = await resetProved(who);
  assert.equal((await d.post('/auth/two-step', { code: t.appCode(who) })).status, 401);
  assert.equal((await d.get('/me')).status, 401);
  // and a login waiting for its code cannot set a password
  const e = t.browser(); must(await e.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  assert.equal((await e.post('/auth/password', { password: PASSWORD2 })).status, 401);
  // a pending sign-up cookie from somewhere else does nothing either
  assert.equal((await e.post('/auth/signup', { username: 'sneak_in', password: PASSWORD })).status, 401);
});

test('limits: ten wrong passwords for one account, then 429 with growing waits', async () => {
  const who = await t.signup();
  for (let i = 0; i < 10; i++) assert.equal((await t.browser().post('/auth/login', { login: who.username, password: 'guess-number-' + i })).status, 401);
  const r = await t.browser().post('/auth/login', { login: who.username, password: PASSWORD });
  assert.equal(r.status, 429, 'from a browser the account does not know, even the right password waits'); assert.equal(r.error, 'slow_down'); assert.equal(r.headers.get('retry-after'), '30'); assert.ok(r.body.error.message);
  // the wait does not hand the ten tries back: when it is over there is one more, and then a wait twice as long
  t.tick(31_000);
  assert.equal((await t.browser().post('/auth/login', { login: who.username, password: 'guess-again' })).status, 401);
  const second = await t.browser().post('/auth/login', { login: who.username, password: 'guess' }); assert.equal(second.status, 429); assert.equal(second.headers.get('retry-after'), '60', 'the second wait is twice the first');
  t.tick(61_000);
  assert.equal((await t.browser().post('/auth/login', { login: who.username, password: 'guess-more' })).status, 401);
  assert.equal((await t.browser().post('/auth/login', { login: who.username, password: 'guess' })).headers.get('retry-after'), '120');
  const log = await t.events(who.id); assert.equal(log.filter((e) => e.event === 'login_failed').length, 12); assert.equal(log.filter((e) => e.event === 'limit_reached').length, 3, 'one line each time the limit is reached, not one per refusal');
});

test('limits: guessing as fast as the waits allow gets about twenty tries on the first day and ten a day after', async () => {
  const who = await t.signup(); let judged = 0; const perDay = [];
  for (let day = 0; day < 3; day++) {
    const before = judged;
    for (let s = 0; s < 86400; s += 120) { if ((await t.browser().post('/auth/login', { login: who.username, password: 'guess ' + day + ' ' + s })).status === 401) judged++; t.tick(120_000); }
    perDay.push(judged - before);
  }
  assert.ok(perDay[0] >= 10 && perDay[0] <= 22, 'first day: ' + perDay[0]); assert.ok(perDay.slice(1).every((n) => n <= 11), 'later days: ' + perDay.join(', '));
  // the first hour used to let seventy through, because each wait handed the ten back
  const again = await t.signup(); let hour = 0;
  for (let s = 0; s < 3600; s += 15) { if ((await t.browser().post('/auth/login', { login: again.username, password: 'guess ' + s })).status === 401) hour++; t.tick(15_000); }
  assert.ok(hour <= 17, 'first hour: ' + hour);
});

test('limits: the real password gives a known browser its count back in full, and a name anyone can type only the one try', async () => {
  const who = await t.signup(), other = await t.signup();
  // from browsers the accounts have never seen: nine wrong for each
  for (const p of [who, other]) for (let i = 0; i < 9; i++) await t.browser().post('/auth/login', { login: p.username, password: 'guess-number-' + i });
  // the owner logs in from one more new browser. That count is shared with whoever was guessing, so it is not wiped:
  // if it were, every login of the owner's would hand the guesser ten more
  must(await t.browser().post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  for (const p of [who, other]) { assert.equal((await t.browser().post('/auth/login', { login: p.username, password: 'one' })).status, 401, 'the tenth'); assert.equal((await t.browser().post('/auth/login', { login: p.username, password: 'two' })).status, 429, 'and no more, whether or not the owner logged in'); }
  // a browser the account knows keeps a count nobody else can add to, and that one does start again
  for (let i = 0; i < 9; i++) assert.equal((await who.post('/auth/login', { login: who.username, password: 'mistyped-' + i })).status, 401);
  must(await who.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  for (let i = 0; i < 10; i++) assert.equal((await who.post('/auth/login', { login: who.username, password: 'after-' + i })).status, 401, 'ten more for the browser that proved itself');
  assert.equal((await who.post('/auth/login', { login: who.username, password: 'eleven' })).status, 429);
});

test('limits: the count is kept for what was typed, so a full one for a username says nothing about an email', async () => {
  const who = await t.signup(), other = await t.signup();
  for (let i = 0; i < 11; i++) await t.browser().post('/auth/login', { login: who.username, password: 'guess-number-' + i });
  assert.equal((await t.browser().post('/auth/login', { login: who.username, password: 'x' })).status, 429);
  // the same wrong password for the email of that account and for the email of another: one answer
  const mine = await t.browser().post('/auth/login', { login: who.email, password: 'a wrong one here' }), theirs = await t.browser().post('/auth/login', { login: other.email, password: 'a wrong one here' });
  assert.equal(mine.status, 401); assert.equal(theirs.status, 401); assert.deepEqual(mine.body, theirs.body);
});

test('limits: a stranger guessing at an account does not lock its owner out', async () => {
  const who = await t.signup();
  must(await who.post('/auth/logout'), 204);
  for (let i = 0; i < 11; i++) await t.browser().post('/auth/login', { login: who.username, password: 'guess-number-' + i });
  assert.equal((await t.browser().post('/auth/login', { login: who.username, password: PASSWORD })).status, 429, 'strangers wait');
  must(await who.post('/auth/login', { login: who.username, password: PASSWORD }), 200), 'the owner, in a browser that has logged in before, does not';
  // a right password gives its try back: logging in normally never uses the limit up
  const steady = await t.signup(), b = t.browser();
  for (let i = 0; i < 25; i++) { must(await b.post('/auth/login', { login: steady.username, password: PASSWORD }), 200); t.tick(MIN); }
});

test('limits: the same for an account that does not exist, and by address across accounts', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await t.browser().post('/auth/login', { login: 'no_such_person', password: 'guess-number-' + i })).status, 401);
  assert.equal((await t.browser().post('/auth/login', { login: 'no_such_person', password: 'x' })).status, 429, 'so a limit does not say an account is real');
  const b = t.browser(); let last;
  for (let i = 0; i < 31; i++) last = await b.post('/auth/login', { login: 'sprayed_' + i, password: 'Winter2026!' });
  assert.equal(last.status, 429, 'thirty tries from one address in ten minutes, whoever they are for');
  assert.ok(+last.headers.get('retry-after') >= 60);
});

test('limits: twenty wrong passwords at the same moment do not get twenty tries', async () => {
  const who = await t.signup();
  const answers = await Promise.all(Array.from({ length: 20 }, (_, i) => t.browser().post('/auth/login', { login: who.username, password: 'guess-number-' + i })));
  assert.equal(answers.filter((r) => r.status === 401).length, 10); assert.equal(answers.filter((r) => r.status === 429).length, 10);
  assert.equal((await t.events(who.id)).filter((e) => e.event === 'login_failed').length, 10);
});

test('limits: wrong second-step codes for one account', async () => {
  const who = await t.twoStep(await t.signup());
  let refused = 0;
  for (let i = 0; i < 4 && !refused; i++) {
    const b = t.browser(); must(await b.post('/auth/login', { login: who.username, password: PASSWORD }), 200);
    for (let j = 0; j < 5; j++) { const r = await b.post('/auth/two-step', { code: '00000' + j }); if (r.status === 429) { refused++; break; } }
  }
  assert.equal(refused, 1, 'ten wrong codes across logins, then a wait');
  assert.equal((await t.events(who.id)).filter((e) => e.event === 'two_step_failed').length, 10);
});

test('logins that arrive together after the pepper has changed all get in', async () => {
  const who = await t.signup();
  const moved = await start({ database: t.base, env: { ...t.env, PASSWORD_PEPPER: key(), PASSWORD_PEPPER_OLD: t.env.PASSWORD_PEPPER } });
  try {
    // each of them finds the password kept the old way and sets about keeping it the new way; only one can be first
    const all = await Promise.all([1, 2, 3, 4].map(() => moved.browser().post('/auth/login', { login: who.username, password: PASSWORD })));
    assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal((await moved.browser().post('/auth/login', { login: who.username, password: 'not-the-password-1' })).status, 401);
  } finally { await moved.close(); }
});

test('a password is hashed again at login when the pepper or the settings have changed', async () => {
  const who = await t.signup(), before = await t.user(who.username);
  // the same database behind a server with a new pepper, which still knows the old one
  const moved = await start({ database: t.base, env: { ...t.env, PASSWORD_PEPPER: key(), PASSWORD_PEPPER_OLD: t.env.PASSWORD_PEPPER } });
  try {
    assert.deepEqual((await moved.browser().post('/auth/login', { login: who.username, password: 'not-the-password' })).body, WRONG);
    assert.equal((await t.user(who.username)).password_hash, before.password_hash, 'a wrong password changes nothing');
    must(await moved.browser().post('/auth/login', { login: who.username, password: PASSWORD }), 200);
    const after = await t.user(who.username);
    assert.notEqual(after.password_hash, before.password_hash); assert.equal(after.password_pepper, moved.config.pepper.name); assert.notEqual(after.password_pepper, before.password_pepper);
    assert.equal(after.password_changed_at.getTime(), before.password_changed_at.getTime(), 'the password itself did not change');
    must(await moved.browser().post('/auth/login', { login: who.username, password: PASSWORD }), 200);
  } finally { await moved.close(); }
  // and a server that only has the new pepper can now check it; one that only has the old cannot
  assert.deepEqual((await t.browser().post('/auth/login', { login: who.username, password: PASSWORD })).body, WRONG);
});
