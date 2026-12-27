// The small map of each city beside its name: its water, its parks and its main roads, drawn once from the open street map and
// kept. A city that comes in with an upload has its map seconds later. Nothing about an account goes out for it, only which
// squares of the world are read, and the map is around the middle of the city as the street map has it, never around an account.
import { openMap } from './openmap.js';
import { Refused } from './http.js';

const BOX = 64, RAD = Math.PI / 180, LAYERS = ['landuse', 'water', 'roads'], GREEN = new Set(['park', 'forest', 'wood', 'nature_reserve', 'golf_course', 'cemetery']), DRY = new Set(['swimming_pool', 'fountain', 'reef']);
const world = (lat, lon) => [(lon + 180) / 360, (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2], away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const plain = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// the kinds of road from the biggest down
const level = (is) => { const d = String(is.get('kind_detail') || ''); return d.endsWith('_link') ? -1 : is.get('kind') === 'highway' ? 0 : ['trunk', 'primary', 'secondary', 'tertiary'].indexOf(d) + 1 || -1; };

// Fewer points for the same line, to within `e` (Ramer, Douglas and Peucker)
function thin(l, e) {
  const keep = new Set([0, l.length - 1]), todo = [[0, l.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(), [p, q] = [l[a], l[b]], dx = q[0] - p[0], dy = q[1] - p[1], sq = dx * dx + dy * dy; let far = e, k = 0; for (let i = a + 1; i < b; i++) { const t = sq ? Math.max(0, Math.min(1, ((l[i][0] - p[0]) * dx + (l[i][1] - p[1]) * dy) / sq)) : 0, d = away(l[i], [p[0] + dx * t, p[1] + dy * t]); if (d > far) { far = d; k = i; } } if (k) { keep.add(k); todo.push([a, k], [k, b]); } }
  return l.filter((_, i) => keep.has(i));
}
// The part of an area inside a square, from `lo` to `hi`
function inside(l, [x0, y0], [x1, y1]) {
  for (const [axis, end, up] of [[0, x0, 1], [0, x1, -1], [1, y0, 1], [1, y1, -1]]) { const out = []; l.forEach((a, i) => { const b = l[(i + 1) % l.length], ia = (a[axis] - end) * up >= 0, ib = (b[axis] - end) * up >= 0; if (ia) out.push(a); if (ia !== ib) { const t = (end - a[axis]) / (b[axis] - a[axis]); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); l = out; if (l.length < 3) return []; }
  return l;
}
// The pieces of a line that are inside its own tile, from 0 to 1
function within(l) {
  const out = []; let run = null;
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]]; let t0 = 0, t1 = 1;
    for (const k of [0, 1]) { const d = b[k] - a[k]; for (const [p, q] of [[-d, a[k]], [d, 1 - a[k]]]) { if (p < 0) t0 = Math.max(t0, q / p); else if (p > 0) t1 = Math.min(t1, q / p); else if (q < 0) t1 = -1; } }
    if (t0 >= t1) { run = null; continue; } const at = (t) => (t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    if (!run || t0 > 0) out.push(run = [at(t0)]); run.push(at(t1)); if (t1 < 1) run = null;
  }
  return out;
}
const areaOf = (l) => l.reduce((n, p, i) => { const q = l.at(i - 1); return n + q[0] * p[1] - p[0] * q[1]; }, 0) / 2;
// Pieces of road that meet, as one line
function joined(ls) {
  const key = (p) => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2), ends = new Map(), live = new Set(ls), at = (p) => ends.get(key(p)) || [];
  for (const l of ls) for (const p of [l[0], l.at(-1)]) ends.set(key(p), [...at(p), l]);
  const out = []; for (const l of [...ls].sort((a, b) => b.length - a.length)) { if (!live.delete(l)) continue; let line = l; for (const back of [false, true]) { if (back) line = [...line].reverse(); for (;;) { const e = line.at(-1), next = at(e).find((x) => live.has(x)); if (!next) break; live.delete(next); line = [...line, ...(key(next[0]) === key(e) ? next : [...next].reverse()).slice(1)]; } } out.push(line); }
  return out;
}
// Two lanes of one road, or a street along a highway, lie on each other at this size: only what isn't drawn yet stays, the
// longest first, and no more than there is room for
function fresh(ls, drawn, room) {
  const out = [], cell = (p, a, b) => (Math.round(p[0] / 1.5) + a) + ',' + (Math.round(p[1] / 1.5) + b), AROUND = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b])), long = (l) => l.slice(1).reduce((n, p, i) => n + away(p, l[i]), 0);
  for (const l of ls.map((x) => [long(x), x]).sort((a, b) => b[0] - a[0]).map((x) => x[1])) {
    if (room <= 0) break; const had = out.length;
    const ps = [l[0]]; for (let i = 1; i < l.length; i++) { const n = Math.max(1, Math.ceil(away(l[i], l[i - 1]))); for (let j = 1; j <= n; j++) ps.push([l[i - 1][0] + (l[i][0] - l[i - 1][0]) * j / n, l[i - 1][1] + (l[i][1] - l[i - 1][1]) * j / n]); }
    // a line can also come back along itself, once two lanes are joined at their end
    const old = [], LAG = 6, mark = (i) => { if (i >= 0 && !old[i]) drawn.add(cell(ps[i], 0, 0)); }; ps.forEach((p, i) => { old.push(AROUND.some(([a, b]) => drawn.has(cell(p, a, b)))); mark(i - LAG); }); for (let i = Math.max(0, ps.length - LAG); i < ps.length; i++) mark(i);
    // a road that is only crossed goes on, and one that comes to another touches it
    const NEAR = 6, on = old.map((o) => !o); for (let i = 0; i < on.length;) { let j = i; while (j < on.length && old[j]) j++; if (j > i && i > 0 && j < on.length && j - i <= NEAR) on.fill(true, i, j); i = Math.max(j, i + 1); } const keep = on.map((_, i) => on.slice(Math.max(0, i - 3), i + 4).some(Boolean));
    let run = []; const end = () => { if (long(run) > 7) out.push(run); run = []; };
    ps.forEach((p, i) => { if (keep[i]) run.push(p); else end(); }); end(); room -= inCircle(out.slice(had));
  }
  return out;
}
const half = (v) => Math.round(v * 2) / 2;
// A line as the `d` of an SVG path that flows: it bends past its points in curves, from the middle of one piece to the next's.
// A point with a third number is a corner that stays: where an area was cut, the rest of it goes on from there
function path(l, close) {
  const at = l.map((p) => p.map(half)).filter((p, i, a) => !i || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
  // an end that turns back along itself, where two lanes were joined, would be cut short by the bend: it goes
  const back = (a, b, c) => (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < -0.8 * away(a, b) * away(b, c); if (!close) { while (at.length > 2 && back(...at.slice(-3))) at.pop(); while (at.length > 2 && back(...at.slice(0, 3))) at.shift(); }
  const n = at.length, mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], put = (a, b) => { const x = +(b[0] - a[0]).toFixed(2), y = +(b[1] - a[1]).toFixed(2); return x + (y < 0 ? '' : ' ') + y; };
  if (n < (close ? 3 : 2)) return ''; let now = close ? mid(at[n - 1], at[0]) : at[0], s = 'M' + now[0] + ' ' + now[1]; const line = (p) => { s += 'l' + put(now, p); now = p; }, bend = (p, to) => { s += 'q' + put(now, p) + ' ' + put(now, to); now = to; };
  if (close) { at.forEach((p, i) => { const to = mid(p, at[(i + 1) % n]); if (p[2]) { line(p); line(to); } else bend(p, to); }); return s + 'z'; }
  if (n > 2) line(mid(at[0], at[1])); for (let i = 1; i < n - 1; i++) bend(at[i], mid(at[i], at[i + 1])); line(at[n - 1]); return s;
}
const inCircle = (ls) => ls.reduce((n, l) => n + l.slice(1).reduce((m, p, i) => m + (away(p, [32, 32]) < 32 ? away(p, l[i]) : 0), 0), 0);

// Draws a city: { water, park, road }, each the `d` of an SVG path in a square of 64, or null when there is nothing there
export async function drawCity(map, { city, lat, lon }) {
  // the middle of the city: the place of that name nearest, the bigger the better. If none, the point we have, to a tenth of a degree
  const n9 = 512, near = world(Math.round(lat * 10) / 10, Math.round(lon * 10) / 10), p9 = near.map((v) => v * n9), want = plain(city); let best = null;
  const round = new Set([[0, 0], [-0.4, 0], [0.4, 0], [0, -0.4], [0, 0.4]].map(([a, b]) => Math.floor(p9[0] + a) + ',' + Math.floor(p9[1] + b)));
  for (const s of round) { const [x, y] = s.split(',').map(Number), t = await map.get(9, x, y, ['places']); for (const f of t?.places || []) { if (f.is.get('kind') !== 'locality' || f.type !== 1 || ![...f.is].some(([k, v]) => /^(pgf:)?name/.test(k) && typeof v === 'string' && plain(v) === want)) continue; const g = f.lines()[0]?.[0]; if (!g) continue; const at = [(x + g[0]) / n9, (y + g[1]) / n9], rank = Number(f.is.get('population_rank')) || 0, d = away([at[0] * n9, at[1] * n9], p9), score = d - rank * 0.05; if (d < 0.9 && (!best || score < best.score)) best = { at, rank, score }; } }
  const [X, Y] = best ? best.at : near, km = !best ? 12 : best.rank >= 12 ? 14 : best.rank >= 10 ? 11 : 8, z = km > 10 ? 11 : 12, n = 2 ** z, span = km / (40075.017 * Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * Y))))) * n, x0 = X * n - span / 2, y0 = Y * n - span / 2, S = BOX / span;
  const water = [], park = [], roads = [[], [], [], [], []];
  for (let tx = Math.floor(x0); tx <= Math.floor(x0 + span); tx++) for (let ty = Math.floor(y0); ty <= Math.floor(y0 + span); ty++) {
    const t = await map.get(z, tx, ty, LAYERS), here = (l) => l.map((p) => [(tx + p[0] - x0) * S, (ty + p[1] - y0) * S]); if (!t) continue;
    // a tile has a little of its neighbours around it: areas are cut to what is its own, and to the picture
    const lo = [Math.max(-2, (tx - x0) * S), Math.max(-2, (ty - y0) * S)], hi = [Math.min(BOX + 2, (tx + 1 - x0) * S), Math.min(BOX + 2, (ty + 1 - y0) * S)]; if (lo[0] >= hi[0] || lo[1] >= hi[1]) continue;
    for (const [layer, to, ok] of [['landuse', park, (k) => GREEN.has(k)], ['water', water, (k) => !DRY.has(k)]]) for (const f of t[layer] || []) {
      if (f.type !== 3 || !ok(f.is.get('kind'))) continue; let way = 0, kept = false;
      for (const r of f.lines()) {
        const whole = here(r.slice(0, -1)), size = areaOf(whole); way ||= Math.sign(size); const hole = Math.sign(size) !== way; if (hole && !kept) continue; const l = inside(whole, lo, hi).map((p) => ([0, 1].some((k) => Math.abs(p[k] - lo[k]) < 0.01 || Math.abs(p[k] - hi[k]) < 0.01) ? [p[0], p[1], 1] : p)), a = Math.abs(areaOf(l)), round = l.reduce((n, p, k) => n + away(p, l.at(k - 1)), 0);
        // small ones go, and so does water as narrow as a street: creeks and canals would only tangle with the roads
        const ok = l.length > 2 && a >= (to === park ? 9 : 4) && (hole || to === park || 2 * a / round >= 0.5); if (!hole) kept = ok; if (!ok) continue; const m = Math.floor(l.length / 2); to.push([...thin(l.slice(0, m + 1), 0.7), ...thin([...l.slice(m), l[0]], 0.7).slice(1, -1)]);
      }
    }
    for (const f of t.roads || []) { const k = f.type === 2 ? level(f.is) : -1; if (k >= 0) for (const r of f.lines().flatMap(within)) { const l = here(r); if (l.some((p) => p[0] > -3 && p[0] < BOX + 3 && p[1] > -3 && p[1] < BOX + 3)) roads[k].push(l); } }
  }
  // the biggest roads it has, whatever they are called there, then the next kinds, until there is enough of them
  const drawn = new Set(), road = [];
  for (let i = 0; i < 5 && inCircle(road) < 330; i++) road.push(...fresh(joined(roads[i]), drawn, 480 - inCircle(road)));
  const d = (ls, close) => ls.map((l) => path(close ? l : thin(l, 0.8), close)).join(''), out = { water: d(water, true), park: d(park, true), road: d(road) };
  return Object.values(out).some(Boolean) && Object.values(out).join('').length < 60_000 ? out : null;
}

// Adds the address the pages read them from, and app.maps(), which draws the ones that are missing.
export function cityMaps(app, { ask, pause = 600_000, most = 50_000, wide = 3, tries = 6 } = {}) {
  const { cfg, db, on, log } = app; let busy = null;
  const round = async (at) => {
    const l = await db.q('SELECT country_code AS cc, city, lat, lon, map_tries AS n FROM city_points WHERE map IS NULL AND map_tries < $2 AND (map_next IS NULL OR map_next <= $1) ORDER BY map_next NULLS FIRST LIMIT 200', [at, tries]), done = { drawn: 0, left: 0 }, from = Date.now(); if (!l.length) return done;
    const later = (x, n, ms) => db.q('UPDATE city_points SET map_tries = $3, map_next = $4 WHERE country_code = $1 AND city = $2', [x.cc, x.city, n, new Date(+at + ms)]);
    // when the street map can't be reached at all, it is nobody's turn that is used up
    let map; try { map = await openMap(cfg.cityMaps, { ask }); } catch (e) { await db.q('UPDATE city_points SET map_next = $1 WHERE map IS NULL AND (map_next IS NULL OR map_next <= $2)', [new Date(+at + pause), at]); log.warn('city maps:', e.message); return { drawn: 0, left: l.length }; }
    const one = async () => {
      for (let x; Date.now() - from < most && (x = l.shift());) {
        try { const m = await drawCity(map, x); if (m) { await db.q('UPDATE city_points SET map = $3 WHERE country_code = $1 AND city = $2', [x.cc, x.city, JSON.stringify(m)]); done.drawn++; } else await later(x, tries, 0); } catch (e) { done.left++; log.warn('city map:', x.cc, x.city, e.message); await later(x, x.n + 1, pause * 2 ** x.n); }
      }
    };
    await Promise.all(Array.from({ length: wide }, one)); return done;
  };
  app.maps = async (at) => { if (!cfg.cityMaps) return { drawn: 0, left: 0 }; busy ??= round(at).finally(() => { busy = null; }); return busy; };

  // The maps of up to 60 cities: ?city=us:Miami&city=jp:Osaka. One that has none, or none yet, is left out
  on('GET /places/maps', {}, async (c) => {
    const l = [...new Set(c.url.searchParams.getAll('city'))]; if (l.length > 60) throw new Refused(400, 'too_many', 'Ask for up to 60 cities at a time.');
    const at = l.map((x) => /^([a-z]{2}):(.{1,80})$/u.exec(x)).filter(Boolean); if (!at.length) return { maps: [] };
    return { maps: await db.q('SELECT p.country_code AS country, p.city, p.map FROM city_points p JOIN unnest($1::text[], $2::text[]) AS x(cc, city) ON p.country_code = x.cc AND p.city = x.city WHERE p.map IS NOT NULL', [at.map((x) => x[1]), at.map((x) => x[2])]) };
  });
}
