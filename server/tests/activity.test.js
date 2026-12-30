// What happened to each account: finding the account a file's entry belongs to, however many files there are; the pools
// an account moves through; and what a customer sees of their own. Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import pg from 'pg';
import { start, must, scratch } from './kit.js';
import { migrate } from '../accounts/db.js';

let t, admin, buyer, other;
before(async () => { t = await start(); admin = await t.signup(); buyer = await t.signup(); other = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });

const cookie = (i) => '_|WARNING:-DO-NOT-SHARE-THIS.|_' + String(i).padStart(8, '0').repeat(120), PW = 'made-up-pass-1';
const utc = (day, h = 0, m = 0) => `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.123456+00:00`;
const home = { city: 'Spokane', region: 'Washington', country: 'US' };
const rec = (i, o = {}) => ({
  uuid: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`, username: `PlumOtter${i}`, password: PW, cookie: cookie(i), display_name: `PlumOtter${i}`, ...home, lat: 47.6, lon: -117.4, ip: '192.0.2.10', utc_created: utc(1), utc_last_activity: utc(3),
  roblox_id: 7700000000 + i, tz: 'America/Los_Angeles', birth_year: 2001, proxy_session: 'made-up-session', user_agent: 'made-up agent', warmed_at: utc(3), outcome: 'success',
  device: { profile: 'Pixel 8', model: 'made_up_model', brand: 'google', android_release: '15', screen: 'Physical size: 1080x2400', gl_renderer: 'Mali-G715', android_id: 'feedfacefeedface', fp: 'abcdef0123456789' },
  activity: [{ utc: utc(1), action: 'mint', ip: '192.0.2.10', ...home, proxy_session: 'made-up-session', outcome: 'blocked' }, { utc: utc(1, 2), action: 'cookie_recovered', note: 'logged in again from 192.0.2.10:8080' },
    { utc: utc(2), action: 'set_display', new_name: 'Plum', ip: '192.0.2.10', ...home, exit_dist_mi: 4.2 }, { utc: utc(3), action: 'keepwarm', ip: '198.51.100.7', city: 'Yakima', region: 'Washington', country: 'US', rotated: true, resi_kb: 11 }], ...o });
const send = async (accounts, o = {}) => must(await admin.post('/admin/upload', { platform: 'roblox', accounts, ...o }), 200).body;
const one = async (i) => (await t.sql('SELECT * FROM accounts JOIN account_vault USING (num) WHERE roblox_id = $1', [7700000000 + i]))[0];
const acts = async (num) => (await t.sql('SELECT x.*, host(ip) AS ip, p.country, p.region, p.city FROM account_activity x LEFT JOIN places p ON p.id = place WHERE account = $1 ORDER BY at, action, n', [num]));
const give = (n, who = buyer, o = {}) => t.handle.app.db.tx((q) => t.handle.app.handOver(q, who.id, { platform: 'roblox', quantity: n, ...o }, new Date(t.time)));
// the counts are kept, not counted: this counts, and they have to agree
const agree = async () => {
  assert.deepEqual(await t.sql('SELECT platform, purpose, status, n::int FROM pool_counts WHERE n > 0 ORDER BY 1, 2, 3'), await t.sql('SELECT platform, purpose, status, count(*)::int AS n FROM accounts GROUP BY 1, 2, 3 ORDER BY 1, 2, 3'));
  assert.deepEqual(await t.sql('SELECT platform, cc, city, n FROM stock_counts WHERE n > 0 ORDER BY 1, 2, 3'), await t.sql(`SELECT platform, coalesce(country_code, '') AS cc, coalesce(city, '') AS city, count(*)::int AS n FROM accounts WHERE status = 'available' AND purpose = 'sale' GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`));
  assert.deepEqual(await t.sql('SELECT owner_id, platform, n::int FROM owned_counts ORDER BY 1, 2'), await t.sql('SELECT owner_id, platform, count(*)::int AS n FROM accounts WHERE owner_id IS NOT NULL GROUP BY 1, 2 ORDER BY 1, 2'));
};

test('an upload keeps everything that happened, with its place, and no login in it', async () => {
  const r = rec(1); r.activity.push({ utc: utc(3, 1), action: 'set_password', new_password: 'made-up-pass-2', session_token: 'zzz', note: cookie(1) }, { action: 'no time' }, 'nonsense', null);
  assert.deepEqual(await send([r]), { added: 1, updated: 0, already: 0, missing: 0, action: 0, events: 5, retired: 0 });
  const a = await one(1), l = await acts(a.num);
  assert.deepEqual(l.map((e) => [e.action, e.ip, e.city, e.outcome]), [['mint', '192.0.2.10', 'Spokane', 'blocked'], ['cookie_recovered', null, null, null], ['set_display', '192.0.2.10', 'Spokane', null], ['keepwarm', '198.51.100.7', 'Yakima', null], ['set_password', null, null, null]]);
  assert.deepEqual(l[3].detail, { rotated: true, resi_kb: 11 }); assert.equal(l[4].detail, null); assert.equal(l[0].at.toISOString(), '2026-12-01T00:00:00.123Z');
  const text = JSON.stringify([a, l]); for (const x of [PW, 'made-up-pass-2', 'WARNING', 'zzz']) assert.ok(!text.includes(x), x);
  assert.ok(!JSON.stringify(l).includes('made-up-session')); assert.equal(a.username, 'PlumOtter1'); assert.equal(a.extra.ip, '192.0.2.10');
});

test('a later file adds only what is new, whichever way it says which account it is', async () => {
  const same = rec(1); assert.equal((await send([same])).already, 1);
  const more = [{ utc: utc(4), action: 'keepwarm', ip: '198.51.100.8', ...home }], n = async () => (await acts((await one(1)).num)).length, was = await n();
  // the whole history again with one more, by a line that has a new cookie
  assert.deepEqual(await send([rec(1, { cookie: cookie('1b'), utc_last_activity: utc(4), activity: [...same.activity, ...more] })]), { added: 0, updated: 1, already: 0, missing: 0, action: 0, events: 1, retired: 0 });
  // only the new ones, with no login at all: by Roblox ID, then by uuid
  assert.deepEqual(await send([{ roblox_id: 7700000001, activity: [{ utc: utc(5), action: 'keepwarm' }] }, { uuid: same.uuid.toUpperCase(), activity: [{ utc: utc(6), action: 'keepwarm' }, { utc: utc(6), action: 'keepwarm' }] }]), { added: 0, updated: 1, already: 1, missing: 0, action: 0, events: 3, retired: 0 });
  // by the cookie alone, and for one that isn't here
  assert.equal((await send([{ cookie: cookie('1b'), activity: [{ utc: utc(7), action: 'keepwarm' }] }])).events, 1);
  assert.deepEqual(await send([{ roblox_id: 7700000999, activity: more }]), { added: 0, updated: 0, already: 0, missing: 1, action: 0, events: 0, retired: 0 });
  assert.equal(await n(), was + 5); assert.equal((await t.sql('SELECT count(*)::int AS n FROM accounts'))[0].n, 1); await agree();
});

test('a newer file renews the login and details, an older one never does', async () => {
  const a = await one(1); await send([rec(1, { cookie: cookie('1c'), display_name: 'Newer', city: 'Boise', region: 'Idaho', utc_last_activity: utc(9), activity: [] })]);
  const b = await one(1); assert.equal(b.display_name, 'Newer'); assert.equal(b.city, 'Boise'); assert.notDeepEqual(b.login_key, a.login_key); assert.notEqual(b.cookie_sealed, a.cookie_sealed); assert.equal(b.password_sealed, a.password_sealed);
  assert.equal((await send([rec(1, { cookie: cookie('1d'), display_name: 'Older', utc_last_activity: utc(8), activity: [{ utc: utc(8), action: 'keepwarm' }] })])).events, 1);
  const c = await one(1); assert.equal(c.display_name, 'Newer'); assert.deepEqual(c.login_key, b.login_key); await agree();
});

test('strange values are left out, not broken on', async () => {
  const odd = rec(2, { utc_created: 'yesterday', roblox_id: 'abc', birth_year: 'x', city: 'Bo\u0000ise\ud800', device: { model: 'a\u0000b' }, uuid: 'not a uuid', activity: [{ utc: 1766000000, action: 'Keep Warm!', ip: 'nope' }, { utc: '2026-12-02 03:04:05', action: 'keep-warm', rows: [1] }] });
  assert.deepEqual(await send([odd, odd]), { added: 1, updated: 0, already: 1, missing: 0, action: 0, events: 2, retired: 0 });
  const [a] = await t.sql(`SELECT * FROM accounts WHERE username = 'PlumOtter2'`); assert.equal(a.made_at, null); assert.equal(a.city.isWellFormed(), true);
  assert.deepEqual((await acts(a.num)).map((e) => [e.action, e.at.toISOString()]), [['keep_warm', '2025-12-17T19:33:20.000Z'], ['keep_warm', '2026-12-02T03:04:05.000Z']]); assert.deepEqual(t.errors, []);
});

test('a bought account leaves the pool, and two people buying at once never get the same one', async () => {
  await send(Array.from({ length: 60 }, (_, i) => rec(100 + i, { city: i % 2 ? 'Tacoma' : 'Olympia' })));
  const all = await Promise.all([give(10), give(10, other), give(10, buyer, { country: 'us', city: 'Tacoma' }), give(5, other, { country: 'us' })]), ids = all.flat();
  assert.equal(new Set(ids).size, 35); assert.equal((await t.sql(`SELECT count(*)::int AS n FROM accounts WHERE id = ANY($1) AND city <> 'Tacoma'`, [all[2]]))[0].n, 0); await agree();
  const before = must(await buyer.get('/stock'), 200).body.roblox;
  await assert.rejects(give(100000), (e) => e.code === 'out_of_stock'); assert.equal(must(await buyer.get('/stock'), 200).body.roblox, before); await agree();
  const l = must(await buyer.get('/roblox/accounts?per_page=100'), 200).body; assert.equal(l.total, 20); assert.deepEqual(new Set(l.accounts.map((a) => a.id)), new Set([...all[0], ...all[2]]));
  assert.equal(must(await buyer.get('/me'), 200).body.platforms[0].accounts, 20); assert.equal(must(await buyer.get('/me/deletion'), 200).body.accounts, 20);
  // the admin sees it sold, and can neither take it back nor give it away
  const id = ids[0]; assert.equal((await admin.post(`/admin/accounts/${id}/remove`)).status, 409); assert.equal((await admin.post(`/admin/accounts/${id}/purpose`, { purpose: 'action' })).status, 409);
  await assert.rejects(t.sql(`UPDATE accounts SET status = 'available', owner_id = NULL, delivered_at = NULL WHERE id = $1`, [id]), (e) => e.code === '23514');
});

test('a sale never waits for an upload, or for another sale', async () => {
  await send(Array.from({ length: 6 }, (_, i) => rec(200 + i))); const { db, handOver } = t.handle.app, now = new Date(t.time), one = (q, who) => handOver(q, who.id, { platform: 'roblox', quantity: 2 }, now);
  // three at the same time, none of them finished until all of them have been through
  let go, ready = 0; const all = new Promise((ok) => { go = ok; }), meet = async () => { if (++ready === 3) go(); await all; };
  const got = await Promise.all([buyer, other, buyer].map((who, i) => db.tx(async (q) => { const ids = i === 1 ? (await q(`UPDATE accounts SET purpose = 'action' WHERE num = (SELECT max(num) FROM accounts) RETURNING id`)).map((r) => r.id) : await one(q, i ? other : buyer); await meet(); return ids; })));
  assert.equal(new Set(got.flat()).size, 5); await agree(); await t.sql(`UPDATE accounts SET purpose = 'sale' WHERE purpose = 'action'`); await agree();
});

test('an account knows the order it was bought in, and can only be in one of its own buyer\u2019s', async () => {
  const order = async (u) => { const id = 'ord_' + Math.random().toString(36).slice(2, 12).padEnd(10, '0'); await t.sql(`INSERT INTO orders (id, user_id, platform, title, qty, total_cents, created_at, paid_at) VALUES ($1, $2, 'roblox', '3 accounts', 3, 1, $3, $3)`, [id, u.id, new Date(t.time)]); return id; };
  const mine = await order(buyer), theirs = await order(other), got = await give(3, buyer, { order: mine });
  assert.deepEqual((await t.sql('SELECT id FROM accounts WHERE order_id = $1', [mine])).map((r) => r.id).sort(), [...got].sort());
  await assert.rejects(give(3, buyer, { order: theirs }), /accounts_in_order/);
  // the order going away doesn't take the accounts with it
  await t.sql('DELETE FROM orders WHERE id = $1', [mine]); assert.equal((await t.sql('SELECT count(*)::int AS n FROM accounts WHERE id = ANY($1) AND owner_id = $2 AND order_id IS NULL', [got, buyer.id]))[0].n, 3);
  await give(2, other, { order: theirs });
});

test('a file about a sold account adds to its history and leaves the login its buyer has', async () => {
  const [a] = await t.sql(`SELECT * FROM accounts JOIN account_vault USING (num) WHERE owner_id = $1 AND roblox_id IS NOT NULL ORDER BY num LIMIT 1`, [buyer.id]), i = Number(a.roblox_id) - 7700000000;
  assert.deepEqual(await send([rec(i, { cookie: cookie('new'), password: 'made-up-pass-9', display_name: 'Changed', utc_last_activity: utc(20), activity: [{ utc: utc(20), action: 'keepwarm' }] })]), { added: 0, updated: 1, already: 0, missing: 0, action: 0, events: 1, retired: 0 });
  const b = await one(i); assert.equal(b.cookie_sealed, a.cookie_sealed); assert.equal(b.password_sealed, a.password_sealed); assert.equal(b.display_name, a.display_name); assert.equal(b.owner_id, buyer.id);
});

test('its buyer reads all of its history, never an address, and nobody else reads any', async () => {
  await send([rec(300)]); const a = await one(300); await t.sql(`UPDATE accounts SET status = 'delivered', owner_id = $2, delivered_at = $3 WHERE num = $1`, [a.num, buyer.id, new Date(t.time)]);
  const { logs } = must(await buyer.get(`/roblox/accounts/${a.id}/logs`), 200).body;
  assert.deepEqual(logs.map((l) => l.message), ['Delivered', 'Kept warm', 'Display name changed to Plum', 'Cookie recovered', 'Account attributed to device Pixel 8', 'Account created']);
  assert.deepEqual(logs[1], { id: logs[1].id, at: '2026-12-03T00:00:00Z', action: 'keepwarm', message: 'Kept warm', place: { country_code: 'us', country: 'United States', region: 'Washington', city: 'Yakima' }, new_ip: true, outcome: null, note: null });
  assert.equal(logs[2].new_ip, false); assert.equal(logs[3].note, 'logged in again from an IP'); assert.deepEqual(logs[4].device, { name: 'Pixel 8', fingerprint: 'abcdef0123456789' }); assert.equal(logs[5].outcome, 'blocked'); assert.equal(new Set(logs.map((l) => l.id)).size, 6);
  const page = must(await buyer.get(`/roblox/accounts/${a.id}`), 200).body; assert.deepEqual(page.device, { name: 'Pixel 8', android: '15', screen: '1080 \u00d7 2400', graphics: 'Mali-G715', fingerprint: 'abcdef0123456789' });
  const sent = JSON.stringify([logs, page, must(await buyer.get('/roblox/accounts?q=@PlumOtter300'), 200).body]);
  for (const x of ['192.0.2', '198.51.100', 'made-up', 'feedface', 'WARNING']) assert.ok(!sent.includes(x), x);
  for (const path of ['', '/logs', '/cookie', '/cookie?format=csv']) { assert.equal((await other.get(`/roblox/accounts/${a.id}${path}`)).status, 404); assert.equal((await admin.get(`/roblox/accounts/${a.id}${path}`)).status, 404); assert.equal((await t.browser().get(`/roblox/accounts/${a.id}${path}`)).status, 401); }
  // and one still for sale is nobody's to see
  await send([rec(301)]); assert.equal((await buyer.get(`/roblox/accounts/${(await one(301)).id}/logs`)).status, 404);
});

test('what a buyer does with an account here is in its history', async () => {
  const a = await one(300), said = async () => must(await buyer.get(`/roblox/accounts/${a.id}/logs`), 200).body.logs.slice(0, 4).map((l) => l.message);
  t.tick(1000); assert.equal(must(await buyer.get(`/roblox/accounts/${a.id}/cookie`), 200).body.cookie, cookie(300));
  t.tick(1000); let r = await buyer.get(`/roblox/accounts/${a.id}/cookie?format=txt`); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /PlumOtter300\.txt/);
  t.tick(1000); r = await buyer.get(`/roblox/accounts/export?format=csv&ids=${a.id}`); assert.equal(r.status, 200);
  assert.deepEqual(await said(), ['Cookie downloaded as CSV', 'Cookie downloaded as TXT', 'Cookie copied', 'Delivered']);
  t.tick(1000); await t.handle.app.db.tx((q) => t.handle.app.did(q, [a.id, a.id], 'display_name_changed', new Date(t.time), { new_name: 'Nova Ray', password: 'x' })); assert.equal((await said())[0], 'Display name changed to Nova Ray');
  // every account in a file has it, and only those
  const n = async () => (await t.sql(`SELECT count(*)::int AS n FROM account_activity WHERE action = 'cookie_downloaded'`))[0].n, was = await n(), own = must(await buyer.get('/roblox/accounts'), 200).body.total;
  t.tick(1000); await buyer.get('/roblox/accounts/export?format=txt'); assert.equal(await n(), was + own);
  assert.equal((await buyer.get(`/roblox/accounts/${a.id}/cookie?format=exe`)).status, 400);
});

test('the accounts of someone who deletes theirs are held: nobody\u2019s, and never for sale again', async () => {
  const had = (await t.sql('SELECT id FROM accounts WHERE owner_id = $1', [other.id])).map((r) => r.id), stock = must(await buyer.get('/stock'), 200).body.roblox; assert.ok(had.length > 10);
  await t.sql('UPDATE users SET deletes_at = $2 WHERE id = $1', [other.id, new Date(t.time)]); t.tick(1000); assert.deepEqual(await t.handle.sweep(), { deleted: 1 });
  assert.deepEqual(await t.sql('SELECT DISTINCT status, owner_id FROM accounts WHERE id = ANY($1)', [had]), [{ status: 'held', owner_id: null }]); assert.equal(must(await buyer.get('/stock'), 200).body.roblox, stock); await agree();
  await assert.rejects(t.sql(`UPDATE accounts SET status = 'available', held_at = NULL, delivered_at = NULL WHERE id = $1`, [had[0]]), /never be for sale/);
  const l = must(await admin.get('/admin/accounts?platform=roblox&status=held'), 200).body; assert.equal(l.total, had.length); assert.equal(l.accounts[0].status, 'held'); assert.ok(l.accounts[0].held_at);
  assert.equal(must(await admin.get('/admin/accounts/summary'), 200).body.roblox.sale.held, had.length);
  // a user removed straight from the database is no different
  const gone = await t.signup(); const [id] = await give(1, gone); await t.sql('DELETE FROM usernames WHERE user_id = $1', [gone.id]); await t.sql('DELETE FROM users WHERE id = $1', [gone.id]); assert.equal((await t.sql('SELECT status FROM accounts WHERE id = $1', [id]))[0].status, 'held'); await agree();
});

test('the list goes on from where the last page ended', async () => {
  await send(Array.from({ length: 120 }, (_, i) => rec(500 + i)), { purpose: 'action' }); const get = async (x = '') => must(await admin.get('/admin/accounts?platform=roblox&purpose=action&status=available' + x), 200).body;
  const a = await get(), b = await get('&page=2&after=' + a.accounts.at(-1).id), c = await get('&page=3&after=' + b.accounts.at(-1).id); assert.equal(a.total, 120); assert.deepEqual([a, b, c].map((x) => x.accounts.length), [50, 50, 20]);
  assert.equal(new Set([a, b, c].flatMap((x) => x.accounts.map((y) => y.id))).size, 120); assert.deepEqual((await get('&page=2')).accounts, b.accounts);
});

test('the history only grows, and the counts can only be read', async () => {
  for (const sql of ['DELETE FROM account_activity', `UPDATE account_activity SET action = 'x'`, 'UPDATE pool_parts SET n = 0', 'SELECT * FROM stock_parts', 'DELETE FROM owned_counts', 'DELETE FROM places', 'DELETE FROM account_vault']) await assert.rejects(t.appSql(sql), /permission denied/, sql);
  // it goes with its account, when that is taken out of the pool
  await send([rec(400)]); const a = await one(400); assert.equal((await acts(a.num)).length, 4); must(await admin.post(`/admin/accounts/${a.id}/remove`), 200); assert.equal((await acts(a.num)).length, 0); assert.equal((await t.sql('SELECT 1 FROM account_vault WHERE num = $1', [a.num])).length, 0);
  await agree(); assert.deepEqual(t.errors, []);
});

test('a database that already has accounts in it is brought up to date, with nothing lost', async () => {
  const d = await scratch(), c = new pg.Client({ connectionString: d.ownerUrl }), dir = new URL('../migrations/', import.meta.url); await c.connect(); c.on('error', () => {});
  try {
    await c.query('CREATE TABLE migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const f of (await fs.readdir(dir)).sort().filter((x) => /^00[1-5]/.test(x))) { await c.query((await fs.readFile(new URL(f, dir), 'utf8')).replaceAll(':"app"', `"${d.app}"`)); await c.query('INSERT INTO migrations (name) VALUES ($1)', [f]); }
    await c.query("INSERT INTO users (id, username, username_key, picture, created_at) VALUES ('usr_early1', 'early1', 'early1', 'tortoise', now())");
    // 3,000 of them: some sold, some for actions, some with no place. Then the same Roblox account twice: once with one of the two sold, once with neither
    await c.query(`INSERT INTO accounts (id, platform, status, purpose, owner_id, delivered_at, dedupe_key, country_code, city, roblox_id, birth_year, device, cookie_sealed, password_sealed, proxy_session, created_at)
      SELECT 'acc_early' || lpad(i::text, 6, '0'), 'roblox', CASE WHEN i % 5 = 0 THEN 'delivered' ELSE 'available' END, CASE WHEN i % 5 <> 0 AND i % 7 = 0 THEN 'action' ELSE 'sale' END, CASE WHEN i % 5 = 0 THEN 'usr_early1' END, CASE WHEN i % 5 = 0 THEN now() END,
        CASE WHEN i % 2 = 0 THEN encode(sha256(i::text::bytea), 'hex') ELSE 'uuid:' || i END, CASE WHEN i % 11 <> 0 THEN 'us' END, CASE WHEN i % 11 <> 0 THEN 'City ' || i % 4 END, CASE WHEN i % 3 <> 0 THEN 7000000000 + i END, 2001, '{"name":"Pixel 6"}', 'sealed ' || i, 'sealed too', 'made up', now() + i * interval '1 second' FROM generate_series(1, 3000) i`);
    await c.query("UPDATE accounts SET roblox_id = 7100000001 WHERE id IN ('acc_early000005', 'acc_early000008')"); await c.query("UPDATE accounts SET roblox_id = 7100000002 WHERE id IN ('acc_early000011', 'acc_early000013')"); await c.query("UPDATE accounts SET roblox_id = 7100000003 WHERE id IN ('acc_early000010', 'acc_early000020')");
    const ran = []; await migrate(d.ownerUrl, d.app, (m) => ran.push(m)); assert.deepEqual(ran, ['ran 006_activity.sql', 'ran 007_orders.sql', 'ran 008_waitlist_and_jobs.sql', 'ran 009_payments.sql', 'ran 010_prices.sql', 'ran 011_places_and_retired.sql', 'ran 012_city_points.sql', 'ran 013_prices_each.sql', 'ran 014_every_platform.sql', 'ran 015_newest_actions.sql', 'ran 016_money_in.sql', 'ran 017_blog_readers.sql', 'ran 018_rotating_monthly.sql', 'ran 019_server_members.sql', 'ran 020_tool_keys.sql', 'ran 021_account_assets.sql', 'ran 022_instances.sql', 'ran 023_platforms.sql']);
    const one = async (sql) => (await c.query(sql)).rows, ids = (n) => one(`SELECT id, status FROM accounts WHERE roblox_id = ${n}`);
    assert.deepEqual(await one('SELECT count(*)::int AS n, count(v.num)::int AS v, count(*) FILTER (WHERE v.cookie_sealed = \'sealed \' || right(a.id, 6)::int)::int AS same FROM accounts a LEFT JOIN account_vault v USING (num)'), [{ n: 2998, v: 2998, same: 2998 }]);
    assert.deepEqual(await ids(7100000001), [{ id: 'acc_early000005', status: 'delivered' }], 'the sold one stays'); assert.deepEqual(await ids(7100000002), [{ id: 'acc_early000013', status: 'available' }], 'the newest stays'); assert.deepEqual(await ids(7100000003), [{ id: 'acc_early000020', status: 'delivered' }]);
    assert.equal((await one("SELECT owner_id FROM accounts WHERE id = 'acc_early000010'"))[0].owner_id, 'usr_early1', 'two that were sold both stay their buyer’s');
    assert.deepEqual(await one('SELECT platform, purpose, status, n::int FROM pool_counts ORDER BY 1, 2, 3'), await one('SELECT platform, purpose, status, count(*)::int AS n FROM accounts GROUP BY 1, 2, 3 ORDER BY 1, 2, 3'));
    assert.deepEqual(await one('SELECT cc, city, n FROM stock_counts WHERE n > 0 ORDER BY 1, 2'), await one("SELECT coalesce(country_code, '') AS cc, coalesce(city, '') AS city, count(*)::int AS n FROM accounts WHERE status = 'available' AND purpose = 'sale' GROUP BY 1, 2 ORDER BY 1, 2"));
    assert.deepEqual(await one('SELECT owner_id, n::int FROM owned_counts'), [{ owner_id: 'usr_early1', n: 600 }]);
  } finally { await c.end(); await d.drop(); }
});
