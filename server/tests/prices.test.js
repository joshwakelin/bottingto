// Prices: an admin changes one and it counts from the next order on, and what is off sale can't be ordered whatever a page
// says. And the orders for followers, friend requests and game likes. Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, n = 0;
// two that nobody has set a price for, as with anything new
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); await t.sql("UPDATE prices SET cents = NULL WHERE id IN ('instagram.likes', 'instagram.views')"); });
after(async () => { await t.close(); });
const HOUR = 3_600_000, DAY = 24 * HOUR, now = () => new Date(t.time);
const set = (id, o, who = admin) => who.post('/admin/prices', { id, ...o }), was = async (id, o) => must(await set(id, o), 200).body;
const someone = async (cents = 1000) => { const b = await t.signup(); if (cents) must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200); return b; };
const stock = async (k, city = 'Reno', country = 'US') => must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: k }, () => { n++; return { cookie: 'made-up-' + n, roblox_id: 8700000000 + n, username: 'KelpOtter' + n, country, city, outcome: 'success' }; }) }), 200);
const buy = (b, quantity, location = null, o = {}) => b.post('/roblox/orders/accounts', { quantity, location, ...o }), RENO = { country_code: 'us', city: 'Reno' };
const send = (b, what, o = {}) => b.post('/roblox/orders/' + what, { ...(what === 'game_likes' ? { place: '4829105' } : { target: 'builderman' }), quantity: 500, spread: '3d', ...o });
const balance = async (b) => (await b.get('/me')).body.balance_cents, one = async (b, o) => must(await b.get('/orders/' + o.id), 200).body, jobs = () => t.handle.app.jobsOut(now()), report = (l) => t.handle.app.jobsIn(l, now());
const sound = async () => assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []);

test('an admin sees every price, and nobody else does', async () => {
  const l = must(await admin.get('/admin/prices'), 200).body.prices; assert.equal(l.length, 34); assert.deepEqual(l.find((p) => p.id === 'roblox.accounts'), { id: 'roblox.accounts', platform: 'roblox', per: 1, may_be_free: false, cents: 1.8, selling: true, changed_at: null, changed_by: null });
  assert.equal(l.find((p) => p.id === 'roblox.bio').per, 1);
  // every platform has the same about its accounts, and its own actions, for 100. All of Instagram's are off
  const about = ['accounts', 'avatar', 'bio', 'city', 'country', 'display_name', 'rotate'], of = (x, per) => l.filter((p) => p.platform === x && p.per === per).map((p) => p.id.split('.')[1]).sort();
  for (const x of ['roblox', 'discord', 'instagram']) { assert.deepEqual(of(x, 1).filter((k) => !k.startsWith('presence')), about); assert.equal(l.find((p) => p.id === x + '.accounts').cents, 1.8, 'an account costs the same on each'); } assert.deepEqual([of('roblox', 100), of('discord', 100), of('instagram', 100)], [['followers', 'friend_requests', 'game_likes'], ['dynamic_members', 'offline_members', 'online_members'], ['comments', 'followers', 'likes', 'views']]);
  assert.deepEqual(l.filter((p) => !p.selling && p.platform !== 'instagram').map((p) => p.id), ['discord.dynamic_members', 'discord.presence', 'discord.presence_hours', 'discord.presence_text']); assert.ok(l.filter((p) => p.platform === 'instagram').every((p) => !p.selling));
  const b = await t.signup(); assert.equal((await b.get('/admin/prices')).status, 403); assert.equal((await set('roblox.accounts', { cents: 1 }, b)).status, 403); assert.equal((await t.browser().get('/admin/prices')).status, 401);
  // the homepage gets what is for sale, from anyone, and not what isn't
  const pub = must(await t.browser().get('/prices'), 200).body; assert.equal(pub['discord.accounts'], 1.8); assert.ok(!Object.keys(pub).some((k) => k.startsWith('instagram'))); assert.equal(Object.keys(pub).length, 19);
});

test('a new price counts from the next order on, for every kind of thing', async () => {
  await stock(200); const b = await someone(); const r = await was('roblox.accounts', { cents: 0.55 }); assert.equal(r.cents, 0.55); assert.equal(r.changed_by, admin.username); assert.ok(r.changed_at);
  assert.equal((await b.get('/roblox/catalog')).body.pricing.account_cents, 0.55); assert.equal((await t.browser().get('/prices')).body['roblox.accounts'], 0.55);
  assert.equal((await buy(b, 100, null, { total_cents: 40 })).error, 'price_changed', 'nobody pays a price they were not shown'); assert.equal(must(await buy(b, 100, null, { total_cents: 55 }), 201).body.total_cents, 55);
  await was('roblox.city', { cents: 0 }); assert.equal(must(await buy(b, 20, RENO), 201).body.total_cents, 11, 'an extra can cost nothing'); await was('roblox.bio', { cents: 3 }); assert.equal(must(await buy(b, 10, null, { profile: { bio: true, avatar: true } }), 201).body.total_cents, 46);
  await was('roblox.avatar', { cents: 0 }); const before = await balance(b), free = must(await b.post('/roblox/orders/customize', { account_ids: [], all: true, avatar: 'randomize', display_name: { mode: 'keep', value: null }, bio: null, rotate: false, total_cents: 0 }), 201).body; assert.equal(free.total_cents, 0); assert.equal(await balance(b), before);
  for (const [id, o, status, code] of [['roblox.accounts', { cents: 0 }, 400, 'bad_price'], ['roblox.accounts', { cents: -5 }, 400, 'bad_price'], ['roblox.accounts', { cents: 1.555 }, 400, 'bad_price'], ['roblox.followers', { cents: 100.5 }, 400, 'bad_price'], ['roblox.accounts', { cents: '40' }, 400, 'bad_price'], ['roblox.accounts', { cents: 1_000_001 }, 400, 'bad_price'], ['roblox.hats', { cents: 5 }, 404, 'not_found'], ['instagram.likes', { selling: true }, 409, 'no_price'], ['roblox.accounts', { selling: 'no' }, 400, 'bad_request'], ['roblox.accounts', { price: 1 }, 400, 'bad_request']]) { const x = await set(id, o); assert.equal(x.status, status, JSON.stringify([id, o])); assert.equal(x.error, code); }
  await was('instagram.likes', { cents: 60, selling: true }); assert.equal((await t.browser().get('/prices')).body['instagram.likes'], 60);
  assert.deepEqual((await t.events(admin.id)).filter((e) => e.event === 'price_changed').map((e) => [e.detail.what, e.detail.from, e.detail.to]).slice(0, 2), [['roblox.accounts', 1.8, 0.55], ['roblox.city', 0.2, 0]]);
  for (const [id, cents] of [['accounts', 1.8], ['city', 0.2], ['bio', 1], ['avatar', 1]]) await was('roblox.' + id, { cents }); await sound();
});

test('an account costs $0.018: parts of a cent add up, and only an order is made round', async () => {
  await stock(400); const b = await someone(5000), cost = async (n, l, o) => must(await buy(b, n, l, o), 201).body.total_cents;
  assert.equal(await cost(10), 18); assert.equal(await cost(100), 180); assert.equal(await cost(13), 23, '23.4 cents'); assert.equal(await cost(10, { country_code: 'us', city: null }), 19); assert.equal(await cost(10, RENO), 20); assert.equal(await cost(100, RENO, { total_cents: 200 }), 200);
  await report((await jobs()).map((j) => ({ job: j.job, ok: true }))); // from before
  // changes to an account can cost parts of a cent as well. What fails goes back, and never more than was paid for it, however it is told
  await was('roblox.bio', { cents: 0.35 }); await was('roblox.avatar', { cents: 0.4 }); const before = await balance(b), o = must(await buy(b, 10, null, { profile: { bio: true, avatar: true }, total_cents: 26 }), 201).body; assert.equal(before - (await balance(b)), 26, '18 and 7.5');
  const w = await jobs(); assert.equal(w.length, 10); for (const j of w.slice(0, 3)) await report([{ job: j.job, ok: false, why: 'made-up reason' }]); assert.equal((await one(b, o)).refunded_cents, 2, 'three of 0.75, told one by one'); await report(w.slice(3).map((j) => ({ job: j.job, ok: false, why: 'made-up reason' }))); assert.equal((await one(b, o)).refunded_cents, 8); assert.equal(await balance(b), before - 18);
  const c = must(await b.post('/roblox/orders/customize', { account_ids: [], all: true, avatar: 'randomize', display_name: { mode: 'keep', value: null }, bio: 'Hi there', rotate: false }), 201).body; assert.equal(c.total_cents, Math.round(c.quantity * 0.75)); const x = await jobs(); await report(x.map((j, i) => ({ job: j.job, ok: i > 4, why: 'made-up reason' }))); assert.equal((await one(b, c)).refunded_cents, 4, 'five of 0.75');
  for (const id of ['bio', 'avatar']) await was('roblox.' + id, { cents: 1 }); await sound();
});

test('what is off sale is refused, and the pages are told', async () => {
  await stock(50); const b = await someone(5000), sells = async () => (await b.get('/me')).body.platforms[0].selling, off = (id) => was('roblox.' + id, { selling: false }), on = (id) => was('roblox.' + id, { selling: true });
  assert.deepEqual((await sells()).sort(), ['accounts', 'avatar', 'bio', 'city', 'country', 'display_name', 'followers', 'friend_requests', 'game_likes', 'rotate']);
  await off('followers'); let r = await send(b, 'followers'); assert.equal(r.status, 409); assert.equal(r.error, 'not_for_sale'); assert.equal(r.body.error.message, "Followers aren't for sale right now."); assert.ok(!(await sells()).includes('followers')); assert.equal((await b.get('/roblox/catalog')).body.pricing.followers_cents_per_100, null); must(await send(b, 'friend_requests'), 201); await on('followers'); must(await send(b, 'followers'), 201);
  await off('bio'); assert.equal((await buy(b, 10, null, { profile: { bio: true } })).error, 'not_for_sale'); must(await buy(b, 10, null, { profile: { avatar: true } }), 201); assert.equal((await b.post('/roblox/orders/customize', { account_ids: [], all: true, avatar: 'keep', display_name: { mode: 'keep', value: null }, bio: 'Hi there', rotate: false })).error, 'not_for_sale'); await on('bio');
  // no countries, then no cities either
  await off('city'); assert.equal((await buy(b, 10, RENO)).error, 'not_for_sale'); must(await buy(b, 10, { country_code: 'us', city: null }), 201); await on('city'); await off('country'); r = await buy(b, 10, RENO); assert.equal(r.error, 'not_for_sale'); assert.match(r.body.error.message, /isn't for sale/); must(await buy(b, 10), 201); assert.ok(!(await sells()).includes('city')); await on('country');
  await off('accounts'); assert.equal((await buy(b, 10)).error, 'not_for_sale'); assert.equal((await buy(b, 10, RENO, { waitlist: true })).error, 'not_for_sale'); await on('accounts'); must(await buy(b, 10), 201); await sound();
});

test('while accounts are off sale the waitlist waits, and it goes on at the price that was shown', async () => {
  const FEZ = { country_code: 'ma', city: 'Fez' }; await stock(10, 'Fez', 'Morocco'); await t.sql("UPDATE accounts SET country_code = 'ma' WHERE city = 'Fez'"); must(await buy(await someone(), 10, FEZ), 201); const b = await someone(100), o = must(await buy(b, 10, FEZ, { waitlist: true }), 201).body;
  await was('roblox.accounts', { selling: false, cents: 0.9 }); must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: 10 }, (_, i) => ({ cookie: 'made-up-fez-' + i, roblox_id: 8600000000 + i, country: 'ma', city: 'Fez', outcome: 'success' })) }), 200); await t.handle.app.idle(); assert.equal((await one(b, o)).status, 'waitlist'); assert.equal((await one(b, o)).message, null);
  await was('roblox.accounts', { selling: true }); await t.handle.app.idle(); assert.equal((await one(b, o)).status, 'delivered'); assert.equal(await balance(b), 80); await was('roblox.accounts', { cents: 1.8 }); await sound();
});

test('followers are ordered, sent over days and finished by the tool', async () => {
  await report((await jobs()).map((j) => ({ job: j.job, ok: true }))); const b = await someone(), key = 'f'.repeat(20), o = must(await send(b, 'followers', { total_cents: 500, key }), 201).body, soon = new Date(t.time + 3 * DAY).toISOString().replace('.000', '');
  assert.deepEqual(o, { id: o.id, platform: 'roblox', type: 'followers', title: '500 followers to @builderman', location: null, note: null, status: 'queued', progress: { done: 0, total: 500 }, created_at: o.created_at, downloadable: false, cancellable: false, target: 'builderman', quantity: 500, spread: '3d', finishes_at: soon, finished_at: null, fill_by: null, includes: null, total_cents: 500, refunded_cents: null, monthly_cents: null, renewal: false, presence: null, message: null });
  assert.equal(must(await send(b, 'followers', { key }), 201).body.id, o.id); assert.equal((await send(b, 'followers', { key, quantity: 600 })).error, 'key_used'); assert.equal(await balance(b), 500);
  const [j, ...rest] = await jobs(); assert.equal(rest.length, 0); assert.deepEqual(j, { job: j.job, platform: 'roblox', todo: { followers: { target: 'builderman', quantity: 500, days: 3 } }, sent: 0 }); assert.equal((await one(b, o)).status, 'sending');
  t.tick(HOUR); assert.deepEqual(await report([{ job: j.job, sent: 40 }]), { done: 0, failed: 0, going: 1, already: 0, unknown: 0 }); await report([{ job: j.job, sent: 40 }, { job: j.job, sent: 30 }]); assert.deepEqual((await one(b, o)).progress, { done: 40, total: 500 }, 'said twice or out of order, it never goes back');
  t.tick(23 * HOUR); assert.deepEqual(await jobs(), []); t.tick(HOUR); assert.equal((await jobs())[0].sent, 40, 'a day without a word: given out again, with how far it got'); t.tick(3 * DAY); assert.equal((await one(b, o)).finishes_at, null, 'running late, no day is promised');
  await report([{ job: j.job, sent: 500 }]); const d = await one(b, o); assert.equal(d.status, 'sent'); assert.equal(d.progress, null); assert.equal(d.refunded_cents, null); assert.equal(await balance(b), 500); assert.equal((await report([{ job: j.job, ok: false }])).already, 1); await t.handle.fill(); assert.equal(t.letter(b.email).subject, 'Your order has been sent'); await sound();
});

test('part sent, none sent, never answered: the rest is paid back', async () => {
  const b = await someone(5000), part = must(await send(b, 'friend_requests', { quantity: 1000 }), 201).body, none = must(await send(b, 'game_likes', { quantity: 333, place: 'https://www.roblox.com/games/4829105/My-Game?x=1' }), 201).body, lost = must(await send(b, 'followers', { target: 'https://www.roblox.com/users/156/profile', spread: '1d' }), 201).body;
  assert.equal(part.total_cents, 1000); assert.equal(none.total_cents, 333); assert.equal(none.title, '333 game likes on place 4829105'); assert.equal(lost.title, '500 followers to roblox.com/users/156'); const l = await jobs(), of = (k) => l.find((j) => j.todo[k]).job;
  await report([{ job: of('friend_requests'), ok: false, sent: 640, why: 'Requests are closed' }, { job: of('game_likes'), ok: false, why: 'Place is private, seen from 192.0.2.7.' }]);
  const p = await one(b, part), z = await one(b, none); assert.equal(p.status, 'sent'); assert.equal(p.refunded_cents, 360); assert.deepEqual(p.progress, { done: 640, total: 1000 }); assert.match(p.message, /^Requests are closed\. 640 of 1,000 were sent\./); assert.equal(z.status, 'failed'); assert.equal(z.refunded_cents, 333); assert.equal(z.note, 'Place is private, seen from an IP. What you paid is back on your balance.'); assert.equal(await balance(b), 5000 - 640 - 500);
  t.tick(7 * DAY); await t.handle.app.jobsLate(now()); assert.equal((await one(await t.login(b), lost)).status, 'sending'); t.tick(DAY); await t.handle.app.jobsLate(now()); const x = await one(b, lost); assert.equal(x.status, 'failed'); assert.match(x.message, /couldn't be done in time/); assert.equal(await balance(b), 5000 - 640); await sound();
  assert.deepEqual((await b.get('/orders?type=followers&per_page=3')).body.orders.map((y) => y.id), [lost.id]);
});

test('who it is for has to make sense', async () => {
  const b = await someone(5000); for (const [what, o, code] of [['followers', { target: 'a b' }, 'bad_target'], ['followers', { target: '' }, 'bad_target'], ['followers', { target: 'https://evil.example/users/1' }, 'bad_target'], ['followers', { target: 'x'.repeat(21) }, 'bad_target'], ['followers', { target: "x'; DROP" }, 'bad_target'], ['followers', { quantity: 99 }, 'bad_quantity'], ['followers', { quantity: 100_001 }, 'bad_quantity'], ['friend_requests', { quantity: 9 }, 'bad_quantity'], ['followers', { spread: '2d' }, 'bad_request'], ['followers', { spread: 'constructor' }, 'bad_request'], ['followers', { place: '1' }, 'bad_request'], ['game_likes', { place: 'my game' }, 'bad_target'], ['followers', { total_cents: 1 }, 'price_changed']]) { const r = await send(b, what, o); assert.equal(r.error, code, JSON.stringify([what, o])); }
  assert.equal(await balance(b), 5000); assert.equal(must(await send(b, 'followers', { target: ' @Builder_Man ' }), 201).body.target, 'Builder_Man'); assert.equal((await send(await someone(0), 'followers')).error, 'insufficient_balance');
  await assert.rejects(t.appSql("INSERT INTO prices (id, cents, selling) VALUES ('roblox.hats', 1, true)"), (e) => e.code === '42501'); await assert.rejects(t.appSql("UPDATE prices SET selling = true WHERE id = 'instagram.views'"), (e) => e.code === '23514');
});
