// Accounts by where they are, found by name, and the ones that stopped working. Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, n = 0;
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });
const line = (city, country, o = {}) => { n++; return { cookie: 'made-up-place-' + n, roblox_id: 8400000000 + n, uuid: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, username: 'KelpOtter' + n, display_name: 'Otter ' + n, country, city, outcome: 'success', utc_last_activity: '2026-12-01T10:00:00Z', ...o }; };
const put = async (accounts, o = {}) => must(await admin.post('/admin/upload', { platform: 'roblox', accounts, ...o }), 200).body, some = (k, ...a) => Array.from({ length: k }, () => line(...a));
const list = async (q = '') => must(await admin.get('/admin/accounts?platform=roblox&purpose=sale&status=available&' + q), 200).body, cities = (r) => r.accounts.map((a) => a.city), names = (r) => r.accounts.map((a) => a.username);
const someone = async (cents = 1000) => { const b = await t.signup(); must(await admin.post(`/admin/users/${b.id}/balance`, { cents }), 200); return b; }, buy = async (b, quantity, country_code = null, city = null, o = {}) => must(await b.post('/roblox/orders/accounts', { quantity, location: country_code && { country_code, city }, ...o }), 201).body;
const runs = (l) => l.filter((x, i) => x !== l[i - 1]);

test('an admin sees where they are, and lists one place, or goes along all of them', async () => {
  const l = [...some(60, 'Berlin', 'DE'), ...some(3, 'Zurich', 'CH'), ...some(20, 'Reno', 'US'), ...some(30, 'Austin', 'US'), ...some(2, null, 'US'), ...some(4, null, null)]; await put(l); await put(some(5, 'Berlin', 'DE'), { purpose: 'action' });
  let r = await list('places=1'); assert.equal(r.total, 119); assert.deepEqual(r.places, [{ code: 'de', name: 'Germany', n: 60, cities: [{ name: 'Berlin', n: 60 }] }, { code: 'us', name: 'United States', n: 52, cities: [{ name: 'Austin', n: 30 }, { name: 'Reno', n: 20 }] }, { code: 'ch', name: 'Switzerland', n: 3, cities: [{ name: 'Zurich', n: 3 }] }]); assert.ok(!('places' in await list()), 'only when asked');
  r = await list('country=us'); assert.equal(r.total, 52); assert.equal(r.accounts.length, 50); assert.deepEqual(runs(cities(r)), [null, 'Austin', 'Reno'], 'the newest first');
  r = await list('country=us&page=2&after=' + r.accounts.at(-1).id); assert.equal(r.accounts.length, 2); assert.equal((await list('country=us&page=2')).accounts[0].id, r.accounts[0].id, 'counted to, or gone on to: the same');
  r = await list('country=us&city=Reno&sort=oldest'); assert.deepEqual([r.total, names(r)[0]], [20, l[63].username]); assert.equal((await list('country=de&city=Reno')).total, 0); assert.equal((await list('city=Reno')).total, 119, 'a city needs its country');
  // Germany, Switzerland, United States: by name, not by code. The ones with no place are last
  const a = await list('sort=place'), b = await list('sort=place&page=2'), c = await list('sort=place&page=3'), all = [a, b, c].flatMap((x) => x.accounts); assert.equal(all.length, 119); assert.equal(new Set(all.map((x) => x.id)).size, 119); assert.deepEqual(runs(all.map((x) => `${x.country} ${x.city}`)), ['de Berlin', 'ch Zurich', 'us Austin', 'us Reno', 'us null', 'null null']); assert.equal(names(a)[0], l[59].username, 'in one place, the newest first');
  assert.deepEqual(names(await list('sort=oldest')).slice(0, 2), [l[0].username, l[1].username]);
  const act = must(await admin.get('/admin/accounts?platform=roblox&purpose=action&status=available&country=de&places=1'), 200).body; assert.deepEqual([act.total, act.places.length], [5, 1]);
});

test('one is found by the start of its name, its Roblox ID or its own id, in whichever pool it is', async () => {
  const x = line('Oslo', 'NO', { username: 'Walrus_Tide' }), y = line('Oslo', 'NO', { username: 'walrusreef' }), z = line('Bergen', 'NO', { username: 'WalrusSky' }); await put([x, z]); await put([y], { purpose: 'action' });
  let r = await list('q=@WALRUS&places=1'); assert.deepEqual(names(r), ['WalrusSky', 'Walrus_Tide']); assert.deepEqual([r.total, r.counts.sale.available, r.counts.action.available, r.counts.sale.sold], [2, 2, 1, 0]); assert.deepEqual(r.places.map((p) => [p.code, p.n]), [['no', 2]]);
  assert.deepEqual(names(await list('q=walrus_')), ['Walrus_Tide'], 'an underscore is only an underscore'); assert.equal((await list('q=%25')).total, 0); assert.deepEqual(names(await list('q=walrus&sort=place')), ['WalrusSky', 'Walrus_Tide']); assert.deepEqual(names(await list('q=walrus&country=no&city=Oslo')), ['Walrus_Tide']);
  r = await list('q=' + x.roblox_id); assert.deepEqual(names(r), ['Walrus_Tide']); assert.deepEqual(names(await list('q=' + r.accounts[0].id)), ['Walrus_Tide']); assert.equal((await list('q=nobody')).total, 0);
  for (const q of ["q=x' OR 1=1--", 'country=zz', 'country=constructor', 'sort=__proto__', "country=us&city=x'; DROP TABLE accounts"]) assert.equal((await admin.get('/admin/accounts?platform=roblox&' + q)).status, 200, q);
});

test('a customer sorts and narrows their own by place, and nobody else\'s', async () => {
  const b = await someone(), o = await someone(); await buy(b, 12, 'us', 'Austin'); t.tick(1000); await buy(b, 10, 'us', 'Reno'); t.tick(1000); await buy(b, 20, 'de'); await buy(o, 10, 'us', 'Reno'); const mine = async (q = '', who = b) => must(await who.get('/roblox/accounts?per_page=100&' + q), 200).body, at = (r) => runs(r.accounts.map((a) => a.location.city));
  const p = must(await b.get('/roblox/accounts/places'), 200).body; assert.equal(p.total, 42); assert.deepEqual(p.places.map((x) => [x.name, x.n, x.cities.map((c) => c.name + ' ' + c.n)]), [['United States', 22, ['Austin 12', 'Reno 10']], ['Germany', 20, ['Berlin 20']]]);
  assert.deepEqual(at(await mine('sort=place')), ['Berlin', 'Austin', 'Reno']); assert.equal((await mine('country=us')).total, 22); let r = await mine('country=us&city=Reno'); assert.deepEqual([r.total, at(r)], [10, ['Reno']]); assert.equal((await mine('country=ch')).total, 0);
  r = await mine('sort=name'); const dn = r.accounts.map((a) => a.display_name.toLowerCase()); assert.equal(dn.length, 42); assert.ok(dn.every((x, i) => !i || (dn[i - 1] < x || dn[i - 1].localeCompare(x, 'en') <= 0)));
  assert.equal((await mine('sort=newest')).accounts[0].location.city, 'Berlin'); assert.equal((await mine('sort=oldest')).accounts[0].location.city, 'Austin');
  const one = (await mine('country=us&city=Reno')).accounts[0]; const s = must(await b.get('/roblox/accounts/places?q=' + one.username), 200).body; assert.ok(s.total >= 1 && s.places[0].name === 'United States');
  const csv = await b.get('/roblox/accounts/export?format=csv&country=us&city=Austin&sort=place'); assert.equal(csv.status, 200); const rows = csv.raw.toString().trim().split('\r\n'); assert.equal(rows.length, 13); assert.ok(rows.slice(1).every((x) => /Austin/.test(x)));
  assert.equal((await t.browser().get('/roblox/accounts/places')).status, 401);
});

test('everything in a place is changed in one order', async () => {
  const b = await someone(); await buy(b, 10, 'us', 'Austin'); await buy(b, 10, 'de'); const cz = (o) => b.post('/roblox/orders/customize', { account_ids: [], all: true, avatar: 'randomize', display_name: { mode: 'keep', value: null }, bio: null, rotate: false, ...o });
  const o = must(await cz({ location: { country_code: 'us', city: 'Austin' } }), 201).body; assert.equal(o.quantity, 10); const got = must(await b.get(`/orders/${o.id}/accounts?per_page=50`), 200).body; assert.ok(got.accounts.length === 10 && got.accounts.every((a) => a.location.city === 'Austin'));
  assert.equal(must(await cz({ location: { country_code: 'de', city: null } }), 201).body.quantity, 10); assert.equal((await cz({ location: { country_code: 'fr', city: null } })).status, 404); assert.equal(must(await cz({}), 201).body.quantity, 20);
});

test('one that stopped working is off sale at once, and an older file does not bring it back', async () => {
  const l = some(6, 'Lyon', 'FR'); await put(l); const b = await someone(), stock = async () => (await b.get('/roblox/catalog')).body.locations.find((x) => x.code === 'fr')?.cities.find((c) => c.name === 'Lyon')?.stock ?? 0; assert.equal(await stock(), 6);
  const dead = (x, o = {}) => ({ roblox_id: x.roblox_id, status: 'retired', reason: 'Cookie refused (401) from 192.0.2.9', utc_last_activity: '2026-12-05T10:00:00Z', ...o });
  let r = await put([dead(l[0]), dead(l[1]), { ...dead(l[2]), utc_last_activity: '2026-11-01T10:00:00Z' }, dead({ roblox_id: 999 })]); assert.deepEqual([r.retired, r.missing], [2, 1], 'older news than ours changes nothing'); assert.equal(await stock(), 4);
  r = must(await admin.get('/admin/accounts?platform=roblox&status=retired&places=1'), 200).body; assert.equal(r.total, 2); assert.equal(r.accounts[0].status, 'retired'); assert.equal(r.accounts[0].retired_why, 'Cookie refused (401) from an IP'); assert.ok(r.accounts[0].retired_at); assert.equal(r.places[0].name, 'France'); assert.equal((await admin.get('/admin/accounts/summary')).body.roblox.sale.retired, 2);
  assert.equal((await admin.post(`/admin/accounts/${r.accounts[0].id}/purpose`, { purpose: 'action' })).error, 'retired'); assert.equal((await b.post('/roblox/orders/accounts', { quantity: 5, location: { country_code: 'fr', city: 'Lyon' } })).status, 400);
  assert.equal((await put(l)).retired, 0); assert.equal(await stock(), 4, 'the same old file again'); assert.equal((await put([{ ...l[0], status: 'live' }])).updated, 0); assert.equal(await stock(), 4, 'live, in a file from before');
  await put([{ ...l[0], status: 'live', utc_last_activity: '2026-12-09T10:00:00Z' }]); assert.equal(await stock(), 5, 'live again, on newer news');
  must(await admin.post(`/admin/accounts/${r.accounts.find((a) => a.username === l[1].username).id}/remove`, {}), 200); assert.equal((await admin.get('/admin/accounts?platform=roblox&status=retired')).body.total, 0);
});

test('one set aside for the waitlist that stops working is not handed over, and a sold one stays its owner\'s', async () => {
  const l = some(10, 'Fez', 'MA'), more = some(4, 'Fez', 'MA'); await put(l); const a = await someone(), b = await someone(); await buy(a, 10, 'ma', 'Fez'); const o = await buy(b, 12, 'ma', 'Fez', { waitlist: true }), at = async () => (await b.get('/orders/' + o.id)).body;
  await put(more); await t.handle.app.idle(); assert.equal((await t.sql("SELECT count(*)::int AS n FROM accounts WHERE status = 'kept'"))[0].n, 4);
  assert.equal((await put([{ roblox_id: more[0].roblox_id, status: 'retired', utc_last_activity: '2026-12-20T10:00:00Z' }])).retired, 1); await put(some(8, 'Fez', 'MA')); await t.handle.app.idle(); assert.equal((await at()).status, 'waitlist', 'eleven that work are not twelve');
  await put(some(1, 'Fez', 'MA')); await t.handle.app.idle(); assert.equal((await at()).status, 'delivered'); const got = (await b.get(`/orders/${o.id}/accounts?per_page=50`)).body.accounts; assert.equal(got.length, 12); assert.ok(!got.some((x) => x.username === more[0].username));
  assert.equal((await put([{ roblox_id: l[0].roblox_id, status: 'retired', utc_last_activity: '2026-12-20T10:00:00Z' }])).retired, 0); assert.equal((await a.get('/roblox/accounts')).body.total, 10);
});

test('a city has one point, from the files, and it is a city, not a street', async () => {
  const spot = (lat, lon, o = {}) => ({ lat, lon, ...o }), l = [...[[47.4235, -120.3103], [47.4201, -120.3222], [12, 40]].map(([a, b]) => line('Wenatchee', 'US', spot(a, b))), line('Graz', 'Austria', spot('47.0707', '15.4395')), line('Nowhere', 'US', spot(0, 0)), line('Odd', 'US', spot('x', 200)), line('Blank', 'US')]; await put(l);
  const cities = async () => Object.fromEntries((await list('places=1')).places.flatMap((p) => p.cities.map((c) => [p.code + ' ' + c.name, c.at]))); let c = await cities();
  assert.deepEqual(c['us Wenatchee'], [47.4, -120.3], 'the middle one, to a tenth of a degree'); assert.deepEqual(c['at Graz'], [47.1, 15.4], 'words are numbers, and Austria is a country'); for (const k of ['us Nowhere', 'us Odd', 'us Blank', 'us Reno']) assert.equal(c[k], undefined, k);
  await put([line('Wenatchee', 'US', spot(10, 10)), line('Blank', 'US', spot(35.5, -97.5))]); c = await cities(); assert.deepEqual(c['us Wenatchee'], [47.4, -120.3], 'known, it stays'); assert.deepEqual(c['us Blank'], [35.5, -97.5]);
  await put(some(10, 'Reno', 'US')); const b = await someone(); await buy(b, 10, 'us', 'Reno'); await t.sql("INSERT INTO city_points VALUES ('us', 'Reno', 39.5296, -119.8138)"); const r = must(await b.get('/roblox/accounts/places'), 200); assert.deepEqual(r.body.places[0].cities, [{ name: 'Reno', n: 10, at: [39.5, -119.8] }]); assert.ok(!/39\.52/.test(JSON.stringify(r.body)));
});

test('a file can say any country by its name', async () => {
  await put([['Vienna', 'Austria'], ['Izmir', 'T\u00fcrkiye'], ['Ankara', 'Turkey'], ['Austin', 'USA'], ['Prague', 'Czech Republic'], ['Atlantis', 'Atlantis']].map(([c, k]) => line(c, k)));
  const p = (await list('places=1')).places, at = (n) => p.find((x) => x.cities.some((c) => c.name === n))?.name; assert.deepEqual(['Vienna', 'Izmir', 'Ankara', 'Austin', 'Prague', 'Atlantis'].map(at), ['Austria', 'Turkey', 'Turkey', 'United States', 'Czechia', undefined]);
});
