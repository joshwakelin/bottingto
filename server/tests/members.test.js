// Members of a Discord server: ordered, seen, changed later for a fee, and paid for each month while they are signed in.
// Every value here is made up.
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, made = 0;
const HOUR = 3_600_000, DAY = 24 * HOUR, ALL = { show: 'online' };
before(async () => {
  t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]);
  await t.sql("UPDATE prices SET cents = v.c, selling = true FROM (VALUES ('discord.online_members', 100), ('discord.offline_members', 50), ('discord.dynamic_members', 200), ('discord.presence', 1), ('discord.presence_text', 0.5), ('discord.presence_hours', 0.25), ('discord.accounts', 1), ('roblox.accounts', 1), ('roblox.bio', 1)) AS v(id, c) WHERE prices.id = v.id");
});
// what the test before left running is no business of the next one
beforeEach(async () => { await t.sql('UPDATE orders SET month_to = NULL, month_cents = NULL'); await t.sql("UPDATE jobs SET state = 'done'"); });
after(async () => { await t.close(); });
const someone = async (cents) => { const b = await t.signup(); if (cents) must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200); return b; };
const cents = async (b) => Number((await t.sql('SELECT balance_cents FROM users WHERE id = $1', [b.id]))[0].balance_cents), now = () => new Date(t.time);
const jobs = () => t.handle.app.jobsOut(now()), report = (l) => t.handle.app.jobsIn(l, now()), months = () => t.handle.app.memberMonths(now()), NONE = { renewed: 0, waiting: 0, off: 0 };
const later = async (ms, b) => { t.tick(ms); admin = await t.login(admin); return b && t.login(b); };
const stock = async (n, purpose) => { const l = Array.from({ length: n }, () => { made++; return { username: `tide_${made}`, token: 'made-up-' + made, password: 'pw-' + made, uuid: `00000000-0000-4000-8000-${String(made).padStart(12, '0')}`, country: 'US', city: 'Los Angeles', outcome: 'success' }; }); must(await admin.post('/admin/upload', { platform: 'discord', ...(purpose ? { purpose } : {}), accounts: l }), 200); return l; };
// An order of members, all of whom have joined
const add = async (b, kind, n = 100, server = 'discord.gg/reef' + ++made) => { const o = must(await b.post(`/discord/orders/${kind}_members`, { target: server, quantity: n, spread: '1d' }), 201).body, [j] = (await jobs()).filter((x) => x.todo[kind + '_members']); await report([{ job: j.job, ok: true, sent: n }]); return { ...o, server }; };
const groups = async (b) => (await b.get('/discord/members/orders')).body.orders, change = (b, orders, presence, o = {}) => b.post('/discord/orders/presence', { orders: orders.map((x) => x.id), presence, ...o });
const finish = async (sent) => { const l = (await jobs()).filter((x) => x.todo.presence); await report(l.map((j) => ({ job: j.job, ok: true, sent: sent ?? j.todo.presence.orders.reduce((n, x) => n + x.members, 0) }))); return l; };
const sound = async () => {
  assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []);
  assert.deepEqual(await t.sql("SELECT o.id FROM orders o WHERE CASE WHEN paid_at IS NULL THEN 0 ELSE total_cents - coalesce(refunded_cents, 0) END <> coalesce((SELECT sum(-cents) FROM balance_changes b WHERE b.order_id = o.id), 0)"), []);
};

test('members are paid for by the month from when they are all in, and offline ones are not', async () => {
  let b = await someone(10_000); const cat = must(await b.get('/discord/catalog'), 200).body.pricing; assert.deepEqual(cat.monthly, ['rotate', 'online_members', 'dynamic_members']); assert.deepEqual(cat.presence_cents_per_member, { change: 1, text: 0.5, hours: 0.25 }); assert.equal(cat.dynamic_members_cents_per_100, 200); assert.equal((await b.get('/roblox/catalog')).body.pricing.presence_cents_per_member, undefined);
  const on = await add(b, 'online'), off = await add(b, 'offline'), dyn = await add(b, 'dynamic'); assert.equal(on.monthly_cents, 100); assert.equal(off.monthly_cents, null); assert.equal(await cents(b), 10_000 - 350);
  const g = await groups(b); assert.deepEqual(g.map((x) => [x.order, x.server, x.members, x.presence.show, x.month && x.month.state, x.month && x.month.cents]), [[dyn.id, dyn.server, 100, 'dynamic', 'on', 200], [off.id, off.server, 100, 'offline', null, null], [on.id, on.server, 100, 'online', 'on', 100]]);
  assert.deepEqual((await b.get('/orders?type=members')).body.total, 3); assert.deepEqual(await months(), NONE);
  b = await later(new Date(g[0].month.at) - t.time + HOUR, b); assert.deepEqual(await months(), { ...NONE, renewed: 2 }); assert.deepEqual(await months(), NONE); assert.equal(await cents(b), 10_000 - 350 - 300);
  const r = (await b.get('/orders')).body.orders[0]; assert.equal(r.title, 'Another month for 100 server members'); assert.equal(r.renewal, true); assert.equal(r.total_cents, 200); assert.equal(t.letter(b.email).subject, 'Your server members were renewed'); await sound();
});

test('changing what they show costs a fee for each, and a first month for those that were offline', async () => {
  let b = await someone(10_000); const on = await add(b, 'online'), off = await add(b, 'offline', 200), other = await someone(1000), had = await cents(b);
  const p = { show: 'dynamic', between: ['online', 'dnd'], every: [60, 180], hours: { zone: 'own', slots: [{ days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' }, { days: [6], from: '22:00', to: '02:00' }] }, text: { mode: 'own', lines: ['at work', 'brb'] } };
  assert.equal((await change(other, [on], p)).status, 404); assert.equal((await change(b, [on, off], p, { total_cents: 1 })).error, 'price_changed');
  // 300 members at a cent, with text and hours for three quarters of one more, and a month of 200 of them at $2.00 for a hundred
  const o = must(await change(b, [on, off], p, { total_cents: 925, key: 'k'.repeat(20) }), 201).body; assert.equal(o.title, 'New presence for 300 server members'); assert.equal(await cents(b), had - 925); assert.equal(must(await change(b, [off, on], p, { key: 'k'.repeat(20) }), 201).body.id, o.id, 'sent twice, bought once');
  assert.equal((await change(b, [on], ALL)).error, 'still_changing'); assert.ok((await groups(b)).every((x) => x.changing)); const [j] = await finish(); assert.deepEqual(j.todo.presence, { orders: [{ order: on.id, target: on.server, members: 100 }, { order: off.id, target: off.server, members: 200 }], ...p });
  const g = await groups(b); assert.deepEqual(g.map((x) => [x.presence.show, x.month.cents, x.changing]), [['dynamic', 400, false], ['dynamic', 200, false]]); assert.deepEqual(g[0].presence, p); assert.equal((await b.get('/orders/' + o.id)).body.status, 'done');
  await t.handle.fill(); assert.equal(t.letter(b.email).subject, 'Your server members have been changed');
  // offline again: only the fee, and no more months
  must(await change(b, [on], { show: 'offline' }, { total_cents: 100 }), 201); await finish(); const x = (await groups(b))[1]; assert.deepEqual([x.presence, x.month], [{ show: 'offline' }, null]);
  // half of it couldn't be done, and none of it: what wasn't comes back
  const was = await cents(b); must(await change(b, [on], ALL, { total_cents: 200 }), 201); await finish(50); assert.equal(await cents(b), was - 100); must(await change(b, [on], { show: 'idle' }), 201); const l = (await jobs()).filter((y) => y.todo.presence); await report([{ job: l[0].job, ok: false, why: 'made-up reason' }]); assert.equal(await cents(b), was - 100); assert.equal((await groups(b))[1].presence.show, 'online'); await sound();
});

test('stopping, and not having the money: they go offline and stay in the server', async () => {
  let b = await someone(300); const o = await add(b, 'online'), end = (await groups(b))[0].month.at; let r = must(await b.post(`/orders/${o.id}/renew`, { on: false }), 200).body.renews; assert.deepEqual([r.state, r.at], ['stopped', end]); assert.equal(must(await b.post(`/orders/${o.id}/renew`, { on: true }), 200).body.renews.state, 'on'); must(await b.post(`/orders/${o.id}/renew`, { on: false }), 200);
  b = await later(32 * DAY, b); assert.deepEqual(await months(), { ...NONE, off: 1 }); const g = (await groups(b))[0]; assert.deepEqual([g.presence, g.month, g.members, g.changing], [{ show: 'offline' }, null, 100, true]); const [j] = await finish(); assert.equal(j.todo.presence.show, 'offline'); assert.equal(await cents(b), 200); assert.ok(!t.inbox(b.email).some((m) => /server members (are|need)/.test(m.subject)), 'they stopped it themselves');
  // back online, then no money: told once, a week, and offline
  must(await change(b, [o], ALL, { total_cents: 200 }), 201); await finish(); assert.equal(await cents(b), 0); b = await later(32 * DAY, b); assert.deepEqual(await months(), { ...NONE, waiting: 1 }); assert.deepEqual(await months(), { ...NONE, waiting: 1 }); assert.equal(t.inbox(b.email).filter((m) => m.subject === 'Your server members need more balance').length, 1); assert.equal((await groups(b))[0].presence.show, 'online');
  b = await later(8 * DAY, b); assert.deepEqual(await months(), { ...NONE, off: 1 }); assert.equal(t.letter(b.email).subject, 'Your server members are offline'); assert.equal((await groups(b))[0].presence.show, 'offline'); await finish(); await sound();
});

test('a presence that makes no sense is refused, and says why', async () => {
  const b = await someone(1000), o = await add(b, 'online'), day = (slots) => ({ show: 'online', hours: { zone: 'own', slots } }), had = await cents(b);
  for (const [p, say] of [[{ show: 'asleep' }, /Choose a status/], [{ show: 'dynamic', between: ['online'], every: [60, 60] }, /at least two/], [{ show: 'dynamic', between: ['online', 'idle'], every: [180, 60] }, /every 1 hour/], [{ show: 'dynamic', between: ['online', 'idle'], every: [30, 60] }, /every 1 hour/], [{ show: 'dynamic', between: ['online', 'idle'], every: [90, 120] }, /whole hours/], [day([]), /between 1 and 20/], [day([{ days: [], from: '09:00', to: '10:00' }]), /at least one day/], [day([{ days: [1], from: '09:00', to: '09:30' }]), /at least an hour long/], [day([{ days: [1], from: '09:00', to: '12:00' }, { days: [1], from: '12:20', to: '15:00' }]), /hour between times on Monday/], [day([{ days: [7], from: '20:00', to: '23:45' }, { days: [1], from: '00:00', to: '03:00' }]), /hour between times on Sunday/], [day([{ days: [1, 2], from: '09:00', to: '08:30' }]), /hour between times on Tuesday/], [day([{ days: [1], from: '9', to: '10:00' }]), /written like/],
    [day([{ days: [1, 2], from: '09:00', to: '12:00' }, { days: [2], from: '11:00', to: '13:00' }]), /^Tuesday has two times/], [day([{ days: [7], from: '22:00', to: '03:00' }, { days: [1], from: '02:00', to: '04:00' }]), /^Monday has two times/], [{ show: 'online', hours: { zone: 'Mars/Base', slots: [{ days: [1], from: '09:00', to: '10:00' }] } }, /time zone/], [{ show: 'online', text: { mode: 'own', lines: ['x'.repeat(129)] } }, /128/], [{ show: 'online', secret: 1 }, /not valid/]]) { const r = await change(b, [o], p); assert.equal(r.status, 400, JSON.stringify(p)); assert.match(r.body.error.message, say); }
  must(await change(b, [o], day([{ days: [1], from: '09:00', to: '12:00' }, { days: [1], from: '12:00', to: '13:00' }, { days: [6, 7], from: '00:00', to: '00:00' }]), { total_cents: 125 }), 201); assert.equal(await cents(b), had - 125); await finish();
  // still joining: not yet
  const late = must(await b.post('/discord/orders/online_members', { target: 'discord.gg/slow', quantity: 100, spread: '7d' }), 201).body, [j] = await jobs(); await report([{ job: j.job, sent: 40 }]); assert.equal((await change(b, [late], ALL)).error, 'still_joining'); assert.equal((await groups(b))[0].joining, true); await report([{ job: j.job, ok: true, sent: 100 }]);
});

test('who joined is listed with the server, and nothing of ours', async () => {
  const [l] = [await stock(3, 'action')], b = await someone(1000), other = await someone(0), o = must(await b.post('/discord/orders/online_members', { target: 'discord.gg/lagoon', quantity: 10, spread: '1d' }), 201).body, [j] = (await jobs()).filter((x) => x.todo.online_members); await report([{ job: j.job, ok: true, sent: 10, by: l.map((x) => ({ uuid: x.uuid })) }]);
  const r = must(await b.get('/discord/members'), 200).body; assert.equal(r.total, 3); assert.deepEqual(Object.keys(r.members[0]).sort(), ['avatar_url', 'display_name', 'id', 'joined_at', 'order', 'server', 'show', 'username']); assert.equal(r.members[0].server, 'discord.gg/lagoon'); assert.equal(r.members[0].show, 'online'); assert.doesNotMatch(JSON.stringify(r), /acc_|made-up|pw-/);
  assert.equal((await b.get('/discord/members?q=' + l[0].username)).body.total, 1); assert.equal((await b.get('/discord/members?q=lagoon&per_page=2')).body.members.length, 2); assert.equal((await b.get('/discord/members?order=' + o.id)).body.total, 3); assert.equal((await other.get('/discord/members')).body.total, 0); assert.equal((await b.get('/me')).body.platforms.find((p) => p.id === 'discord').accounts, 0, 'they are not accounts of theirs');
});

test('a Discord login is a username and password, and an order can be customized as a whole', async () => {
  await stock(20); const b = await someone(1000), o = must(await b.post('/discord/orders/accounts', { quantity: 10, location: null }), 201).body, two = must(await b.post('/discord/orders/accounts', { quantity: 10, location: null }), 201).body;
  const l = must(await b.get(`/discord/accounts?order=${o.id}&per_page=100`), 200).body; assert.equal(l.total, 10); const a = l.accounts[0], n = a.username.split('_')[1]; assert.deepEqual((await b.get(`/discord/accounts/${a.id}/cookie`)).body, { login: `${a.username}:pw-${n}` });
  const txt = await b.get(`/orders/${o.id}/cookies?format=txt`), csv = await b.get(`/orders/${o.id}/cookies?format=csv`); assert.ok(String(txt.raw).includes(`${a.username}:pw-${n}\n`)); assert.doesNotMatch(String(txt.raw) + csv.raw, /made-up/); assert.match(String(csv.raw), /^display_name,username,city,country,password/);
  assert.equal((await b.get(`/discord/accounts/${a.id}/logs`)).body.logs.some((x) => x.message.startsWith('Login downloaded')), true); await t.sql("UPDATE prices SET cents = 1, selling = true WHERE id = 'discord.bio'");
  const cz = { account_ids: [], all: true, avatar: 'keep', display_name: { mode: 'keep', value: null }, bio: 'Hi', rotate: false }, r = must(await b.post('/discord/orders/customize', { ...cz, order: o.id, total_cents: 10 }), 201).body; assert.equal(r.quantity, 10); assert.equal((await b.post('/discord/orders/customize', { ...cz, order: 'ord_nothere1' })).status, 404); assert.equal((await b.get(`/orders/${r.id}/accounts?per_page=100`)).body.accounts.every((x) => l.accounts.some((y) => y.id === x.id)), true); assert.ok(two.id); await sound();
});

test('a member in the servers of two customers: each sees and changes only what is theirs, and a clash is named to the tool', async () => {
  const l = await stock(4, 'action'), a = await someone(5000), b = await someone(5000), who = (i) => ({ username: l[i].username }), join = async (c, server, by) => { const o = must(await c.post('/discord/orders/online_members', { target: server, quantity: 10, spread: '1d' }), 201).body, [j] = (await jobs()).filter((x) => x.todo.online_members); await report([{ job: j.job, ok: true, sent: 10, by }]); return o; };
  const A = await join(a, 'discord.gg/harbour', [who(0), who(1)]), B = await join(b, 'discord.gg/orchard', [who(1), who(2)]), seen = async (c) => (await c.get('/discord/members')).body, had = [await cents(a), await cents(b)];
  must(await change(a, [A], { show: 'idle', text: { mode: 'own', lines: ['only for a'] } }), 201); assert.equal((await change(b, [A], ALL)).status, 404, "nobody changes somebody else's");
  // the one they share shows something else for b: the tool is told which, and what it is for a only
  const [j] = (await jobs()).filter((x) => x.todo.presence); assert.deepEqual(j.todo.presence.clashes, [{ order: A.id, uuid: l[1].uuid, username: l[1].username }]);
  await report([{ job: j.job, ok: true, sent: 10, swaps: [{ order: A.id, out: who(1), in: who(3) }, { order: B.id, out: who(2), in: who(0) }, { order: A.id, out: who(0), in: { username: 'nobody_we_have' } }] }]);
  const x = await seen(a), y = await seen(b); assert.deepEqual(x.members.map((m) => [m.username, m.server, m.show]).sort(), [[l[0].username, 'discord.gg/harbour', 'idle'], [l[3].username, 'discord.gg/harbour', 'idle']]); assert.deepEqual(y.members.map((m) => [m.username, m.server, m.show]).sort(), [[l[1].username, 'discord.gg/orchard', 'online'], [l[2].username, 'discord.gg/orchard', 'online']]);
  assert.deepEqual((await groups(b)).map((g) => [g.order, g.presence, g.changing]), [[B.id, { show: 'online' }, false]]); assert.equal(await cents(b), had[1], 'and only a paid'); assert.equal(await cents(a), had[0] - 15); assert.doesNotMatch(JSON.stringify([y, await groups(b), (await b.get('/orders')).body, (await b.get('/discord/actions?per_page=20')).body]), /harbour|only for a|clash|shared/);
  // the same account asked for the same thing by both is no clash
  const C = await join(b, 'discord.gg/meadow', [who(0)]); must(await change(b, [C], { show: 'idle', text: { mode: 'own', lines: ['only for a'] } }), 201); const [k] = (await jobs()).filter((z) => z.todo.presence); assert.equal(k.todo.presence.clashes, undefined); await report([{ job: k.job, ok: true, sent: 10 }]); await sound();
});

test('an admin sets every price of it, what is off is not to be had, and nobody pays one they did not see', async () => {
  const b = await someone(5000), o = await add(b, 'offline', 200), set = async (id, x) => must(await admin.post('/admin/prices', { id: 'discord.' + id, ...x }), 200), pay = async (p) => { const had = await cents(b); must(await change(b, [o], p), 201); await finish(); return had - (await cents(b)); }, text = { mode: 'ours' }, hours = { zone: 'own', slots: [{ days: [1], from: '09:00', to: '12:00' }] };
  try {
    await set('presence', { cents: 3 }); await set('presence_text', { cents: 2 }); await set('presence_hours', { cents: 1 }); await set('online_members', { cents: 300 }); assert.deepEqual((await b.get('/discord/catalog')).body.pricing.presence_cents_per_member, { change: 3, text: 2, hours: 1 });
    assert.equal(await pay({ show: 'online' }), 600 + 600, 'a change, and a first month at the price of now'); assert.equal(await pay({ show: 'online', text }), 1000); assert.equal(await pay({ show: 'idle', text, hours }), 1200); assert.equal((await groups(b))[0].month.cents, 600);
    await set('presence', { cents: 5 }); assert.equal((await change(b, [o], ALL, { total_cents: 600 })).error, 'price_changed'); await set('presence_text', { selling: false }); assert.equal((await change(b, [o], { show: 'online', text })).error, 'not_for_sale'); assert.equal((await b.get('/discord/catalog')).body.pricing.presence_cents_per_member.text, null);
    await set('presence', { cents: 0 }); assert.equal(await pay({ show: 'online' }), 0, 'free is a price too'); await set('presence', { selling: false }); assert.equal((await change(b, [o], ALL)).error, 'not_for_sale'); await sound();
  } finally { for (const [id, c] of [['presence', 1], ['presence_text', 0.5], ['presence_hours', 0.25], ['online_members', 100]]) await set(id, { cents: c, selling: true }); }
});
