// Buying: money and accounts move together or not at all, the waitlist, and that an order is its owner's alone.
// Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { start, must, unzip, scratch } from './kit.js';
import { migrate } from '../accounts/db.js';
import { quote } from '../accounts/prices.js';

let t, admin, made = 0;
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });

const HOUR = 3_600_000, LA = { country_code: 'us', city: 'Los Angeles' }, OSLO = { country_code: 'no', city: 'Oslo' }, NAME = { us: 'US', no: 'Norway', jp: 'Japan', fr: 'France', se: 'Sweden' };
const stock = async (n, { country_code: cc, city }) => { for (let i = 0; i < n; i += 500) must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: Math.min(500, n - i) }, () => { made++; return { username: `FernOtter${made}`, cookie: 'made-up-cookie-' + made, roblox_id: 8800000000 + made, country: NAME[cc], city, outcome: 'success' }; }) }), 200); };
const credit = async (b, cents) => must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200);
const someone = async (cents = 0) => { const b = await t.signup(); if (cents) await credit(b, cents); return b; };
const buy = (b, quantity, location = null, o = {}) => b.post('/roblox/orders/accounts', { quantity, location, ...o });
const balance = async (b) => (await b.get('/me')).body.balance_cents;
const has = async (b) => (await b.get('/roblox/accounts')).body.total;
const fill = () => t.handle.fill();
// Whatever has happened: what is on a balance is what its record adds up to, each paid order was paid for once, and a
// delivered order has as many accounts as it says.
const sound = async () => {
  assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE (paid_at IS NOT NULL) <> (coalesce((SELECT sum(-cents) FROM balance_changes b WHERE b.order_id = o.id), 0) = total_cents AND total_cents > 0)"), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE (CASE status WHEN 'delivered' THEN qty ELSE 0 END) <> (SELECT count(*) FROM accounts a WHERE a.order_id = o.id AND a.owner_id = o.user_id)"), []);
  assert.equal((await t.sql("SELECT coalesce(sum(n), 0)::int AS n FROM stock_counts"))[0].n, (await t.sql("SELECT count(*)::int AS n FROM accounts WHERE status = 'available' AND purpose = 'sale'"))[0].n);
};

test('buying takes the money and hands over the accounts, and the order says so', async () => {
  await stock(40, LA); const b = await someone(1000), cat = must(await b.get('/roblox/catalog'), 200).body;
  assert.deepEqual(cat.locations, [{ code: 'us', name: 'United States', cities: [{ name: 'Los Angeles', stock: 40 }] }]);
  const r = must(await buy(b, 30, LA, { profile: { avatar: false, display_name: false, bio: false, rotate: false }, waitlist: false, total_cents: 18 }), 201).body, now = new Date(t.time).toISOString().replace('.000', '');
  assert.match(r.id, /^ord_[A-Za-z0-9]{12}$/);
  assert.deepEqual(r, { id: r.id, type: 'accounts', title: '30 accounts', location: { country_code: 'us', country: 'United States', city: 'Los Angeles' }, note: null, status: 'delivered', progress: null, created_at: now, downloadable: true, cancellable: false,
    target: null, quantity: 30, spread: null, finishes_at: null, finished_at: now, fill_by: null, includes: null, total_cents: 18, refunded_cents: null, message: null });
  assert.equal(await balance(b), 982); assert.equal(await has(b), 30); assert.equal((await b.get('/roblox/catalog')).body.locations[0].cities[0].stock, 10);
  assert.deepEqual(must(await b.get('/orders/' + r.id), 200).body, r); assert.deepEqual((await b.get('/orders')).body, { total: 1, orders: [r] });
  assert.deepEqual((await t.sql('SELECT cents::int, title, note, order_id FROM balance_changes WHERE user_id = $1 AND cents < 0', [b.id])), [{ cents: -18, title: '30 accounts', note: r.id, order_id: r.id }]);
  const m = t.letter(b.email); assert.equal(m.subject, 'Your 30 accounts are ready'); assert.match(m.text, /Los Angeles, United States/); assert.match(m.text, /\$0\.18/); assert.ok(m.text.includes('/panel/#order/' + r.id)); assert.doesNotMatch(m.text, /made-up-cookie|FernOtter/);
  const one = (await b.get('/roblox/accounts')).body.accounts[0]; assert.equal((await b.get(`/roblox/accounts/${one.id}/logs`)).body.logs[0].message, 'Delivered');
  await sound();
});

test('the total is the one the page shows', () => {
  for (const [q, cents] of [[{ quantity: 100 }, 40], [{ quantity: 100, country: 'us' }, 50], [{ quantity: 100, country: 'us', city: 'Boise' }, 60], [{ quantity: 10 }, 4], [{ quantity: 33, country: 'us' }, 16], [{ quantity: 10000, country: 'us', city: 'Boise' }, 6000], [{ quantity: 100, extras: ['bio'] }, null]]) assert.equal(quote(q), cents, JSON.stringify(q));
});

test('an order that is refused leaves everything as it was', async () => {
  await stock(20, LA); const b = await someone(5), before = [await balance(b), await has(b)];
  for (const [body, status, code] of [
    [[20, LA], 402, 'insufficient_balance'], [[500, LA], 409, 'out_of_stock'], [[9, LA], 400, 'bad_quantity'], [[10001, null], 400, 'bad_quantity'], [['10', null], 400, 'bad_quantity'], [[10.5, null], 400, 'bad_quantity'],
    [[10, { country_code: 'zz', city: null }], 400, 'bad_place'], [[10, { country_code: 'us', city: 'Nowhere' }], 400, 'bad_place'], [[10, { country_code: 'US', city: null }], 400, 'bad_request'], [[10, 'us'], 400, 'bad_request'], [[10, { country_code: 'us', city: null, x: 1 }], 400, 'bad_request'],
    [[10, null, { total_cents: 3 }], 409, 'price_changed'], [[10, null, { profile: { avatar: true } }], 409, 'not_for_sale'], [[10, null, { profile: { hat: true } }], 400, 'bad_request'], [[10, null, { key: 'short' }], 400, 'bad_request'], [[10, null, { status: 'delivered' }], 400, 'bad_request'],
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

test('the waitlist: nothing is paid until it is filled, whoever waited longest goes first, and an order is filled whole', async () => {
  await stock(10, OSLO); const [a, b, c] = [await someone(1000), await someone(1000), await someone(1000)];
  must(await buy(a, 10, OSLO), 201); assert.deepEqual((await a.get('/roblox/catalog')).body.locations.find((l) => l.code === 'no').cities, [{ name: 'Oslo', stock: 0 }], 'a place that has run out is still shown');
  assert.equal((await buy(a, 40, OSLO)).error, 'out_of_stock');
  const big = must(await buy(a, 40, OSLO, { waitlist: true }), 201).body; assert.equal(big.status, 'waitlist'); assert.equal(big.fill_by, new Date(t.time + 48 * HOUR).toISOString().replace('.000', '')); assert.equal(big.cancellable, true); assert.equal(big.downloadable, false); assert.equal(big.total_cents, 24);
  t.tick(1000); const small = must(await buy(b, 10, OSLO, { waitlist: true }), 201).body; t.tick(1000); const last = must(await buy(c, 20, { country_code: 'no', city: null }, { waitlist: true }), 201).body;
  assert.equal(await balance(a), 994); assert.equal((await a.get('/orders?status=active')).body.total, 1); assert.deepEqual(await fill(), { filled: 0, asked: 0, cancelled: 0 });
  // not enough for the first, enough for the second; the first keeps its place
  await stock(15, OSLO); assert.deepEqual(await fill(), { filled: 1, asked: 0, cancelled: 0 }); assert.equal((await b.get('/orders/' + small.id)).body.status, 'delivered'); assert.equal(await balance(b), 994); assert.equal(await has(b), 10);
  assert.equal(t.letter(b.email).subject, 'Your waitlist order was filled'); assert.equal((await b.get(`/orders/${small.id}/accounts`)).body.total, 10);
  await stock(55, OSLO); assert.equal((await fill()).filled, 2); const d = (await a.get('/orders/' + big.id)).body; assert.equal(d.status, 'delivered'); assert.equal(d.message, null); assert.ok(d.finished_at > d.created_at); assert.equal((await c.get('/orders/' + last.id)).body.total_cents, 10); assert.equal(await balance(c), 990);
  assert.equal((await a.get('/orders?status=active')).body.total, 0); await sound();
});

test('joining the waitlist when there are enough after all buys them now', async () => {
  await stock(10, { country_code: 'se', city: 'Lund' }); const b = await someone(100), p = await someone(), r = must(await buy(b, 10, { country_code: 'se', city: 'Lund' }, { waitlist: true }), 201).body; assert.equal(r.status, 'delivered');
  await stock(10, { country_code: 'se', city: 'Lund' }); assert.equal((await buy(p, 10, { country_code: 'se', city: 'Lund' }, { waitlist: true })).error, 'insufficient_balance'); await sound();
});

test('a waiting order whose balance is too low says so once, and is filled when the money comes', async () => {
  const PARIS = { country_code: 'fr', city: 'Paris' }; await stock(10, PARIS); const first = await someone(100), b = await someone(2); must(await buy(first, 10, PARIS), 201);
  const o = must(await buy(b, 10, PARIS, { waitlist: true }), 201).body; assert.equal(o.message, null); await stock(10, PARIS); const n = t.inbox(b.email).length;
  assert.deepEqual(await fill(), { filled: 0, asked: 1, cancelled: 0 }); assert.deepEqual(await fill(), { filled: 0, asked: 0, cancelled: 0 }); assert.equal(t.inbox(b.email).length, n + 1);
  assert.equal(t.letter(b.email).subject, 'Your waitlist order needs more balance'); assert.match(t.letter(b.email).text, /Add \$0\.04 and we'll fill the order/); assert.match((await b.get('/orders/' + o.id)).body.message, /Add \$0\.04/);
  await credit(b, 4); assert.equal((await b.get('/orders/' + o.id)).body.message, null); assert.equal((await fill()).filled, 1); assert.equal(await balance(b), 0); await sound();
});

test('two waiting orders of one person and money for one: the older is filled', async () => {
  const LYON = { country_code: 'fr', city: 'Lyon' }; await stock(10, LYON); must(await buy(await someone(100), 10, LYON), 201);
  const b = await someone(8), x = (await buy(b, 10, LYON, { waitlist: true })).body, y = (await buy(b, 10, LYON, { waitlist: true })).body; await stock(20, LYON);
  assert.deepEqual(await fill(), { filled: 1, asked: 1, cancelled: 0 }); assert.equal((await b.get('/orders/' + x.id)).body.status, 'delivered'); assert.equal((await b.get('/orders/' + y.id)).body.status, 'waitlist'); assert.equal(await balance(b), 2); await sound();
  must(await b.post(`/orders/${y.id}/cancel`), 200);
});

test('after 48 hours, or when its owner says so, a waiting order is cancelled and nothing is charged', async () => {
  const NICE = { country_code: 'fr', city: 'Nice' }; await stock(10, NICE); must(await buy(await someone(100), 10, NICE), 201); const b = await someone(100), poor = await someone(), other = await someone();
  const x = (await buy(b, 10, NICE, { waitlist: true })).body, y = (await buy(b, 10, NICE, { waitlist: true })).body, z = (await buy(poor, 10, NICE, { waitlist: true })).body;
  assert.equal((await other.post(`/orders/${x.id}/cancel`)).status, 404);
  const gone = must(await b.post(`/orders/${x.id}/cancel`), 200).body; assert.equal(gone.status, 'cancelled'); assert.equal(gone.cancellable, false); assert.match(gone.message, /weren't charged/); assert.deepEqual(must(await b.post(`/orders/${x.id}/cancel`), 200).body, gone);
  await t.sql("UPDATE orders SET asked_at = created_at WHERE id = $1", [z.id]);
  t.tick(47 * HOUR); assert.equal((await fill()).cancelled, 0); t.tick(HOUR); await stock(5, NICE); assert.equal((await fill()).cancelled, 2);
  const late = (await b.get('/orders/' + y.id)).body; assert.equal(late.status, 'cancelled'); assert.match(late.message, /within 48 hours/); assert.match((await poor.get('/orders/' + z.id)).body.message, /balance was too low/); assert.equal(t.letter(b.email).subject, 'Your waitlist order was cancelled');
  const paid = must(await buy(b, 10, { country_code: 'us', city: null }), 201).body; assert.equal((await b.post(`/orders/${paid.id}/cancel`)).error, 'too_late'); assert.equal((await b.get('/orders')).body.total, 3); await sound();
});

test('someone suspended or on their way out is not sold anything, and nobody waits for more than twenty', async () => {
  const CANNES = { country_code: 'fr', city: 'Cannes' }; await stock(10, CANNES); must(await buy(await someone(100), 10, CANNES), 201); const a = await someone(100), b = await someone(1000);
  const x = (await buy(a, 10, CANNES, { waitlist: true })).body; must(await admin.post(`/admin/users/${a.id}/suspend`, {}), 200); assert.equal((await a.get('/orders')).status, 401);
  const w = (await buy(b, 10, CANNES, { waitlist: true })).body; await t.sql("UPDATE users SET deletes_at = $2 WHERE id = $1", [b.id, new Date(t.time + 14 * 24 * HOUR)]); await stock(20, CANNES); assert.equal((await fill()).filled, 0);
  assert.equal((await b.get('/me/deletion')).body.active_orders, 1); await t.sql('UPDATE users SET deletes_at = NULL WHERE id = $1', [b.id]); assert.equal((await fill()).filled, 1); assert.equal((await b.get('/orders/' + w.id)).body.status, 'delivered');
  assert.equal((await t.sql('SELECT status FROM orders WHERE id = $1', [x.id]))[0].status, 'waitlist'); await t.sql("UPDATE orders SET fill_by = created_at WHERE id = $1", [x.id]); await fill();
  for (let i = 0; i < 20; i++) must(await buy(b, 1000, CANNES, { waitlist: true }), 201); assert.equal((await buy(b, 1000, CANNES, { waitlist: true })).error, 'too_many_waiting');
  await t.sql("UPDATE orders SET fill_by = created_at WHERE status = 'waitlist'"); assert.equal((await fill()).cancelled, 20); await sound();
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

test('a database with orders from before is brought up to date', async () => {
  const base = await scratch(), c = new pg.Client({ connectionString: base.ownerUrl });
  try {
    await migrate(base.ownerUrl, base.app); await c.connect();
    // back to how it was, with one order in it
    await c.query(`ALTER TABLE balance_changes DROP COLUMN order_id; DROP INDEX orders_user, orders_key, orders_waiting; ALTER TABLE orders DROP CONSTRAINT orders_status, DROP CONSTRAINT orders_paid, DROP CONSTRAINT orders_refunded, DROP CONSTRAINT orders_fill_by,
      DROP COLUMN num, DROP COLUMN type, DROP COLUMN includes, DROP COLUMN paid_at, DROP COLUMN refunded_cents, DROP COLUMN finished_at, DROP COLUMN fill_by, DROP COLUMN asked_at, DROP COLUMN message, DROP COLUMN key, ADD CONSTRAINT orders_status_check CHECK (status IN ('delivered', 'failed'));
      CREATE INDEX orders_user ON orders (user_id, created_at DESC, id); DELETE FROM migrations WHERE name = '007_orders.sql';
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
