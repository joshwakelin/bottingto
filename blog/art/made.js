// A place Claude makes up. It can show anything: Claude designs the things in it out of a few plain shapes, and says how they stand. All
// the rest is ours and the same as in places.js: hundreds of them, on a wall, on shelves, down an aisle or in ranks on a floor, with the
// labels, boards and small lamps those have, the same camera and the same light, the left dark for the title, and most of them in dull
// colours with about one in six awake. So whatever is in the picture, it is one of ours. Nothing in a design is trusted: tidy() makes it sane.
import { RAD, X, Y, Z, box, pin, cone, ball, hoop, prism, spire, place, together } from './solids.js';
import { WALL, AISLE, LEFT, MINT, AMBER, OFF, CREAM, BRIGHT, DULL, aisle, sheet, slab, bulb, cord, luck, of } from './places.js';

export const LAYOUTS = {
  wall: { rigs: ['steel', 'lamp', 'night'], look: WALL, say: 'each hanging in its own square of a panelled wall, with a label and a small lamp. For flat things, and things best seen from the front' },
  shelves: { rigs: ['lamp', 'steel', 'night'], look: { ...WALL, wall: -1.9, turn: -34, pitch: 9, dx: 0.18 }, say: 'side by side on long shelves, with label clips. For things that stand, and are kept, stored or sold' },
  aisle: { rigs: ['night', 'lamp', 'steel'], look: AISLE, say: 'the same shelves on both sides of a passage, lamps overhead and a lit door at the far end. For a room somebody could walk down' },
  floor: { rigs: ['mat', 'night', 'lamp', 'neon', 'steel'], look: { size: 11.5, turn: -30, pitch: 17, floor: 0, dist: 62, many: 1, dx: 0.16, dy: 0.4, whole: 1, hush: 1 }, say: 'standing in ranks on a dark floor, seen from a little above, away into the distance. For things that stand outdoors or in a crowd: tents, trees, boats, cars, houses, people-sized things' },
};
export const SHAPES = {
  box: 'a block, w wide, h tall, d deep', cylinder: 'upright and round, w wide, h tall', disc: 'round, its flat side to the front, w wide, d thick', ball: 'w wide', ring: 'a hoop seen from the front, w wide, d thick', cone: 'upright, w wide at the bottom, h tall, pointed on top', prism: 'a triangle seen from the front, like a tent, a roof or a sail, w wide at the bottom, h tall, d deep', bar: 'a round rod, w thick, h long, upright until it is tilted',
};
export const PAINTS = { steel: 'bright metal', gun: 'dark metal', black: 'black', cream: 'paper, enamel, labels, faces', accent: 'the bright colour, a different one for each', lamp: 'a small light, lit on some', window: 'a warm lit window, lit on some' };
export const SIZES = { small: 2.8, medium: 3.5, large: 4.4 }, FACES = ['front', 'side', 'up'];

const fin = (v, d, lo, hi) => { v = Number(v); return v === null || !Number.isFinite(v) ? d : Math.max(lo, Math.min(hi, v)); }, HEX = /^#[0-9a-f]{6}$/i, one = (v, L, d) => (L.includes(v) ? v : d), r2 = (v) => Math.round(v * 100) / 100;
// how far a part reaches from its middle: to the side, up, and towards us
const span = (p) => {
  const w = p.w / 2, h = p.h / 2, d = p.d / 2, [a, b, c] = { ball: [w, w, w], disc: [w, w, d], ring: [w, w, d], cylinder: [w, h, w], cone: [w, h, w], bar: [w, h, w] }[p.shape] || [w, h, d], s = Math.abs(Math.sin(p.tilt * RAD)), k = Math.abs(Math.cos(p.tilt * RAD)), x = a * k + b * s, y = a * s + b * k; return p.face === 'side' ? [c, y, x] : p.face === 'up' ? [x, c, y] : [x, y, c]; };
// Nothing hangs in the air: parts that touch neither the rest nor what the thing stands on (or hangs on, on a wall) are moved, all together,
// by as little as it takes to touch it
function joined(P, wall) {
  const S = P.map(span), K = ['x', 'y', 'z'], gap = (a, b) => K.map((k, i) => { const d = P[b][k] - P[a][k], r = Math.abs(d) - S[a][i] - S[b][i]; return r > 0 ? Math.sign(d) * r : 0; }), far = (g) => Math.hypot(...g), size = Math.max(...P.map((p, i) => p.y + S[i][1])) - Math.min(...P.map((p, i) => p.y - S[i][1])), near = 0.02 * size;
  const rest = wall ? Math.min(...P.map((p, i) => p.z - S[i][2])) : Math.min(...P.map((p, i) => p.y - S[i][1])), held = P.map((p, i) => (wall ? p.z - S[i][2] : p.y - S[i][1]) - rest < near * 2);
  const reach = () => { for (let more = true; more;) { more = false; P.forEach((p, a) => { if (!held[a] && P.some((q, b) => held[b] && far(gap(a, b)) < near)) more = held[a] = true; }); } };
  for (reach(); held.includes(false); reach()) { let best = null; P.forEach((p, a) => { if (!held[a]) P.forEach((q, b) => { if (held[b]) { const g = gap(a, b), d = far(g); if (!best || d < best.d) best = { a, g, d }; } }); }); const L = [best.a]; for (let i = 0; i < L.length; i++) P.forEach((p, b) => { if (!held[b] && !L.includes(b) && far(gap(L[i], b)) < near) L.push(b); }); for (const i of L) { K.forEach((k, j) => { P[i][k] += best.g[j] * 1.02; }); held[i] = true; } }
  return P;
}
// one thing: its parts, made to stand on the bottom of its square and to reach near its top or its sides, however big it was drawn. So it is
// never a dot, never too big and never in the air
function sane(t, wall) {
  let P = (t && Array.isArray(t.parts) ? t.parts : []).slice(0, 24).filter((p) => p && Object.hasOwn(SHAPES, p.shape)).map((p) => ({ shape: p.shape, x: fin(p.x, 0, -20, 20), y: fin(p.y, 5, -20, 30), z: fin(p.z, 0, -10, 10), w: fin(p.w, 2, 0.02, 24), h: fin(p.h, 2, 0.02, 30), d: fin(p.d, 1, 0.02, 16), tilt: fin(p.tilt, 0, -180, 180), face: one(p.face, FACES, 'front'), paint: Object.hasOwn(PAINTS, p.paint) || HEX.test(p.paint) ? p.paint : 'gun' }));
  if (!P.some((p) => p.paint !== 'lamp')) return null;
  P = joined(P, wall); const S = P.map(span), lo = (k, i) => Math.min(...P.map((p, n) => p[k] - S[n][i])), hi = (k, i) => Math.max(...P.map((p, n) => p[k] + S[n][i])), L = lo('x', 0), R = hi('x', 0), B = lo('y', 1), T = hi('y', 1), N = lo('z', 2), F = hi('z', 2), k = Math.min(9.4 / (R - L), 9.7 / (T - B), 11 / (F - N));
  P = P.map((p) => ({ ...p, x: r2((p.x - (L + R) / 2) * k), y: r2((p.y - B) * k), z: r2((p.z - (N + F) / 2) * k), w: r2(Math.min(11, p.w * k)), h: r2(Math.min(11, p.h * k)), d: r2(Math.min(11, p.d * k)) })); return { often: Math.round(fin(t.often, 3, 1, 9)), tall: r2((T - B) * k), deep: r2((F - N) * k), parts: P };
}
// a design with nothing in it that should not be there, or null when there is nothing to show. Tidying a sound one again changes nothing
export function tidy(a) {
  if (!a || typeof a !== 'object' || !Array.isArray(a.things)) return null; const things = a.things.slice(0, 6).map((t) => sane(t, a.layout === 'wall')).filter(Boolean); if (!things.length) return null;
  return { layout: one(a.layout, Object.keys(LAYOUTS), 'shelves'), size: one(a.size, Object.keys(SIZES), 'medium'), cords: a.cords === true, things, centre: sane(a.centre, a.layout === 'wall') };
}

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), code = (c) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
// a colour on a thing that is awake, never glaring, and on one that is not: most of the way to dull steel
const bright = (h) => { const c = rgb(h), m = Math.max(...c); return code(m > 224 ? c.map((v) => (v * 224) / m) : m < 40 ? c.map((v) => v + 18) : c); }, asleep = (h) => { const c = rgb(h), l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]; return code(c.map((v, i) => (v * 0.42 + l * 0.3) * 0.72 + [16, 21, 27][i])); };

// how many are awake. The places we built have colour on about a twentieth of the picture, so things with a lot of colour on them wake up
// less often than things with a little: a tent one time in six, a bicycle with a painted frame one time in three
const coloured = (p) => p.paint === 'accent' || p.paint === 'cream' || p.paint === 'window' || (p.paint[0] === '#' && Math.max(...rgb(p.paint)) - Math.min(...rgb(p.paint)) > 60), waking = (T) => { const n = T.reduce((q, t) => q + t.often, 0), a = T.reduce((q, t) => q + t.often * Math.min(0.6, t.parts.filter(coloured).reduce((m, p) => m + (p.w * (p.shape === 'ball' || p.shape === 'disc' ? p.w * 0.8 : p.shape === 'ring' ? p.d * 3 : p.shape === 'prism' || p.shape === 'cone' ? p.h / 2 : p.h)) / 100, 0)), 0) / n; return Math.max(0.15, Math.min(0.36, 0.065 / Math.max(0.05, a))); };

// one thing with its bottom at y 0: u is how big its square is, `up` whether it is awake, k and h its own luck
function build1(t, u, up, k, h) {
  const s = u / 10, own = of(BRIGHT, k), dull = of(DULL, h), paint = (p, i) => {
    if (p === 'lamp') return up || (h * 7 + i * 0.37) % 1 > 0.72 ? ((k * 5 + i * 0.29) % 1 > 0.8 ? AMBER : MINT) : OFF; if (p === 'window') return up || (h * 5) % 1 > 0.8 ? '*#c98a42' : '#141b26'; if (p === 'cream') return up ? CREAM : '~#8b8676'; if (p === 'accent') return up ? own : dull; if (p[0] === '#') return up ? bright(p) : asleep(p); return p; };
  return t.parts.map((p, i) => {
    const m = paint(p.paint, i), w = Math.max(0.05, (p.w * s) / 2), H = Math.max(0.05, (p.h * s) / 2), d = Math.max(0.04, (p.d * s) / 2), O = [0, 0, 0], e = Math.min(0.07, w * 0.4, H * 0.4, d * 0.4);
    const q = { box: () => box(O, X, Z, w, H, d, e, m), cylinder: () => pin(O, Y, w, H, m, Math.min(0.1, w * 0.4, H * 0.4)), disc: () => pin(O, Z, w, d, m, Math.min(0.05, d * 0.4)), ball: () => ball(O, w, m), ring: () => hoop(O, Z, Math.max(0.06, w - d), d, m), cone: () => spire(O, w, H, m), prism: () => prism(O, w, H, d, m), bar: () => cone([0, Math.min(0, -H + w), 0], [0, Math.max(0.01, H - w), 0], w, w, m) }[p.shape]();
    return place([q], { roll: p.tilt, yaw: p.face === 'side' ? 90 : 0, pitch: p.face === 'up' ? -90 : 0, to: [p.x * s, p.y * s, p.z * s] })[0]; });
}

export function madePlace(spec) {
  const D = tidy(spec); if (!D) throw new Error('There is nothing in that design'); const { rigs, look } = LAYOUTS[D.layout], U = D.layout === 'aisle' ? Math.min(3, SIZES[D.size]) : SIZES[D.size] * (D.layout === 'floor' ? 0.84 : 1), wake = 1 - waking(D.things) * (D.layout === 'aisle' ? 1.7 : 1), all = D.things.reduce((n, t) => n + t.often, 0), pick = (k) => { let n = k * all; for (const t of D.things) if ((n -= t.often) < 0) return t; return D.things[0]; }, C = D.centre;
  return { rigs, look: D.layout === 'floor' ? { ...look, size: look.size * (U > 4 ? 1.08 : U < 3 ? 0.86 : 1) } : look, build: (s) => {
    const h = luck(s), P = [];
    if (D.layout === 'floor') {
      // `clear`: as the camera sees it, not so far to the left that it would stand under the title
      const g = U * 1.22, clear = (x, z) => ((0.866 * x + 0.5 * z) * 62) / (62 + 0.5 * x - 0.866 * z) > -14.5, big = U * 3.1, cx = 2 * g, cz = 7 - 4 * g * 1.06; if (C) P.push(...together(place(build1(C, big, true, h(1, 2), 0.1), { to: [cx, 0, cz], yaw: -8 })));
      for (let r = 0; r < 15; r++) for (let q = -5; q < 14; q++) { const x = q * g + (r & 1) * (g / 2), z = 7 - r * g * 1.06, lead = r === 2 && q === 1; if (!clear(x, z)) continue; if (C && Math.abs(x - cx) < big * 0.5 && Math.abs(z - cz) < Math.max(g * 0.8, big * 0.05 * C.deep)) continue; P.push(...together(place(build1(pick(h(r, q, 5)), U * (0.92 + h(r, q, 2) * 0.16), lead || h(q, r) > wake, h(r, q, 1), h(q, r, 4)), { to: [x, 0, z], yaw: (h(q, r, 9) - 0.5) * 26 }))); } return P;
    }
    const wall = D.layout === 'wall', most = Math.max(0.42, Math.max(...D.things.map((t) => t.tall)) / 10) * U, H = wall ? most * 0.9 + 0.75 : most + 0.62, rows = Math.ceil(33 / H), cols = Math.ceil(56 / U), top = 16.4;
    // a centrepiece takes the place of a few squares, where the lamp is brightest and every crop of the picture shows it
    const n = Math.max(2, Math.round(7.2 / U)), m = Math.max(2, Math.round(7.2 / H)), i0 = Math.round((1.6 - LEFT) / U - n / 2), j0 = Math.round((top + 0.2) / H - m / 2), taken = (i, j) => C && i >= i0 && i < i0 + n && j >= j0 && j < j0 + m;
    P.push(sheet(wall ? '#262e38' : '#1c1f25', -17, 17, wall ? -0.3 : -1.9));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = LEFT + (i + 0.5) * U, y = top - (j + 1) * H, k = h(i, j), up = h(j, i, 3) > wake, t = pick(h(j, i, 5)), gone = h(i, j, 6) > 0.955, G = [], open = taken(i, j), last = j === j0 + m - 1;
      if (wall) { if (open) continue; G.push(slab(x, y + H / 2, -0.02, U / 2 - 0.07, H / 2 - 0.07, 0.1, h(i, j, 8) > 0.5 ? '#3a4452' : '#343d4a', 0.04), slab(x - U * 0.1, y + 0.3, 0.12, U * 0.25, 0.11, 0.02, '~#b9b3a2', 0.01), bulb(x + U * 0.33, y + 0.3, 0.12, 0.11, up ? (k > 0.5 ? AMBER : MINT) : h(j, i, 7) > 0.8 ? MINT : OFF)); if (!gone) G.push(...place(build1(t, U * 0.88, up, k, h(j, i)), { to: [x, y + 0.52 + (H - 0.7 - (U * 0.88 * t.tall) / 10) / 2, 0.1 + t.deep * U * 0.044] })); } else {
        if (!open || last) G.push(box([x, y - 0.1, -0.6], X, Y, U / 2, 1.3, 0.1, 0.02, '#46413c'), slab(x, y - 0.1, 0.72, U / 2, 0.13, 0.03, '#6b6258', 0.01), slab(x, y - 0.1, 0.78, U * 0.17, 0.12, 0.02, '~#b9b3a2', 0.01)); if (h(j, i, 7) > 0.86 && (!open || last)) G.push(bulb(x + U * 0.3, y - 0.1, 0.78, 0.11, k > 0.6 ? AMBER : MINT));
        if ((i - i0) % 4 === 0 && !(open && i > i0)) G.push(slab(x - U / 2, y + H / 2, -0.6, 0.09, H / 2, 1.25, '#3c3834', 0.03)); if (!gone && !open) G.push(...place(build1(t, U * (0.86 + h(i, j, 2) * 0.09), up, k, h(j, i)), { to: [x + (h(i, j, 4) - 0.5) * 0.16, y, -0.55 + h(i, j, 11) * 0.2], yaw: (h(j, i, 9) - 0.5) * 22 })); }
      if (G.length) P.push(...together(G));
    }
    if (C) { const w = n * U, t = m * H, u = Math.min(w, t) * 0.94, x = LEFT + (i0 + n / 2) * U, y = top - (j0 + m) * H; if (wall) P.push(...together([slab(x, y + t / 2, -0.02, w / 2 - 0.07, t / 2 - 0.07, 0.1, '#3f4a59', 0.05)])); P.push(...together(place(build1(C, u, true, h(1, 2), 0.1), { to: [x, wall ? y + (t - (u * C.tall) / 10) / 2 : y, wall ? 0.1 + C.deep * u * 0.05 : -0.4], yaw: wall ? 0 : -6 }))); }
    if (wall && D.cords) for (let i = 0; i < 15; i++) { const f = (a, k, q) => Math.floor(h(i, a) * k) + q, x = LEFT + (f(21, cols - 6, 0) + 0.83) * U, y = (a) => top - f(a, rows * 0.6, 1) * H + 0.3; P.push(...together(cord([x, y(22)], [x + f(23, 4, 2) * U, y(24)], 2 + h(i, 25) * 5, 1.6 + h(i, 26) * 1.2, 0.17, BRIGHT[i % 6]))); }
    return D.layout === 'aisle' ? aisle(P, s.rig === 'night' ? '*#a9d4e8' : '*#e8a34e') : P;
  } };
}
