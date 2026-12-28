// The pictures behind the titles of /terms/ and /privacy/:   node design/legal-art.mjs [OUT] [which]      (writes into legal/art unless told)
// They are painted exactly as the homepage paints its scenes: its steel, light, shadows, colours and dither, taken from "gears". Terms is an
// agreement: two robots shaking hands. Privacy is a shut padlock, safe in the same hand. Nothing is ever out of focus or has a line drawn round it.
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

// ---------- the cogs' steel ----------
const STEEL = []; for (let i = 0; i < 22; i++) { const v = 4 + 246 * (i / 21) ** 1.15; STEEL.push([Math.round(v * 0.96), Math.round(v * 0.985), Math.round(Math.min(255, v * 1.03 + 3))]); }
STEEL.push([42, 32, 22], [66, 50, 34], [96, 74, 50], [132, 104, 72], [172, 138, 96], [212, 176, 126], [242, 214, 168], [255, 236, 204], [30, 24, 20], [52, 40, 32], [74, 58, 44], [60, 74, 96], [92, 112, 140], [136, 160, 190]);
const LX = -0.45, LY = -0.893, aL = Math.atan2(LY, LX), sheen = (a) => { const c = Math.abs(Math.cos(a - aL)); return 0.3 * c ** 5 + 0.16 * c ** 40; };
// ---------- the handshake: two steel hands, traced as the hero traces its boat and its beach ----------
// centimetres: x to the right, y up, z towards us. A shape is how far a point is from it; a part is some shapes, what they are made of, and a
// ball round them so that most parts are never looked at
const len = (x, y, z) => Math.sqrt(x * x + y * y + z * z), sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = len(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
// a link of a finger: a block with round edges between two joints. `side` is roughly the way its flat back faces
const block = (a, b, w, t, r, side, m, cut = 0) => { const X = unit(sub(b, a)), Y = unit(crs(side, X)), Z = crs(X, Y), L = len(...sub(b, a)) / 2, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], hx = L - cut; return { c, R: Math.hypot(hx, w, t) + 0.1, m, X, Y, Z, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = Math.abs(p * X[0] + q * X[1] + s * X[2]) - hx + r, v = Math.abs(p * Y[0] + q * Y[1] + s * Y[2]) - w + r, k = Math.abs(p * Z[0] + q * Z[1] + s * Z[2]) - t + r; return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(k, 0)) + Math.min(0, Math.max(u, v, k)) - r; } }; };
const pin = (c, ax, r, h, m, e = 0.12) => { const A = unit(ax); return { c, R: Math.hypot(r, h) + 0.1, m, X: A, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = p * A[0] + q * A[1] + s * A[2], v = Math.sqrt(Math.max(0, p * p + q * q + s * s - u * u)) - r + e, k = Math.abs(u) - h + e; return Math.min(0, Math.max(v, k)) + Math.hypot(Math.max(v, 0), Math.max(k, 0)) - e; } }; };
const cone = (a, b, ra, rb, m) => { const ab = sub(b, a), L = dot(ab, ab), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; return { c, R: Math.sqrt(L) / 2 + Math.max(ra, rb) + 0.1, m, X: unit(ab), d: (x, y, z) => { const p = x - a[0], q = y - a[1], s = z - a[2], t = cl((p * ab[0] + q * ab[1] + s * ab[2]) / L); return (len(p - ab[0] * t, q - ab[1] * t, s - ab[2] * t) - mix(ra, rb, t)) * 0.98; } }; };
// one right hand and its arm, reaching to the right with its thumb up and its back to us
const POSES = {
  // shaking another: the first finger lies along the other hand; the rest go under its edge and close on its back, which is where we see the tips
  // of the fingers that hold this one
  shake: { F: [[1.0, [-0.3, 3.15, 1.7], [3.9, 1.85, 1.85], [6.5, -0.5, 1.65], [7.6, -3.1, 1.0]], [1.04, [0.0, 1.1, 1.8], [4.1, -0.75, 1.95], [5.5, -4.4, 1.7], [5.5, -5.6, -1.5], [5.1, -3.3, -3.75]],
    [1.0, [-0.3, -1.05, 1.75], [3.2, -2.95, 1.85], [3.5, -5.3, 0.9], [3.2, -5.6, -1.9], [2.85, -3.3, -3.75]], [0.88, [-0.9, -3.0, 1.55], [1.4, -4.75, 1.3], [1.2, -5.6, -1.2], [0.95, -5.3, -2.7], [0.7, -3.5, -3.6]]],
  T: [[-8.2, 2.9, 1.1], [-4.6, 5.3, 1.0], [-1.2, 6.2, -0.5], [1.1, 5.2, -2.2]], V: [[0.15, 0.3, 1], [0.15, 0.3, 1], [0, -1, 0.2], [0, -0.3, -1]] },
  // holding something as thick as a padlock against its palm: the fingers go behind it, round its side, and lie on its face
  hold: { F: [[1.0, [-0.2, 3.2, 1.7], [4.6, 3.35, 1.5], [6.9, 3.2, -1.7], [6.6, 3.0, -5.0], [2.6, 2.6, -6.5]], [1.04, [0.1, 1.1, 1.8], [5.0, 1.15, 1.5], [7.2, 1.0, -1.8], [6.9, 0.8, -5.1], [2.7, 0.6, -6.6]],
    [1.0, [-0.1, -1.05, 1.75], [4.8, -1.05, 1.5], [7.0, -1.2, -1.7], [6.7, -1.3, -5.0], [2.6, -1.35, -6.5]], [0.88, [-0.6, -3.0, 1.6], [4.3, -3.15, 1.4], [6.5, -3.25, -1.5], [6.2, -3.25, -4.8], [2.8, -3.2, -6.3]]],
  T: [[-8.4, 2.9, 0.9], [-8.6, 5.0, -2.6], [-7.0, 4.6, -6.0], [-3.9, 3.1, -6.9]], V: [[0, 0, 1], [1, 0, 0.5], [1, 0, -0.2], [0.1, 0, -1]] },
};
function hand(m, pose = 'shake') {
  const P = [], put = (...a) => P.push(...a), Z = [0, 0, 1], M = m, D = 'dark', J = 'joint', screw = (x, y, z, r = 0.26) => put(pin([x, y, z], Z, r, 0.1, 'screw', 0.04));
  // the back of the hand: a body that widens to the knuckles, two plates over it, and a turned disc where they meet
  put(block([-9.4, -0.35, 1.25], [-1.3, -0.1, 1.45], 3.55, 1.1, 0.8, Z, J), block([-11.4, -0.4, 1.2], [-8.6, -0.35, 1.25], 2.1, 1.05, 0.5, Z, J), block([-6.6, 2.1, 1.75], [-0.9, 2.25, 1.95], 1.85, 1.05, 0.5, Z, M), block([-6.6, -2.2, 1.7], [-1.2, -2.1, 1.85], 1.75, 1.05, 0.5, Z, M), block([-10.9, -0.75, 1.7], [-6.3, -0.6, 1.8], 2.3, 1.05, 0.75, Z, M));
  put(pin([-6.7, -0.05, 2.75], Z, 2.35, 0.42, 'disc', 0.14), pin([-6.7, -0.05, 3.2], Z, 1.5, 0.2, 'disc', 0.08), pin([-6.7, -0.05, 3.42], Z, 0.62, 0.2, 'disc', 0.12)); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; screw(-6.7 + Math.cos(a) * 1.95, -0.05 + Math.sin(a) * 1.95, 3.15, 0.2); }
  for (const [x, y] of [[-1.9, 3.2], [-1.9, 1.2], [-2.1, -1.2], [-2.1, -3.0], [-10.2, 0.6], [-10.2, -2.2]]) screw(x, y, x < -9 ? 2.85 : 2.98);
  // four fingers and a thumb: how thick each is, its knuckle and the joints after it
  const { F, T, V } = POSES[pose]; for (const [w, ...J_] of F) { const up = (p, q, v) => { const x = unit(sub(q, p)); return unit(crs(crs(x, v), x)); };
    J_.slice(1).forEach((b, i) => { const a = J_[i], last = i === J_.length - 2, f = w * (1 - i * 0.06), v = V[i], u = up(a, b, v), x = unit(sub(b, a)), y = unit(crs(u, x)); put(pin(a, y, (i ? 0.94 : 1.08) * f, 1.0 * f, J));
      if (last && pose === 'hold') { const c = [0, 1, 2].map((k) => mix(a[k], b[k], 0.72)); put(block(a, c, 0.94 * f, 0.9 * f, 0.4, u, M, 0.5), cone(c, b, 0.84 * f, 0.7 * f, M)); for (const o of [-0.4, 0.4]) { const g = [0, 1, 2].map((k) => mix(a[k], c[k], 0.5) + u[k] * (0.9 * f - 0.02) + y[k] * o * w); put(block(g.map((q, k) => q - x[k] * 0.5), g.map((q, k) => q + x[k] * 0.5), 0.09, 0.08, 0.04, u, D)); } return; }
      if (last) { put(cone([mix(a[0], b[0], 0.34), mix(a[1], b[1], 0.34), mix(a[2], b[2], 0.34)], b, 0.9 * f, 0.74 * f, M)); return; } put(block(a, b, 0.96 * f, 0.93 * f, 0.42, u, M, 0.72)); if (i < 2) for (const o of [-0.42, 0.42]) { const g = [0, 1, 2].map((k) => (a[k] + b[k]) / 2 + u[k] * (0.93 * f - 0.02) + y[k] * o * w); put(block(g.map((q, k) => q - x[k] * 0.62), g.map((q, k) => q + x[k] * 0.62), 0.09, 0.08, 0.04, u, D)); } }); }
put(cone([-9.0, 1.6, 0.5], [-8.4, 2.7, 0.9], 1.5, 1.7, M), pin(T[0], [0.1, 0.1, 1], 1.7, 1.55, 'disc', 0.2), block(T[0], T[1], 1.18, 1.15, 0.5, Z, M, 1.1), pin(T[1], [0, 0.2, 1], 1.22, 1.3, 'disc', 0.16), block(T[1], T[2], 1.05, 1.02, 0.45, Z, M, 0.8), pin(T[2], [0, 0.35, 1], 1.02, 1.1, J), ...(pose === 'hold' ? [] : [cone([mix(T[2][0], T[3][0], 0.25), mix(T[2][1], T[3][1], 0.25), mix(T[2][2], T[3][2], 0.25)], T[3], 1.05, 0.82, M)]));
  if (pose === 'hold') { const c = [0, 1, 2].map((k) => mix(T[2][k], T[3][k], 0.66)), x = unit(sub(T[3], T[2])), u = unit(crs(crs(x, [0, 0, -1]), x)), y = unit(crs(u, x)); put(block(T[2], c, 1.12, 1.0, 0.45, u, M, 0.4), cone(c, T[3], 1.0, 0.84, M)); for (const o of [-0.46, 0.46]) { const g = [0, 1, 2].map((k) => mix(T[2][k], c[k], 0.55) + u[k] * 0.98 + y[k] * o); put(block(g.map((q, k) => q - x[k] * 0.55), g.map((q, k) => q + x[k] * 0.55), 0.09, 0.08, 0.04, u, D)); } }
  // the wrist, and an arm of rings and shells round a dark shaft, with a ram on either side
  const W0 = [-11.4, -0.35, 1.3], dir = unit([-1, -0.34, -0.03]), at = (t, o = 0, z = 0) => [W0[0] + dir[0] * t - dir[1] * o, W0[1] + dir[1] * t + dir[0] * o, W0[2] + dir[2] * t + z], ring = (t, r, l, k = M, e = 0.16) => put(pin(at(t), dir, r, l, k, e));
  put(pin(at(30), dir, 2.0, 32, D)); ring(0.7, 2.5, 1.0, J); ring(1.9, 3.1, 0.34); ring(2.7, 3.35, 0.34); ring(3.5, 3.1, 0.34); ring(4.4, 2.6, 0.5, J); for (const o of [-1, 1]) { put(pin(at(8.2, o * 2.5, 0.8), dir, 0.55, 4.6, 'rod', 0.05), pin(at(11, o * 2.5, 0.8), dir, 0.98, 2.2, M, 0.18), pin(at(5.2, o * 2.5, 0.8), dir, 0.9, 0.42, J, 0.1)); } for (let i = 0; i < 6; i++) ring(6 + i * 0.95, 1.62, 0.3, J, 0.1);
  ring(13.6, 3.7, 0.4); ring(14.5, 4.05, 0.3); for (const [t, l] of [[18, 2.9], [24.6, 2.9], [31.2, 2.9], [37.8, 2.9], [44.4, 2.9], [51, 2.9]]) { ring(t, 4.05, l, M, 0.5); ring(t + 3.3, 3.55, 0.45, J); const g = at(t, 0, 4.0), a = at(t - 1.7, 0, 4.0), b = at(t + 1.7, 0, 4.0); put(block(a, b, 0.42, 0.14, 0.08, Z, D)); for (const q of [-2.35, 2.35]) for (const o of [-1.7, 1.7]) { const p = at(t + q, o, 0), zz = Math.sqrt(4.05 ** 2 - 1.7 ** 2); put(pin([p[0], p[1], p[2] + zz], [0, o * -0.4 * -1, 0.9], 0.27, 0.1, 'screw', 0.04)); } } return P;
}
// the other hand is the same one turned half way round, so the two fit
const turned180 = (P, m) => P.map((p) => ({ ...p, c: [-p.c[0], p.c[1], -p.c[2]], m: p.m === 'steel' ? m : p.m === 'disc' ? 'gundisc' : p.m, X: p.X && [-p.X[0], p.X[1], -p.X[2]], d: (x, y, z) => p.d(-x, y, -z) }));
export function trace(PARTS, { w, h, cx, cy, s, quiet, turn: yaw = 0, wallZ = -13 }) {
  const ca = Math.cos(yaw * Math.PI / 180), sa = Math.sin(yaw * Math.PI / 180), EYE = [95 * sa, 3, 95 * ca], L = unit([-0.5, 0.78, 0.62]), RIM = unit([0.75, 0.35, -0.55]), FILL = unit([0.7, 0.55, 0.5]);
  let hit = null; const map = (x, y, z, near) => { let b = 1e9; for (const p of PARTS) { const q = len(x - p.c[0], y - p.c[1], z - p.c[2]) - p.R; if (q >= b) continue; if (q > 1.2) { b = q; if (near) hit = p; continue; } const d = p.d(x, y, z); if (d < b) { b = d; if (near) hit = p; } } return b; };
  const march = (o, d, t0, t1, eps = 0.012) => { let t = t0; for (let i = 0; i < 110 && t < t1; i++) { const v = map(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < eps) return t; t += Math.max(v * 0.94, 0.012); } return -1; };
  const soft = (o, d, t1) => march(o, d, 0.12, t1, 0.02) < 0 ? 1 : 0;
  const back = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = ((X + 24) % pw + pw) % pw, ry = ((Y + 6) % 22 + 22) % 22 - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
  const one = (X, Y) => { const tx = (X - cx) / s, ty = (cy - Y) / s, d = unit([tx * ca - EYE[0], ty - EYE[1], -tx * sa - EYE[2]]), o = EYE, t = march(o, d, 60, 140); 
    const fall = (0.62 + 0.8 * Math.exp(-((X - cx + 6) ** 2 / (2 * (210 * s / 8) ** 2) + (Y - cy + 14) ** 2 / (2 * (95 * s / 8) ** 2)))) * (quiet ? mix(0.42, 1, sm(quiet[0], quiet[1], X)) : 1);
    if (t < 0) { const q = (wallZ - o[2]) / d[2], p = [o[0] + d[0] * q, o[1] + d[1] * q, wallZ]; return [back(Math.floor(X), Math.floor(Y)) * (soft(p, L, 60) ? 1 : 0.5) * fall, 0]; }
    const p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t]; map(...p, true); const m = hit.m, part = hit, e = 0.03, n = unit([map(p[0] + e, p[1], p[2]) - map(p[0] - e, p[1], p[2]), map(p[0], p[1] + e, p[2]) - map(p[0], p[1] - e, p[2]), map(p[0], p[1], p[2] + e) - map(p[0], p[1], p[2] - e)]);
    let ao = 1; for (const [r, k] of [[0.35, 0.5], [1.1, 0.32], [2.4, 0.16]]) ao -= k * (1 - cl(map(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r) / r)); ao = Math.max(0.12, ao);
    const nl = dot(n, L), sh = nl > 0 ? soft([p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05], L, 40) : 0, v = dot(n, d), R = [d[0] - 2 * v * n[0], d[1] - 2 * v * n[1], d[2] - 2 * v * n[2]], rl = Math.max(0, dot(R, L));
    // steel shows the room: a bright window high on the left, a dark band under it, a thin gleam low on the right
    const band = (a, c, q) => Math.exp(-(((a - c) / q) ** 2)), room = 0.05 + 0.55 * sm(0.35, 0.8, R[1] * 0.8 - R[0] * 0.45 + R[2] * 0.2) - 0.05 * band(R[1], 0.2, 0.12) + 0.12 * band(R[1], -0.45, 0.16), rim = Math.max(0, dot(n, RIM)) * (1 - Math.abs(v)) ** 1.5, bar = n[0] * 0.8 - n[1] * 0.35, bands = m === 'chrome' ? 0.34 * band(bar, -0.62, 0.13) - 0.3 * band(bar, -0.22, 0.17) - 0.16 * band(bar, 0.42, 0.14) + 0.22 * band(bar, 0.78, 0.08) : 0;
    const br = part.X ? (vn(dot(sub(p, part.c), part.Y || [0, 1, 0]) * 9 + 40, dot(sub(p, part.c), part.X) * 0.5 + 9) - 0.5) * 0.05 : 0, K = { steel: [0.38, 0.68, 1.05, 1], gun: [0.25, 0.54, 1.05, 1.5], disc: [0.24, 0.34, 0.5, 0.8], gundisc: [0.16, 0.3, 0.5, 1.2], joint: [0.1, 0.3, 0.6, 0.9], dark: [0.025, 0.05, 0.2, 0.2], rod: [0.42, 1, 1, 1], chrome: [0.34, 0.6, 1, 1.2], black: [0.17, 0.38, 0.85, 1.4], screw: [0.1, 0.3, 0.4, 0.3] }[m];
    let turn = 0; if ((m === 'disc' || m === 'gundisc') && Math.abs(dot(n, part.X)) > 0.9) { const q = sub(p, part.c), r = len(q[0], q[1], 0); turn = (sheen(Math.atan2(-q[1], q[0])) * 1.25 + 0.05 * (vn(r * 7, 3) - 0.5)) * (m === 'disc' ? 1.15 : 0.85); }
    const k = Math.max(0, 0.02 + bands * (0.45 + 0.55 * sh) + turn * sh + K[0] * (0.13 + Math.max(0, nl) * sh) + K[1] * room * (0.35 + 0.65 * sh) + K[2] * rl ** 26 * sh * 0.8 + K[0] * 0.42 * Math.max(0, dot(n, FILL)) + K[1] * 0.3 * Math.max(0, dot(R, FILL)) ** 9 + br * K[0]) * (0.25 + 0.75 * ao); return [k * mix(fall, 1.25, 0.45), rim * K[3] * ao]; };
  return cells(w, h, STEEL, 7, (X, Y) => { let k = 0, r = 0; for (const [a, b] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) { const q = one(X + a, Y + b); k += q[0] / 4; r += q[1] / 4; } const warm = Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k); return [v * 0.96 + warm * 34 + r * 62, v * 0.985 + warm * 18 + r * 78, v * 1.03 - warm * 6 + r * 112]; });
}
export const shake = (box) => { const A = hand('steel'); return trace([...A, ...turned180(A, 'gun')], box); };

// ---------- the padlock: shut, in the same steel hand ----------
const bow = (cx_, y0, z0, R, r, leg, m) => ({ c: [cx_, y0 + (R - leg) / 2, z0], R: Math.hypot(R + r, (R + leg) / 2 + r) + 0.2, m, X: [0, 0, 1], d: (x, y, z) => { const p = x - cx_, q = y - y0, k = z - z0; return q > 0 ? Math.hypot(Math.hypot(p, q) - R, k) - r : Math.hypot(Math.abs(p) - R, Math.max(0, -q - leg), k) - r; } });
export const keep = (box) => {
  const O = [1.0, -0.5, 3.0], P = [], put = (...a) => P.push(...a), U = [0, 1, 0], Z = [0, 0, 1], slab = (y0, y1, w, t, r, m, z = 0, x = 0) => block([O[0] + x, O[1] + y0, O[2] + z], [O[0] + x, O[1] + y1, O[2] + z], w, t, r, Z, m);
  put(slab(-4.9, 4.7, 5.55, 2.35, 0.55, 'black'), slab(-3.75, 3.55, 4.4, 0.3, 0.16, 'gun', 2.38), slab(4.3, 5.35, 4.95, 1.95, 0.3, 'gun'), slab(-5.45, -4.55, 5.05, 2.0, 0.25, 'gun')); // body, face, collar and foot
  for (const y of [-2.9, -1.1, 0.7, 2.5]) put(block([O[0] - 5.52, O[1] + y, O[2] - 1.6], [O[0] - 5.52, O[1] + y, O[2] + 1.6], 0.12, 0.12, 0.03, U, 'dark')); // grooves down its side
  put(bow(O[0], O[1] + 7.6, O[2] - 0.1, 3.15, 1.02, 3.2, 'chrome')); for (const g of [-1, 1]) put(pin([O[0] + g * 3.15, O[1] + 5.35, O[2] - 0.1], U, 1.42, 0.32, 'joint', 0.12));
  const f = O[2] + 2.75; put(pin([O[0], O[1] - 0.1, f], Z, 2.65, 0.34, 'disc', 0.16), pin([O[0], O[1] - 0.1, f + 0.32], Z, 1.85, 0.2, 'disc', 0.1), pin([O[0], O[1] + 0.25, f + 0.5], Z, 0.6, 0.12, 'dark', 0.03), block([O[0], O[1] + 0.2, f + 0.5], [O[0], O[1] - 1.25, f + 0.5], 0.32, 0.12, 0.03, Z, 'dark'));
  for (const x of [-4.85, 4.85]) for (const y of [-4.1, 3.95]) put(pin([O[0] + x, O[1] + y, O[2] + 2.36], Z, 0.34, 0.12, 'screw', 0.05));
  return trace([...P, ...turned180(hand('steel', 'hold'), 'steel')], box);
};

// one drawing for each range of screens (legal/legal.css says which): beside the title, or below it on small tablets and phones
const BOX = { wide: { w: 640, h: 190, cx: 424 }, laptop: { w: 460, h: 190, cx: 318 }, tablet: { w: 380, h: 190, cx: 262 }, stack: { w: 306, h: 188, cx: 153 }, phone: { w: 190, h: 188, cx: 95 } }, fit = (own) => Object.fromEntries(Object.entries(BOX).map(([n, b]) => [n, { ...b, ...own.all, ...own[n], cx: b.cx + (own[n].dx || 0) }]));
const SET = {
  shake: [shake, fit({ wide: { cy: 97, s: 8.8, quiet: [120, 300] }, laptop: { cy: 99, s: 7.7, quiet: [50, 200] }, tablet: { cy: 101, s: 6.7, quiet: [30, 160] }, stack: { cy: 107, s: 7 }, phone: { cy: 109, s: 5.7 } })],
  keep: [keep, fit({ all: { turn: -21 }, wide: { cy: 113, s: 8.7, dx: -41, quiet: [120, 290] }, laptop: { cy: 113, s: 8.6, dx: -34, quiet: [50, 180] }, tablet: { cy: 118, s: 7.6, dx: -8, quiet: [30, 160] }, stack: { cy: 125, s: 6.3 }, phone: { cy: 124, s: 6.1, dx: -5 } })],
};
// every drawing in a thread of its own
if (isMainThread) { const [out = fileURLToPath(new URL('../legal/art/', import.meta.url)), only] = process.argv.slice(2); mkdirSync(out, { recursive: true }); for (const [k, [, boxes]] of Object.entries(SET)) for (const n of Object.keys(boxes)) if (!only || only === k) new Worker(new URL(import.meta.url), { workerData: [k, n, out] }).on('error', (e) => { throw e; }); }
else { const [k, n, out] = workerData; writeFileSync(`${out}/${k}-${n}.png`, await png(SET[k][0](SET[k][1][n]), (x) => deflateSync(x, { level: 9 }))); }
