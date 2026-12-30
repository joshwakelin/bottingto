// Rotating profiles are paid for by the month: the first with the order, then from the balance, until they are stopped or there
// isn't the money. Every value here is made up.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, made = 0;
const HOUR = 3_600_000, DAY = 24 * HOUR, LA = { country_code: 'us', city: 'Los Angeles' };
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); await t.sql("UPDATE prices SET cents = 1 WHERE id = 'roblox.accounts'"); await t.sql("UPDATE prices SET cents = 2 WHERE id = 'roblox.rotate'"); });
// what the test before left on is no business of the next one
beforeEach(async () => { await t.sql('UPDATE accounts SET rotate_at = NULL, rotate_paid_to = NULL, rotate_cents = NULL, rotate_ends = false, rotate_asked_at = NULL'); });
after(async () => { await t.close(); });
const stock = async (n) => must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: n }, () => { made++; return { username: `ReefOtter${made}`, cookie: 'made-up-cookie-' + made, roblox_id: 7700000000 + made, country: 'US', city: 'Los Angeles', outcome: 'success' }; }) }), 200);
const someone = async (cents) => { const b = await t.signup(); if (cents) must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200); return b; };
const buy = (b, quantity, profile, o = {}) => b.post('/roblox/orders/accounts', { quantity, location: null, profile, ...o });
const change = (b, o) => b.post('/roblox/orders/customize', { account_ids: [], all: true, avatar: 'keep', display_name: { mode: 'keep', value: null }, bio: null, rotate: true, ...o });
const cents = async (b) => Number((await t.sql('SELECT balance_cents FROM users WHERE id = $1', [b.id]))[0].balance_cents), now = () => new Date(t.time), renew = () => t.handle.app.renewals(now()), turn = () => t.handle.app.rotations(now());
// Time goes by, and everybody is logged in again
const later = async (ms, ...who) => { t.tick(ms); admin = await t.login(admin); return Promise.all(who.map((b) => t.login(b))); };
const mails = (b) => t.inbox(b.email).map((m) => m.subject), NONE = { renewed: 0, waiting: 0, off: 0 };
const sound = async () => {
  assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE CASE WHEN paid_at IS NULL THEN 0 ELSE total_cents - coalesce(refunded_cents, 0) END <> coalesce((SELECT sum(-cents) FROM balance_changes b WHERE b.order_id = o.id), 0)"), []);
};

test('the first month is in the order, and the catalog says which prices are by the month', async () => {
  await stock(30); let b = await someone(1000); assert.deepEqual((await b.get('/roblox/catalog')).body.pricing.monthly, ['rotate']);
  const o = must(await buy(b, 10, { rotate: true }, { total_cents: 30 }), 201).body; assert.equal(o.monthly_cents, 20); assert.equal(o.renewal, false); assert.equal(await cents(b), 970);
  const r = (await b.get('/orders/' + o.id)).body.renews; assert.equal(r.state, 'on'); assert.equal(r.accounts, 10); assert.equal(r.cents, 20); const days = (new Date(r.at) - t.time) / DAY; assert.ok(days > 27 && days < 32, String(days));
  const plain = must(await buy(b, 10, { avatar: true }), 201).body; assert.equal(plain.monthly_cents, null); assert.equal((await b.get('/orders/' + plain.id)).body.renews, null); assert.equal((await b.post(`/orders/${plain.id}/renew`, { on: false })).error, 'not_monthly');
  assert.deepEqual(await renew(), NONE); assert.equal(await turn(), 0);

  // three weeks in they change, for nothing more; at the end of the month the next one is paid for, once, as an order of its own
  const was = await cents(b); [b] = await later(21 * DAY, b); assert.deepEqual(await renew(), NONE); assert.equal(await turn(), 10); assert.equal(await cents(b), was);
  [b] = await later(new Date(r.at) - t.time + HOUR, b); assert.deepEqual(await renew(), { ...NONE, renewed: 10 }); assert.deepEqual(await renew(), NONE); assert.equal(await cents(b), was - 20);
  const n = (await b.get('/orders')).body.orders[0]; assert.equal(n.title, 'Rotating profiles for 10 accounts'); assert.equal(n.renewal, true); assert.equal(n.total_cents, 20); assert.equal(n.monthly_cents, 20); assert.equal(n.status, 'done'); assert.equal((await b.get(`/orders/${n.id}/accounts`)).body.total, 10);
  const [first, again] = await Promise.all([o, n].map(async (x) => (await b.get('/orders/' + x.id)).body.renews)); assert.deepEqual(first, again); assert.ok(new Date(first.at) - new Date(r.at) > 27 * DAY, 'the months follow on from each other');
  const mail = t.letter(b.email); assert.equal(mail.subject, 'Your rotating profiles were renewed'); assert.match(mail.text, /10 accounts will keep changing[^]*Total: \$0\.20[^]*#order\/ord_/); await t.handle.fill(); assert.equal(t.letter(b.email).subject, mail.subject, 'and no second email about the same order');
  await sound();
});

test('stopping it: what was paid for runs out, nothing more is taken, and it can go on after all', async () => {
  await stock(10); let b = await someone(500); const other = await someone(0), o = must(await buy(b, 10, { rotate: true }), 201).body, had = await cents(b), end = (await b.get('/orders/' + o.id)).body.renews.at;
  assert.equal((await other.post(`/orders/${o.id}/renew`, { on: false })).status, 404); assert.equal((await b.post(`/orders/${o.id}/renew`, {})).status, 400);
  let r = must(await b.post(`/orders/${o.id}/renew`, { on: false }), 200).body.renews; assert.deepEqual(r, { state: 'stopped', accounts: 10, cents: 0, at: end });
  assert.equal(must(await b.post(`/orders/${o.id}/renew`, { on: true }), 200).body.renews.state, 'on'); must(await b.post(`/orders/${o.id}/renew`, { on: false }), 200);
  [b] = await later(21 * DAY, b); await renew(); assert.equal(await turn(), 10, 'it still changes in the month that was paid for'); [b] = await later(12 * DAY, b); assert.deepEqual(await renew(), { ...NONE, off: 10 }); assert.equal(await cents(b), had);
  [b] = await later(40 * DAY, b); assert.deepEqual(await renew(), NONE); assert.equal(await turn(), 0); assert.equal((await b.get('/orders/' + o.id)).body.renews.state, 'off');
  const a = (await b.get('/roblox/accounts')).body.accounts[0]; assert.equal((await b.get(`/roblox/accounts/${a.id}/logs`)).body.logs[0].message, 'Rotation turned off'); assert.ok(!mails(b).some((s) => /rotating/i.test(s)), 'they stopped it themselves'); await sound();
});

test('without the money it pauses and says so once, goes on when there is some, and is over after a week', async () => {
  await stock(20); let b = await someone(30), o = must(await buy(b, 10, { rotate: true }), 201).body; assert.equal(await cents(b), 0); [b] = await later(32 * DAY, b);
  assert.deepEqual(await renew(), { ...NONE, waiting: 10 }); assert.equal(await turn(), 0, 'nothing changes that is not paid for'); assert.deepEqual(await renew(), { ...NONE, waiting: 10 }); assert.equal(mails(b).filter((s) => s === 'Your rotating profiles are paused').length, 1); assert.equal((await b.get('/orders/' + o.id)).body.renews.state, 'unpaid');
  must(await admin.post(`/admin/users/${b.id}/balance`, { cents: 25 }), 200); assert.deepEqual(await renew(), { ...NONE, renewed: 10 }); assert.equal(await cents(b), 5); assert.equal(await turn(), 10, 'and the change that was due is made'); const at = (await b.get('/orders/' + o.id)).body.renews.at; assert.ok(new Date(at) - t.time > 27 * DAY, 'a whole month from when it was paid');
  [b] = await later(32 * DAY, b); await renew(); [b] = await later(8 * DAY, b); assert.deepEqual(await renew(), { ...NONE, off: 10 }); assert.equal(await cents(b), 5); assert.equal(t.letter(b.email).subject, 'Your rotating profiles have stopped'); assert.equal((await b.get('/orders/' + o.id)).body.renews.state, 'off');
  // nobody looked for weeks (we were down): it is paid for if there is the money, and only then is a week given
  let d = await someone(60); o = must(await buy(d, 10, { rotate: true }), 201).body; [d] = await later(50 * DAY, d); assert.deepEqual(await renew(), { ...NONE, renewed: 10 }); assert.equal(await cents(d), 10); [d] = await later(50 * DAY, d); assert.deepEqual(await renew(), { ...NONE, waiting: 10 }); await t.sql('UPDATE accounts SET rotate_at = NULL, rotate_paid_to = NULL WHERE owner_id = $1', [d.id]);
  // stopped while it waits: nothing was paid for, so it is off there and then
  let c = await someone(30); o = must(await buy(c, 10, { rotate: true }), 201).body; [c] = await later(32 * DAY, c); await renew(); assert.equal(must(await c.post(`/orders/${o.id}/renew`, { on: false }), 200).body.renews.state, 'off'); assert.deepEqual(await renew(), NONE); await sound();
});

test('the price is the one it was turned on at, turning it on twice adds a month, and nobody who is away is charged', async () => {
  await stock(20); let b = await someone(1000), o = must(await buy(b, 10, {}), 201).body, on = must(await change(b, { total_cents: 20 }), 201).body; assert.equal(on.monthly_cents, 20); const one = (await b.get('/orders/' + on.id)).body.renews.at;
  must(await change(b, {}), 201); const two = (await b.get('/orders/' + on.id)).body.renews; assert.ok(new Date(two.at) - new Date(one) > 27 * DAY); assert.equal(two.cents, 20); assert.equal((await b.get('/orders/' + o.id)).body.renews, null);
  await t.sql("UPDATE prices SET cents = 50 WHERE id = 'roblox.rotate'"); const was = await cents(b); [b] = await later(64 * DAY, b); assert.deepEqual(await renew(), { ...NONE, renewed: 10 }); assert.equal(await cents(b), was - 20); await t.sql("UPDATE prices SET cents = 2 WHERE id = 'roblox.rotate'");
  must(await admin.post(`/admin/users/${b.id}/suspend`, {}), 200); await later(32 * DAY); assert.deepEqual(await renew(), NONE); assert.equal(await turn(), 0); assert.equal(await cents(b), was - 20); await sound();
});

test('an order from the waitlist keeps its price, and its first month starts when it is filled', async () => {
  let b = await someone(1000); const left = (await b.get('/roblox/catalog')).body.locations.reduce((n, l) => n + l.cities.reduce((m, x) => m + x.stock, 0), 0); if (left) { const x = await someone(10_000); must(await buy(x, Math.max(10, left), {}), 201); }
  const o = must(await buy(b, 10, { rotate: true }, { waitlist: true }), 201).body; assert.equal(o.status, 'waitlist'); assert.equal((await b.get('/orders/' + o.id)).body.renews, null); await t.sql("UPDATE prices SET cents = 50 WHERE id = 'roblox.rotate'"); t.tick(20 * HOUR); await stock(10); await t.handle.fill(); await t.sql("UPDATE prices SET cents = 2 WHERE id = 'roblox.rotate'");
  const r = (await b.get('/orders/' + o.id)).body; assert.equal(r.status, 'delivered'); assert.equal(r.renews.cents, 20); assert.ok(new Date(r.renews.at) - t.time > 27 * DAY); await sound();
});
