// Every platform is bought from in the same way, and what an admin has switched on is what decides which are open.
// Nothing here reaches Discord or Instagram, and no account in it is real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { must, start } from './kit.js';

let t, admin;
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });

let last = 0;
const stock = async (platform, n, city = 'Reno', country = 'US') => { const from = last; last += n; must(await admin.post('/admin/upload', { platform, accounts: Array.from({ length: n }, (_, i) => ({ [platform === 'discord' ? 'token' : 'cookie']: `made-up-${platform}-${from + i}`, username: `${platform}_${from + i}`, password: 'made-up', city, country })) }), 200); await t.handle.app.idle(); };
const someone = async (cents = 5000) => { const b = await t.signup(); must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200); return b; };
const set = async (id, o) => must(await admin.post('/admin/prices', { id, ...o }), 200).body, balance = async (b) => (await b.get('/me')).body.balance_cents;
const open = async (b) => (await b.get('/me')).body.platforms.filter((p) => p.open).map((p) => p.id), RENO = { country_code: 'us', city: 'Reno' };
const buy = (b, platform, quantity, location = null, o = {}) => b.post(`/${platform}/orders/accounts`, { quantity, location, ...o }), send = (b, platform, what, target, o = {}) => b.post(`/${platform}/orders/${what}`, { target, quantity: 200, spread: '3d', ...o });

test('what is switched on is what decides which platforms are open', async () => {
  const b = await someone(); assert.deepEqual(await open(b), ['roblox', 'discord']);
  assert.equal((await send(b, 'instagram', 'likes', 'https://www.instagram.com/p/Cxyz123abc/')).error, 'not_for_sale'); await stock('instagram', 20); assert.equal((await buy(b, 'instagram', 10)).error, 'not_for_sale');
  // one switch is enough, and everything has a price already
  const all = must(await admin.get('/admin/prices'), 200).body.prices; assert.ok(all.every((p) => p.cents > 0)); await set('instagram.likes', { selling: true }); assert.deepEqual(await open(b), ['roblox', 'discord', 'instagram']);
  assert.deepEqual((await b.get('/me')).body.platforms[2].selling, ['likes']); const cat = must(await b.get('/instagram/catalog'), 200).body; assert.equal(cat.pricing.likes_cents_per_100, 100); assert.equal(cat.pricing.account_cents, null); assert.deepEqual(Object.keys(cat.limits), ['accounts', 'likes', 'followers', 'comments', 'views']);
  // whoever has something there still gets to it once it is off, and nobody else does
  const o = must(await send(b, 'instagram', 'likes', 'https://www.instagram.com/p/Cxyz123abc/?igsh=x'), 201).body; assert.equal(o.title, '200 likes on instagram.com/p/Cxyz123abc'); assert.equal(o.total_cents, 200); assert.equal(o.platform, 'instagram');
  await set('instagram.likes', { selling: false }); assert.deepEqual(await open(b), ['roblox', 'discord', 'instagram']); assert.deepEqual(await open(await someone()), ['roblox', 'discord']);
});

test('accounts of each platform are bought, listed and changed on their own', async () => {
  await stock('discord', 30); await stock('roblox', 10); const b = await someone();
  const o = must(await buy(b, 'discord', 20, RENO, { total_cents: 40, profile: { avatar: false } }), 201).body; assert.equal(o.platform, 'discord'); assert.equal(o.status, 'delivered'); assert.equal(await balance(b), 4960);
  const l = must(await b.get('/discord/accounts'), 200).body; assert.equal(l.total, 20); assert.ok(l.accounts.every((a) => a.username.startsWith('discord_'))); assert.equal((await b.get('/roblox/accounts')).body.total, 0); assert.equal((await b.get('/discord/catalog')).body.locations[0].cities[0].stock, 10);
  // one of theirs is only found where it belongs
  const id = l.accounts[0].id; assert.equal((await b.get(`/discord/accounts/${id}`)).status, 200); for (const path of ['', '/logs', '/cookie']) assert.equal((await b.get(`/roblox/accounts/${id}${path}`)).status, 404); assert.match((await b.get(`/discord/accounts/${id}/cookie`)).body.login, /^discord_\d+:made-up$/);
  const file = await b.get('/discord/accounts/export?format=csv'); assert.equal(file.raw.toString().trim().split('\r\n').length, 21); assert.match(file.headers.get('content-disposition'), /discord-accounts\.csv/); assert.equal((await b.get(`/orders/${o.id}/cookies`)).raw.toString().trim().split('\r\n').length, 21);
  assert.equal((await b.get('/discord/accounts/places')).body.places[0].name, 'United States');
  const cz = (p) => b.post(`/${p}/orders/customize`, { account_ids: [], all: true, avatar: 'randomize', display_name: { mode: 'keep', value: null }, bio: null, rotate: false }); assert.equal((await cz('roblox')).status, 404); const c = must(await cz('discord'), 201).body; assert.equal(c.quantity, 20); assert.equal(c.platform, 'discord');
  const jobs = await t.handle.app.jobsOut(new Date(t.time)); assert.ok(jobs.some((j) => j.platform === 'instagram' && j.todo.likes.target === 'instagram.com/p/Cxyz123abc')); assert.equal(jobs.filter((j) => j.platform === 'discord' && 'avatar' in j.todo).length, 20); await t.handle.app.jobsIn(jobs.map((j) => ({ job: j.job, ok: true })), new Date(t.time));
  // the lists are one platform's, or everything
  assert.equal((await b.get('/orders?platform=discord')).body.total, 2); assert.equal((await b.get('/orders?platform=roblox')).body.total, 0); assert.equal((await b.get('/orders')).body.total, 2);
  // the same key is one order, on one platform
  const key = 'k'.repeat(20); must(await buy(b, 'roblox', 10, null, { key }), 201); assert.equal((await buy(b, 'discord', 10, null, { key })).error, 'key_used');
});

test('a waitlist is filled from its own platform', async () => {
  const b = await someone(), OSLO = { country_code: 'no', city: 'Oslo' }; await stock('discord', 5, 'Oslo', 'NO'); await stock('roblox', 50, 'Oslo', 'NO');
  const o = must(await buy(b, 'discord', 15, OSLO, { waitlist: true }), 201).body; assert.equal(o.status, 'waitlist'); await t.handle.app.fill(new Date(t.time)); const see = async () => (await b.get('/orders/' + o.id)).body; assert.equal((await see()).status, 'waitlist'); assert.match((await see()).message, /5 of 15/);
  await set('discord.accounts', { selling: false }); await stock('discord', 20, 'Oslo', 'NO'); assert.equal((await see()).status, 'waitlist'); must(await buy(b, 'roblox', 10, OSLO), 201);
  await set('discord.accounts', { selling: true }); await t.handle.app.idle(); assert.equal((await see()).status, 'delivered'); assert.equal((await b.get('/discord/accounts')).body.total, 15); assert.equal((await b.get('/roblox/accounts')).body.total, 10);
});

test('each action goes to the kind of thing it is for', async () => {
  for (const k of ['likes', 'followers', 'comments', 'views']) await set('instagram.' + k, { selling: true }); const b = await someone(20000);
  const to = async (p, what, target) => { const r = await send(b, p, what, target); return r.status === 201 ? r.body.target : r.error; };
  for (const [p, what, target, is] of [['discord', 'online_members', 'https://discord.gg/AbC123', 'discord.gg/AbC123'], ['discord', 'offline_members', 'discord.com/invite/some-server?event=1', 'discord.gg/some-server'], ['discord', 'online_members', 'my server', 'bad_target'], ['discord', 'online_members', 'https://discord.com/channels/1/2', 'bad_target'],
    ['instagram', 'followers', '@reef.studio', 'reef.studio'], ['instagram', 'followers', 'https://www.instagram.com/reef.studio/?hl=en', 'reef.studio'], ['instagram', 'followers', 'https://www.instagram.com/p/Cxyz123abc/', 'bad_target'], ['instagram', 'followers', 'reef studio', 'bad_target'],
    ['instagram', 'likes', 'instagram.com/reel/Cxyz_12-abc', 'instagram.com/reel/Cxyz_12-abc'], ['instagram', 'comments', 'https://www.instagram.com/reef.studio/p/Cxyz123abc/', 'instagram.com/p/Cxyz123abc'], ['instagram', 'views', 'https://instagram.com/reels/Cxyz123abc/', 'instagram.com/reel/Cxyz123abc'], ['instagram', 'likes', '@reef.studio', 'bad_target'], ['instagram', 'likes', 'https://example.com/instagram.com/p/Cxyz123abc', 'bad_target']]) assert.equal(await to(p, what, target), is, target);
  assert.equal((await send(b, 'discord', 'likes', 'x')).status, 404); assert.equal((await send(b, 'roblox', 'online_members', 'discord.gg/AbC123')).status, 404);
  const l = (await b.get('/orders?platform=instagram')).body.orders; assert.ok(l.some((o) => o.title === '200 followers to @reef.studio')); assert.ok((await b.get('/orders?platform=discord')).body.orders.some((o) => o.title === '200 online members to discord.gg/AbC123'));
});

test('the newest actions say who it was only where the platform does, and nothing at all otherwise', async () => {
  for (const k of ['likes', 'views', 'comments', 'followers']) await set('instagram.' + k, { selling: true }); const b = await someone(20000), o = await someone(20000), feed = async (p, who = b) => must(await who.get(`/${p}/actions?per_page=20`), 200).body.actions;
  await t.handle.app.jobsIn((await t.handle.app.jobsOut(new Date(t.time))).map((j) => ({ job: j.job, ok: true })), new Date(t.time)); // from before
  const up = async (platform, name, n) => must(await admin.post('/admin/upload', { platform, purpose: 'action', accounts: Array.from({ length: n }, (_, i) => ({ [platform === 'discord' ? 'token' : 'cookie']: `made-up-act-${name}-${i}`, username: `${name}_${i}`, city: 'Reno', country: 'US', ...(platform === 'roblox' ? { roblox_id: 8810000000 + i } : {}) })) }), 200);
  await up('instagram', 'heartfern', 6); await up('discord', 'tidemember', 3); await up('roblox', 'gamefan', 4); assert.deepEqual(await feed('instagram'), []);
  const sent = async (p, what, target, by) => { const r = must(await (what === 'game_likes' ? b.post('/roblox/orders/game_likes', { place: '4829105', quantity: 200, spread: '1d' }) : send(b, p, what, target)), 201).body, j = (await t.handle.app.jobsOut(new Date(t.time))).find((x) => x.todo[what]); t.tick(60_000); await t.handle.app.jobsIn([{ job: j.job, sent: by.length, by }], new Date(t.time)); return { r, j }; };
  const P = 'instagram.com/p/Cxyz123abc', likes = await sent('instagram', 'likes', P, [{ username: '@Heartfern_0' }, { username: 'heartfern_1' }, { username: 'nobody_we_have' }]), views = await sent('instagram', 'views', P, [{ username: 'heartfern_2' }, { username: 'heartfern_3' }]);
  await sent('discord', 'online_members', 'discord.gg/AbC123', [{ username: 'tidemember_1' }]); await sent('roblox', 'game_likes', '', [{ roblox_id: 8810000001 }, { roblox_id: 8810000002 }]); await sent('roblox', 'followers', 'builderman', [{ roblox_id: 8810000003 }]);
  const ig = await feed('instagram'); assert.equal(ig.length, 4); assert.deepEqual(ig.map((a) => a.type).sort(), ['likes', 'likes', 'views', 'views']); assert.deepEqual(ig.filter((a) => a.type === 'likes').map((a) => a.account.username).sort(), ['heartfern_0', 'heartfern_1']); assert.ok(ig.filter((a) => a.type === 'views').every((a) => a.account === null && a.order === views.r.id && a.target === P && a.at.endsWith(':00Z')));
  // of a hidden one there is nothing: no name, no id of ours, no picture
  const raw = JSON.stringify(ig); assert.doesNotMatch(raw, /heartfern_[23]/); for (const r of await t.sql("SELECT id, uuid, num FROM accounts WHERE username IN ('heartfern_2', 'heartfern_3')")) { assert.ok(!raw.includes(r.id)); assert.ok(!r.uuid || !raw.includes(r.uuid)); } assert.deepEqual(Object.keys(ig.find((a) => a.type === 'views')).sort(), ['account', 'at', 'id', 'order', 'target', 'type']); assert.equal(new Set(ig.map((a) => a.id)).size, 4);
  assert.equal((await feed('discord'))[0].account.username, 'tidemember_1'); const rb = await feed('roblox'); assert.equal(rb.find((a) => a.type === 'followers').account.username, 'gamefan_3'); assert.ok(rb.filter((a) => a.type === 'game_likes').every((a) => a.account === null)); assert.equal(rb.length, 3); assert.doesNotMatch(JSON.stringify(rb), /gamefan_[12]/);
  // said twice is once, and the rest comes with the next word
  await t.handle.app.jobsIn([{ job: likes.j.job, sent: 3, by: [{ username: 'heartfern_1' }, { username: 'heartfern_4' }] }], new Date(t.time)); assert.equal((await feed('instagram')).filter((a) => a.type === 'likes').length, 3);
  // what they bought is there too, in full, a few of each purchase. Nobody else sees any of it
  await stock('instagram', 10); await set('instagram.accounts', { selling: true }); t.tick(60_000); must(await buy(b, 'instagram', 10), 201); const all = await feed('instagram'), mine = all.filter((a) => a.type === 'accounts'); assert.equal(mine.length, 3); assert.equal(all[0].type, 'accounts'); assert.match(mine[0].account.id, /^acc_/); assert.equal(mine[0].account.location.city, 'Reno'); assert.equal((await b.get('/instagram/accounts/' + mine[0].account.id)).status, 200); assert.deepEqual(await feed('instagram', o), []);
  // one that has become a customer's own is never named to someone else
  await t.sql("UPDATE accounts SET owner_id = $1, status = 'delivered', delivered_at = now() WHERE username = 'heartfern_0'", [o.id]); assert.doesNotMatch(JSON.stringify(await feed('instagram')), /heartfern_0/); await t.handle.app.jobsIn([{ job: likes.j.job, sent: 4, by: [{ username: mine[0].account.username }] }], new Date(t.time)); assert.equal((await feed('instagram')).filter((a) => a.type === 'likes').length, 3);
});
