// Draws the pictures on the four postage stamps on the Add funds page, smallest amount to largest, with the blog's pixel art
// engine: a rowing boat, a sailing boat, a small cargo ship and a container ship, all on the same sea.
//   node panel/art/boats.mjs [one|two|three|four] [stamp|wide]   -> panel/assets/boat-1.png to boat-4.png, and boat-1-wide.png and so on for the receipt
// Each file is a film: six seconds at 15 frames a second, one frame under the other. The page shows the first one, and plays the
// rest by sliding the picture up while a stamp is pointed at or picked.
// One pixel in a file is one cell. The page shows each at 3 screen pixels, with the lines between the cells on top, as everywhere else.
import { writeFileSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { prepare, view, mix } from '../../blog/art/engine.js'; import { buffers, trace, develop, hash } from '../../blog/art/painter.js'; import { build } from '../../blog/art/things.js'; import { reel, FPS, TURN } from '../../blog/art/motion.js'; import { png } from '../../blog/art/png.js';
// a hull, bow to +x: `flare` leans the bow out over the water
function hull(b, { L, B, H, color, boot = '#8f2a22', flare = 0.5, sheer = 0.18 }) {
  const h = b.mat({ color, rough: 0.38 }), r = b.mat({ color: boot, rough: 0.5 }), dk = b.mat({ color: '#6d5a4a', rough: 0.8 }), tr = b.mat({ color: '#e9e6de', rough: 0.4 });
  const half = (u, v) => { const n = Math.max(0, (u - 0.70) / 0.30), s = Math.max(0, (0.10 - u) / 0.10), top = 1 - n ** 2.4, low = 1 - n ** 1.35; return Math.max(0.004, B / 2 * mix(low, top, v) * (1 - 0.22 * s * (1 - v * 0.6))); };
  const x = (u, v) => -L / 2 + L * u + Math.max(0, u - 0.8) / 0.2 * v * flare * H, y = (u, v) => -0.3 * H + v * (1.3 * H + Math.max(0, u - 0.72) ** 1.5 * sheer * 14 * H * 0.5);
  const side = (v0, v1, m) => { for (const s of [1, -1]) b.sheet(44, 5, (u, q) => { const v = mix(v0, v1, q); return [x(u, v), y(u, v), s * half(u, v)]; }, m, { flip: s < 0 }); };
  side(0, 0.36, r); side(0.36, 0.95, h); side(0.95, 1, tr);
  b.sheet(1, 6, (u, v) => [x(0, v), y(0, v), mix(-1, 1, u) * half(0, v)], h, { flip: false }); b.sheet(40, 2, (u, v) => [x(u, 0.93), y(u, 0.93), mix(-1, 1, v) * half(u, 0.93)], dk);
  return { x, y, half, deck: (u) => y(u, 0.93) };
}
function house(b, { at, w, d, tiers, th, color = '#f1efe9', funnel = '#1d5c8f' }) {
  const m = b.mat({ color, rough: 0.45 }), g = b.mat({ color: '#142433', rough: 0.12 }), f = b.mat({ color: funnel, rough: 0.4 }), k = b.mat({ color: '#22252b', rough: 0.5 });
  b.group({ at }, () => {
    for (let i = 0; i < tiers; i++) { const s = 1 - i * 0.03; b.box([w * s, th * 0.96, d * s], m, { at: [0, th * (i + 0.5), 0], round: 0.02, seg: 1 }); if (i > 0 || tiers < 3) for (const sx of [1, -1]) b.box([0.02, th * 0.34, d * s * 0.84], g, { at: [sx * w * s / 2, th * (i + 0.56), 0], round: 0, seg: 0 }); for (const sz of [1, -1]) b.box([w * s * 0.8, th * 0.32, 0.02], g, { at: [0, th * (i + 0.56), sz * d * s / 2], round: 0, seg: 0 }); }
    const y = th * tiers; b.box([w * 0.9, th * 0.9, d * 1.22], m, { at: [w * 0.06, y + th * 0.45, 0], round: 0.02, seg: 1 }); b.box([0.03, th * 0.46, d * 1.16], g, { at: [w * 0.52, y + th * 0.52, 0], round: 0, seg: 0 }); for (const s of [1, -1]) b.box([w * 0.8, th * 0.44, 0.03], g, { at: [w * 0.06, y + th * 0.52, s * d * 0.611], round: 0, seg: 0 });
    b.cyl(0.05 * th * 1.6, th * 2.2, k, { n: 8 }); b.group({ at: [w * 0.1, y + th * 0.9, 0] }, () => { b.cyl(th * 0.06, th * 1.5, m, { n: 8 }); b.box([th * 0.08, th * 0.08, th * 0.9], m, { at: [0, th * 0.9, 0], round: 0, seg: 0 }); });
    b.group({ at: [-w * 0.72, y - th * 0.6, 0] }, () => { b.cyl(th * 0.42, th * 2, f, { n: 18 }); b.cyl(th * 0.43, th * 0.34, k, { n: 18 }); b.group({ at: [0, th * 1.7, 0] }, () => b.cyl(th * 0.43, th * 0.32, k, { n: 18 })); });
  });
}
const flagAt = (b, at, s = 1) => b.group({ at, size: s }, () => { b.cyl(0.02, 1.25, b.mat({ color: '#d8d8d6', rough: 0.4 }), { n: 8 }); const m = b.mat({ color: '#fff', rough: 0.75, tex: 'flag' }); b.move(6, (p) => b.sheet(26, 14, (u, v) => [-0.02 - u * 1.0, 0.66 + v * 0.55 - u * u * 0.05, Math.sin(u * 7 + 0.4 - Math.PI * 2 * p) * 0.07 * (0.25 + u)], m, { flip: true })); });
// how a ship rides the swell: the bigger, the less
const ride = (b, heave, roll, fn) => b.sway((up, by) => b.group({ at: [0, up * heave, 0], roll: by * roll, tilt: up * roll * 1.4 }, fn));
const SHIPS = {
  // a rowing boat with one crate aboard
  one: { cam: { from: [0.25, 1.5, 6.3], fov: 33 }, more: [{ kind: 'boat', at: [-0.15, -0.06, 0], turn: -24, size: 1, color: '#f4f1e8', trim: '#2a62a6' }, { kind: 'crate', at: [0.30, 0.34, 0.12], turn: -20, size: 0.62 }], build() {} },
  two: { cam: { from: [0.2, 2.1, 10.2], fov: 33 }, more: [{ kind: 'sailboat', at: [0, 0, 0], turn: 14, sail: '#f2ead8', trim: '#234a72', lean: 6, size: 1.1 }], build() {} },
  three: { cam: { from: [0.3, 2.7, 17], fov: 33 }, more: [], build(b) { b.group({ at: [0, 0, 0], turn: -26 }, () => ride(b, 0.05, 0.7, () => { const S = hull(b, { L: 9.6, B: 2.3, H: 1.0, color: '#b9402c', boot: '#2a2d35' }); house(b, { at: [-3.35, 0.95, 0], w: 1.5, d: 1.8, tiers: 3, th: 0.72, funnel: '#1f4e8c' }); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) build(b, { things: [{ kind: 'container', at: [-1.15 + i * 2.52, 0.92 + k * 1.0, (j - 0.5) * 1.03], color: ['#2f6fb3', '#ece8de', '#2f7d5b', '#e0a52c'][(i + k * 2 + j) % 4] }] }); flagAt(b, [-4.6, 1.0, 0], 1.0); })); } },
  // five bays of boxes, big enough that each one is a clean block of colour, and a sailing boat alongside to show the size of it
  four: { cam: { from: [0, 2.4, 29], fov: 33 }, more: [], build(b, { at = [-9.6, 0, -29], size = 1, color = '#22344f' } = {}) { b.group({ at, size, turn: -30 }, () => ride(b, 0.1, 0.35, () => {
    const L = 46, B = 7.4, H = 3.7, top = H * 0.99, bay = L * 0.72 / 5, tall = 1.95, C = ['#c23b2e', '#2f6fb3', '#ece8de', '#e0a52c', '#2f7d5b']; hull(b, { L, B, H, color, flare: 0.75 }); house(b, { at: [-L * 0.36, top - 0.1, 0], w: L * 0.055, d: B * 0.82, tiers: 7, th: 1.05, funnel: '#d62828' });
    for (let i = 0; i < 5; i++) { const n = i > 3 ? 2 : 3, d = B * 0.92 / 3; for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) b.box([bay * 0.94, tall * 0.97, d * 0.97], b.mat({ color: C[(i * 2 + k * 3 + (i * k) % 2 + j) % 5], rough: 0.55 }), { at: [-L * 0.29 + (i + 0.5) * bay, top + (k + 0.5) * tall, (j - (n - 1) / 2) * d], round: 0, seg: 0 }); }
  })); } },
};
const SEA = { kind: 'sea', tint: [0.004, 0.17, 0.215] };
const land = (o) => ({ kind: 'land', shape: 'isles', seed: 547, height: 1, near: 26, water: true, trees: 60, tree: 'tree', color: '#4c7a45', front: -9, ...o }), floor = (deep) => ({ kind: 'box', dims: [90, 0.1, 60], at: [0, -deep, 4], color: '#efe2c4' });
const palm = (x, z, height, seed, lean = -0.4, y = 0.3) => ({ kind: 'palm', at: [x, y, z], seed, height, lean }), rock = (x, z, w, h, seed, turn = 0) => ({ kind: 'rock', at: [x, h * 0.12, z], seed, size: [w, h, w * 0.85], stone: 'granite', turn });
const BACK = {
  one: [floor(1.5), land({ seed: 547, near: 20 }), rock(3.0, -2.6, 1.9, 1.15, 23, 220), rock(1.9, -2.2, 0.8, 0.5, 7, 40), palm(2.9, -3.1, 3.0, 26, -0.5, 0.7), palm(3.4, -3.3, 2.5, 6, 0.3, 0.7)],
  two: [floor(2.0), land({ seed: 312, near: 26 }), rock(6.6, -8, 3.4, 2.1, 14, 20), palm(6.2, -8.6, 3.6, 22, -0.5, 1.4), palm(7.0, -8.4, 3.0, 9, 0.4, 1.4)],
  three: [floor(2.8), land({ seed: 88, near: 34 }), rock(-9.6, -16, 4.6, 2.5, 31, 80), palm(-9.2, -16.6, 4.6, 12, 0.5, 1.6), palm(-10.4, -16.4, 4.0, 5, -0.4, 1.6)],
  four: [floor(5), land({ seed: 19, near: 60 }), { kind: 'sailboat', at: [6.35, 0, 8], turn: 160, size: 0.8, sail: '#f2ead8', trim: '#a8382c' }],
};
// The stamps are small, so each picture gets its own framing: the ship whole and to the left, and open sky on the right, which is
// where the postmark lands.
const STAMP = {
  one: { cam: { from: [0.25, 1.35, 7.6], fov: 33 }, back: [floor(1.5), land({ seed: 547, near: 24, height: 0.5 }), rock(3.6, -1.6, 1.2, 0.42, 23, 220), rock(2.75, -1.3, 0.6, 0.24, 7, 40), palm(-3.6, -5.2, 3.1, 26, 0.5, 0.2), palm(-4.4, -5.4, 2.7, 6, -0.3, 0.2), rock(-4.1, -5.2, 2.2, 0.8, 31, 80)] },
  two: { cam: { from: [0.2, 1.9, 13.4], fov: 33 }, back: [floor(2.0), land({ seed: 312, near: 30, height: 0.7 }), rock(6.4, -3.4, 2.1, 0.75, 14, 20), rock(4.9, -3.0, 1.0, 0.42, 7, 60)] },
  three: { cam: { from: [0.3, 2.5, 21], fov: 33 }, back: [floor(2.8), land({ seed: 88, near: 40, height: 0.6 }), rock(-11.6, -18, 5.0, 2.3, 31, 80), palm(-11.0, -18.6, 5.2, 12, 0.5, 1.4), palm(-12.6, -18.4, 4.4, 5, -0.4, 1.4)] },
  four: { cam: { from: [0, 2.7, 37], fov: 33 }, ship: { at: [-1.9, 0, 0], size: 0.5 }, back: [floor(5), land({ seed: 19, near: 60, height: 0.6 }), { kind: 'sailboat', at: [6.6, 0, 14], turn: 160, size: 0.8, sail: '#f2ead8', trim: '#a8382c' }] },
};
function scene(k, stamp) { const S = SHIPS[k], c = stamp ? STAMP[k].cam : S.cam, back = stamp ? STAMP[k].back : BACK[k]; return { time: 'day', sky: { seed: 47 + k.length, clouds: stamp ? 0 : 0.75 }, light: { azimuth: -52, elevation: 26 }, ground: SEA, camera: { from: c.from, to: [c.from[0] * 0.2, c.from[1] - Math.hypot(c.from[0] * 0.8, c.from[2]) * Math.tan((c.pitch ?? 6) * Math.PI / 180), 0], fov: c.fov }, things: [...S.more, ...back], lamps: [] }; }
const SHAPES = { '': { w: 80, h: 24, frame: { x: 0.4, y: 0.66, unit: 30 } }, '-wide': { w: 220, h: 64, frame: { x: 0.5, y: 0.62, unit: 62 } } };
const dir = fileURLToPath(new URL('../assets/', import.meta.url)), zip = (raw) => deflateSync(raw, { level: 9 }), [only, shape] = process.argv.slice(2);
for (const [i, k] of Object.keys(SHIPS).entries()) {
  if (only && only !== k) continue;
  for (const [name, { w, h, frame }] of Object.entries(SHAPES)) {
    if (shape && (shape === 'wide') !== (name === '-wide')) continue;
    let mine = 0; const all = (b, s) => { build(b, s); if (b.mode === 2) b.parts = mine; else mine = b.parts; SHIPS[k].build(b, name ? undefined : STAMP[k].ship); };    const W = prepare(scene(k, !name), all);
    const V = view(W, w, h, frame), B = buffers(V); trace(W, V, B, 0, h); const live = Object.fromEntries(Object.entries(B).map(([n, a]) => [n, a.slice()])), { palette } = develop(W, V, B);
    // The boats and flags come round every six seconds; the water never does. So the end of the film runs on for a second under
    // the start of it, and the start comes through a cell at a time, which nobody can tell from the light on the water.
    const R = reel(W, V, live, palette, all), n = FPS * TURN, over = FPS, film = []; for (let f = 0; f < n + over; f++) film.push(Uint8Array.from(R.draw(f / FPS)));
    for (let f = 0; f < over; f++) for (let c = 0; c < w * h; c++) if (hash(c % w, (c / w) | 0) > (f + 1) / (over + 1)) film[f][c] = film[n + f][c];
    const strip = new Uint8Array(w * h * n); film.slice(0, n).forEach((p, f) => strip.set(p, f * w * h));
    writeFileSync(`${dir}boat-${i + 1}${name}.png`, await png({ w, h: h * n, palette, index: strip }, zip));
  }
}
