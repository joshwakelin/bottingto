// A scene Claude stages: one place, with something going on in it. Claude says where it is, what stands there and what the picture is about,
// from the props in kit.js and from things of its own, all in metres. The rest is ours and the same for every cover: the camera, one hard
// lamp and the small lamps in the picture, crisp shadows, the left dark for the title, few bright colours, and the painter in studio.js.
// Everything obeys gravity: a thing comes down onto whatever is under it. Nothing in a design is trusted: tidy() makes it sane.
import { RAD, X, Y, Z, cl, mix, sm, box, pin, cone, ball, hoop, prism, spire, place, together } from './solids.js';
import { KIT } from './kit.js'; import { MORE, vn, fbm, hash } from './studio.js'; export * from './studio.js';

export const VIEWS = {
  street: { look: { turn: -20, pitch: 7, dist: 46, dx: 0.1, dy: 0.5 }, say: 'outdoors, seen from about a storey up, with the horizon and a wide sky' },
  above: { look: { turn: -34, pitch: 24, dist: 66, dx: 0.14, dy: 0.2 }, say: 'outdoors, looking down on a whole yard, harbour, square or street from a roof' },
  room: { look: { turn: -16, pitch: 9, dist: 50, dx: 0.1, dy: 0.62 }, say: 'indoors, with a floor and a back wall' },
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255), lerp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)], tint = (a, k) => [a[0] * k, a[1] * k, a[2] * k], fr = (v) => v - Math.floor(v);
// what the ground and the walls are made of: (metres along, metres up or away, pixels to a metre) → their own colour. Far away, where a joint is
// finer than a pixel, only the average is left
const seen = (px, size) => sm(1.2, 3, px * size), joint = (u, w) => (u < w || u > 1 - w ? 1 : 0), G = Object.fromEntries(Object.entries({ stone: '#5e646d', gap: '#2c3036', cobble: '#5a5d64', plank: '#6d5140', concrete: '#666c74', tile: '#4f5864', grass: '#3c5a44', earth: '#5d4c3e', sand: '#8a7a60', snow: '#a8b2c0', asphalt: '#3f444c', brick: '#75473a', mortar: '#4a4240', plaster: '#7a7468', board: '#5f4a3a', panel: '#465260', white: '#8b9298' }).map(([k, v]) => [k, rgb(v)]));
export const GROUNDS = {
  cobbles: [0.12, (u, v, px) => { const r = Math.floor(v / 0.26), a = fr(u / 0.34 + (r & 1) * 0.5) - 0.5, b = fr(v / 0.26) - 0.5, k = seen(px, 0.3), d = Math.max(Math.abs(a), Math.abs(b)) * 2, n = hash(Math.floor(u / 0.34 + (r & 1) * 0.5), r); return tint(G.cobble, mix(0.86, (d > 0.8 ? 0.42 : 0.82 + 0.36 * n) * (1 - 0.18 * d * d), k)); }],
  paving: [0.1, (u, v, px) => { const r = Math.floor(v / 0.9), a = fr(u / 1.4 + (r & 1) * 0.5), b = fr(v / 0.9), n = hash(Math.floor(u / 1.4 + (r & 1) * 0.5), r); return tint(G.stone, mix(0.92, joint(a, 0.035) || joint(b, 0.05) ? 0.45 : 0.84 + 0.24 * n, seen(px, 0.16))); }],
  asphalt: [0.2, (u, v, px) => tint(G.asphalt, 0.88 + 0.24 * fbm(u * 0.9, v * 0.9, 2) + 0.12 * (hash(Math.floor(u * 9), Math.floor(v * 9)) - 0.5) * seen(px, 0.2))],
  concrete: [0.12, (u, v, px) => tint(G.concrete, (0.84 + 0.3 * fbm(u * 0.5, v * 0.5, 3)) * (joint(fr(u / 4), 0.012) || joint(fr(v / 4), 0.012) ? mix(1, 0.6, seen(px, 0.12)) : 1))],
  planks: [0.16, (u, v, px) => { const r = Math.floor(v / 0.22), a = fr(u / 2.4 + hash(r, 3)), n = hash(r, Math.floor(u / 2.4 + hash(r, 3))); return tint(G.plank, mix(0.88, (joint(fr(v / 0.22), 0.09) || a < 0.012 ? 0.42 : 0.78 + 0.32 * n) * (0.9 + 0.2 * vn(u * 1.2, v * 22)), seen(px, 0.18))); }],
  tiles: [0.22, (u, v, px) => tint(G.tile, mix(0.9, joint(fr(u / 0.6), 0.045) || joint(fr(v / 0.6), 0.045) ? 0.5 : (Math.floor(u / 0.6) + Math.floor(v / 0.6)) & 1 ? 1.12 : 0.74, seen(px, 0.3)))],
  grass: [0, (u, v, px) => tint(G.grass, 0.62 + 0.5 * fbm(u * 0.35, v * 0.35, 3) + 0.42 * (hash(Math.floor(u * 7), Math.floor(v * 5)) - 0.5) * seen(px, 0.22))],
  earth: [0, (u, v, px) => tint(G.earth, 0.62 + 0.6 * fbm(u * 0.5, v * 0.5, 3) + 0.3 * (hash(Math.floor(u * 6), Math.floor(v * 5)) - 0.5) * seen(px, 0.22))],
  sand: [0, (u, v) => tint(G.sand, 0.72 + 0.34 * fbm(u * 0.3, v * 0.6, 3) + 0.08 * Math.sin(v * 5 + 3 * fbm(u * 0.3, v * 0.3, 2)))],
  snow: [0.03, (u, v) => tint(G.snow, 0.74 + 0.34 * fbm(u * 0.28, v * 0.4, 3))],
  water: [0.5, null],
};
export const WALLS = {
  brick: (u, v, px) => { const r = Math.floor(v / 0.16), a = fr(u / 0.46 + (r & 1) * 0.5), n = hash(Math.floor(u / 0.46 + (r & 1) * 0.5), r); return lerp(tint(G.brick, 0.9), joint(a, 0.04) || joint(fr(v / 0.16), 0.11) ? G.mortar : tint(G.brick, 0.74 + 0.42 * n), seen(px, 0.13)); },
  boards: (u, v, px) => { const r = Math.floor(u / 0.3), n = hash(r, 5); return tint(G.board, v < 0.14 ? 0.6 : mix(0.9, joint(fr(u / 0.3), 0.05) ? 0.45 : (0.8 + 0.3 * n) * (0.9 + 0.2 * vn(u * 20, v * 1.1)), seen(px, 0.2))); },
  plaster: (u, v) => tint(v < 1.05 ? lerp(G.plaster, G.board, 0.55) : G.plaster, (v < 0.13 || Math.abs(v - 1.05) < 0.04 ? 0.6 : 1) * (0.86 + 0.24 * fbm(u * 0.7, v * 0.7, 3))),
  panels: (u, v, px) => { const a = fr(u / 1.5), b = fr(v / 1.1), c = Math.hypot(Math.min(a, 1 - a) * 1.5 - 0.1, Math.min(b, 1 - b) * 1.1 - 0.1); return tint(G.panel, mix(0.95, joint(a, 0.012) || joint(b, 0.016) ? 0.4 : c < 0.035 ? 1.6 : 0.88 + 0.22 * hash(Math.floor(u / 1.5), Math.floor(v / 1.1)), seen(px, 0.1)) * (0.92 + 0.16 * fbm(u * 0.6, v * 3, 2))); },
  tiles: (u, v, px) => tint(v > 1.7 ? G.plaster : G.white, v > 1.7 ? 0.9 : mix(0.9, joint(fr(u / 0.2 + (Math.floor(v / 0.2) & 1) * 0.5), 0.07) || joint(fr(v / 0.2), 0.07) ? 0.55 : 0.88 + 0.18 * hash(Math.floor(u / 0.2 + (Math.floor(v / 0.2) & 1) * 0.5), Math.floor(v / 0.2)), seen(px, 0.14))),
};
// the sky in each light: at the top, at the horizon, and what is dark against it
const AIR = { night: ['#04060f', '#22375c', '#0c1526'], lamp: ['#0b0a10', '#4a3226', '#150f10'], neon: ['#0a0620', '#5a2470', '#150a2a'], steel: ['#07080b', '#2c333d', '#10141a'], mat: ['#050609', '#20262f', '#0c0f14'] }, air = {};
export const SKIES = { city: 'the towers of a city with lit windows', hills: 'low dark hills', mountains: 'snowy mountains', forest: 'the edge of a pine forest', open: 'nothing but the horizon' };
const tones = (rig) => (air[rig] = air[rig] || (AIR[rig] || AIR.night).map(rgb));

// ---------- a design, made sane ----------
export const SHAPES = {
  box: 'a block, w wide, h tall, d deep', cylinder: 'upright and round, w wide, h tall', disc: 'round, its flat side to the front, w wide, d thick', ball: 'w wide', ring: 'a hoop seen from the front, w wide, d thick', cone: 'upright, w wide at the bottom, h tall, pointed on top', prism: 'a triangle seen from the front, like a tent, a roof or a sail, w wide at the bottom, h tall, d deep', bar: 'a round rod, w thick, h long, upright until it is tilted',
};
export const PAINTS = { steel: 'bright metal', gun: 'dark metal', black: 'black', cream: 'paper, enamel, labels', main: 'the colour it is given where it is placed', lamp: 'a small signal light', window: 'a warm lit window', glow: 'a lamp that lights up what is round it' };
export const FACES = ['front', 'side', 'up'];
const fin = (v, d, lo, hi) => { const n = Number(v); return v === null || v === '' || !Number.isFinite(n) ? d : Math.max(lo, Math.min(hi, n)); }, HEX = /^#[0-9a-f]{6}$/i, NAME = /^[a-z][a-z0-9_ -]{0,23}$/, one = (v, L, d) => (L.includes(v) ? v : d), r2 = (v) => Math.round(v * 100) / 100, has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
// how far a part reaches from its middle: to the side, up, and towards us
const span = (p) => { const w = p.w / 2, h = p.h / 2, d = p.d / 2, [a, b, c] = { ball: [w, w, w], disc: [w, w, d], ring: [w, w, d], cylinder: [w, h, w], cone: [w, h, w], bar: [w, h, w] }[p.shape] || [w, h, d], s = Math.abs(Math.sin(p.tilt * RAD)), k = Math.abs(Math.cos(p.tilt * RAD)), x = a * k + b * s, y = a * s + b * k; return p.face === 'side' ? [c, y, x] : p.face === 'up' ? [x, c, y] : [x, y, c]; };
// a part that touches neither the rest nor the ground is moved, with what hangs on it, by as little as it takes to touch it
function joined(P) {
  const S = P.map(span), K = ['x', 'y', 'z'], gap = (a, b) => K.map((k, i) => { const d = P[b][k] - P[a][k], r = Math.abs(d) - S[a][i] - S[b][i]; return r > 0 ? Math.sign(d) * r : 0; }), far = (g) => Math.hypot(...g), low = Math.min(...P.map((p, i) => p.y - S[i][1])), near = 0.02 * (Math.max(...P.map((p, i) => p.y + S[i][1])) - low), held = P.map((p, i) => p.y - S[i][1] - low < near * 2);
  const reach = () => { for (let more = true; more;) { more = false; P.forEach((p, a) => { if (!held[a] && P.some((q, b) => held[b] && far(gap(a, b)) < near)) more = held[a] = true; }); } };
  for (reach(); held.includes(false); reach()) { let best = null; P.forEach((p, a) => { if (!held[a]) P.forEach((q, b) => { if (held[b]) { const g = gap(a, b), d = far(g); if (!best || d < best.d) best = { a, g, d }; } }); }); const L = [best.a]; for (let i = 0; i < L.length; i++) P.forEach((p, b) => { if (!held[b] && !L.includes(b) && far(gap(L[i], b)) < near) L.push(b); }); for (const i of L) { K.forEach((k, j) => { P[i][k] += best.g[j] * 1.02; }); held[i] = true; } }
  return P;
}
// a thing of Claude's own: its parts on the ground, as tall as it says it is
function own(t) {
  let P = (t && Array.isArray(t.parts) ? t.parts : []).slice(0, 30).filter((p) => p && has(SHAPES, p.shape)).map((p) => ({ shape: p.shape, x: fin(p.x, 0, -40, 40), y: fin(p.y, 0, -40, 60), z: fin(p.z, 0, -40, 40), w: fin(p.w, 1, 0.005, 60), h: fin(p.h, 1, 0.005, 60), d: fin(p.d, 1, 0.005, 60), tilt: fin(p.tilt, 0, -180, 180), face: one(p.face, FACES, 'front'), paint: has(PAINTS, p.paint) || HEX.test(p.paint) ? p.paint : 'gun' }));
  if (!P.length || !NAME.test(t.name) || has(KIT, t.name)) return null; P = joined(P); const S = P.map(span), lo = (k, i) => Math.min(...P.map((p, n) => p[k] - S[n][i])), hi = (k, i) => Math.max(...P.map((p, n) => p[k] + S[n][i])), x = (lo('x', 0) + hi('x', 0)) / 2, z = (lo('z', 2) + hi('z', 2)) / 2, y = lo('y', 1), k = fin(t.tall, hi('y', 1) - y, 0.02, 60) / Math.max(1e-6, hi('y', 1) - y);
  return { name: t.name, tall: r2((hi('y', 1) - y) * k), flies: t.flies === true, parts: P.map((p) => ({ ...p, x: +((p.x - x) * k).toFixed(3), y: +((p.y - y) * k).toFixed(3), z: +((p.z - z) * k).toFixed(3), w: +(p.w * k).toFixed(3), h: +(p.h * k).toFixed(3), d: +(p.d * k).toFixed(3) })) };
}
// null when there is not enough in it to be a scene
export function tidy(a) {
  if (!a || typeof a !== 'object' || !Array.isArray(a.put)) return null; const across = fin(a.across, 20, 1.5, 120), far = across * 4, things = (Array.isArray(a.own) ? a.own : []).slice(0, 14).map(own).filter(Boolean), known = (k) => has(KIT, k) || things.some((t) => t.name === k), room = a.view === 'room';
  const put = a.put.slice(0, 90).filter((p) => p && known(p.what) && !(!room && has(KIT, p.what) && (KIT[p.what].wall || KIT[p.what].hang))).map((p) => ({ what: p.what, x: r2(fin(p.x, 0, -far, far)), y: r2(fin(p.y, 0, 0, across * 1.5)), z: r2(fin(p.z, 0, -far * 1.5, across)), turn: Math.round(fin(p.turn, 0, -360, 360)), size: r2(fin(p.size, 1, 0.25, 4)), colour: HEX.test(p.colour) ? p.colour : '', n: NAME.test(p.n) ? p.n : '', times: Math.round(fin(p.times, 1, 1, 14)), dx: r2(fin(p.dx, 0, -far, far)), dz: r2(fin(p.dz, 0, -far, far)) }));
  // a scene has a good many different things in it, and never the same one over and over
  const seen = {}; for (const p of put) { const left = 14 - (seen[p.what] || 0); p.times = Math.min(p.times, left); seen[p.what] = (seen[p.what] || 0) + p.times; } const few = put.filter((p) => p.times > 0); if (few.length < 8 || Object.keys(seen).length < 6) return null;
  const raised = (Array.isArray(a.raised) ? a.raised : []).slice(0, 5).map((r) => { const v = (k, d) => r2(fin(r && r[k], d, -far * 1.5, far * 1.5)); return { x0: Math.min(v('x0', 0), v('x1', 0)), x1: Math.max(v('x0', 0), v('x1', 0)), z0: Math.min(v('z0', 0), v('z1', 0)), z1: Math.max(v('z0', 0), v('z1', 0)), h: r2(fin(r && r.h, 0.3, 0.05, 8)), of: one(r && r.of, Object.keys(GROUNDS).filter((g) => g !== 'water'), 'paving') }; }).filter((r) => r.x1 - r.x0 > 0.2 && r.z1 - r.z0 > 0.2);
  return { view: one(a.view, Object.keys(VIEWS), 'street'), across, ground: one(a.ground, Object.keys(GROUNDS).filter((g) => !room || g !== 'water'), room ? 'planks' : 'paving'), wall: one(a.wall, Object.keys(WALLS), 'brick'), depth: r2(fin(a.depth, across * 0.3, across * 0.08, across * 1.2)), sky: one(a.sky, Object.keys(SKIES), 'open'), moon: a.moon === true, raised, own: things.filter((t) => few.some((p) => p.what === t.name)), put: few };
}

// ---------- built ----------
// a colour somebody asked for, kept from glaring
const calm = (h) => { const c = rgb(h).map((v) => v * 255), l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], m = Math.max(...c), k = m > 205 ? 205 / m : m < 34 ? 1.4 : 1; return '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, (v * 0.86 + l * 0.14) * k))).toString(16).padStart(2, '0')).join(''); };
const WIN = '*#d0914a', WARM = '*#ffc476', BLINK = new Set(['*#7dffc0', '*#ffb04a', '*#ff5a3c']);
const mineParts = (t, c, h) => t.parts.map((p) => {
  const m = { main: c || '#8a5a3c', cream: '~#e6dcc6', lamp: h() > 0.4 ? '*#7dffc0' : '*#ffb04a', window: WIN, glow: WARM }[p.paint] || (p.paint[0] === '#' ? calm(p.paint) : p.paint), w = p.w / 2, H = p.h / 2, d = p.d / 2, O = [0, 0, 0], e = Math.min(0.04, w * 0.25, H * 0.25, d * 0.25);
  const q = { box: () => box(O, X, Z, w, H, d, e, m), cylinder: () => pin(O, Y, w, H, m, Math.min(0.05, w * 0.2, H * 0.3)), disc: () => pin(O, Z, w, d, m, Math.min(0.03, d * 0.3)), ball: () => ball(O, w, m), ring: () => hoop(O, Z, Math.max(w * 0.4, w - d / 2), d / 2, m), cone: () => spire(O, w, H, m), prism: () => prism(O, w, H, d, m), bar: () => cone([0, Math.min(0, -H + w), 0], [0, Math.max(0.001, H - w), 0], w, w, m) }[p.shape]();
  if (p.paint === 'glow') { q.steady = 1; q.glow = { r: Math.max(1.2, t.tall * 1.6), c: [1, 0.72, 0.4], k: 1 }; } return place([q], { roll: p.tilt, yaw: p.face === 'side' ? 90 : 0, pitch: p.face === 'up' ? -90 : 0, to: [p.x, p.y, p.z] })[0]; });
// made bigger or smaller: solids are drawn in metres, and the painter counts in twenty-sixths of the picture's height
const sized = (P, k) => P.map((p) => ({ ...p, c: p.c.map((v) => v * k), R: p.R * k, H: p.H && p.H.map((v) => v * k), d: (x, y, z) => p.d(x / k, y / k, z / k) * k, ...(p.glow ? { glow: { ...p.glow, r: p.glow.r * k } } : {}) }));

export function stagePlace(spec) {
  const D = tidy(spec); if (!D) throw new Error('There is not enough in that design'); const view = VIEWS[D.view], room = D.view === 'room', k = 26 / D.across;
  const look = { size: 13, floor: 0, wall: room ? -D.depth * k : undefined, many: 1, whole: 1, hush: 1, lamp: [0.12, -0.02], ...view.look };
  const marks = [];
  return { rigs: ['night', 'lamp', 'steel', 'neon', 'mat'], look, set: (W) => setting(W, D, k, marks), build: (s) => {
    let n = 0; const h = () => hash(++n * 31 + 7, (s.seed || 1) * 17 + n), P = [], stands = [];
    // quays, pavements, platforms
    for (const r of D.raised) { const [, paint] = GROUNDS[r.of], q = box([((r.x0 + r.x1) / 2) * k, (r.h / 2 - 1) * k, ((r.z0 + r.z1) / 2) * k], X, Z, ((r.x1 - r.x0) / 2) * k, (r.h / 2 + 1) * k, ((r.z1 - r.z0) / 2) * k, 0.02, '~#6c7078'), c = q.c; q.tex = (x, y, z) => { const top = y > q.H[1] - 0.04, near = k * 7, u = (x + c[0]) / k, v = top ? (z + c[2]) / k : (y + c[1]) / k; return top ? (Math.min(q.H[2] - Math.abs(z), q.H[0] - Math.abs(x)) < 0.32 * k ? tint(G.stone, 1.12) : paint(u, v, near)) : WALLS.panels(u * 1.4, v * 1.6, near); }; P.push(q); stands.push(q); }
    // the highest thing there is under a point, no higher than `from`
    const under = (x, z, from) => { const L = stands.filter((p) => Math.hypot(p.c[0] - x, p.c[2] - z) < p.R + 0.02); let y = from, on = 0; for (let i = 0; i < 160 && y > 0 && L.length; i++) { let d = 1e9; for (const p of L) d = Math.min(d, p.d(x, y, z)); if (d < 0.02) { on = y; break; } y -= Math.max(0.02, d * 0.9); } return on; };
    const deck = (x, z) => D.raised.reduce((m, r) => (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 ? Math.max(m, r.h) : m), 0);
    for (const q of D.put) for (let i = 0; i < q.times; i++) {
      const x = q.x + q.dx * i, z = q.z + q.dz * i, mine = D.own.find((t) => t.name === q.what), kit = mine ? { air: mine.flies } : KIT[q.what], c = q.colour ? calm(q.colour) : '', wall = kit.wall && room;
      const parts = sized(mine ? mineParts(mine, c, h) : kit.at({ c, n: q.n, h }), q.size * k), y = wall || kit.air || kit.hang ? q.y * k : under(x * k, z * k, (Math.max(q.y, deck(x, z)) + 0.35 * Math.max(0.3, D.across / 20)) * k);
      const L = place(parts, { yaw: wall ? 0 : q.turn, to: [x * k, y, wall ? look.wall + 0.02 : z * k] }); for (const p of L) { if (typeof p.m === 'string' && p.m[0] === '*' && !p.steady) { if (p.m === WIN || p.m === '*#7d9cb4') p.slow = 1; else if (!BLINK.has(p.m)) p.steady = 1; } P.push(p); if (!kit.air && !kit.hang && !wall) stands.push(p); } together(L);
      // what the camera has to get in: whatever is not far off, and not one of a long row
      if (Math.hypot(x, z) < D.across * 0.95 && q.times < 4 && !kit.hang && !kit.air) marks.push({ first: !marks.length, all: L.map((p) => [p.c, p.H ? Math.min(p.R, Math.abs(p.X[1]) * p.H[0] + Math.abs(p.Y[1]) * p.H[1] + Math.abs(p.F[1]) * p.H[2]) : p.R * 0.8, p.H ? Math.min(p.R, Math.abs(p.X[0]) * p.H[0] + Math.abs(p.Y[0]) * p.H[1] + Math.abs(p.F[0]) * p.H[2]) : p.R * 0.8]) });
    }
    return P;
  } };
}

MORE.stage = stagePlace;

// ---------- the light, the ground, the walls and the sky of a scene, for studio.js ----------
function setting(W, D, k, marks) {
  const R = W.rig, room = D.view === 'room', [top, low, dark] = tones(W.rigName), L = W.L, [gloss, ground] = GROUNDS[D.ground], wall = WALLS[D.wall], H = [], points = W.parts.filter((p) => p.glow).map((p) => ({ at: p.c, r: p.glow.r, c: p.glow.c, k: p.glow.k * (room ? 0.9 : 1), of: p.of, own: p })).sort((a, b) => b.r * b.k - a.r * a.k).slice(0, 16);
  const quiet = (V, x) => (V.quiet ? mix(0.3, 1, sm(V.quiet[0], V.quiet[1] * 1.15, x)) : 1), hold = (o) => { const y = 0.3 * o[0] + 0.5 * o[1] + 0.2 * o[2]; if (y > R.hold) { const f = (R.hold + (y - R.hold) * 0.5) / y; o[0] *= f; o[1] *= f; o[2] *= f; } };
  // what the lamps in the picture put on a surface
  const lamps = (p, n, a, o, much = 1) => { for (const q of points) { const x = q.at[0] - p[0], y = q.at[1] - p[1], z = q.at[2] - p[2], d2 = x * x + y * y + z * z, r2 = q.r * q.r; if (d2 > r2) continue; const d = Math.sqrt(d2) || 1e-3, f = (n[0] * x + n[1] * y + n[2] * z) / d, g = q.k * Math.max(0, 1 / (1 + (9 * d2) / r2) - 0.1) * 1.25 * (f > 0 ? 0.3 + 0.7 * f : 0.08) * much; for (let i = 0; i < 3; i++) o[i] += a[i] * q.c[i] * g; } };
  const plane = (p, n, a, sh, V, x, y, o) => { let nl = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) * sh; nl = nl > 0.5 ? 0.62 : nl > 0.2 ? 0.4 : 0; const f = V.pool(x, y) * (room ? 0.86 : 0.66); for (let i = 0; i < 3; i++) o[i] = a[i] * (R.amb[i] * 1.35 + nl * R.light[i] + R.fills[i] * 0.12) * f; lamps(p, n, a, o, 0.35 + 0.65 * quiet(V, x)); hold(o); };
  // away from us, things take on the colour of the air
  const haze = (t, V, o) => { if (room) return; const f = (1 - Math.exp(-Math.max(0, t - V.dist * 1.05) / (D.view === 'above' ? 150 : 110))) * 0.86; for (let i = 0; i < 3; i++) o[i] = mix(o[i], low[i] * 0.72, f); };
  let moon = null;
  const sky = (d, x, y, V, o, plain) => {
    const flat = Math.hypot(d[0], d[2]) || 1e-6, el = d[1] / flat, az = Math.atan2(d[0], -d[2]), t = Math.exp(-Math.max(0, el) * 5.2), c = lerp(top, low, t); for (let i = 0; i < 3; i++) o[i] = c[i];
    if (!plain && !room && W.rigName !== 'mat') { const s = hash(x * 13 + 5, y * 7 + 3); if (s > 0.9915) { const m = (0.25 + 0.75 * hash(x, y * 5) ** 2) * (1 - t) * (W.rigName === 'night' ? 0.9 : 0.4), w = hash(x + 5, y); for (let i = 0; i < 3; i++) o[i] += [[1, 0.86, 0.7], [0.7, 0.84, 1], [1, 1, 1]][w < 0.3 ? 0 : w > 0.75 ? 1 : 2][i] * m; } }
    if (D.moon && moon) { const q = Math.acos(cl(d[0] * moon[0] + d[1] * moon[1] + d[2] * moon[2], -1, 1)) / 0.034; if (q < 1) { const m = 0.62 + 0.26 * fbm(az * 60 + 9, el * 60, 3); o[0] = 0.92 * m; o[1] = 0.95 * m; o[2] = 0.9 * m; } else { const g = 0.16 * Math.exp(-(q - 1) * 0.55); o[0] += 0.75 * g; o[1] += 0.85 * g; o[2] += g; } }
    // what stands along the horizon, in two rows: the further one paler
    for (const far of [1, 0]) {
      const u = az * (far ? 24 : 17) + (far ? 40 : 0), c = lerp(low, dark, far ? 0.5 : 0.86); let up = -1, hit = null;
      if (D.sky === 'city') { const i = Math.floor(u), a = fr(u), b = hash(i, far + 3), w = 0.88 + 0.12 * hash(i, 8); up = a < w ? (far ? 0.07 : 0.035) + (far ? 0.2 : 0.13) * b ** 2.2 + (hash(i, 21) > 0.8 && Math.abs(a - 0.4) < 0.05 ? 0.03 : 0) : 0.02; if (el < up && el > 0.004) { const p = Math.floor(a * 7), q = Math.floor(el * (far ? 150 : 110)); if (a < w && fr(a * 7) > 0.35 && fr(el * (far ? 150 : 110)) > 0.4 && p > 0 && p < 6 && el < up - 0.012 && hash(i * 91 + p, q * 7 + far) > 0.7) hit = hash(i + p, q) > 0.3 ? [0.5, 0.34, 0.16] : [0.3, 0.38, 0.44]; } }
      if (D.sky === 'hills') up = (far ? 0.055 : 0.02) + (far ? 0.07 : 0.05) * fbm(u * 0.28 + 5, far * 9, 3);
      if (D.sky === 'mountains') { up = far ? 0.04 + 0.26 * Math.abs(fbm(u * 0.16 + 3, 2, 4) - 0.42) * 1.7 : 0.02 + 0.03 * fbm(u * 0.4, 7, 2); if (far && el < up && el > up * 0.55 + 0.03 * (fbm(u * 2.2, el * 40, 2) - 0.5)) hit = tint(lerp(low, [0.62, 0.7, 0.8], 0.4), 0.9 + 0.3 * (fbm(u * 1.4 + el * 20, 4, 2) - 0.5)); }
      if (D.sky === 'forest') { const v = u * (far ? 2.6 : 2), i = Math.floor(v), a = Math.abs(fr(v) - 0.5) * 2, b = 0.6 + 0.4 * hash(i, 5 + far); up = (far ? 0.05 : 0.02) + (far ? 0.075 : 0.085) * b * (1 - a) * (0.86 + 0.14 * Math.sign(Math.sin((1 - a) * 22))); }
      if (el < up) { const m = hit || c, f = hit ? 1 : 1 - 0.25 * cl(el / 0.1); for (let i = 0; i < 3; i++) o[i] = m[i] * f; }
    }
    if (!plain) { const f = quiet(V, x); o[0] *= f; o[1] *= f; o[2] *= f; }
  };
  const T = [0, 0, 0], wet = (p, d) => { const u = p[0] / k, v = p[2] / k; return (vn(u * 0.7 + 3, v * 3.1) - 0.5) * 0.7 + (vn(u * 2.1, v * 8.3) - 0.5) * 0.45; };
  return {
    // The camera steps up or back until what matters fills the part of the picture that is for it. The first thing placed is what the picture
    // is about, and is always seen whole; of the rest, what lies furthest out may be cut
    frame: (V, [x0, x1, y0, y1]) => {
      const B = marks.map((m) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [p, up, side] of m.all) { const v = [p[0] - V.eye[0], p[1] - V.eye[1], p[2] - V.eye[2]], z = -(v[0] * V.eye[0] + v[1] * V.eye[1] + v[2] * V.eye[2]) / Math.hypot(...V.eye); if (z < 4) continue; const f = V.dist / z, X = (v[0] * V.R[0] + v[2] * V.R[2]) * f, Y = (v[0] * V.U[0] + v[1] * V.U[1] + v[2] * V.U[2]) * f; a = Math.min(a, X - side * f); b = Math.max(b, X + side * f); c = Math.min(c, Y - up * f); d = Math.max(d, Y + up * f); } return { a, b, c, d, first: m.first }; }).filter((q) => q.a < q.b); if (!B.length) return;
      const at = (key, t) => { const L = B.map((q) => q[key]).sort((p, q) => p - q); return L[Math.round((L.length - 1) * t)]; }, S = B.find((q) => q.first) || B[0], l = Math.min(S.a, at('a', 0.1)), r = Math.max(S.b, at('b', 0.88)), lo = Math.min(S.c, at('c', 0.06)), hi = Math.max(S.d, at('d', 0.9));
      const s = Math.max(V.s * 0.62, Math.min(V.s * 2.1, (x1 - x0) / (r - l), (y1 - y0) / (hi - lo))), w = (r - l) * s, h = (hi - lo) * s; V.s = s; V.cx = x0 + (x1 - x0 - w) * 0.55 + w - r * s; V.cy = y0 + (y1 - y0 - h) * (room ? 0.75 : 0.8) + hi * s; },
    gloss: D.ground === 'water' ? 0.62 : gloss, ripple: D.ground === 'water' ? (p) => wet(p) * 0.09 : null, haze,
    // the painter's light on a thing, and then the lamps'
    light: (p, n, m, o, V) => { lamps(p, n, m.metal ? [0.42, 0.42, 0.44] : m.a, o); hold(o); },
    sky: (d, x, y, V, o) => { if (D.moon && !moon) moon = V.toward(V.cx + V.half * 1.02, V.h * 0.17); sky(d, x, y, V, o); },
    wall: (p, sh, x, y, V, o) => plane(p, [0, 0, 1], wall(p[0] / k, p[1] / k, V.s * k), sh, V, x, y, o),
    ground: (p, d, t, sh, x, y, V, o) => {
      if (ground) { plane(p, [0, 1, 0], ground(p[0] / k, p[2] / k, (V.s * k * V.dist * Math.abs(d[1]) ** 0.5) / t), sh, V, x, y, o); return haze(t, V, o); }
      // water gives back the sky, broken up, and the lamps as long trembling streaks
      if (D.moon && !moon) moon = V.toward(V.cx + V.half * 1.02, V.h * 0.17); const r = wet(p), up = [d[0] + r * 0.05, Math.abs(d[1]) + 0.02 + Math.abs(r) * 0.16, d[2]], f = 0.3 + 0.7 * (1 - Math.abs(d[1])) ** 3; sky(up, x, y, V, T, true); const q = quiet(V, x), band = 0.82 + 0.5 * r; for (let i = 0; i < 3; i++) o[i] = (T[i] * f * 0.8 + low[i] * 0.1) * band * q;
      for (const l of points) { const a = [l.at[0] - p[0], l.at[1] - p[1], l.at[2] - p[2]], b = Math.hypot(a[0], a[2]) || 1, e = Math.hypot(d[0], d[2]) || 1, side = Math.abs((a[0] * d[2] - a[2] * d[0]) / (b * e)), rise = a[1] / b - Math.abs(d[1]) / e; if (a[0] * d[0] + a[2] * d[2] < 0) continue; const g = l.k * Math.exp(-(((side * b) / (0.32 * k + 0.035 * b + 0.5 * Math.abs(r))) ** 2)) * Math.exp(-((rise / 0.22) ** 2)) * (r > -0.04 ? 0.95 : 0.22) * Math.min(1, l.r / (b * 0.35 + 1)); for (let i = 0; i < 3; i++) o[i] += l.c[i] * g * 0.7 * q; }
      haze(t, V, o); hold(o);
    },
    // a little light in the air round each lamp that can be seen
    halo: (V, clear) => H.length && H.V === V ? H : ((H.length = 0), (H.V = V), points.forEach((q) => { const s = V.spot(q.at); if (s && clear(q)) H.push({ x: s[0], y: s[1], r: cl(q.r * V.s * s[2] * 0.42, 3, 34), c: q.c, k: 0.17 * q.k * quiet(V, s[0]) }); }), H),
  };
}
