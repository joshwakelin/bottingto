// Signing up by email: POST /auth/code, POST /auth/verify, GET /auth/pending, GET /auth/username, POST /auth/signup.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must, PASSWORD, LEAKED } from './kit.js';

let t;
before(async () => { t = await start(); });
after(async () => { await t.close(); });
const MIN = 60_000;
const users = async () => (await t.sql('SELECT count(*)::int AS n FROM users'))[0].n;
// Gets a browser as far as a proved email: the pending sign-up.
async function proved(email, b = t.browser()) {
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  must(await b.post('/auth/verify', { email, code: t.code(email), intent: 'signup' }), 200);
  return b;
}

test('signing up: a code by email, a username and a password, and you are in', async () => {
  const b = t.browser(), email = 'Nova.Ray@Example.com', before = await users();
  const asked = must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  assert.deepEqual(asked.body, { resend_in: 30 });
  assert.match(t.letter(email).text, /http:\/\/localhost:4321\/signup\/\?token=[\w-]{43}/);
  assert.equal((await b.get('/auth/pending')).status, 404, 'asking for a code proves nothing yet');

  const proof = must(await b.post('/auth/verify', { email, code: t.code(email), intent: 'signup' }), 200);
  assert.deepEqual(proof.body, { email, method: 'email', needs_password: true });
  assert.deepEqual(must(await b.get('/auth/pending'), 200).body, { email, method: 'email', needs_password: true, suggested_username: null });
  // a proved email is not an account, and reaches nothing
  assert.equal(await users(), before);
  assert.equal(b.cookie('session'), null);
  for (const path of ['/me', '/me/settings', '/me/sessions', '/orders', '/roblox/accounts']) assert.equal((await b.get(path)).status, 401, path);

  const made = must(await b.post('/auth/signup', { username: 'Nova_Ray', password: PASSWORD }), 200);
  assert.deepEqual(made.body, { logged_in: true });
  assert.equal(await users(), before + 1);
  const me = must(await b.get('/me'), 200).body;
  const about = ['accounts', 'avatar', 'bio', 'city', 'country', 'display_name'];
  assert.deepEqual(me, { username: 'Nova_Ray', picture: me.picture, admin: false, balance_cents: 0, deletes_at: null, platforms: [{ id: 'roblox', name: 'Roblox', accounts: 0, selling: [...about, 'followers', 'friend_requests', 'game_likes', 'rotate'], open: true }, { id: 'discord', name: 'Discord', accounts: 0, selling: [...about, 'offline_members', 'online_members', 'rotate'], open: true }, { id: 'instagram', name: 'Instagram', accounts: 0, selling: [], open: false }] });
  assert.ok(['tortoise', 'sailboat', 'palm', 'lighthouse', 'balloon', 'tent', 'windmill', 'iceberg'].includes(me.picture));
  assert.equal(b.cookie('pending'), null, 'the pending sign-up is used up');
  assert.equal((await b.get('/auth/pending')).status, 404);
  const row = await t.user('nova_ray');
  assert.match(row.id, /^usr_[A-Za-z0-9]{8}$/); assert.equal(row.email, email); assert.equal(row.email_key, 'nova.ray@example.com');
  assert.match(row.password_hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.deepEqual((await t.events(row.id)).map((e) => e.event), ['signup']);
});

test('the link in the email works in another browser, once', async () => {
  const asker = t.browser(), phone = t.browser({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' }), email = 'link@example.com';
  must(await asker.post('/auth/code', { email, intent: 'signup' }), 200);
  const token = t.link(email);
  assert.deepEqual(must(await phone.post('/auth/verify', { token }), 200).body, { email, method: 'email', needs_password: true });
  assert.equal((await t.browser().post('/auth/verify', { token })).status, 400, 'a second use');
  assert.equal((await asker.post('/auth/verify', { email, code: t.code(email), intent: 'signup' })).status, 400, 'the code went with the link');
  must(await phone.post('/auth/signup', { username: 'linked', password: PASSWORD }), 200);
  assert.equal(must(await phone.get('/me/sessions'), 200).body.sessions[0].kind, 'phone');
});

test('the code only works in the browser that asked for it', async () => {
  const asker = t.browser(), other = t.browser(), email = 'bound@example.com';
  must(await asker.post('/auth/code', { email, intent: 'signup' }), 200);
  const r = await other.post('/auth/verify', { email, code: t.code(email), intent: 'signup' });
  assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code'); assert.ok(r.body.error.message);
  must(await asker.post('/auth/verify', { email, code: t.code(email), intent: 'signup' }), 200);
});

test('a wrong code, a used code, and a code after five wrong tries', async () => {
  const b = t.browser(), email = 'tries@example.com';
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  const code = t.code(email), wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) { const r = await b.post('/auth/verify', { email, code: wrong, intent: 'signup' }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code'); }
  assert.equal((await b.post('/auth/verify', { email, code, intent: 'signup' })).status, 400, 'five wrong tries end the code, even for the right one');
  // the link is another matter: it was not what was being guessed
  must(await t.browser().post('/auth/verify', { token: t.link(email) }), 200);

  const c = t.browser(), email2 = 'once@example.com';
  must(await c.post('/auth/code', { email: email2, intent: 'signup' }), 200);
  const code2 = t.code(email2);
  must(await c.post('/auth/verify', { email: email2, code: code2, intent: 'signup' }), 200);
  assert.equal((await c.post('/auth/verify', { email: email2, code: code2, intent: 'signup' })).status, 400, 'a code works once');
  for (const bad of ['12345', '1234567', 'abcdef', '12 456', '']) assert.equal((await c.post('/auth/verify', { email: email2, code: bad, intent: 'signup' })).status, 400);
});

test('a code runs out after 10 minutes and a link after 15', async () => {
  const b = t.browser(), email = 'late@example.com';
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  const code = t.code(email), token = t.link(email);
  t.tick(10 * MIN + 1000);
  assert.equal((await b.post('/auth/verify', { email, code, intent: 'signup' })).status, 400);
  t.tick(4 * MIN);
  must(await t.browser().post('/auth/verify', { token }), 200);

  const c = t.browser(), email2 = 'later@example.com';
  must(await c.post('/auth/code', { email: email2, intent: 'signup' }), 200);
  const token2 = t.link(email2);
  t.tick(15 * MIN + 1000);
  const r = await c.post('/auth/verify', { token: token2 }); assert.equal(r.status, 400); assert.equal(r.error, 'wrong_code');
});

test('a newer code cancels the older one, and its link', async () => {
  const b = t.browser(), email = 'again@example.com';
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  const first = t.code(email), firstLink = t.link(email);
  const soon = await b.post('/auth/code', { email, intent: 'signup' });
  assert.equal(soon.status, 429, 'not before the 30 seconds are up'); assert.equal(soon.headers.get('retry-after'), '30');
  t.tick(31_000);
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  const second = t.code(email);
  assert.equal((await t.browser().post('/auth/verify', { token: firstLink })).status, 400);
  if (first !== second) assert.equal((await b.post('/auth/verify', { email, code: first, intent: 'signup' })).status, 400);
  must(await b.post('/auth/verify', { email, code: second, intent: 'signup' }), 200);
});

test('a code is for one address and one purpose', async () => {
  const b = t.browser(), a = 'purpose-a@example.com', other = 'purpose-b@example.com';
  must(await b.post('/auth/code', { email: a, intent: 'signup' }), 200);
  const code = t.code(a);
  assert.equal((await b.post('/auth/verify', { email: other, code, intent: 'signup' })).status, 400, 'another address');
  assert.equal((await b.post('/auth/verify', { email: a, code, intent: 'reset' })).status, 400, 'another purpose');
  must(await b.post('/auth/verify', { email: a, code, intent: 'signup' }), 200);
});

test('asking for a code answers the same whether or not the address has an account', async () => {
  const owner = await t.signup({ email: 'has-account@example.com' });
  const b = t.browser(), c = t.browser();
  const known = await b.post('/auth/code', { email: 'HAS-account@example.com', intent: 'signup' }), fresh = await c.post('/auth/code', { email: 'no-account@example.com', intent: 'signup' });
  assert.equal(known.status, fresh.status); assert.deepEqual(known.body, fresh.body);
  assert.deepEqual([...known.headers.keys()].sort(), [...fresh.headers.keys()].sort());
  assert.deepEqual(Object.keys(Object.fromEntries(b.jar)), Object.keys(Object.fromEntries(c.jar)), 'the same cookies either way');
  // the email is what says which, and it goes to the address on the account, not to how it was typed
  assert.equal(t.inbox('HAS-account@example.com').at(-1).to, 'has-account@example.com');
  assert.match(t.letter('has-account@example.com').text, /already have an alts\.sc account/);
  assert.doesNotMatch(t.letter('no-account@example.com').text, /already have/);
  // and with that code the owner is logged in, not signed up again
  assert.deepEqual(must(await b.post('/auth/verify', { email: 'has-account@example.com', code: t.code('has-account@example.com'), intent: 'signup' }), 200).body, { logged_in: true });
  assert.equal(must(await b.get('/me'), 200).body.username, owner.username);

  const reset1 = await t.browser().post('/auth/code', { email: 'has-account@example.com', intent: 'reset' }), reset2 = await t.browser().post('/auth/code', { email: 'nobody-here@example.com', intent: 'reset' });
  assert.equal(reset1.status, 200); assert.deepEqual(reset1.body, reset2.body);
  assert.match(t.letter('nobody-here@example.com').subject, /No alts\.sc account/);
  assert.doesNotMatch(t.letter('nobody-here@example.com').text, /\b\d{6}\b/, 'nothing to guess at');
});

test('usernames: which are free, which are not, and why', async () => {
  const b = t.browser();
  await t.signup({ username: 'Taken_Name' });
  assert.deepEqual(must(await b.get('/auth/username?name=free_name_1'), 200).body, { available: true });
  assert.deepEqual(must(await b.get('/auth/username?name=taken_name'), 200).body, { available: false }, 'without regard to capitals');
  for (const bad of ['ab', 'a'.repeat(21), 'has space', 'dash-ed', 'ém', '']) { const r = must(await b.get('/auth/username?name=' + encodeURIComponent(bad)), 200).body; assert.equal(r.available, false); assert.match(r.reason, /3 to 20 letters, numbers or underscores/); }
  for (const kept of ['admin', 'Support', 'alts_sc', 'bots_sc']) assert.equal(must(await b.get('/auth/username?name=' + kept), 200).body.available, false);
  assert.equal(must(await b.get('/auth/username'), 200).body.available, false);
});

test('POST /auth/signup: each way it says no', async () => {
  await t.signup({ username: 'first_come' });
  const b = await proved('refusals@example.com');
  let r = await b.post('/auth/signup', { username: 'FIRST_come', password: PASSWORD }); assert.equal(r.status, 409); assert.equal(r.error, 'username_taken');
  r = await b.post('/auth/signup', { username: 'admin', password: PASSWORD }); assert.equal(r.status, 409); assert.equal(r.error, 'username_taken');
  r = await b.post('/auth/signup', { username: 'no', password: PASSWORD }); assert.equal(r.status, 400); assert.equal(r.error, 'bad_username');
  r = await b.post('/auth/signup', { username: 'fine_name', password: 'too-short' }); assert.equal(r.status, 400); assert.equal(r.error, 'weak_password'); assert.match(r.body.error.message, /at least 10/);
  r = await b.post('/auth/signup', { username: 'fine_name', password: LEAKED }); assert.equal(r.status, 400); assert.equal(r.error, 'weak_password'); assert.match(r.body.error.message, /data leak/);
  r = await b.post('/auth/signup', { username: 'fine_name', password: 'fine_namefine_name' }); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/signup', { username: 'fine_name', password: 'refusals@example.com' }); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/signup', { username: 'fine_name', password: 'x'.repeat(129) }); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/signup', { username: 'fine_name' }); assert.equal(r.status, 400); assert.equal(r.error, 'weak_password');
  r = await b.post('/auth/signup', { username: 'fine_name', password: PASSWORD, role: 'admin' }); assert.equal(r.status, 400, 'a field we do not know');
  r = await b.post('/auth/signup', { username: 'fine_name', password: 12345678901 }); assert.equal(r.status, 400);
  assert.equal(await t.user('fine_name'), null);
  // none of that used the sign-up up
  must(await b.post('/auth/signup', { username: 'fine_name', password: PASSWORD }), 200);

  r = await t.browser().post('/auth/signup', { username: 'nobody_yet', password: PASSWORD }); assert.equal(r.status, 401, 'with no pending sign-up'); assert.equal(r.error, 'signup_expired');
});

test('a pending sign-up runs out after 30 minutes, and makes one account only', async () => {
  const b = await proved('slow@example.com');
  t.tick(30 * MIN + 1000);
  assert.equal((await b.get('/auth/pending')).status, 404);
  const r = await b.post('/auth/signup', { username: 'too_slow', password: PASSWORD }); assert.equal(r.status, 401); assert.equal(r.error, 'signup_expired');
  assert.equal(await t.user('too_slow'), null);

  const c = await proved('twice@example.com'), thief = c.copy();
  const [one, two] = await Promise.all([c.post('/auth/signup', { username: 'twice_a', password: PASSWORD }), thief.post('/auth/signup', { username: 'twice_b', password: PASSWORD })]);
  assert.deepEqual([one.status, two.status].sort(), [200, 401], 'the same pending sign-up used twice at once');
  assert.equal((await t.sql("SELECT count(*)::int AS n FROM users WHERE email_key = 'twice@example.com'"))[0].n, 1);
});

test('two people taking one username at the same moment: one gets it', async () => {
  for (let round = 0; round < 5; round++) {
    const name = 'Wanted_' + round, people = await Promise.all(Array.from({ length: 4 }, (_, i) => proved(`race${round}_${i}@example.com`)));
    for (const p of people) assert.deepEqual(must(await p.get('/auth/username?name=' + name), 200).body, { available: true }, 'each was told it is free');
    const answers = await Promise.all(people.map((p, i) => p.post('/auth/signup', { username: i % 2 ? name.toLowerCase() : name, password: PASSWORD })));
    assert.deepEqual(answers.map((a) => a.status).sort(), [200, 409, 409, 409]);
    for (const a of answers) if (a.status === 409) assert.equal(a.error, 'username_taken');
    assert.equal((await t.sql('SELECT count(*)::int AS n FROM users WHERE username_key = $1', [name.toLowerCase()]))[0].n, 1);
    assert.equal((await t.sql('SELECT count(*)::int AS n FROM usernames WHERE name_key = $1', [name.toLowerCase()]))[0].n, 1);
    // the three who lost have no account, no session, and can still pick another name
    const losers = people.filter((_, i) => answers[i].status === 409);
    for (const l of losers) { assert.equal(l.cookie('session'), null); assert.equal((await l.get('/me')).status, 401); }
    must(await losers[0].post('/auth/signup', { username: `second_pick_${round}`, password: PASSWORD }), 200);
  }
});

test('one email proved twice makes one account', async () => {
  const email = 'double@example.com', a = t.browser(), b = t.browser();
  must(await a.post('/auth/code', { email, intent: 'signup' }), 200);
  must(await a.post('/auth/verify', { token: t.link(email) }), 200);
  t.tick(31_000);
  must(await b.post('/auth/code', { email, intent: 'signup' }), 200);
  must(await b.post('/auth/verify', { token: t.link(email) }), 200);
  const [one, two] = await Promise.all([a.post('/auth/signup', { username: 'double_a', password: PASSWORD }), b.post('/auth/signup', { username: 'double_b', password: PASSWORD })]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409]);
  assert.equal([one, two].find((r) => r.status === 409).error, 'email_in_use');
  assert.equal((await t.sql('SELECT count(*)::int AS n FROM users WHERE email_key = $1', [email]))[0].n, 1);
});

test('what POST /auth/code and POST /auth/verify refuse', async () => {
  const b = t.browser();
  for (const body of [{}, { email: 'a@example.com' }, { intent: 'signup' }, { email: 'not-an-email', intent: 'signup' }, { email: 'a@example.com', intent: 'login' }, { email: 'a@example.com', intent: 'signup', extra: 1 }, { email: ['a@example.com'], intent: 'signup' }, { email: '\uff41@example.com', intent: 'signup' }])
    assert.equal((await b.post('/auth/code', body)).status, 400, JSON.stringify(body));
  for (const body of [{}, { token: 'x', email: 'a@example.com' }, { email: 'a@example.com', code: '123456' }, { code: '123456', intent: 'signup' }, { token: 'x', code: '123456', email: 'a@example.com', intent: 'signup' }, { token: 5 }])
    assert.equal((await b.post('/auth/verify', body)).status, 400, JSON.stringify(body));
  assert.equal((await b.post('/auth/verify', { token: 'not-a-real-token' })).error, 'wrong_code');
});

test('limits: codes by email and by address, answered with 429 and how long to wait', async () => {
  // five emails to one address in an hour, whoever asks and from wherever
  const email = 'flooded@example.com';
  for (let i = 0; i < 5; i++) { must(await t.browser().post('/auth/code', { email, intent: 'signup' }), 200); t.tick(31_000); }
  const sent = t.inbox(email).length;
  const r = await t.browser().post('/auth/code', { email, intent: 'signup' });
  assert.equal(r.status, 429); assert.equal(r.error, 'slow_down'); assert.ok(+r.headers.get('retry-after') >= 290); assert.ok(r.body.error.message);
  assert.equal(t.inbox(email).length, sent, 'and no sixth email');
  // the wait does not hand the five back: once it is over there is one more email, and then a wait twice as long
  t.tick(5 * MIN + 1000);
  must(await t.browser().post('/auth/code', { email, intent: 'signup' }), 200); t.tick(31_000);
  const again = await t.browser().post('/auth/code', { email, intent: 'signup' });
  assert.equal(again.status, 429); assert.ok(+again.headers.get('retry-after') >= 590, 'the second wait is longer: ' + again.headers.get('retry-after'));

  // ten from one address in ten minutes, whatever the email
  const b = t.browser();
  for (let i = 0; i < 10; i++) must(await b.post('/auth/code', { email: `spray${i}@example.com`, intent: 'signup' }), 200);
  const over = await b.post('/auth/code', { email: 'spray-more@example.com', intent: 'signup' });
  assert.equal(over.status, 429); assert.ok(+over.headers.get('retry-after') > 0);
  assert.equal(t.inbox('spray-more@example.com').length, 0);
  // someone else, somewhere else, is not held up by that
  must(await t.browser().post('/auth/code', { email: 'unrelated@example.com', intent: 'signup' }), 200);
  const events = (await t.events()).filter((e) => e.event === 'limit_reached'); assert.ok(events.length >= 3);
});

test('limits: a stranger asking for codes cannot use up the owner\'s', async () => {
  const owner = await t.signup({ email: 'pestered@example.com' });
  must(await owner.post('/auth/logout'), 204);
  t.tick(61 * MIN); // the code the owner signed up with was one of the hour's five
  for (let i = 0; i < 5; i++) { must(await t.browser().post('/auth/code', { email: owner.email, intent: 'reset' }), 200); t.tick(31_000); }
  assert.equal((await t.browser().post('/auth/code', { email: owner.email, intent: 'reset' })).status, 429, 'strangers are now refused');
  // the owner's own browser has logged in to this account before, and has an allowance of its own
  must(await owner.post('/auth/code', { email: owner.email, intent: 'reset' }), 200);
  must(await owner.post('/auth/verify', { email: owner.email, code: t.code(owner.email), intent: 'reset' }), 200);
});

test('limits: guessing codes from one address', async () => {
  const b = t.browser();
  let last; for (let i = 0; i < 31; i++) last = await b.post('/auth/verify', { email: `guess${i}@example.com`, code: '123456', intent: 'signup' });
  assert.equal(last.status, 429); assert.equal(last.error, 'slow_down');
});
