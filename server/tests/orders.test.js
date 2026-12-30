// Buying: money and accounts move together or not at all, the waitlist, and that an order is its owner's alone.
// Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { start, must, unzip, scratch } from './kit.js';
import { migrate } from '../accounts/db.js';

let t, admin, made = 0;
// The sums in these tests are at $0.004 an account, which has nothing to do with what one costs on the site
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); await t.sql("UPDATE prices SET cents = 0.4 WHERE id = 'roblox.accounts'"); });
after(async () => { await t.close(); });

const HOUR = 3_600_000, LA = { country_code: 'us', city: 'Los Angeles' }, OSLO = { country_code: 'no', city: 'Oslo' }, NAME = { us: 'US', no: 'Norway', jp: 'Japan', fr: 'France', se: 'Sweden' };
const stock = async (n, { country_code: cc, city }) => { for (let i = 0; i < n; i += 500) must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: Math.min(500, n - i) }, () => { made++; return { username: `FernOtter${made}`, cookie: 'made-up-cookie-' + made, roblox_id: 8800000000 + made, country: NAME[cc], city, outcome: 'success' }; }) }), 200); };
const credit = async (b, cents) => must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200);
const someone = async (cents = 0) => { const b = await t.signup(); if (cents) await credit(b, cents); return b; };
const buy = (b, quantity, location = null, o = {}) => b.post('/roblox/orders/accounts', { quantity, location, ...o });
const balance = async (b) => (await b.get('/me')).body.balance_cents;
const has = async (b) => (await b.get('/roblox/accounts')).body.total;
const fill = () => t.handle.fill(), NOTHING = { filled: 0, kept: 0, asked: 0, cancelled: 0 };
// Whatever has happened: what is on a balance is what its record adds up to, each paid order was paid for once and got back
// what it says, a delivered order has as many accounts as it asked for, and a waiting one as many set aside as it says.
const sound = async () => {
  assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE CASE WHEN paid_at IS NULL THEN 0 ELSE total_cents - coalesce(refunded_cents, 0) END <> coalesce((SELECT sum(-cents) FROM balance_changes b WHERE b.order_id = o.id), 0)"), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE (CASE status WHEN 'delivered' THEN qty ELSE 0 END) <> (SELECT count(*) FROM accounts a WHERE a.order_id = o.id AND a.owner_id = o.user_id)"), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE (CASE status WHEN 'waitlist' THEN done ELSE 0 END) <> (SELECT count(*) FROM accounts a WHERE a.order_id = o.id AND a.status = 'kept')"), []);
  assert.equal((await t.sql("SELECT coalesce(sum(n), 0)::int AS n FROM stock_counts"))[0].n, (await t.sql("SELECT count(*)::int AS n FROM accounts WHERE status = 'available' AND purpose = 'sale'"))[0].n);
};

test('buying takes the money and hands over the accounts, and the order says so', async () => {
  await stock(40, LA); const b = await someone(1000), cat = must(await b.get('/roblox/catalog'), 200).body;
  assert.deepEqual(cat.locations, [{ code: 'us', name: 'United States', cities: [{ name: 'Los Angeles', stock: 40 }] }]);
  const r = must(await buy(b, 30, LA, { profile: { avatar: false, display_name: false, bio: false, rotate: false }, waitlist: false, total_cents: 18 }), 201).body, now = new Date(t.time).toISOString().replace('.000', '');
  assert.match(r.id, /^ord_[A-Za-z0-9]{12}$/);
  assert.deepEqual(r, { id: r.id, platform: 'roblox', type: 'accounts', title: '30 accounts', location: { country_code: 'us', country: 'United States', city: 'Los Angeles' }, note: null, status: 'delivered', progress: null, created_at: now, downloadable: true, cancellable: false,
    target: null, quantity: 30, spread: null, finishes_at: null, finished_at: now, fill_by: null, includes: null, total_cents: 18, refunded_cents: null, monthly_cents: null, renewal: false, presence: null, message: null });
  assert.equal(await balance(b), 982); assert.equal(await has(b), 30); assert.equal((await b.get('/roblox/catalog')).body.locations[0].cities[0].stock, 10);
  assert.deepEqual(must(await b.get('/orders/' + r.id), 200).body, { ...r, renews: null }); assert.deepEqual((await b.get('/orders')).body, { total: 1, orders: [r] });
  assert.deepEqual((await t.sql('SELECT cents::int, title, note, order_id FROM balance_changes WHERE user_id = $1 AND cents < 0', [b.id])), [{ cents: -18, title: '30 accounts', note: r.id, order_id: r.id }]);
  const m = t.letter(b.email); assert.equal(m.subject, 'Your 30 accounts are ready'); assert.match(m.text, /Los Angeles, United States/); assert.match(m.text, /\$0\.18/); assert.ok(m.text.includes('/panel/#order/' + r.id)); assert.doesNotMatch(m.text, /made-up-cookie|FernOtter/);
  const one = (await b.get('/roblox/accounts')).body.accounts[0]; assert.equal((await b.get(`/roblox/accounts/${one.id}/logs`)).body.logs[0].message, 'Delivered');
  await sound();
});

test('the total is the one the page shows', async () => {
  const P = await t.handle.app.prices(t.handle.app.db.q, 'roblox');
  for (const [q, cents] of [[{ quantity: 100 }, 40], [{ quantity: 100, country: 'us' }, 50], [{ quantity: 100, country: 'us', city: 'Boise' }, 60], [{ quantity: 10 }, 4], [{ quantity: 33, country: 'us' }, 16], [{ quantity: 10000, country: 'us', city: 'Boise' }, 6000], [{ quantity: 100, extras: ['bio'] }, 140], [{ quantity: 10, country: 'us', extras: ['avatar', 'rotate'] }, 25]]) assert.equal(P.accounts(q), cents, JSON.stringify(q));
});

test('an order that is refused leaves everything as it was', async () => {
  await stock(20, LA); const b = await someone(5), before = [await balance(b), await has(b)];
  for (const [body, status, code] of [
    [[20, LA], 402, 'insufficient_balance'], [[500, LA], 409, 'out_of_stock'], [[9, LA], 400, 'bad_quantity'], [[10001, null], 400, 'bad_quantity'], [['10', null], 400, 'bad_quantity'], [[10.5, null], 400, 'bad_quantity'],
    [[10, { country_code: 'zz', city: null }], 400, 'bad_place'], [[10, { country_code: 'us', city: 'Nowhere' }], 400, 'bad_place'], [[10, { country_code: 'US', city: null }], 400, 'bad_request'], [[10, 'us'], 400, 'bad_request'], [[10, { country_code: 'us', city: null, x: 1 }], 400, 'bad_request'],
    [[10, null, { total_cents: 3 }], 409, 'price_changed'], [[10, null, { profile: { hat: true } }], 400, 'bad_request'], [[10, null, { key: 'short' }], 400, 'bad_request'], [[10, null, { status: 'delivered' }], 400, 'bad_request'],
  ]) { const r = await buy(b, ...body); assert.equal(r.status, status, JSON.stringify(body)); assert.equal(r.error, code, JSON.stringify(body)); }
  assert.deepEqual([await balance(b), await has(b)], before); assert.equal((await b.get('/orders')).body.total, 0);
  // the pool still says they are there, but someone else is taking them at this moment: nothing is paid
  await credit(b, 500); const owner = new pg.Client({ connectionString: t.base.ownerUrl }); await owner.connect();
  try { await owner.query('BEGIN'); await owner.query("SELECT num FROM accounts WHERE status = 'available' AND city = 'Los Angeles' FOR UPDATE"); assert.equal((await buy(b, 20, LA)).error, 'busy'); } finally { await owner.query('ROLLBACK'); await owner.end(); }
  assert.equal(await balance(b), 505); assert.equal((await b.get('/orders')).body.total, 0); assert.equal((await t.browser().post('/roblox/orders/accounts', { quantity: 10, location: null })).status, 401); await sound();
});

test('the same order sent again, or five times at once, is bought once', async () => {
  await stock(100, LA); const b = await someone(1000), c = await someone(1000), key = 'k'.repeat(24);
  const all = await Promise.all(Array.from({ length: 5 }, () => buy(b, 10, LA, { key }))); for (const r of all) must(r, 201);
  assert.equal(new Set(all.map((r) => r.body.id)).size, 1); assert.equal(await balance(b), 994); assert.equal(await has(b), 10);
  t.tick(HOUR); assert.equal((await buy(b, 10, LA, { key })).body.id, all[0].body.id);
  for (const o of [[11, LA], [10, null], [10, { country_code: 'us', city: null }]]) assert.equal((await buy(b, ...o, { key })).error, 'key_used');
  assert.notEqual(must(await buy(c, 10, LA, { key }), 201).body.id, all[0].body.id, 'the same key from someone else is another order');
  assert.notEqual(must(await buy(b, 10, LA, { key: 'm'.repeat(24) }), 201).body.id, all[0].body.id); assert.equal(await balance(b), 988); await sound();
});

test('ten orders at once on a balance for three: three go through', async () => {
  await stock(200, LA); const b = await someone(20);
  const all = await Promise.all(Array.from({ length: 10 }, () => buy(b, 10, LA))); assert.deepEqual(all.map((r) => r.status).sort(), [201, 201, 201, ...Array(7).fill(402)]);
  assert.equal(await balance(b), 2); assert.equal(await has(b), 30); await sound();
});

test('eight people after the last forty: four get ten each, nobody gets the same one, nobody else pays', async () => {
  await stock(40, { country_code: 'jp', city: 'Osaka' }); const people = await Promise.all(Array.from({ length: 8 }, () => t.signup())); for (const p of people) await credit(p, 100);
  const all = await Promise.all(people.map((p) => buy(p, 10, { country_code: 'jp', city: 'Osaka' }))), won = all.filter((r) => r.status === 201).length;
  assert.equal(won, 4); assert.ok(all.every((r) => r.status === 201 || r.error === 'out_of_stock'));
  assert.equal((await Promise.all(people.map(balance))).filter((n) => n === 94).length, 4); await sound();
});

test('the waitlist: what comes in goes to whoever has waited longest, is kept for them, and is paid for when the order is whole', async () => {
  await stock(10, OSLO); const [a, b, c, late] = [await someone(1000), await someone(1000), await someone(1000), await someone(1000)], see = async (p, o) => (await p.get('/orders/' + o.id)).body, oslo = async () => (await a.get('/roblox/catalog')).body.locations.find((l) => l.code === 'no').cities;
  must(await buy(a, 10, OSLO), 201); assert.deepEqual(await oslo(), [{ name: 'Oslo', stock: 0 }], 'a place that has run out is still shown');
  assert.equal((await buy(a, 40, OSLO)).error, 'out_of_stock');
  const big = must(await buy(a, 40, OSLO, { waitlist: true }), 201).body; assert.equal(big.status, 'waitlist'); assert.equal(big.fill_by, new Date(t.time + 48 * HOUR).toISOString().replace('.000', '')); assert.equal(big.cancellable, true); assert.equal(big.downloadable, false); assert.equal(big.total_cents, 24); assert.equal(big.message, null);
  t.tick(1000); const small = must(await buy(b, 10, OSLO, { waitlist: true }), 201).body; t.tick(1000); const last = must(await buy(c, 20, { country_code: 'no', city: null }, { waitlist: true }), 201).body;
  assert.equal(await balance(a), 994); assert.equal((await a.get('/orders?status=active')).body.total, 1); assert.deepEqual(await fill(), NOTHING);
  // fifteen come in: they are the first one's, and nobody can buy them, not even all of them at once
  await stock(15, OSLO); assert.equal((await buy(late, 10, OSLO)).error, 'out_of_stock'); assert.equal((await buy(late, 15, null, { total_cents: 6 })).status, 201, 'other places are still for sale'); await t.handle.app.idle();
  assert.match((await see(a, big)).message, /^15 of 40 are set aside for you\./); assert.equal((await see(b, small)).status, 'waitlist'); assert.deepEqual(await oslo(), [{ name: 'Oslo', stock: 0 }]); assert.equal(await has(a), 10); assert.equal(await balance(a), 994); await sound();
  // the admin still sees the ones set aside as ours, and can't sell or remove them another way
  const kept = (await t.sql("SELECT id FROM accounts WHERE status = 'kept' LIMIT 1"))[0].id, all = (await admin.get('/admin/accounts?platform=roblox&purpose=sale&status=available')).body; assert.ok(all.accounts.some((x) => x.id === kept && x.status === 'available')); assert.equal(all.total, (await admin.get('/admin/accounts/summary')).body.roblox.sale.available);
  assert.equal((await admin.post(`/admin/accounts/${kept}/remove`)).error, 'kept'); assert.equal((await admin.post(`/admin/accounts/${kept}/purpose`, { purpose: 'action' })).error, 'kept');
  // thirty more: the first is whole and paid, and the five over go to the next
  await stock(30, OSLO); await t.handle.app.idle(); const d = await see(a, big); assert.equal(d.status, 'delivered'); assert.equal(d.message, null); assert.ok(d.finished_at > d.created_at); assert.equal(await balance(a), 970); assert.equal(t.letter(a.email).subject, 'Your waitlist order was filled'); assert.equal((await a.get(`/orders/${big.id}/accounts`)).body.total, 40);
  assert.match((await see(b, small)).message, /^5 of 10 /); await stock(26, OSLO); await t.handle.app.idle(); assert.equal((await see(b, small)).status, 'delivered'); assert.equal((await see(c, last)).total_cents, 10); assert.equal((await see(c, last)).status, 'delivered'); assert.equal(await balance(c), 990);
  assert.deepEqual(await oslo(), [{ name: 'Oslo', stock: 1 }], 'the one nobody was waiting for is for sale'); assert.equal((await a.get('/orders?status=active')).body.total, 0); await sound();
});

test('what is set aside goes back when its order is cancelled, or its owner can no longer pay for it', async () => {
  const BERGEN = { country_code: 'no', city: 'Bergen' }, ready = async () => (await admin.get('/roblox/catalog')).body.locations.find((l) => l.code === 'no').cities.find((x) => x.name === 'Bergen').stock; await stock(10, BERGEN); must(await buy(await someone(100), 10, BERGEN), 201);
  const a = await someone(100), b = await someone(12), x = (await buy(a, 20, BERGEN, { waitlist: true })).body, y = (await buy(b, 20, BERGEN, { waitlist: true })).body;
  await stock(15, BERGEN); await t.handle.app.idle(); assert.equal(await ready(), 0); must(await a.post(`/orders/${x.id}/cancel`), 200); assert.equal(await ready(), 15); await fill(); assert.equal(await ready(), 0); assert.match((await b.get('/orders/' + y.id)).body.message, /^15 of 20/);
  must(await buy(b, 20, { country_code: 'us', city: 'Los Angeles' }, {}), 201); await fill(); assert.equal(await ready(), 15, 'the money for it went on something else'); assert.equal((await b.get('/orders/' + y.id)).body.message, null); await sound();
  must(await b.post(`/orders/${y.id}/cancel`), 200);
  // nobody without the money can hold anything back from others
  const poor = await someone(), z = (await buy(poor, 20, BERGEN, { waitlist: true })).body; await fill(); assert.equal(await ready(), 15); must(await buy(a, 15, BERGEN), 201); must(await poor.post(`/orders/${z.id}/cancel`), 200); await sound();
});

test('joining the waitlist when there are enough after all buys them now', async () => {
  await stock(10, { country_code: 'se', city: 'Lund' }); const b = await someone(100), p = await someone(), r = must(await buy(b, 10, { country_code: 'se', city: 'Lund' }, { waitlist: true }), 201).body; assert.equal(r.status, 'delivered');
  await stock(10, { country_code: 'se', city: 'Lund' }); assert.equal((await buy(p, 10, { country_code: 'se', city: 'Lund' }, { waitlist: true })).error, 'insufficient_balance'); await sound();
});

test('a waiting order whose balance is too low says so once, and is filled when the money comes', async () => {
  const PARIS = { country_code: 'fr', city: 'Paris' }; await stock(10, PARIS); const first = await someone(100), b = await someone(2); must(await buy(first, 10, PARIS), 201);
  const o = must(await buy(b, 10, PARIS, { waitlist: true }), 201).body; assert.equal(o.message, null); const n = t.inbox(b.email).length; await stock(10, PARIS); await t.handle.app.idle(); assert.deepEqual(await fill(), NOTHING); assert.equal(t.inbox(b.email).length, n + 1);
  assert.equal(t.letter(b.email).subject, 'Your waitlist order needs more balance'); assert.match(t.letter(b.email).text, /Add \$0\.04 and we'll fill the order/); assert.match((await b.get('/orders/' + o.id)).body.message, /Add \$0\.04/);
  await credit(b, 4); assert.equal((await b.get('/orders/' + o.id)).body.message, null); assert.equal((await fill()).filled, 1); assert.equal(await balance(b), 0); await sound();
});

test('two waiting orders of one person and money for one: the older is filled', async () => {
  const LYON = { country_code: 'fr', city: 'Lyon' }; await stock(10, LYON); must(await buy(await someone(100), 10, LYON), 201);
  const b = await someone(8), x = (await buy(b, 10, LYON, { waitlist: true })).body, y = (await buy(b, 10, LYON, { waitlist: true })).body; await stock(20, LYON); await t.handle.app.idle(); assert.deepEqual(await fill(), NOTHING); assert.match(t.letter(b.email).text, /Add \$0\.04 /);
  assert.equal((await b.get('/orders/' + x.id)).body.status, 'delivered'); assert.equal((await b.get('/orders/' + y.id)).body.status, 'waitlist'); assert.equal(await balance(b), 2); await sound();
  must(await b.post(`/orders/${y.id}/cancel`), 200);
});

test('after 48 hours, or when its owner says so, a waiting order is cancelled and nothing is charged', async () => {
  const NICE = { country_code: 'fr', city: 'Nice' }; await stock(10, NICE); must(await buy(await someone(100), 10, NICE), 201); const b = await someone(100), poor = await someone(), other = await someone();
  const x = (await buy(b, 10, NICE, { waitlist: true })).body, y = (await buy(b, 10, NICE, { waitlist: true })).body, z = (await buy(poor, 10, NICE, { waitlist: true })).body;
  assert.equal((await other.post(`/orders/${x.id}/cancel`)).status, 404);
  const gone = must(await b.post(`/orders/${x.id}/cancel`), 200).body; assert.equal(gone.status, 'cancelled'); assert.equal(gone.cancellable, false); assert.match(gone.message, /weren't charged/); assert.deepEqual(must(await b.post(`/orders/${x.id}/cancel`), 200).body, gone);
  await t.sql("UPDATE orders SET asked_at = created_at WHERE id = $1", [z.id]);
  t.tick(47 * HOUR); assert.equal((await fill()).cancelled, 0); t.tick(HOUR); await t.sql("UPDATE orders SET fill_by = $2 WHERE id = $1", [x.id, new Date(t.time)]); assert.equal((await fill()).cancelled, 2);
  const late = (await b.get('/orders/' + y.id)).body; assert.equal(late.status, 'cancelled'); assert.match(late.message, /within 48 hours/); assert.match((await poor.get('/orders/' + z.id)).body.message, /balance was too low/); assert.equal(t.letter(b.email).subject, 'Your waitlist order was cancelled');
  const paid = must(await buy(b, 10, { country_code: 'us', city: null }), 201).body; assert.equal((await b.post(`/orders/${paid.id}/cancel`)).error, 'too_late'); assert.equal((await b.get('/orders')).body.total, 3); await sound();
});

test('someone suspended or on their way out is not sold anything, and there is no limit on how many orders wait', async () => {
  const CANNES = { country_code: 'fr', city: 'Cannes' }; await stock(10, CANNES); must(await buy(await someone(100), 10, CANNES), 201); const a = await someone(100), b = await someone(1000);
  const x = (await buy(a, 10, CANNES, { waitlist: true })).body; must(await admin.post(`/admin/users/${a.id}/suspend`, {}), 200); assert.equal((await a.get('/orders')).status, 401);
  const w = (await buy(b, 10, CANNES, { waitlist: true })).body; await t.sql("UPDATE users SET deletes_at = $2 WHERE id = $1", [b.id, new Date(t.time + 14 * 24 * HOUR)]); await stock(20, CANNES); assert.equal((await fill()).filled, 0); await t.handle.app.idle();
  assert.equal((await b.get('/me/deletion')).body.active_orders, 1); await t.sql('UPDATE users SET deletes_at = NULL WHERE id = $1', [b.id]); assert.equal((await fill()).filled, 1); assert.equal((await b.get('/orders/' + w.id)).body.status, 'delivered');
  assert.equal((await t.sql('SELECT status FROM orders WHERE id = $1', [x.id]))[0].status, 'waitlist'); await t.sql("UPDATE orders SET fill_by = created_at WHERE id = $1", [x.id]); await fill();
  for (let i = 0; i < 30; i++) must(await buy(b, 1000, CANNES, { waitlist: true }), 201); assert.equal((await b.get('/orders?status=waitlist')).body.total, 30);
  await t.sql("UPDATE orders SET fill_by = created_at WHERE status = 'waitlist'"); assert.equal((await fill()).cancelled, 30); await sound();
});

test('emails can be turned off, and a low balance is told once', async () => {
  await stock(200, LA); const b = await someone(1010), n = () => t.inbox(b.email).length, was = n();
  must(await b.patch('/me/settings', { emails: { orders: false } }), 200); must(await buy(b, 10, LA), 201); assert.equal(n(), was); must(await buy(b, 10, LA), 201);
  assert.equal(n(), was + 1); assert.equal(t.letter(b.email).subject, 'Your bots.sc balance is low'); assert.match(t.letter(b.email).text, /\$9\.98, which is below the \$10\.00/); must(await buy(b, 10, LA), 201); assert.equal(n(), was + 1);
  await credit(b, 100); must(await b.patch('/me/settings', { emails: { low_balance: false } }), 200); must(await buy(b, 160, LA), 201); assert.equal(n(), was + 1);
});

test('the lists and files are of their own orders only', async () => {
  await stock(60, LA); const b = await someone(1000), other = await someone(1000), ids = []; for (let i = 0; i < 5; i++) { t.tick(60_000); ids.unshift(must(await buy(b, 10, LA), 201).body.id); }
  const theirs = must(await buy(other, 10, LA), 201).body.id, list = async (q) => (await b.get('/orders?' + q)).body;
  assert.deepEqual((await list('per_page=2&page=2')).orders.map((o) => o.id), ids.slice(2, 4)); assert.equal((await list('per_page=2&page=2')).total, 5); assert.equal((await list('type=accounts')).total, 5); assert.equal((await list('type=followers')).total, 0); assert.equal((await list('status=waitlist')).total, 0); assert.equal((await list('type=&status=')).total, 5);
  for (const path of [theirs, theirs + '/accounts', theirs + '/cookies', 'ord_nope', "ord_' OR 1=1", 'ord_aaaaaaaaaaaa']) assert.equal((await b.get('/orders/' + encodeURIComponent(path).replaceAll('%2F', '/'))).status, 404, path);
  const p = must(await b.get(`/orders/${ids[0]}/accounts?page=2&per_page=8`), 200).body; assert.deepEqual([p.total, p.page, p.per_page, p.accounts.length], [10, 2, 8, 2]); assert.ok(p.accounts[0].username.startsWith('FernOtter')); assert.doesNotMatch(JSON.stringify(p), /made-up-cookie/);
  const csv = must(await b.get(`/orders/${ids[0]}/cookies?format=csv`), 200), rows = csv.raw.toString().trim().split('\r\n'); assert.equal(rows.length, 11); assert.equal(rows[0], 'display_name,username,city,country,cookie'); assert.match(rows[1], /made-up-cookie-\d+$/); assert.match(csv.headers.get('content-disposition'), new RegExp(`${ids[0]}\\.csv`));
  assert.equal(must(await b.get(`/orders/${ids[0]}/cookies?format=txt`), 200).raw.toString().trim().split('\n').length, 10); assert.equal((await b.get(`/orders/${ids[0]}/cookies?format=exe`)).status, 400);
  assert.ok((await b.get(`/roblox/accounts/${p.accounts[0].id}/logs`)).body.logs.some((l) => l.message === 'Cookie downloaded as CSV')); assert.equal((await b.get('/roblox/accounts/export?format=csv')).raw.toString().trim().split('\r\n').length, 51);
  const all = must(await b.get('/orders/export?format=csv'), 200).raw.toString().trim().split('\r\n'); assert.equal(all.length, 6); assert.match(all[1], new RegExp(`^${ids[0]},.*,accounts,10 accounts,delivered,Los Angeles,United States,10,0\\.06,,`));
});

test('the copy of everything, the admin page and deleting an account know about orders', async () => {
  await stock(20, LA); const b = await someone(100); t.tick(1000); const o = must(await buy(b, 10, LA), 201).body, w = must(await buy(b, 5000, LA, { waitlist: true }), 201).body;
  const zip = Object.fromEntries(unzip(must(await b.get('/me/export'), 200).raw).map((x) => [x.name, x.data])); assert.deepEqual(JSON.parse(zip['orders.json']).map((x) => x.id), [w.id, o.id]); assert.deepEqual(JSON.parse(zip['balance.json']).map((x) => x.cents).sort((x, y) => x - y), [-6, 100]);
  const u = must(await admin.get('/admin/users/' + b.id), 200).body; assert.equal(u.spent_cents, 6); assert.equal(u.orders, 2); assert.equal((await admin.get(`/admin/users?q=${b.username}`)).body.users[0].spent_cents, 6);
  assert.deepEqual((await admin.get(`/admin/users/${b.id}/orders`)).body.orders.map((x) => [x.title, x.status, x.total_cents]), [['5,000 accounts', 'waitlist', null], ['10 accounts', 'delivered', 6]]); assert.equal((await admin.get(`/admin/users/${b.id}/changes`)).body.changes[0].title, '10 accounts');
  await t.sql('UPDATE users SET deletes_at = $2 WHERE id = $1', [b.id, new Date(t.time)]); await t.handle.sweep(); assert.equal((await t.sql('SELECT count(*)::int AS n FROM orders WHERE user_id = $1', [b.id]))[0].n, 0);
  assert.equal((await t.sql("SELECT count(*)::int AS n FROM accounts WHERE status = 'held' AND order_id IS NULL AND owner_id IS NULL"))[0].n, 10); await sound();
});

test('the database itself keeps the money honest', async () => {
  await stock(10, LA); const b = await someone(100), o = must(await buy(b, 10, LA), 201).body, refused = async (sql, args, code) => assert.rejects(t.appSql(sql, args), (e) => e.code === code, sql);
  await refused('DELETE FROM orders WHERE id = $1', [o.id], '42501'); await refused('DELETE FROM balance_changes WHERE order_id = $1', [o.id], '42501'); await refused('UPDATE balance_changes SET cents = 0 WHERE order_id = $1', [o.id], '42501');
  await refused('UPDATE orders SET paid_at = NULL WHERE id = $1', [o.id], '23514'); await refused('UPDATE orders SET refunded_cents = 999 WHERE id = $1', [o.id], '23514'); await refused('UPDATE users SET balance_cents = -1 WHERE id = $1', [b.id], '23514');
  await refused("INSERT INTO balance_changes (id, user_id, cents, title, order_id, created_at) VALUES ('bch_secondtime', $1, -6, 'again', $2, now())", [b.id, o.id], '23505');
  await refused("INSERT INTO orders (id, user_id, platform, title, qty, total_cents, status, created_at) VALUES ('ord_forfree', $1, 'roblox', 'free', 10, 6, 'delivered', now())", [b.id], '23514');
});

// ---- changing accounts
const jobs = () => t.handle.app.jobsOut(new Date(t.time)), report = (list) => t.handle.app.jobsIn(list, new Date(t.time));
const change = (b, o) => b.post('/roblox/orders/customize', { account_ids: [], all: false, avatar: 'keep', display_name: { mode: 'keep', value: null }, bio: null, rotate: false, ...o });

test('profile options are paid for, handed out as work, and what fails is given back', async () => {
  await stock(20, LA); const b = await someone(1000), o = must(await buy(b, 10, LA, { profile: { avatar: true, display_name: true, bio: false, rotate: true }, total_cents: 36 }), 201).body;
  assert.equal(o.status, 'delivered'); assert.deepEqual(o.includes, ['avatar', 'display_name', 'rotate']); assert.equal(await balance(b), 964); const work = (await jobs()); assert.equal(work.length, 10);
  assert.deepEqual(Object.keys(work[0]).sort(), ['account_city', 'job', 'platform', 'roblox_id', 'todo', 'username', 'uuid']); assert.deepEqual(work[0].todo, { avatar: null, display_name: null }); assert.doesNotMatch(JSON.stringify(work), /cookie/); assert.deepEqual(await jobs(), [], 'they are out');
  t.tick(HOUR); assert.equal((await jobs()).length, 10, 'nothing heard for an hour: out again');
  const at = new Date(t.time).toISOString(), l = work.map((j, i) => (i < 8 ? { job: j.job, ok: true, display_name: 'Coral ' + i, activity: [{ utc: at, action: 'set_display', new_name: 'Coral ' + i, ip: '192.0.2.44', city: 'Los Angeles', country: 'US' }] } : { job: j.job, ok: false, why: 'made-up reason' }));
  assert.deepEqual(await report([...l, { job: 999999, ok: true }, 'nonsense']), { done: 8, failed: 2, going: 0, already: 0, unknown: 2 }); assert.equal((await report(l)).already, 10); assert.equal(await balance(b), 968, 'two cents each for the two that failed'); const r = (await b.get('/orders/' + o.id)).body; assert.equal(r.refunded_cents, 4); assert.equal(r.status, 'delivered');
  const a = (await b.get('/roblox/accounts?q=Coral 0')).body.accounts[0]; assert.equal(a.display_name, 'Coral 0'); const logs = (await b.get(`/roblox/accounts/${a.id}/logs`)).body.logs; assert.equal(logs[0].message, 'Display name changed to Coral 0'); assert.equal(logs[0].place.city, 'Los Angeles'); assert.ok(!JSON.stringify(logs).includes('192.0.2.44')); await sound();
  // rotation: due in three weeks, again and again, for nothing more
  assert.equal(await t.handle.app.rotations(new Date(t.time)), 0); t.tick(21 * 24 * HOUR); admin = await t.login(admin); const back = await t.login(b); assert.equal(await t.handle.app.rotations(new Date(t.time)), 10); assert.equal(await t.handle.app.rotations(new Date(t.time)), 0); const turn = await jobs(); assert.equal(turn.length, 10); assert.equal((await report(turn.map((j) => ({ job: j.job, ok: true, display_name: 'Reef' })))).done, 10); assert.equal(await balance(back), 968); assert.equal((await back.get('/roblox/accounts?q=Reef')).body.total, 10);
});

test('customizing accounts: some or all, named and numbered, and the order moves with the work', async () => {
  await stock(30, LA); const b = await someone(1000), other = await someone(100); must(await buy(b, 10, LA), 201); must(await buy(other, 10, LA), 201); const mine = (await b.get('/roblox/accounts')).body.accounts.map((a) => a.id), theirs = (await other.get('/roblox/accounts')).body.accounts[0].id, was = await balance(b), key = 'c'.repeat(24);
  for (const [o, status, code] of [[{ account_ids: mine }, 400, 'nothing_to_change'], [{ account_ids: [mine[0], theirs], rotate: true }, 404, 'not_found'], [{ account_ids: [], rotate: true }, 404, 'not_found'], [{ all: true, display_name: { mode: 'set', value: 'A name of 20 letters' } }, 400, 'long_name'], [{ all: true, display_name: { mode: 'set', value: 'ab' } }, 400, 'bad_request'], [{ all: true, bio: 'x'.repeat(1001) }, 400, 'bad_bio'], [{ all: true, avatar: 'steal' }, 400, 'bad_request'], [{ all: true, rotate: true, total_cents: 1 }, 409, 'price_changed']]) { const r = await change(b, o); assert.equal(r.status, status, JSON.stringify(o)); assert.equal(r.error, code, JSON.stringify(o)); }
  assert.equal(await balance(b), was); assert.equal((await change(await someone(), { all: true, rotate: true })).status, 404);
  const o = must(await change(b, { all: true, avatar: 'randomize', display_name: { mode: 'set', value: 'Nova' }, bio: 'Hello there', total_cents: 30, key }), 201).body; assert.equal(o.title, 'Customize 10 accounts'); assert.equal(o.status, 'queued'); assert.deepEqual(o.progress, { done: 0, total: 10 }); assert.equal(must(await change(b, { all: true, avatar: 'randomize', display_name: { mode: 'set', value: 'Nova' }, bio: 'Hello there', key }), 201).body.id, o.id); assert.equal(await balance(b), was - 30);
  const work = await jobs(); assert.deepEqual(work.map((j) => j.todo.display_name), Array.from({ length: 10 }, (_, i) => 'Nova ' + (i + 1))); assert.equal(work[0].todo.bio, 'Hello there'); assert.equal((await b.get('/orders/' + o.id)).body.status, 'sending'); assert.equal((await b.get(`/orders/${o.id}/accounts`)).body.total, 10);
  t.tick(1000); await report(work.slice(0, 4).map((j) => ({ job: j.job, ok: true }))); assert.deepEqual((await b.get('/orders/' + o.id)).body.progress, { done: 4, total: 10 }); await report(work.slice(4).map((j, i) => ({ job: j.job, ok: i > 0 }))); const d = (await b.get('/orders/' + o.id)).body; assert.equal(d.status, 'done'); assert.equal(d.refunded_cents, 3); assert.match(d.message, /^1 account couldn't be changed/); assert.equal(await balance(b), was - 27);
  const a = (await b.get('/roblox/accounts?q=Nova 1')).body.accounts.find((x) => x.display_name === 'Nova 1'); assert.equal(a.bio, 'Hello there'); assert.deepEqual((await b.get(`/roblox/accounts/${a.id}/logs`)).body.logs.slice(0, 3).map((x) => x.message).sort(), ['Avatar changed', 'Bio changed', 'Display name changed to Nova 1']);
  await fill(); assert.equal(t.letter(b.email).subject, 'Your accounts have been changed'); const n = t.inbox(b.email).length; await fill(); assert.equal(t.inbox(b.email).length, n);
  // one account keeps its name as it was typed; turning rotation on is done at once
  const one = must(await change(b, { account_ids: [mine[0]], display_name: { mode: 'set', value: 'Just Me' } }), 201).body; assert.equal(one.title, 'Customize 1 account'); assert.equal((await jobs())[0].todo.display_name, 'Just Me'); const rot = must(await change(b, { account_ids: [mine[1]], rotate: true }), 201).body; assert.equal(rot.status, 'done'); assert.equal((await b.get(`/orders/${rot.id}/accounts`)).body.accounts[0].id, mine[1]); assert.equal((await b.get(`/roblox/accounts/${mine[1]}/logs`)).body.logs[0].message, 'Rotation turned on');
  assert.equal((await other.get('/orders/' + o.id)).status, 404); await sound();
  // none of them worked: all of it goes back
  const bad = must(await change(b, { account_ids: mine.slice(0, 2), avatar: 'randomize' }), 201).body, before = await balance(b); await report((await jobs()).map((j) => ({ job: j.job, ok: false }))); assert.equal((await b.get('/orders/' + bad.id)).body.status, 'failed'); assert.equal(await balance(b), before + 2); await sound();
});

test('a database with orders from before is brought up to date', async () => {
  const base = await scratch(), c = new pg.Client({ connectionString: base.ownerUrl });
  try {
    await migrate(base.ownerUrl, base.app); await c.connect();
    // back to how it was, with one order in it
    await c.query(`ALTER TABLE balance_changes DROP COLUMN payment_id; DROP TABLE payments; DROP TABLE prices; ALTER TABLE orders DROP CONSTRAINT orders_target, DROP COLUMN target, DROP COLUMN days, DROP COLUMN each_cents; DROP TABLE city_points; DROP TABLE sent_by; DROP TABLE jobs; DROP INDEX accounts_rotate, orders_untold, accounts_place, accounts_owner_place, accounts_username; ALTER TABLE accounts DROP COLUMN retired_at, DROP COLUMN retired_why; ALTER TABLE accounts DROP CONSTRAINT accounts_kept, DROP CONSTRAINT accounts_kept_for, DROP COLUMN rotate_at; ALTER TABLE account_vault DROP COLUMN bio; ALTER TABLE orders DROP COLUMN done, DROP COLUMN failed, DROP COLUMN told_at; ALTER TABLE balance_changes DROP COLUMN order_id; DROP INDEX orders_user, orders_key, orders_waiting; ALTER TABLE orders DROP CONSTRAINT orders_status, DROP CONSTRAINT orders_paid, DROP CONSTRAINT orders_refunded, DROP CONSTRAINT orders_fill_by,
      DROP COLUMN num, DROP COLUMN type, DROP COLUMN includes, DROP COLUMN paid_at, DROP COLUMN refunded_cents, DROP COLUMN finished_at, DROP COLUMN fill_by, DROP COLUMN asked_at, DROP COLUMN message, DROP COLUMN key, ADD CONSTRAINT orders_status_check CHECK (status IN ('delivered', 'failed'));
      CREATE INDEX orders_user ON orders (user_id, created_at DESC, id); DELETE FROM migrations WHERE name IN ('007_orders.sql', '008_waitlist_and_jobs.sql', '009_payments.sql', '010_prices.sql', '011_places_and_retired.sql', '012_city_points.sql', '013_prices_each.sql', '014_every_platform.sql', '015_newest_actions.sql', '016_money_in.sql');
      INSERT INTO users (id, username, username_key, picture, created_at) VALUES ('usr_before77', 'Before', 'before', 'tent', now()); INSERT INTO orders (id, user_id, platform, title, qty, total_cents, created_at) VALUES ('ord_before77', 'usr_before77', 'roblox', '10 accounts', 10, 6, now())`);
    await migrate(base.ownerUrl, base.app); const [o] = (await c.query('SELECT type, status, paid_at = created_at AS paid FROM orders')).rows; assert.deepEqual(o, { type: 'accounts', status: 'delivered', paid: true });
  } finally { await c.end().catch(() => {}); await base.drop(); }
});

test('a crowd after more than there are, over and over: every last one is sold, and never twice', async () => {
  const GENT = { country_code: 'jp', city: 'Kobe' }, people = await Promise.all(Array.from({ length: 12 }, () => t.signup())); for (const p of people) await credit(p, 100_000);
  for (let i = 0; i < 6; i++) {
    await stock(100, GENT); const all = await Promise.all(people.map((p) => buy(p, 10, GENT)));
    assert.equal(all.filter((r) => r.status === 201).length, 10, all.map((r) => r.error || 'ok').join()); assert.equal((await people[0].get('/roblox/catalog')).body.locations.find((l) => l.code === 'jp').cities.find((x) => x.name === 'Kobe').stock, 0);
  }
  await sound();
});
