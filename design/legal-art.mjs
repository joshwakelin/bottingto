// The pictures behind the titles of /terms/ and /privacy/:   node design/legal-art.mjs [OUT] [which]      (writes into legal/art unless told)
// They are painted exactly as the homepage paints its scenes: its steel, light, shadows, colours and dither, taken from "gears". Privacy is a
// vault door. Terms is an agreement: two robots shaking hands. Nothing is ever out of focus or has a line drawn round it.
import { writeFileSync, mkdirSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { png } from '../blog/art/png.js'; import { Worker, isMainThread, workerData } from 'node:worker_threads';

// ---------- the homepage's own noise, dither and colour picking ----------
const TAU = Math.PI * 2, BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; };
const thr = (x, y) => (BY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.6 + (hash(x, y) - 0.5) * 0.4;
function cells(w, h, pal, amp, paint) { // paint(x, y) gives [r, g, b] for a cell; the picture keeps only the colours of the list
  const index = new Uint8Array(w * h), memo = new Map(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = paint(x, y), t = thr(x, y) * amp, q = c.map((v) => cl(v + t, 0, 255) >> 3), k = (q[0] << 10) | (q[1] << 5) | q[2]; let i = memo.get(k); if (i === undefined) { const [r, g, b] = q.map((v) => (v << 3) + 4); let bd = 1e12; pal.forEach((p, j) => { const a = r - p[0], e = g - p[1], f = b - p[2], d = 2 * a * a + 4 * e * e + 3 * f * f; if (d < bd) { bd = d; i = j; } }); memo.set(k, i); } index[y * w + x] = i; }
  return { w, h, palette: pal, index };
}

// ---------- the vault: a round steel door, its wheel, and the train of cogs that throws the bolts ----------
const STEEL = []; for (let i = 0; i < 22; i++) { const v = 4 + 246 * (i / 21) ** 1.15; STEEL.push([Math.round(v * 0.96), Math.round(v * 0.985), Math.round(Math.min(255, v * 1.03 + 3))]); }
STEEL.push([42, 32, 22], [66, 50, 34], [96, 74, 50], [132, 104, 72], [172, 138, 96], [212, 176, 126], [242, 214, 168], [255, 236, 204], [30, 24, 20], [52, 40, 32], [74, 58, 44], [60, 74, 96], [92, 112, 140], [136, 160, 190]);
const LED = [[255, 64, 170], [185, 72, 255], [96, 100, 255], [24, 160, 255], [0, 214, 236], [40, 232, 150]], GLOW = LED.flatMap((c) => [...[0.1, 0.2, 0.32, 0.5, 0.75, 1].map((m) => c.map((v) => Math.round(v * m + 4 * (1 - m)))), c.map((v) => Math.round(v * 0.5 + 126))]).concat([[232, 236, 255], [255, 255, 255]]);
const hue = (t) => { const q = cl(t) * (LED.length - 1), i = Math.min(LED.length - 2, Math.floor(q)), f = q - i; return LED[i].map((v, k) => mix(v, LED[i + 1][k], f)); };
const LX = -0.45, LY = -0.893, aL = Math.atan2(LY, LX), sheen = (a) => { const c = Math.abs(Math.cos(a - aL)); return 0.3 * c ** 5 + 0.16 * c ** 40; };
// a bright or dark edge, one cell and a bit wide, by which way it faces
const chamfer = (e, nx, ny, up = 0.62) => { if (e >= 1.35 || e < 0) return 0; const b = 1 - e / 1.35, d = nx * LX + ny * LY; return b * (d > 0 ? up * d : 0.3 * d) + b * 0.03; };
export function vault({ w, h, cx, cy, s, quiet }) {
  const wheel = 0.13, N1 = 44, N2 = 13, m = 2.9 * s, R1 = N1 * m / 2, R2 = N2 * m / 2, pins = Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU + 0.31; return { a, x: Math.cos(a) * (R1 + R2), y: Math.sin(a) * (R1 + R2) }; }), BOLTS = 12, r = (v) => v * s;
  // every part gives back how lit it is where it covers a point, or null where it does not
  const cog = (dx, dy, R, N, th, seed, web) => {
    const d = Math.hypot(dx, dy) || 1e-4, Ra = R + m, Rf = R - 1.25 * m; if (d > Ra) return null; const a = Math.atan2(dy, dx), nx = dx / d, ny = dy / d, ph = (a - th) * N / TAU, u = ph - Math.round(ph), v = Math.abs(u); let e = Ra - d, ex = nx, ey = ny;
    if (d > Rf) { const vf = 0.15 + 0.11 * (Ra - d) / (Ra - Rf); if (v > vf) return null; const side = (vf - v) * TAU / N * d; if (side < e) { e = side; const g = u < 0 ? -1 : 1; ex = nx * 0.35 - ny * g; ey = ny * 0.35 + nx * g; const l = Math.hypot(ex, ey); ex /= l; ey /= l; } } else e = v > 0.26 ? Rf - d : 9;
    let k = 0.25 + 0.05 * (vn(d * 1.4, seed + 0.5) - 0.5) + 0.06 * (fbm(dx * 0.16 + seed, dy * 0.16, 2) - 0.5) + sheen(a); const rim = Rf - Math.max(1.6, R * 0.16), hub = Math.max(2.2, R * 0.34);
    if (web && d < rim && d > hub) { k = k * 0.72 - 0.03; k += chamfer(rim - d, -nx, -ny, 0.5) + chamfer(d - hub, nx, ny, 0.4); } if (d < hub * 0.42) k = 0.18 + 0.14 * sheen(a) + 0.1 * (nx * LX + ny * LY); else if (d < hub * 0.42 + 1.2) k = 0.07 + 0.24 * Math.max(0, -(nx * LX + ny * LY)); return k + chamfer(e, ex, ey);
  };
  // a round bar seen from the side: t runs from -1 to 1 across it, n is the way across
  const bar = (t, nx, ny) => { const z = Math.sqrt(Math.max(0, 1 - t * t)), d = t * (nx * LX + ny * LY) * 0.82 + z * 0.56; return 0.05 + 0.5 * Math.max(0, d) + 0.62 * Math.max(0, d) ** 14 - 0.10 * Math.max(0, -d); };
  const screw = (dx, dy, q) => { const d = Math.hypot(dx, dy); if (d > q) return null; const nx = dx / (d || 1), ny = dy / (d || 1), hx = Math.max(Math.abs(dx), Math.abs(dx * 0.5 + dy * 0.866), Math.abs(dx * 0.5 - dy * 0.866)); return hx < q * 0.46 ? 0.04 + 0.12 * Math.max(0, -(nx * LX + ny * LY)) : 0.3 + sheen(Math.atan2(dy, dx)) * 0.7 + chamfer(q - d, nx, ny); };
  const LAYERS = [ // from the front: how far it stands off what is behind it, and what it looks like at a point
    [3.0, (x, y) => { // the wheel: five spokes through a ring, a ball at the end of each
      const d = Math.hypot(x, y), a = Math.atan2(y, x), nx = x / (d || 1), ny = y / (d || 1); let k = null; if (d < r(13)) { k = 0.3 + sheen(a) * 1.1 + 0.04 * (vn(d * 1.6, 3) - 0.5) + chamfer(r(13) - d, nx, ny); if (d < r(6)) k = 0.36 + sheen(a + 0.5) + chamfer(r(6) - d, nx, ny); else if (d < r(6) + 1.3) k = 0.08; return k; }
      const g = Math.round((a - wheel) / TAU * 5) / 5 * TAU + wheel, ca = Math.cos(g), sa = Math.sin(g), along = x * ca + y * sa, off = -x * sa + y * ca, bx = x - ca * r(66), by = y - sa * r(66), b = Math.hypot(bx, by); if (b < r(6.4)) { const t = b / r(6.4), z = Math.sqrt(1 - t * t), q = (bx * LX + by * LY) / r(6.4) * 0.8 + z * 0.55; return 0.05 + 0.5 * Math.max(0, q) + 0.75 * Math.max(0, q) ** 18; }
      const t = (d - r(52)) / r(4.6); if (Math.abs(t) < 1) return bar(t, nx, ny) + 0.25 * Math.abs(Math.cos(a - aL)) ** 30; const hw = r(3.3) * (1.25 - 0.35 * along / r(66)); return along > 0 && along < r(66) && Math.abs(off) < hw ? bar(off / hw, -sa, ca) : null; }],
    [1.6, (x, y) => { // the dial under it, cut with a hundred marks
      const d = Math.hypot(x, y); if (d > r(35)) return null; const a = Math.atan2(y, x), nx = x / (d || 1), ny = y / (d || 1), p = a / TAU * 60, f = Math.abs(p - Math.round(p)) * TAU / 60 * d, ten = Math.round(p) % 5 === 0; let k = 0.13 + sheen(a) * 0.55 + 0.03 * (vn(d * 1.6, 8) - 0.5) + chamfer(r(35) - d, nx, ny); if (d < r(33) && d > r(ten ? 25 : 29) && f < (ten ? 0.62 : 0.42)) k = 0.72; return k; }],
    [1.3, (x, y) => cog(x, y, R1, N1, 0.05, 2, true)],
    [1.3, (x, y) => { for (const [i, p] of pins.entries()) { const k = cog(x - p.x, y - p.y, R2, N2, p.a + Math.PI - Math.PI / N2 + (N1 / N2) * (p.a - 0.05), 20 + i, false); if (k !== null) return k; } return null; }],
    [1.9, (x, y) => { // the bolts, thrown out through their guides and past the edge of the door
      const d = Math.hypot(x, y), a = Math.atan2(y, x), g = Math.round((a - 0.13) / TAU * BOLTS) / BOLTS * TAU + 0.13, ca = Math.cos(g), sa = Math.sin(g), along = x * ca + y * sa, off = -x * sa + y * ca; if (along < r(96) || along > r(163)) return null;
      for (const c of [107, 127]) if (Math.abs(along - r(c)) < r(4) && Math.abs(off) < r(9)) return 0.26 + 0.1 * Math.abs(Math.cos(g - aL)) + chamfer(r(4) - Math.abs(along - r(c)), Math.sign(along - r(c)) * ca, Math.sign(along - r(c)) * sa) + chamfer(r(9) - Math.abs(off), -sa * Math.sign(off), ca * Math.sign(off)); const hw = r(5.6); if (Math.abs(off) > hw) return null; const end = r(163) - along; return bar(off / hw, -sa, ca) * (along < r(99) ? 0.8 : 1) + chamfer(end, ca, sa, 0.4); }],
    [2.6, (x, y) => { // the door: a turned plate, a step, and a rim held by screws
      const d = Math.hypot(x, y); if (d > r(152)) return null; const a = Math.atan2(y, x), nx = x / (d || 1), ny = y / (d || 1); let k = 0.17 + sheen(a) * 0.74 + 0.05 * (vn(d * 1.4, 5.5) - 0.5) + 0.05 * (fbm(x * 0.05, y * 0.05, 2) - 0.5); if (d < r(90)) k = k * 0.62 - 0.02; k += chamfer(r(90) - d, -nx, -ny, 0.5) + chamfer(d - r(90), nx * -1, ny * -1, 0.35);
      if (d > r(136)) { k = 0.25 + sheen(a) + 0.05 * (vn(d * 1.4, 9.5) - 0.5) + chamfer(d - r(136), -nx, -ny, 0.5); const g = Math.round(a / TAU * 36) / 36 * TAU, q = screw(x - Math.cos(g) * r(144.5), y - Math.sin(g) * r(144.5), r(3.6)); if (q !== null) k = q; } return k + chamfer(r(152) - d, nx, ny); }],
    [2.2, (x, y) => { // the frame it closes into
      const d = Math.hypot(x, y); if (d < r(158) || d > r(182)) return null; const a = Math.atan2(y, x), nx = x / d, ny = y / d; return 0.16 + sheen(a) * 0.7 + 0.05 * (vn(d * 1.4, 12.5) - 0.5) + chamfer(d - r(158), -nx, -ny, 0.5) + chamfer(r(182) - d, nx, ny) - (d > r(174) && d < r(174) + 1.2 ? 0.1 : 0); }],
  ];
  const wall = (X, Y, x, y) => { // steel plates, brushed downwards, with a seam and a row of rivets
    const d = Math.hypot(x, y); if (d < r(158)) return 0; const pw = 96, u = ((X + 40) % pw + pw) % pw, br = fbm(X * 0.09, Y * 0.012, 3); let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; const q = 2.2, ry = ((Y + 6) % 22 + 22) % 22 - 11; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < q) k = 0.13 + 0.2 * Math.max(-0.4, -((u - c) * -LX + ry * -LY) / q) * -1 * -1; } return k; };
  return cells(w, h, [...STEEL, ...GLOW], 7, (X, Y) => {
    const x = X + 0.5 - cx, y = Y + 0.5 - cy, D = Math.hypot(x, y), lit = hue(0.5 - 0.5 * Math.sin(Math.atan2(y, x) + 0.9)); let k = null, z = 0; for (; z < LAYERS.length; z++) { k = LAYERS[z][1](x, y); if (k !== null) break; } if (k === null) k = wall(X, Y, x, y);
    // hard shadows, down and to the right, from everything that stands in front
    let off = 0; for (let j = z - 1; j >= 0; j--) { off += LAYERS[j][0]; if (LAYERS[j][1](x - 0.9 * off, y - 1.8 * off) !== null) { k *= 0.36; break; } } if (z >= 6 && off === 0) k *= 1;
    // the key light is on the door; the wall sinks away to the left, where the title stands
    k *= 0.5 + 0.72 * Math.exp(-((X - cx + 26 * s) ** 2 + (Y - cy + 24 * s) ** 2) / (2 * (118 * s) ** 2)); if (quiet) k *= mix(0.42, 1, sm(quiet[0], quiet[1], X)); k = Math.max(0, k);
    const warm = Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k), away = Math.abs(D - r(155)); let g = 0, hot = 0;
    if (z === LAYERS.length && D < r(158)) { g = 1; hot = Math.max(0, 1 - away / 2.2) * 0.85; } // the light itself
    else if (z >= 4) g = (0.5 * Math.exp(-away / r(5)) + 0.2 * Math.exp(-away / r(20)) + 0.05 * Math.exp(-away / r(60))) * (z === LAYERS.length ? 0.55 : z === 4 ? 0.8 : 1) * (0.55 + k); // and what it falls on
    else g = 0.10 * Math.exp(-away / r(34)) * (0.3 + k * 1.6);
    return [v * 0.96 + warm * 34 + lit[0] * g + (255 - lit[0]) * hot, v * 0.985 + warm * 18 + lit[1] * g + (255 - lit[1]) * hot, v * 1.03 - warm * 6 + lit[2] * g + (255 - lit[2]) * hot];
  });
}

// ---------- the handshake: two steel hands, traced as the hero traces its boat and its beach ----------
// centimetres: x to the right, y up, z towards us. A shape is how far a point is from it; a part is some shapes, what they are made of, and a
// ball round them so that most parts are never looked at
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = len(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// a link of a finger: a block with round edges between two joints. `side` is roughly the way its flat back faces
const block = (a, b, w, t, r, side, m, cut = 0) => { const X = unit(sub(b, a)), Y = unit(crs(side, X)), Z = crs(X, Y), L = len(...sub(b, a)) / 2, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], hx = L - cut; return { c, R: Math.hypot(hx, w, t) + 0.1, m, X, Y, Z, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = Math.abs(p * X[0] + q * X[1] + s * X[2]) - hx + r, v = Math.abs(p * Y[0] + q * Y[1] + s * Y[2]) - w + r, k = Math.abs(p * Z[0] + q * Z[1] + s * Z[2]) - t + r; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(k, 0)) + Math.min(0, Math.max(u, v, k)) - r; } }; };
const pin = (c, ax, r, h, m, e = 0.12) => { const A = unit(ax); return { c, R: Math.hypot(r, h) + 0.1, m, X: A, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = p * A[0] + q * A[1] + s * A[2], v = Math.sqrt(Math.max(0, p * p + q * q + s * s - u * u)) - r + e, k = Math.abs(u) - h + e; return Math.min(0, Math.max(v, k)) + Math.hypot(Math.max(v, 0), Math.max(k, 0)) - e; } }; };
const cone = (a, b, ra, rb, m) => { const ab = sub(b, a), L = dot(ab, ab), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; return { c, R: Math.sqrt(L) / 2 + Math.max(ra, rb) + 0.1, m, X: unit(ab), d: (x, y, z) => { const p = x - a[0], q = y - a[1], s = z - a[2], t = cl((p * ab[0] + q * ab[1] + s * ab[2]) / L); return (len(p - ab[0] * t, q - ab[1] * t, s - ab[2] * t) - mix(ra, rb, t)) * 0.98; } }; };
// one right hand and its arm, reaching to the right with its thumb up and its back to us
function hand(m) {
  const P = [], put = (...a) => P.push(...a), Z = [0, 0, 1], M = m, D = 'dark', J = 'joint', screw = (x, y, z, r = 0.26) => put(pin([x, y, z], Z, r, 0.1, 'screw', 0.04));
  // the back of the hand: a body that widens to the knuckles, two plates over it, and a turned disc where they meet
  put(block([-9.4, -0.35, 1.25], [-1.3, -0.1, 1.45], 3.55, 1.1, 0.8, Z, J), block([-11.4, -0.4, 1.2], [-8.6, -0.35, 1.25], 2.1, 1.05, 0.5, Z, J), block([-6.6, 2.1, 1.75], [-0.9, 2.25, 1.95], 1.85, 1.05, 0.5, Z, M), block([-6.6, -2.2, 1.7], [-1.2, -2.1, 1.85], 1.75, 1.05, 0.5, Z, M), block([-10.9, -0.75, 1.7], [-6.3, -0.6, 1.8], 2.3, 1.05, 0.75, Z, M));
  put(pin([-6.7, -0.05, 2.75], Z, 2.35, 0.42, 'disc', 0.14), pin([-6.7, -0.05, 3.2], Z, 1.5, 0.2, 'disc', 0.08), pin([-6.7, -0.05, 3.42], Z, 0.62, 0.2, 'disc', 0.12)); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; screw(-6.7 + Math.cos(a) * 1.95, -0.05 + Math.sin(a) * 1.95, 3.15, 0.2); }
  for (const [x, y] of [[-1.9, 3.2], [-1.9, 1.2], [-2.1, -1.2], [-2.1, -3.0], [-10.2, 0.6], [-10.2, -2.2]]) screw(x, y, x < -9 ? 2.85 : 2.98);
  // four fingers, from the first to the little one: the knuckle and the joints after it. The first lies along the other hand; the rest go under its
  // edge and close on its back, which is where we see the tips of the fingers that hold this one
  const F = [[1.0, [-0.3, 3.15, 1.7], [3.9, 1.85, 1.85], [6.5, -0.5, 1.65], [7.6, -3.1, 1.0]], [1.04, [0.0, 1.1, 1.8], [4.1, -0.75, 1.95], [5.5, -4.4, 1.7], [5.5, -5.6, -1.5], [5.1, -3.3, -3.75]],
    [1.0, [-0.3, -1.05, 1.75], [3.2, -2.95, 1.85], [3.5, -5.3, 0.9], [3.2, -5.6, -1.9], [2.85, -3.3, -3.75]], [0.88, [-0.9, -3.0, 1.55], [1.4, -4.75, 1.3], [1.2, -5.6, -1.2], [0.95, -5.3, -2.7], [0.7, -3.5, -3.6]]];
  for (const [w, ...J_] of F) { const up = (p, q, v) => { const x = unit(sub(q, p)); return unit(crs(crs(x, v), x)); };
    J_.slice(1).forEach((b, i) => { const a = J_[i], last = i === J_.length - 2, f = w * (1 - i * 0.06), v = i < 2 ? [0.15, 0.3, 1] : i === 2 ? [0, -1, 0.2] : [0, -0.3, -1], u = up(a, b, v), x = unit(sub(b, a)), y = unit(crs(u, x)); put(pin(a, y, (i ? 0.94 : 1.08) * f, 1.0 * f, J));
      if (last) { put(cone([mix(a[0], b[0], 0.34), mix(a[1], b[1], 0.34), mix(a[2], b[2], 0.34)], b, 0.9 * f, 0.74 * f, M)); return; } put(block(a, b, 0.96 * f, 0.93 * f, 0.42, u, M, 0.72)); if (i < 2) for (const o of [-0.42, 0.42]) { const g = [0, 1, 2].map((k) => (a[k] + b[k]) / 2 + u[k] * (0.93 * f - 0.02) + y[k] * o * w); put(block(g.map((q, k) => q - x[k] * 0.62), g.map((q, k) => q + x[k] * 0.62), 0.09, 0.08, 0.04, u, D)); } }); }
  const T = [[-8.2, 2.9, 1.1], [-4.6, 5.3, 1.0], [-1.2, 6.2, -0.5], [1.1, 5.2, -2.2]]; put(cone([-9.0, 1.6, 0.5], [-8.4, 2.7, 0.9], 1.5, 1.7, M), pin(T[0], [0.1, 0.1, 1], 1.7, 1.55, 'disc', 0.2), block(T[0], T[1], 1.18, 1.15, 0.5, Z, M, 1.1), pin(T[1], [0, 0.2, 1], 1.22, 1.3, 'disc', 0.16), block(T[1], T[2], 1.05, 1.02, 0.45, Z, M, 0.8), pin(T[2], [0, 0.35, 1], 1.02, 1.1, J), cone([mix(T[2][0], T[3][0], 0.25), mix(T[2][1], T[3][1], 0.25), mix(T[2][2], T[3][2], 0.25)], T[3], 1.05, 0.82, M));
  // the wrist, and an arm of rings and shells round a dark shaft, with a ram on either side
  const W0 = [-11.4, -0.35, 1.3], dir = unit([-1, -0.34, -0.03]), at = (t, o = 0, z = 0) => [W0[0] + dir[0] * t - dir[1] * o, W0[1] + dir[1] * t + dir[0] * o, W0[2] + dir[2] * t + z], ring = (t, r, l, k = M, e = 0.16) => put(pin(at(t), dir, r, l, k, e));
  put(pin(at(30), dir, 2.0, 32, D)); ring(0.7, 2.5, 1.0, J); ring(1.9, 3.1, 0.34); ring(2.7, 3.35, 0.34); ring(3.5, 3.1, 0.34); ring(4.4, 2.6, 0.5, J); for (const o of [-1, 1]) { put(pin(at(8.2, o * 2.5, 0.8), dir, 0.55, 4.6, 'rod', 0.05), pin(at(11, o * 2.5, 0.8), dir, 0.98, 2.2, M, 0.18), pin(at(5.2, o * 2.5, 0.8), dir, 0.9, 0.42, J, 0.1)); } for (let i = 0; i < 6; i++) ring(6 + i * 0.95, 1.62, 0.3, J, 0.1);
  ring(13.6, 3.7, 0.4); ring(14.5, 4.05, 0.3); for (const [t, l] of [[18, 2.9], [24.6, 2.9], [31.2, 2.9], [37.8, 2.9], [44.4, 2.9], [51, 2.9]]) { ring(t, 4.05, l, M, 0.5); ring(t + 3.3, 3.55, 0.45, J); const g = at(t, 0, 4.0), a = at(t - 1.7, 0, 4.0), b = at(t + 1.7, 0, 4.0); put(block(a, b, 0.42, 0.14, 0.08, Z, D)); for (const q of [-2.35, 2.35]) for (const o of [-1.7, 1.7]) { const p = at(t + q, o, 0), zz = Math.sqrt(4.05 ** 2 - 1.7 ** 2); put(pin([p[0], p[1], p[2] + zz], [0, o * -0.4 * -1, 0.9], 0.27, 0.1, 'screw', 0.04)); } } return P;
}
// the other hand is the same one turned half way round, so the two fit
const turned180 = (P, m) => P.map((p) => ({ ...p, c: [-p.c[0], p.c[1], -p.c[2]], m: p.m === 'steel' ? m : p.m === 'disc' ? 'gundisc' : p.m, X: p.X && [-p.X[0], p.X[1], -p.X[2]], d: (x, y, z) => p.d(-x, y, -z) }));
export function shake({ w, h, cx, cy, s, quiet, wallZ = -13 }) {
  const A = hand('steel'), PARTS = [...A, ...turned180(A, 'gun')], EYE = [0, 3, 95], L = unit([-0.5, 0.78, 0.62]), RIM = unit([0.75, 0.35, -0.55]), FILL = unit([0.7, 0.55, 0.5]);
  let hit = null; const map = (x, y, z, near) => { let b = 1e9; for (const p of PARTS) { const q = len(x - p.c[0], y - p.c[1], z - p.c[2]) - p.R; if (q >= b) continue; if (q > 1.2) { b = q; if (near) hit = p; continue; } const d = p.d(x, y, z); if (d < b) { b = d; if (near) hit = p; } } return b; };
  const march = (o, d, t0, t1, eps = 0.012) => { let t = t0; for (let i = 0; i < 110 && t < t1; i++) { const v = map(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < eps) return t; t += Math.max(v * 0.94, 0.012); } return -1; };
  const soft = (o, d, t1) => march(o, d, 0.12, t1, 0.02) < 0 ? 1 : 0;
  const back = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = ((X + 24) % pw + pw) % pw, ry = ((Y + 6) % 22 + 22) % 22 - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
  const one = (X, Y) => { const tx = (X - cx) / s, ty = (cy - Y) / s, d = unit([tx, ty - EYE[1], -EYE[2]]), o = EYE, t = march(o, d, 60, 140); 
    const fall = (0.62 + 0.8 * Math.exp(-((X - cx + 6) ** 2 / (2 * (210 * s / 8) ** 2) + (Y - cy + 14) ** 2 / (2 * (95 * s / 8) ** 2)))) * (quiet ? mix(0.42, 1, sm(quiet[0], quiet[1], X)) : 1);
    if (t < 0) { const q = (wallZ - o[2]) / d[2], p = [o[0] + d[0] * q, o[1] + d[1] * q, wallZ]; return [back(Math.floor(X), Math.floor(Y)) * (soft(p, L, 60) ? 1 : 0.5) * fall, 0]; }
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; map(...p, true); const m = hit.m, part = hit, e = 0.03, n = unit([map(p[0] + e, p[1], p[2]) - map(p[0] - e, p[1], p[2]), map(p[0], p[1] + e, p[2]) - map(p[0], p[1] - e, p[2]), map(p[0], p[1], p[2] + e) - map(p[0], p[1], p[2] - e)]);
    let ao = 1; for (const [r, k] of [[0.35, 0.5], [1.1, 0.32], [2.4, 0.16]]) ao -= k * (1 - cl(map(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r) / r)); ao = Math.max(0.12, ao);
    const nl = dot(n, L), sh = nl > 0 ? soft([p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05], L, 40) : 0, v = dot(n, d), R = [d[0] - 2 * v * n[0], d[1] - 2 * v * n[1], d[2] - 2 * v * n[2]], rl = Math.max(0, dot(R, L));
    // steel shows the room: a bright window high on the left, a dark band under it, a thin gleam low on the right
    const band = (a, c, q) => Math.exp(-(((a - c) / q) ** 2)), room = 0.05 + 0.55 * sm(0.35, 0.8, R[1] * 0.8 - R[0] * 0.45 + R[2] * 0.2) - 0.05 * band(R[1], 0.2, 0.12) + 0.12 * band(R[1], -0.45, 0.16), rim = Math.max(0, dot(n, RIM)) * (1 - Math.abs(v)) ** 1.5;
    const br = part.X ? (vn(dot(sub(p, part.c), part.Y || [0, 1, 0]) * 9 + 40, dot(sub(p, part.c), part.X) * 0.5 + 9) - 0.5) * 0.05 : 0, K = { steel: [0.38, 0.68, 1.05, 1], gun: [0.25, 0.54, 1.05, 1.5], disc: [0.24, 0.34, 0.5, 0.8], gundisc: [0.16, 0.3, 0.5, 1.2], joint: [0.1, 0.3, 0.6, 0.9], dark: [0.025, 0.05, 0.2, 0.2], rod: [0.42, 1, 1, 1], screw: [0.1, 0.3, 0.4, 0.3] }[m];
    let turn = 0; if ((m === 'disc' || m === 'gundisc') && Math.abs(dot(n, part.X)) > 0.9) { const q = sub(p, part.c), r = len(q[0], q[1], 0); turn = (sheen(Math.atan2(-q[1], q[0])) * 1.25 + 0.05 * (vn(r * 7, 3) - 0.5)) * (m === 'disc' ? 1.15 : 0.85); }
    const k = (0.02 + turn * sh + K[0] * (0.13 + Math.max(0, nl) * sh) + K[1] * room * (0.35 + 0.65 * sh) + K[2] * rl ** 26 * sh * 0.8 + K[0] * 0.42 * Math.max(0, dot(n, FILL)) + K[1] * 0.3 * Math.max(0, dot(R, FILL)) ** 9 + br * K[0]) * (0.25 + 0.75 * ao); return [k * mix(fall, 1.25, 0.45), rim * K[3] * ao]; };
  return cells(w, h, [...STEEL, ...GLOW], 7, (X, Y) => { let k = 0, r = 0; for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const q = one(X + a, Y + b); k += q[0] / 4; r += q[1] / 4; } const warm = Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k); return [v * 0.96 + warm * 34 + r * 62, v * 0.985 + warm * 18 + r * 78, v * 1.03 - warm * 6 + r * 112]; });
}
const SET = {
  // one drawing for each range of screens (legal/legal.css says which): beside the title, with an arm passing under it, or below it
  shake: [shake, {
    wide: { w: 640, h: 190, cx: 424, cy: 97, s: 8.8, quiet: [120, 300] }, laptop: { w: 460, h: 190, cx: 318, cy: 99, s: 7.7, quiet: [50, 200] }, tablet: { w: 380, h: 190, cx: 262, cy: 101, s: 6.7, quiet: [30, 160] },
    stack: { w: 306, h: 188, cx: 153, cy: 107, s: 7 }, phone: { w: 190, h: 172, cx: 95, cy: 102, s: 5.5 } }],
  vault: [vault, { wide: { w: 640, h: 190, cx: 428, cy: 92, s: 0.86, quiet: [150, 330] }, tall: { w: 368, h: 188, cx: 191, cy: 145, s: 0.46 } }] };
// every drawing in a thread of its own
if (isMainThread) { const [out = fileURLToPath(new URL('../legal/art/', import.meta.url)), only] = process.argv.slice(2); mkdirSync(out, { recursive: true }); for (const [k, [, boxes]] of Object.entries(SET)) for (const n of Object.keys(boxes)) if (!only || only === k) new Worker(new URL(import.meta.url), { workerData: [k, n, out] }).on('error', (e) => { throw e; }); }
else { const [k, n, out] = workerData; writeFileSync(`${out}/${k}-${n}.png`, await png(SET[k][0](SET[k][1][n]), (x) => deflateSync(x, { level: 9 }))); }
