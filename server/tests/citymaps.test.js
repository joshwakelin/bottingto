// The small maps of cities: reading a map file, drawing from it, keeping them and giving them out. The world here is made up:
// a few squares of it, in a file written below in the same format as the real one.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict'; import zlib from 'node:zlib';
import { start, must } from './kit.js';
import { openMap, tileId, tileOf } from '../accounts/openmap.js'; import { drawCity } from '../accounts/citymaps.js'; import { readConfig } from '../accounts.js';

// ---- writing a map file
const num = (v) => { const o = []; while (v > 127) { o.push((v % 128) | 128); v = Math.floor(v / 128); } o.push(v); return Buffer.from(o); }, zig = (v) => (v < 0 ? -v * 2 - 1 : v * 2), field = (f, b) => Buffer.concat([num(f * 8 + 2), num(b.length), b]), whole = (f, v) => Buffer.concat([num(f * 8), num(v)]);
const layer = (name, feats) => { const keys = [], vals = [], at = (l, v) => (l.includes(v) ? l.indexOf(v) : l.push(v) - 1);
  const fs = feats.map(([type, is, lines]) => { let x = 0, y = 0; const g = [], go = (p) => { g.push(zig(p[0] - x), zig(p[1] - y)); [x, y] = p; }; for (const l of lines) { g.push(9); go(l[0]); if (l.length > 1) { g.push((l.length - 1) * 8 + 2); l.slice(1).forEach(go); } if (type === 3) g.push(15); } return field(2, Buffer.concat([field(2, Buffer.concat(Object.entries(is).flatMap(([k, v]) => [num(at(keys, k)), num(at(vals, v))]))), whole(3, type), field(4, Buffer.concat(g.map(num)))])); });
  return field(3, Buffer.concat([whole(15, 2), field(1, Buffer.from(name)), ...fs, ...keys.map((k) => field(3, Buffer.from(k))), ...vals.map((v) => field(4, typeof v === 'number' ? whole(4, v) : field(1, Buffer.from(v)))), whole(5, 4096)])); };
const folder = (l) => { let id = 0; const b = Buffer.concat([num(l.length), ...l.map((e) => { const d = e.id - id; id = e.id; return num(d); }), ...l.map((e) => num(e.run)), ...l.map((e) => num(e.size)), ...l.map((e) => num(e.at + 1))]); return zlib.gzipSync(b); };
// tiles: [[z, x, y, buffer]]. Half of them are behind a second folder, as in the real one
const file = (tiles) => { let at = 0; const l = tiles.map(([z, x, y, b]) => { const d = zlib.gzipSync(b), e = { id: tileId(z, x, y), run: 1, size: d.length, at, d }; at += d.length; return e; }).sort((a, b) => a.id - b.id), k = Math.ceil(l.length / 2), leaf = folder(l.slice(k)), top = folder([...l.slice(0, k), ...(l.length > k ? [{ id: l[k].id, run: 0, size: leaf.length, at: 0 }] : [])]), data = Buffer.concat(tiles.map(([z, x, y]) => l.find((e) => e.id === tileId(z, x, y)).d));
  const h = Buffer.alloc(127); h.write('PMTiles', 'latin1'); h[7] = 3; [[8, 127], [16, top.length], [40, 127 + top.length], [48, leaf.length], [56, 127 + top.length + leaf.length], [64, data.length]].forEach(([i, v]) => h.writeBigUInt64LE(BigInt(v), i)); h[97] = 2; h[98] = 2; h[99] = 1; h[101] = 15; return Buffer.concat([h, top, leaf, data]); };
const world = (lat, lon, z) => { const n = 2 ** z; return [(lon + 180) / 360 * n, (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * n]; };
// a made-up town at a place: a highway across it, two lanes of it, a street up and down, a lake on its east side and a park
const town = (name, lat, lon, rank = 13) => {
  const [a, b] = world(lat, lon, 9), out = [[9, Math.floor(a), Math.floor(b), layer('places', [[1, { kind: 'locality', name: name + ' (elsewhere)', population_rank: 14 }, [[[9, 9]]]], [1, { kind: 'locality', name: 'Ort', 'name:en': name, population_rank: rank }, [[[Math.round((a % 1) * 4096), Math.round((b % 1) * 4096)]]]]])]], z = rank >= 10 ? 11 : 12, [x, y] = world(lat, lon, z), X = Math.floor(x), Y = Math.floor(y), cx = Math.round((x % 1) * 4096), cy = Math.round((y % 1) * 4096);
  for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const at = (p, q) => [p - i * 4096, q - j * 4096], near = (v) => v > -80 && v < 4176, cut = (l) => l.map(([p, q]) => [Math.max(-80, Math.min(4176, p)), Math.max(-80, Math.min(4176, q))]); out.push([z, X + i, Y + j, Buffer.concat([
    layer('water', [[3, { kind: 'lake' }, [cut([at(cx + 900, -9000), at(9000, -9000), at(9000, 9000), at(cx + 900, 9000)])]]]), layer('landuse', [[3, { kind: 'park' }, [cut([at(cx - 900, cy - 900), at(cx - 300, cy - 900), at(cx - 300, cy - 300), at(cx - 900, cy - 300)])]], [3, { kind: 'residential' }, [cut([at(-9000, -9000), at(9000, -9000), at(9000, 9000), at(-9000, 9000)])]]]),
    layer('roads', [...[0, 12, 1200].filter((d) => near(at(0, cy + d)[1])).map((d) => [2, { kind: 'highway', kind_detail: 'motorway' }, [cut([at(-9000, cy + d), at(9000, cy + d)])]]), ...(near(at(cx, 0)[0]) ? [[2, { kind: 'major_road', kind_detail: 'secondary' }, [cut([at(cx, -9000), at(cx, 9000)])]], [2, { kind: 'highway', kind_detail: 'motorway_link' }, [[at(cx - 9, cy + 700), at(cx, cy + 200)]]]] : [])])])]); }
  return out;
};
const served = (buf, o = {}) => { const f = async (url, { headers }) => { f.asked.push([url, headers]); if (o.down) throw new Error('fetch failed'); const [a, b] = headers.range.slice(6).split('-').map(Number); if (o.whole) return new Response(buf, { status: 200 }); return new Response(buf.subarray(a, b + 1), { status: 206, headers: { etag: o.moves ? '"' + f.asked.length + '"' : '"one"' } }); }; f.asked = []; f.o = o; return f; };
const pieces = (d) => { let at; const out = []; for (const [, c, n] of d.matchAll(/([Mlq])([-\d. ]+)/g)) { const v = n.match(/-?[\d.]+/g).map(Number), to = c === 'M' ? v : [at[0] + v.at(-2), at[1] + v.at(-1)]; if (c !== 'M') out.push([at, to]); at = to; } return out; };
const bounds = (d) => { const ps = pieces(d).flat(), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };

test('squares are found in the file as its format says', async () => {
  assert.deepEqual([[0, 0, 0], [1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0], [2, 0, 0], [12, 3423, 1763]].map((t) => tileId(...t)), [0, 1, 2, 3, 4, 5, 19078479], 'the numbers in the format\'s own tests');
  const l = [[3, 1, 2], [3, 5, 5], [4, 0, 0], [4, 15, 15], [5, 9, 9]].map(([z, x, y], i) => [z, x, y, layer('water', [[2, { kind: 'n' + i, rank: 300 + i }, [[[0, 0], [4096, 2048], [-64, 4160]]]]])]), ask = served(file(l)), map = await openMap('https://maps.example/a.pmtiles', { ask });
  for (const [i, [z, x, y]] of l.entries()) { const t = await map.get(z, x, y, ['water']); assert.deepEqual([t.water[0].is.get('kind'), t.water[0].is.get('rank'), t.water[0].type, t.water[0].lines()], ['n' + i, 300 + i, 2, [[[0, 0], [1, 0.5], [-0.015625, 1.015625]]]]); }
  assert.equal(await map.get(3, 0, 0, ['water']), null); assert.equal(await map.get(4, 3, -1, ['water']), null); assert.equal(await map.get(16, 0, 0, ['water']), null); assert.deepEqual(await map.get(3, 1, 2, ['roads']), {}); assert.ok(ask.asked.every(([u, h]) => u === 'https://maps.example/a.pmtiles' && Object.keys(h).join() === 'range'), 'nothing goes out but which bytes');
});

test('what is not such a file, or is cut short or replaced, is refused', async () => {
  const good = file(town('Quartz Bay', 40, -100)), open = (b, o) => openMap('https://maps.example/a.pmtiles', { ask: served(b, o) });
  for (const b of [Buffer.alloc(127), Buffer.from('<html>'.repeat(40)), good.subarray(0, 100), good.subarray(0, 130)]) await assert.rejects(open(b)); await assert.rejects(open(good, { whole: true }), /answered 200/); await assert.rejects(open(good, { moves: true }), /replaced/);
  const huge = Buffer.from(good); huge.writeBigUInt64LE(2n ** 62n, 16); await assert.rejects(open(huge), /cannot be/); const bomb = Buffer.from(good), z = zlib.gzipSync(Buffer.alloc(60_000_000)); bomb.writeBigUInt64LE(BigInt(good.length), 8); bomb.writeBigUInt64LE(BigInt(z.length), 16); await assert.rejects(open(Buffer.concat([bomb, z])));
  for (let i = 0; i < 300; i++) { const b = Buffer.from(layer('roads', [[2, { kind: 'highway' }, [[[1, 1], [50, 50]]]]])); b[i % b.length] = (i * 37) & 255; try { for (const f of tileOf(b, ['roads']).roads || []) f.lines(); } catch (e) { assert.ok(e instanceof Error); } }
});

test('a city is drawn around its own middle, with its biggest roads', async () => {
  const map = await openMap('x', { ask: served(file(town('Quartz Bay', 40, -100))) }), m = await drawCity(map, { city: 'quartz  bay', lat: 40.13, lon: -100.12 }); assert.deepEqual(Object.keys(m), ['water', 'park', 'road']);
  for (const d of Object.values(m)) assert.match(d, /^[Mlqz\d .-]+$/); const on = pieces(m.road).filter(([a, b]) => a[1] === b[1] && Math.abs(a[1] - 32) <= 1).map(([a, b]) => [Math.min(a[0], b[0]), Math.max(a[0], b[0])]).sort((a, b) => a[0] - b[0]), up = pieces(m.road).filter(([a, b]) => a[0] === b[0]).map(([a]) => a[0]), w = bounds(m.water), p = bounds(m.park); let far = 0; for (const [a, b] of on) if (a <= far) far = Math.max(far, b); assert.ok(on.length && far >= 64, 'the highway goes through the middle without a gap, though the point we had was 18 km away: ' + JSON.stringify(on)); assert.ok(up.length && up.every((x) => Math.abs(x - 32) <= 1)); assert.ok(on.reduce((n, [a, b]) => n + Math.min(b, 64) - Math.max(a, 0), 0) < 64 * 1.3, 'two lanes are drawn as one'); assert.doesNotMatch(m.water, /q/, 'where two squares meet the water goes on, with no rounded corner'); assert.ok(w[0] > 36 && w[2] >= 64 && p[2] < 32 && p[3] < 32);
  // a small town is seen from closer by, one the street map doesn't name is around our point, and nowhere is nothing
  const small = await drawCity(await openMap('x', { ask: served(file(town('Reed', 40, -100, 6))) }), { city: 'Reed', lat: 40, lon: -100 }); assert.ok(small.road); const other = await drawCity(map, { city: 'Nowhere Known', lat: 40.02, lon: -100.04 }); assert.ok(other.road); assert.equal(await drawCity(map, { city: 'Atoll', lat: -30, lon: -130 }), null);
});

let t, admin, ask;
before(async () => { ask = served(file([...town('Quartz Bay', 40, -100), ...town('Opal', -20, 30)])); t = await start({ maps: { ask } }); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });
const get = (b, ...l) => b.get('/places/maps?' + l.map((x) => 'city=' + encodeURIComponent(x)).join('&'));

test('a city that comes in with an upload has its map soon after, once', async () => {
  const line = (i, city, country, lat, lon) => ({ cookie: 'made-up-map-' + i, roblox_id: 8500000000 + i, uuid: `00000000-0000-4000-8001-${String(i).padStart(12, '0')}`, username: 'MapOtter' + i, display_name: 'Otter', city, country, lat, lon, outcome: 'success' });
  must(await admin.post('/admin/upload', { platform: 'roblox', accounts: [line(1, 'Quartz Bay', 'US', 40.0312, -100.0467), line(2, 'Opal', 'ZW', -20.01, 30.02), line(3, 'Atoll', 'PF', -30, -130)] }), 200);
  const u = await t.signup(); assert.deepEqual(must(await get(u, 'us:Quartz Bay'), 200).body, { maps: [] }, 'none yet'); assert.deepEqual(await t.handle.maps(), { drawn: 2, left: 0 });
  const r = must(await get(u, 'us:Quartz Bay', 'zw:Opal', 'pf:Atoll', 'zw:Quartz Bay', 'nonsense', "us:x' OR 1=1--"), 200).body.maps; assert.deepEqual(r.map((x) => x.country + ':' + x.city).sort(), ['us:Quartz Bay', 'zw:Opal']); assert.ok(r[0].map.road && !JSON.stringify(r).includes('40.03'));
  const n = ask.asked.length; assert.deepEqual(await t.handle.maps(), { drawn: 0, left: 0 }); assert.equal(ask.asked.length, n, 'nothing more is asked for'); assert.ok(ask.asked.every(([url]) => url === t.config.cityMaps));
  assert.equal((await get(t.browser(), 'us:Quartz Bay')).status, 401); assert.equal((await get(u, ...Array.from({ length: 61 }, (_, i) => 'us:' + i))).error, 'too_many'); assert.deepEqual(must(await get(u), 200).body, { maps: [] });
});

test('when the street map cannot be reached it is tried again later', async () => {
  await t.sql("INSERT INTO city_points (country_code, city, lat, lon) VALUES ('ca', 'Quartz Bay', 40, -100)"); t.tick(60_000); ask.o.down = true; assert.deepEqual(await t.handle.maps(), { drawn: 0, left: 1 }); assert.match(t.errors.at(-1), /city maps: fetch failed/); assert.deepEqual(await t.handle.maps(), { drawn: 0, left: 0 }, 'not at once');
  ask.o.down = false; t.tick(660_000); assert.deepEqual(await t.handle.maps(), { drawn: 1, left: 0 });
  // and one that goes wrong half way waits longer each time, then is left alone
  await t.sql("INSERT INTO city_points (country_code, city, lat, lon) VALUES ('mx', 'Opal', -20, 30)"); const whole = ask.asked.length; let seen = 0; ask.o.moves = false;
  for (let i = 0; i < 9; i++) { t.tick(86_400_000); const from = ask.asked.length; Object.defineProperty(ask.o, 'down', { configurable: true, get: () => ask.asked.length > from + 2 }); const r = await t.handle.maps(); seen += r.left; } delete ask.o.down; assert.equal(seen, 6); assert.ok(ask.asked.length > whole);
});

test('the setting', () => {
  const base = t.env, at = (v) => readConfig({ ...base, CITY_MAPS: v }).cityMaps; assert.match(at(''), /^https:\/\/data\.source\.coop\//); assert.equal(at('off'), null); assert.equal(at('https://maps.example/b.pmtiles'), 'https://maps.example/b.pmtiles');
  for (const v of ['http://maps.example/b.pmtiles', 'file:///etc/passwd', 'https://u:p@maps.example/b.pmtiles', 'https://maps.example/b']) assert.throws(() => at(v), /CITY_MAPS/, v);
});
