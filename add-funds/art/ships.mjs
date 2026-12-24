// The four boats on the stamps, built out of real parts so the painter can light them, shade them and mirror them in the water.
// Every one lies along x, bow to +x, with the waterline at y = 0.
import { mix, sm } from '../../blog/art/engine.js';
const TAU = Math.PI * 2, bar = (b, p, q, r, m, k = 6) => b.tube([p, q], r, m, { steps: 1, k, caps: false });
// how a boat rides the swell: the bigger, the less
const ride = (b, heave, roll, pitch, fn) => b.sway((up, by) => b.group({ at: [0, up * heave, 0], roll: by * pitch, tilt: up * roll }, fn));

// A hull from its lines: `sheer`, `keel` and `beam` along u (0 at the stern, 1 at the bow), `rake` is how far the stem leans out.
// bands: [[from, to, material], ...] up the side, 0 at the keel and 1 at the rail
function hull(b, { L, sheer, keel, beam, rake, full = 0.42, nu = 56 }, bands, inside, transom) {
  const y = (u, v) => mix(keel(u), sheer(u), v), x = (u, v) => -L / 2 + L * u - rake * (1 - v) ** 1.5 * sm(0.55, 1, u), z = (u, v) => beam(u) * v ** mix(full, 1.15, sm(0.45, 1, u));
  for (const s of [1, -1]) { for (const [a, c, m, out = 0] of bands) b.sheet(nu, 4, (u, v) => { const q = mix(a, c, v); return [x(u, q), y(u, q), s * (z(u, q) + out)]; }, m, { flip: s < 0 }); if (inside) b.sheet(nu, 5, (u, v) => { const q = mix(0.3, 1, v); return [x(u, q), y(u, q), s * z(u, q) * 0.95]; }, inside, { flip: s > 0 }); }
  if (transom) b.sheet(8, 5, (u, v) => [x(0, v), y(0, v), mix(-1, 1, u) * z(0, v)], transom, { flip: false });
  return { x, y, z };
}

// the flag of the Seychelles, five bands fanning out from the foot of the pole; the colours are a little deep, so that full sun makes them right
const BANDS = ['#003a86', '#e3a90c', '#bf1d1d', '#d6d6d2', '#00702f'], band = (u, v) => { const a = Math.atan2(v, u * 2) * 180 / Math.PI; return a > 56.31 ? 0 : a > 36.87 ? 1 : a > 18.43 ? 2 : a > 9.46 ? 3 : 4; };
function flag(b, at, w, h, turns = 8) {
  const M = BANDS.map((color) => b.mat({ color, rough: 0.9 })), nu = 48, nv = 24;
  b.move(turns, (p) => { const P = (u, v) => { const a = u * 7 - TAU * p; return [at[0] - 0.03 - u * w, at[1] - (1 - v) * h - 0.06 * u * u + 0.03 * u * Math.sin(a + 1.3), at[2] + 0.13 * u ** 0.9 * Math.sin(a) + 0.03 * u * Math.sin(2.1 * a + v * 2)]; };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = P(i / nu, j / nv), c = P((i + 1) / nu, j / nv), d = P((i + 1) / nu, (j + 1) / nv), e = P(i / nu, (j + 1) / nv), m = M[band((i + 0.5) / nu, (j + 0.5) / nv)]; b.tri(a, d, c, m); b.tri(a, e, d, m); } });
}

// ---- a wooden skiff with a crate of coconuts and the flag up
export function skiff(b, far) {
  const white = b.mat({ color: '#f4f1e8', rough: 0.55 }), lap = b.mat({ color: '#c9ccc6', rough: 0.6 }), red = b.mat({ color: '#b5281f', rough: 0.5 }), blue = b.mat({ color: '#1f5fa8', rough: 0.45 }), pale = b.mat({ color: '#6f97ad', rough: 0.8 }), wood = b.mat({ color: '#b27a45', rough: 0.55, tex: 'wood', scale: 1.2 }), dark = b.mat({ color: '#6b4326', rough: 0.7 }), floor = b.mat({ color: '#a8794c', rough: 0.8, tex: 'planks', scale: 1.7 });
  ride(b, 0.03, 1.6, 0.7, () => {
    const S = { L: 5.8, rake: 0.75, sheer: (u) => 0.56 + 0.05 * (1 - u) ** 2 + 0.62 * Math.max(0, (u - 0.42) / 0.58) ** 2.3, keel: (u) => -0.26 + 0.26 * Math.max(0, (u - 0.7) / 0.3) ** 2, beam: (u) => 0.86 * (u < 0.45 ? 0.8 + 0.2 * Math.sin(u / 0.45 * Math.PI / 2) : Math.max(0.012, 1 - ((u - 0.45) / 0.55) ** 2.3) ** 0.72) };
    const H = hull(b, S, [[0, 0.47, red], [0.47, 0.60, white], [0.60, 0.62, lap, 0.012], [0.62, 0.76, white], [0.76, 0.95, blue, 0.012], [0.95, 1, wood, 0.03]], pale, white);
    // rail, stem, floor, ribs, seats
    for (const s of [1, -1]) b.tube(Array.from({ length: 15 }, (_, i) => { const u = i / 14; return [H.x(u, 1), H.y(u, 1) + 0.012, s * (H.z(u, 1) + 0.01)]; }), 0.034, wood, { k: 8, steps: 4 });
    b.tube([0.35, 0.6, 0.8, 1, 1.05].map((v) => [H.x(1, Math.min(1, v)) + 0.02, H.y(1, Math.min(1, v)) + (v > 1 ? 0.1 : 0), 0]), 0.045, wood, { k: 8, steps: 3 }); bar(b, [H.x(0, 1), H.y(0, 1) + 0.01, -H.z(0, 1)], [H.x(0, 1), H.y(0, 1) + 0.01, H.z(0, 1)], 0.034, wood, 8);
    b.sheet(30, 4, (u, v) => { const q = u * 0.9 + 0.01; return [H.x(q, 0.42), H.y(q, 0.42), mix(-1, 1, v) * H.z(q, 0.42) * 0.93]; }, floor, { flip: true });
    for (let i = 1; i < 6; i++) for (const s of [1, -1]) { const u = i / 6.4; b.tube([0.42, 0.65, 0.98].map((v) => [H.x(u, v), H.y(u, v), s * H.z(u, v) * 0.93]), 0.03, wood, { k: 5, steps: 3, caps: false }); }
    for (const [u, w] of [[0.13, 0.3], [0.4, 0.26], [0.76, 0.24]]) b.box([w, 0.045, H.z(u, 0.8) * 1.92], wood, { at: [H.x(u, 0.8), H.y(u, 0.8), 0], round: 0.01, seg: 1 });
    // the crate, slatted, heaped with coconuts
    b.group({ at: [H.x(0.585, 0.42), H.y(0.585, 0.42), 0.04], turn: 6 }, () => { b.box([0.66, 0.46, 0.62], dark, { at: [0, 0.25, 0], round: 0, seg: 0 }); for (let j = 0; j < 3; j++) b.box([0.72, 0.13, 0.68], wood, { at: [0, 0.1 + j * 0.175, 0], round: 0.01, seg: 1 }); const g = b.mat({ color: '#6f9a38', rough: 0.6 }), k = b.mat({ color: '#7a5230', rough: 0.9 }); [[-0.2, 0.55, 0.15, g], [0.02, 0.6, 0.18, k], [0.22, 0.55, 0.12, g], [-0.1, 0.62, -0.12, k], [0.14, 0.62, -0.14, g], [0.02, 0.74, 0.0, g]].forEach(([x, y, z, m]) => b.ball(0.13, m, { at: [x, y, z], n: 14, squash: [1.1, 1, 1] })); });
    // an oar laid along the seats, its blade over the bow
    bar(b, [H.x(0.12, 1), 0.63, 0.42], [H.x(0.9, 1), 0.92, 0.2], 0.022, wood); b.group({ at: [H.x(0.93, 1), 0.95, 0.185], roll: 8 }, () => b.box([0.62, 0.02, 0.15], blue, { round: 0.008, seg: 1 }));
    // the outboard
    const cowl = b.mat({ color: '#20262f', rough: 0.35 }), grey = b.mat({ color: '#6b737d', rough: 0.45 }); b.group({ at: [H.x(0, 1) - 0.16, 0.62, 0], roll: 4 }, () => { b.box([0.34, 0.36, 0.28], cowl, { at: [-0.05, 0.28, 0], round: 0.07 }); b.box([0.35, 0.05, 0.29], white, { at: [-0.05, 0.2, 0], round: 0.02, seg: 1 }); b.box([0.16, 0.9, 0.12], grey, { at: [-0.02, -0.3, 0], round: 0.03, seg: 1 }); b.box([0.24, 0.12, 0.3], grey, { at: [0.1, 0.02, 0], round: 0.02, seg: 1 }); bar(b, [0.1, 0.22, 0], [0.62, 0.3, 0.1], 0.025, cowl); });
    // the pole and the flag, downwind towards the stern
    const px = H.x(0.22, 1), top = 3.0; bar(b, [px, 0.2, 0], [px, top, 0], far ? 0.05 : 0.022, wood, 8); b.ball(0.05, b.mat({ color: '#e8b844', metal: 0.8, rough: 0.3 }), { at: [px, top + 0.03, 0], n: 10 });
    flag(b, [px, top - 0.03, 0], 1.72, 0.92);
    b.tube([[H.x(1, 0.9), H.y(1, 0.9), 0.02], [H.x(1, 0.9) + 0.45, 0.4, 0.1], [H.x(1, 0.9) + 0.75, -0.2, 0.2]], 0.012, b.mat({ color: '#c9a56a', rough: 0.9 }), { k: 5, steps: 5 });
  });
}

// ---- a container ship, loaded and lit
const BOX = ['#b23a2c', '#235f9c', '#d8d4c6', '#d08a26', '#2c7a5c', '#5b4a8c', '#a8522a', '#7f8a94'];
const spin = (a, c, s = 0) => { let h = Math.imul(a * 374761393 + c * 668265263 + s * 97, 1274126177); h ^= h >>> 15; return (h >>> 0) / 4294967296; };
export function liner(b, lamps = true) {
  const navy = b.mat({ color: '#27497c', rough: 0.5 }), red = b.mat({ color: '#a8362e', rough: 0.6 }), white = b.mat({ color: '#eceae2', rough: 0.5 }), deck = b.mat({ color: '#5a4a44', rough: 0.8 }), steel = b.mat({ color: '#8b8f98', rough: 0.5 }), dark = b.mat({ color: '#1c2028', rough: 0.5 }), rail = b.mat({ color: '#e9e6dc', rough: 0.5 });
  const lit = b.mat({ color: '#ffb650', glow: 2.2 }), dim = b.mat({ color: '#2a3850', rough: 0.2 }), bridge = b.mat({ color: '#a9efe0', glow: 1.7 }), lamp = b.mat({ color: '#fff3d2', glow: 9 }), port = b.mat({ color: '#ff4a38', glow: 8 });
  const S = { L: 60, rake: 3.4, full: 0.3, sheer: (u) => 4.3 + 2.0 * sm(0.86, 0.92, u) + 0.5 * Math.max(0, (u - 0.9) / 0.1), keel: () => -1.6, beam: (u) => 4.4 * (u < 0.08 ? 0.86 + 0.14 * u / 0.08 : u < 0.72 ? 1 : Math.max(0.01, 1 - ((u - 0.72) / 0.28) ** 2.2) ** 0.8) };
  ride(b, 0.12, 0.5, 0.25, () => {
    const H = hull(b, S, [[0, 0.42, red], [0.42, 0.95, navy], [0.95, 1, rail, 0.05]], null, navy); b.sheet(60, 2, (u, v) => { const q = u * 0.995; return [H.x(q, 0.96), H.y(q, 0.96), mix(-1, 1, v) * H.z(q, 0.96)]; }, deck, { flip: true });
    // bays of boxes, five across, each one its own colour, with the steps of a real load
    const bw = 1.66, bh = 1.72, bl = 5.3, tall = [2, 3, 4, 4, 4, 3], load = (X, n, i) => { for (let k = 0; k < 5; k++) { const Z = (k - 2) * (bw + 0.05); if (Math.abs(Z) + bw / 2 > H.z(0.5 + (X + bl / 2) / 60, 1) + 0.4) continue; const top = n - (spin(i, k, 5) > 0.72 ? 1 : 0); for (let j = 0; j < top; j++) { const m = b.mat({ color: BOX[Math.floor(spin(i, k, j) * 8)], rough: 0.7 }), y = 4.5 + bh * (j + 0.5); b.box([bl, bh * 0.95, bw], m, { at: [X, y, Z], round: 0, seg: 0 }); if (k === 0) for (let r = 0; r < 7; r++) b.box([0.22, bh * 0.76, 0.07], m, { at: [X - bl / 2 + 0.5 + r * 0.72, y, Z - bw / 2 - 0.03], round: 0, seg: 0 }); } } };
    tall.forEach((n, i) => load(18.2 - i * (bl + 0.5), n, i));
    // the house: decks of cabins, the bridge with its wings, the funnel behind
    b.group({ at: [-17.4, 4.3, 0] }, () => { const w = 4.4, h = 11.6; b.box([w, h, 7.4], white, { at: [0, h / 2, 0], round: 0.04, seg: 1 }); for (let d = 0; d < 5; d++) { const y = 1.5 + d * 2.1; b.box([w + 0.3, 0.2, 7.8], rail, { at: [0, y + 1.1, 0], round: 0, seg: 0 }); for (let i = 0; i < 2; i++) b.box([0.95, 0.95, 0.06], spin(i, d, 7) > 0.25 ? lit : dim, { at: [-1.05 + i * 2.0, y, -3.73], round: 0, seg: 0 }); for (let i = 0; i < 4; i++) b.box([0.06, 0.95, 0.95], spin(i, d, 11) > 0.25 ? lit : dim, { at: [w / 2 + 0.03, y, -2.7 + i * 1.8], round: 0, seg: 0 }); }
      b.box([3.8, 2.4, 10.8], white, { at: [0.4, h + 1.2, 0], round: 0.05, seg: 1 }); b.box([0.08, 1.15, 10.0], bridge, { at: [2.34, h + 1.4, 0], round: 0, seg: 0 }); b.box([3.2, 1.15, 0.08], bridge, { at: [0.45, h + 1.4, -5.42], round: 0, seg: 0 }); for (let i = 0; i < 5; i++) b.box([0.12, 1.2, 0.24], white, { at: [2.36, h + 1.4, -4 + i * 2], round: 0, seg: 0 }); b.box([4.3, 0.24, 11.2], rail, { at: [0.4, h + 2.5, 0], round: 0, seg: 0 });
      bar(b, [0.2, h + 2.4, 0], [0.2, h + 6.6, 0], 0.24, rail); b.ball(0.3, lamp, { at: [0.2, h + 6.9, 0], n: 8 }); b.ball(0.3, port, { at: [1.6, h + 1.0, -5.7], n: 8 });
      b.box([2.6, 11.4, 3.6], navy, { at: [-4.6, 5.7, 0], round: 0.3 }); b.box([2.66, 2, 3.66], b.mat({ color: '#e0932c', rough: 0.5 }), { at: [-4.6, 8.8, 0], round: 0.3 }); b.box([2.5, 0.9, 3.5], dark, { at: [-4.6, 11.7, 0], round: 0.2 }); });
    load(-26.4, 2, 12);
    // the bow: rail, windlass, mast; an anchor in its pocket
    for (const s of [1, -1]) { const at = (u) => [H.x(u, 1), H.y(u, 1), s * H.z(u, 1)]; b.tube([0.9, 0.93, 0.96, 0.99].map((u) => { const p = at(u); return [p[0], p[1] + 0.7, p[2]]; }), 0.05, rail, { k: 5, steps: 3 }); for (const u of [0.9, 0.92, 0.94, 0.96, 0.98]) { const p = at(u); bar(b, p, [p[0], p[1] + 0.7, p[2]], 0.05, rail, 5); } b.box([1.1, 0.9, 0.12], dark, { at: [H.x(0.93, 0.72), H.y(0.93, 0.72), s * (H.z(0.93, 0.72) + 0.02)], round: 0.02, seg: 1 }); }
    b.box([1.6, 0.9, 2], steel, { at: [24.8, 6.7, 0], round: 0.1, seg: 1 }); bar(b, [23.4, 6, 0], [23.4, 13.4, 0], 0.18, rail); b.ball(0.34, lamp, { at: [23.4, 13.6, 0], n: 8 });
    if (lamps) for (const [x, y, z] of [[15.3, 11, -4.6], [3.7, 13.4, -4.6], [-7.9, 13.4, -4.6]]) { bar(b, [x, 4.3, z], [x, y, z], 0.13, steel); b.box([0.7, 0.34, 0.7], lamp, { at: [x, y, z], round: 0, seg: 0 }); }
  });
}

// the lamps' light on the boxes and the house; it stands off the ship's side, so the faces towards us are the ones it falls on
export const lampLight = (b, k = 1) => { for (const [x, y, z, p, c = '#ffd9a6'] of [[18, 11, -12, 100], [6, 13, -14, 130], [-6, 13, -14, 130], [-15, 8, -17, 44], [28, 11, -5, 40]]) b.light([x, y, z], c, p * k, 0.5, 'bare'); };

// ---- a sloop, heeling a little, the sun coming through her sails
export function sloop(b) {
  const navy = b.mat({ color: '#1d3d68', rough: 0.3 }), white = b.mat({ color: '#f3efe4', rough: 0.45 }), red = b.mat({ color: '#94302a', rough: 0.6 }), gold = b.mat({ color: '#d8a548', rough: 0.4 }), teak = b.mat({ color: '#b07a48', rough: 0.6, tex: 'planks', scale: 1.5 }), wood = b.mat({ color: '#9a6236', rough: 0.45 }), glass = b.mat({ color: '#17222e', rough: 0.12 }), steel = b.mat({ color: '#cfd0cc', rough: 0.35 }), line = b.mat({ color: '#e6dcc4', rough: 0.8 }), spar = b.mat({ color: '#e9e2d0', rough: 0.35 });
  const cloth = ['#f6ecd6', '#efe2c8'].map((color) => b.mat({ color, rough: 0.95, thin: 1 })), seam = b.mat({ color: '#c3ad8a', rough: 0.95, thin: 1 });
  ride(b, 0.05, 0.5, 1.1, () => b.group({ tilt: -7 }, () => {
    const S = { L: 9.6, rake: 0.9, full: 0.5, sheer: (u) => 0.86 + 0.1 * (1 - u) ** 2 + 0.34 * Math.max(0, (u - 0.3) / 0.7) ** 2, keel: (u) => -0.5 + 0.35 * (1 - u) ** 3 + 0.4 * Math.max(0, (u - 0.75) / 0.25) ** 2, beam: (u) => 1.42 * (u < 0.42 ? 0.72 + 0.28 * Math.sin(u / 0.42 * Math.PI / 2) : Math.max(0.01, 1 - ((u - 0.42) / 0.58) ** 2.1) ** 0.85) };
    const H = hull(b, S, [[0, 0.4, red], [0.4, 0.47, white], [0.47, 0.88, navy], [0.88, 0.92, gold, 0.01], [0.92, 1, navy]], null, navy);
    b.sheet(44, 5, (u, v) => { const q = u * 0.995; return [H.x(q, 0.97), H.y(q, 0.97) + 0.05 * (1 - (2 * v - 1) ** 2), mix(-1, 1, v) * H.z(q, 0.97)]; }, teak, { flip: true });
    for (const s of [1, -1]) { b.tube(Array.from({ length: 13 }, (_, i) => [H.x(i / 12, 1), H.y(i / 12, 1), s * H.z(i / 12, 1)]), 0.045, wood, { k: 6, steps: 4 }); const P = [0.06, 0.2, 0.34, 0.5, 0.66, 0.8, 0.92].map((u) => [H.x(u, 1), H.y(u, 1), s * H.z(u, 1) * 0.96]); for (const p of P) bar(b, p, [p[0], p[1] + 0.52, p[2]], 0.02, steel, 5); P.slice(1).forEach((p, i) => bar(b, [P[i][0], P[i][1] + 0.5, P[i][2]], [p[0], p[1] + 0.5, p[2]], 0.012, steel, 4)); }
    bar(b, [H.x(0, 1), H.y(0, 1), -H.z(0, 1)], [H.x(0, 1), H.y(0, 1), H.z(0, 1)], 0.045, wood);
    // cabin and cockpit
    b.box([3.1, 0.44, 1.5], white, { at: [0.55, 1.14, 0], round: 0.12 }); b.box([1.3, 0.2, 1.1], white, { at: [0.0, 1.42, 0], round: 0.08 }); for (const x of [-0.55, 0.25, 1.05]) for (const s of [1, -1]) b.box([0.5, 0.17, 0.05], glass, { at: [x, 1.17, s * 0.745], round: 0.03, seg: 1 }); b.box([1.9, 0.3, 1.5], wood, { at: [-2.4, 1.02, 0], round: 0.05, seg: 1 }); b.box([1.6, 0.06, 0.9], glass, { at: [-2.4, 1.18, 0], round: 0, seg: 0 }); b.group({ at: [-2.9, 1.55, 0], turn: 90 }, () => b.ring(0.36, 0.03, steel, { n: 20, k: 6 }));
    // mast, boom, wires
    const mx = 1.0, top = 12.6, by = 2.25; bar(b, [mx, 1.0, 0], [mx, top, 0], 0.085, spar, 10); bar(b, [mx, by, 0], [-3.7, by + 0.12, 0.75], 0.07, spar, 8); for (const s of [1, -1]) { bar(b, [mx - 0.1, 1.0, s * 1.36], [mx, 8.2, 0], 0.014, steel, 4); } bar(b, [H.x(0.01, 1), 1.0, 0], [mx, top, 0], 0.013, steel, 4); bar(b, [-2.6, 1.2, 0.2], [-2.7, by + 0.1, 0.6], 0.02, line, 4);
    // a sail as cloths sewn together: each panel is a strip of a curved sheet, with the seam between
    const sail = (P, n, tilt) => { for (let i = 0; i < n; i++) for (const [a, c, m] of [[0, 0.86, cloth[i % 2]], [0.86, 1, seam]]) b.sheet(16, 3, (u, v) => { const k = Math.min(1, Math.max(0, (i + mix(a, c, v)) / n + tilt * u * (i ? 1 : 0) * (i === n - 1 ? 0 : 1))); return P(u, k); }, m); };
    const luffM = [mx - 0.08, by + 0.12, 0.02], head = [mx - 0.08, top - 0.25, 0.02], clew = [-3.6, by + 0.24, 0.74]; sail((u, k) => { const w = (1 - k) ** 0.88 + 0.13 * Math.sin(Math.PI * k) + 0.035 * k, X = mix(luffM[0], clew[0], u * w), Y = mix(luffM[1], head[1], k) + u * (1 - k) * 0.1; return [X, Y, mix(luffM[2], clew[2], u * w) * (1 - k * 0.1) + 0.62 * Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.06)) * (0.35 + 0.65 * w) * (1 - 0.3 * k) + 0.5 * k * u * w]; }, 8, 0.02);
    const tack = [H.x(0.985, 1), H.y(0.985, 1) + 0.25, 0], jh = [mx + 0.18, 10.9, 0.02], jc = [mx + 0.05, 1.95, 1.0]; sail((u, k) => { const w = 1 - k, X = mix(mix(tack[0], jh[0], k), mix(jc[0], jh[0], k), u), Y = mix(mix(tack[1], jh[1], k), mix(jc[1], jh[1], k), u) - 0.0 * w; return [X, Y, mix(0, jc[2] * w, u) + 0.6 * Math.sin(Math.PI * Math.min(1, u * 0.8 + 0.08)) * w ** 0.6]; }, 7, 0.03);
    bar(b, [H.x(1, 1), H.y(1, 1), 0], [mx, 11.1, 0], 0.016, steel, 4); b.move(6, (p) => b.sheet(8, 3, (u, v) => [mx - u * 0.9, top + 0.12 - v * 0.26 * (1 - u * 0.7), Math.sin(u * 5 - TAU * p) * 0.1 * u], b.mat({ color: '#d63a2c', rough: 0.9 })));
  }));
}

// ---- a small red coaster: house aft, two yellow cranes, covered holds
export function coaster(b) {
  const red = b.mat({ color: '#b7352a', rough: 0.45 }), boot = b.mat({ color: '#2b2f3a', rough: 0.6 }), white = b.mat({ color: '#f0ebe0', rough: 0.5 }), deck = b.mat({ color: '#7a4a3c', rough: 0.85 }), rail = b.mat({ color: '#efe9dc', rough: 0.5 }), dark = b.mat({ color: '#20242e', rough: 0.4 }), glass = b.mat({ color: '#1a2634', rough: 0.1 }), lit = b.mat({ color: '#ffc870', glow: 2.6 }), blue = b.mat({ color: '#28508c', rough: 0.55 }), cover = b.mat({ color: '#4a78b4', rough: 0.55 }), gold = b.mat({ color: '#e6a02c', rough: 0.5 }), orange = b.mat({ color: '#e8672a', rough: 0.45 }), steel = b.mat({ color: '#9a9aa0', rough: 0.5 });
  const S = { L: 30, rake: 2.2, full: 0.32, sheer: (u) => 2.7 + 1.5 * sm(0.79, 0.85, u) + 0.5 * Math.max(0, (u - 0.8) / 0.2) + 0.9 * sm(0.34, 0.3, u), keel: () => -1.1, beam: (u) => 3.1 * (u < 0.1 ? 0.74 + 0.26 * Math.sin(u / 0.1 * Math.PI / 2) : u < 0.66 ? 1 : Math.max(0.01, 1 - ((u - 0.66) / 0.34) ** 2.2) ** 0.8) };
  ride(b, 0.07, 0.8, 0.45, () => {
    const H = hull(b, S, [[0, 0.36, boot], [0.36, 0.44, white], [0.44, 0.95, red], [0.95, 1, rail, 0.05]], null, red); b.sheet(60, 2, (u, v) => { const q = u * 0.995; return [H.x(q, 0.95), H.y(q, 0.95), mix(-1, 1, v) * H.z(q, 0.95)]; }, deck, { flip: true });
    for (const s of [1, -1]) b.tube(Array.from({ length: 21 }, (_, i) => { const u = i / 20; return [H.x(u, 0.68), H.y(u, 0.68), s * (H.z(u, 0.68) + 0.03)]; }), 0.07, b.mat({ color: '#8f241e', rough: 0.5 }), { k: 5, steps: 3 });
    // the house, three decks and the bridge
    b.group({ at: [-10.4, 3.5, 0] }, () => { const T = [[7, 1.9, 5.4, 0], [5.8, 1.8, 5.0, 0.4], [4.4, 1.7, 4.6, 0.8]]; let y = 0; for (const [w, h, d, x] of T) { b.box([w, h, d], white, { at: [x, y + h / 2, 0], round: 0.05, seg: 1 }); b.box([w + 0.7, 0.12, d + 0.7], rail, { at: [x, y + h, 0], round: 0, seg: 0 }); const n = Math.floor(w / 1.35); for (let i = 0; i < n; i++) for (const s of [1, -1]) b.box([0.62, 0.62, 0.05], i % 3 === 1 ? lit : glass, { at: [x - (n - 1) * 0.62 + i * 1.24, y + h * 0.52, s * (d / 2 + 0.01)], round: 0, seg: 0 }); for (let i = 0; i < 3; i++) b.box([0.05, 0.62, 0.62], i === 1 ? lit : glass, { at: [x + w / 2 + 0.01, y + h * 0.52, -1.4 + i * 1.4], round: 0, seg: 0 }); for (const s of [1, -1]) { bar(b, [x - w / 2 - 0.3, y + h + 0.62, s * (d / 2 + 0.3)], [x + w / 2 + 0.3, y + h + 0.62, s * (d / 2 + 0.3)], 0.035, rail, 4); for (let i = 0; i < 6; i++) { const X = x - w / 2 - 0.3 + i * (w + 0.6) / 5; bar(b, [X, y + h, s * (d / 2 + 0.3)], [X, y + h + 0.62, s * (d / 2 + 0.3)], 0.035, rail, 4); } } y += h; }
      b.box([3.4, 1.7, 5.9], white, { at: [1.2, y + 0.85, 0], round: 0.06, seg: 1 }); b.box([0.06, 0.8, 5.4], glass, { at: [2.92, y + 1.0, 0], round: 0, seg: 0 }); for (const s of [1, -1]) b.box([2.9, 0.8, 0.06], glass, { at: [1.25, y + 1.0, s * 2.96], round: 0, seg: 0 }); for (let i = 0; i < 5; i++) b.box([0.1, 0.84, 0.14], white, { at: [2.93, y + 1.0, -2.2 + i * 1.1], round: 0, seg: 0 }); for (const x of [0.3, 1.3, 2.3]) for (const s of [1, -1]) b.box([0.14, 0.84, 0.1], white, { at: [x, y + 1.0, s * 2.97], round: 0, seg: 0 }); b.box([3.9, 0.16, 6.3], rail, { at: [1.2, y + 1.78, 0], round: 0, seg: 0 });
      bar(b, [0.8, y + 1.7, 0], [0.8, y + 5.4, 0], 0.13, rail); bar(b, [0.8, y + 3.7, -1.1], [0.8, y + 3.7, 1.1], 0.13, rail);
      b.group({ at: [-2.5, 5.0, 0], roll: 4 }, () => { b.cyl(0.95, 3.4, blue, { n: 20 }); b.group({ at: [0, 1.5, 0] }, () => b.cyl(0.98, 0.9, white, { n: 20 })); b.group({ at: [0, 3.0, 0] }, () => b.cyl(0.98, 0.5, dark, { n: 20 })); });
      for (const s of [1, -1]) { b.group({ at: [-1.6, 4.5, s * 3.1] }, () => { b.box([2.2, 0.62, 0.8], orange, { round: 0.28 }); b.box([1.1, 0.3, 0.6], white, { at: [0.1, 0.4, 0], round: 0.12 }); }); } });
    // holds, crates on the hatches, and the two cranes
    for (const x of [-3.6, 2.0, 7.4]) { b.box([4.4, 1.0, 4.4], blue, { at: [x, 3.1, 0], round: 0.03, seg: 1 }); for (let i = 0; i < 4; i++) b.box([1.0, 0.2, 4.6], cover, { at: [x - 1.62 + i * 1.08, 3.68, 0], round: 0.03, seg: 1 }); for (let i = 0; i < 5; i++) b.box([0.12, 0.9, 0.08], cover, { at: [x - 2 + i, 3.1, -2.24], round: 0, seg: 0 }); }
    b.box([1.9, 1.2, 1.9], b.mat({ color: '#c98a4a', rough: 0.8, tex: 'planks', scale: 0.7 }), { at: [6.8, 4.4, -0.9], round: 0.03, seg: 1 }); b.box([1.5, 0.9, 1.5], b.mat({ color: '#e2d6bd', rough: 0.9 }), { at: [8.5, 4.25, -1.0], round: 0.05, seg: 1 }); b.box([2.4, 1.1, 1.4], b.mat({ color: '#2f7d5b', rough: 0.7 }), { at: [1.8, 4.35, -1.2], round: 0.02, seg: 1 });
    for (const [x, sw] of [[-0.8, -1], [4.7, -0.6]]) { b.box([0.85, 5.6, 0.85], gold, { at: [x, 5.4, 0], round: 0.08, seg: 1 }); b.box([1.5, 1.3, 1.4], gold, { at: [x, 7.9, 0], round: 0.1, seg: 1 }); b.box([0.06, 0.7, 0.9], glass, { at: [x + 0.77, 8.0, 0], round: 0, seg: 0 }); bar(b, [x + 0.3, 8.0, 0.3], [x + 5.0, 11.0, 0.9 * sw], 0.17, gold); bar(b, [x + 0.3, 8.0, -0.3], [x + 5.0, 11.0, 0.9 * sw - 0.35], 0.12, gold); bar(b, [x, 8.5, 0], [x, 10.0, 0], 0.2, gold); }
    // the bow
    for (const s of [1, -1]) { const U = [0.83, 0.87, 0.91, 0.95, 0.985], P = U.map((u) => [H.x(u, 1), H.y(u, 1), s * H.z(u, 1)]); b.tube(P.map((p) => [p[0], p[1] + 0.6, p[2]]), 0.04, rail, { k: 5, steps: 3 }); for (const p of P) bar(b, p, [p[0], p[1] + 0.6, p[2]], 0.04, rail, 4); b.box([0.7, 0.8, 0.12], dark, { at: [H.x(0.9, 0.74), H.y(0.9, 0.74), s * (H.z(0.9, 0.74) + 0.03)], round: 0.03, seg: 1 }); }
    b.box([1.3, 0.7, 1.4], steel, { at: [12, 4.7, 0], round: 0.1, seg: 1 }); bar(b, [11.0, 4.3, 0], [11.0, 9.6, 0], 0.1, rail); b.ball(0.2, b.mat({ color: '#fff0c8', glow: 7 }), { at: [11.0, 9.8, 0], n: 8 });
  });
}
