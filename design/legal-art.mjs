// The pictures behind the titles of /terms/ and /privacy/:   node design/legal-art.mjs [OUT]      (writes into legal/art unless told otherwise)
// They are made the way two of the homepage's scenes are, with the same light, colours and dither: turned steel under one key light, as in
// "gears", and coloured light in a dark room, as in "chat". Privacy is a vault door with a ring of light round it; Terms is a robot arm signing
// its name in light. Nothing is ever out of focus, nothing has a line drawn round it, and colour only comes from things that shine.
import { writeFileSync, mkdirSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { png } from '../blog/art/png.js';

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

// ---------- the signature: a robot arm writing its name in light ----------
// the name, as one hand would write it: x to the right, y up, 1 is the height of an o
const NAME = [[0.02, 0.42], [0.34, 0.95], [0.66, 1.78], [0.6, 2.16], [0.38, 2.02], [0.27, 1.2], [0.28, 0.36], [0.56, 0.0], [0.94, 0.3], [0.86, 0.82], [0.56, 0.86], [0.86, 0.74], [1.2, 0.86], [1.62, 1.0], [1.32, 0.78], [1.3, 0.24], [1.62, 0.0], [1.96, 0.36], [1.84, 0.86], [1.62, 0.98], [1.86, 0.8], [2.2, 0.86], [2.5, 1.36], [2.62, 1.82], [2.5, 1.0], [2.52, 0.26], [2.76, 0.0], [3.06, 0.3], [3.38, 0.98], [3.46, 0.62], [3.62, 0.28], [3.44, 0.0], [3.12, 0.08], [3.6, -0.1], [4.2, 0.02], [4.75, 0.24]], BAR = [[2.18, 1.34], [2.6, 1.4], [3.02, 1.5]];
const curve = (P, n) => { const at = (i) => P[cl(i, 0, P.length - 1)], out = []; for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < n; j++) { const t = j / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (-a[k] + c[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (-a[k] + 3 * b[k] - 3 * c[k] + d[k]) * t ** 3))); } out.push(P[P.length - 1]); return out; };
export function sign({ w, h, x0, y0, u, arm, s, cogs, quiet }) {
  const line = [...curve(NAME, 14), ...curve(BAR, 14)].map(([x, y]) => [x0 + x * u, y0 - y * u, cl(x / 4.75)]), tip = line[NAME.length * 14 - 14], r = (v) => v * s;
  // how far every cell is from the line, and which bit of it is nearest
  const far = new Float32Array(w * h), near = new Uint16Array(w * h); for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) { let b = 1e9, q = 0; for (let i = 0; i < line.length; i++) { const a = X + 0.5 - line[i][0], e = Y + 0.5 - line[i][1], d = a * a + e * e; if (d < b) { b = d; q = i; } } far[Y * w + X] = Math.sqrt(b); near[Y * w + X] = q; }
  // a part sets how lit it is by the key light (k), and which way it faces there, for the light of the signature
  const F = { k: 0, nx: 0, ny: 0, nz: 1 }, set = (k, nx = 0, ny = 0, nz = 1) => { F.k = k; F.nx = nx; F.ny = ny; F.nz = nz; return true; };
  const edge = (k, e, nx, ny, up) => (e < 1.5 ? set(k + chamfer(e, nx, ny, up), nx * 0.86, ny * 0.86, 0.5) : set(k));
  const rod = (x, y, a, b, ra, rb, dark = 1) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, t = (x - a[0]) * ux + (y - a[1]) * uy, o = -(x - a[0]) * uy + (y - a[1]) * ux; if (t < 0 || t > L) return false; const q = mix(ra, rb, t / L); if (Math.abs(o) > q) return false; const v = o / q, z = Math.sqrt(1 - v * v), nx = -uy * v, ny = ux * v, d = (nx * LX + ny * LY) * 0.82 + z * 0.5; return set((0.04 + 0.46 * Math.max(0, d) + 0.6 * Math.max(0, d) ** 14) * dark, nx, ny, z); };
  const knuckle = (x, y, c, R, seed) => { const dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy); if (d > R) return false; const a = Math.atan2(dy, dx), nx = dx / (d || 1), ny = dy / (d || 1); let k = 0.24 + sheen(a) + 0.05 * (vn(d * 1.4, seed) - 0.5); const ring = R * 0.66; if (d < ring) k = k * 0.78; k += chamfer(ring - d, -nx, -ny, 0.5); for (let i = 0; i < 6; i++) { const g = i / 6 * TAU + seed, ex = dx - Math.cos(g) * R * 0.83, ey = dy - Math.sin(g) * R * 0.83, e = Math.hypot(ex, ey), q = R * 0.085 + 0.5; if (e < q) k = e < q * 0.5 ? 0.05 : 0.42 + 0.3 * -(ex * -LX + ey * -LY) / q * -1; } if (d < R * 0.3) { k = 0.32 + sheen(a + 0.6) + chamfer(R * 0.3 - d, nx, ny); } else if (d < R * 0.3 + 1.2) k = 0.06; return edge(k, R - d, nx, ny); };
  // a flat arm between two joints: a machined plate with a raised edge and holes to save weight
  const plate = (x, y, a, b, ra, rb, holes, seed) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, t = (x - a[0]) * ux + (y - a[1]) * uy, o = -(x - a[0]) * uy + (y - a[1]) * ux; if (t < 0 || t > L) return false; const q = mix(ra, rb, t / L), e = q - Math.abs(o); if (e < 0) return false; const g = Math.sign(o) || 1, nx = -uy * g, ny = ux * g; let k = 0.2 + 0.07 * (vn(o * 1.5 + seed, t * 0.03) - 0.5) + 0.05 * (fbm(t * 0.05, o * 0.2 + seed, 2) - 0.5) + 0.12 * Math.exp(-(((t / L - 0.4) / 0.16) ** 2)); const lip = Math.max(2.4, q * 0.24); if (e > lip) k = k * 0.62 - 0.01; if (e > lip) k += chamfer(e - lip, -nx, -ny, 0.45);
    for (let i = 0; i < holes; i++) { const c = L * (i + 1) / (holes + 1), R = q * 0.46, hx = t - c, d = Math.hypot(hx, o); if (d < R) { const wx = (ux * hx - uy * o) / (d || 1), wy = (uy * hx + ux * o) / (d || 1); return R - d < 2.2 ? set(0.05 + 0.4 * Math.max(0, -(wx * LX + wy * LY)) * (1 - (R - d) / 2.2), -wx * 0.8, -wy * 0.8, 0.3) : false; } if (d < R + 1.35) k += 0.3 * -((ux * hx - uy * o) / d * -LX + (uy * hx + ux * o) / d * -LY) * -1; } return edge(k, e, nx, ny); };
  const tooth = (x, y, c, R, N, th, seed, dim) => { const m = R * 2 / N, dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy) || 1e-4, Ra = R + m, Rf = R - 1.25 * m; if (d > Ra) return false; const a = Math.atan2(dy, dx), nx = dx / d, ny = dy / d, ph = (a - th) * N / TAU, q = ph - Math.round(ph), v = Math.abs(q); let e = Ra - d, ex = nx, ey = ny; if (d > Rf) { const vf = 0.15 + 0.11 * (Ra - d) / (Ra - Rf); if (v > vf) return false; const side = (vf - v) * TAU / N * d; if (side < e) { e = side; const g = q < 0 ? -1 : 1; ex = nx * 0.35 - ny * g; ey = ny * 0.35 + nx * g; const l = Math.hypot(ex, ey); ex /= l; ey /= l; } } else e = v > 0.26 ? Rf - d : 9;
    const rim = Rf - Math.max(1.6, R * 0.16), hub = Math.max(2.2, R * 0.26); let k = 0.25 + 0.05 * (vn(d * 1.4, seed + 0.5) - 0.5) + sheen(a); if (d < rim && d > hub) { const ps = (a - th) * 6 / TAU, us = ps - Math.round(ps), hw = R * 0.075 * (1.35 - 0.55 * (d - hub) / (rim - hub)) + Math.max(0, 1.8 - (rim - d)) * 1.2, o = Math.abs(us) * TAU / 6 * d; if (o > hw) return false; if (hw - o < e) { e = hw - o; const g = us < 0 ? -1 : 1; ex = -ny * g; ey = nx * g; } } if (d < hub * 0.4) k = 0.08; edge(k, e, ex, ey); F.k *= dim; return true; };
  const [S0, E, W] = arm.map((q) => (Array.isArray(q) ? q : null)), dirP = [tip[0] - W[0], tip[1] - W[1]], Lp = Math.hypot(...dirP), pu = [dirP[0] / Lp, dirP[1] / Lp], on = (t, o = 0) => [W[0] + pu[0] * t - pu[1] * o, W[1] + pu[1] * t + pu[0] * o], nib = Lp - r(3);
  const PARTS = [ // from the front: how far it stands off what is behind it
    [2.4, (x, y) => knuckle(x, y, W, r(13), 1.3)],
    [1.6, (x, y) => { for (const g of [-1, 1]) { if (rod(x, y, on(r(30), g * r(7.6)), on(r(45), g * r(5.4)), r(2.6), r(2.2))) return true; if (rod(x, y, on(r(8), g * r(6)), on(r(31), g * r(7.8)), r(3.4), r(3)) ) return true; } return rod(x, y, on(r(29), -r(9.4)), on(r(29.01), r(9.4)), 1, 1) || false; }],
    [1.8, (x, y) => rod(x, y, on(r(46)), on(r(48.5)), r(5.2), r(5.2)) || rod(x, y, on(r(4)), on(nib - r(12)), r(4.4), r(4.4), 0.42) || rod(x, y, on(nib - r(12)), on(nib - r(3)), r(4), r(1.6)) || rod(x, y, on(nib - r(3)), on(nib + r(1.5)), r(1.5), 0.7)],
    [2.6, (x, y) => knuckle(x, y, E, r(23), 2.1)],
    [2.0, (x, y) => rod(x, y, [E[0] - r(4), E[1] + r(25)], [mix(E[0], W[0], 0.52), mix(E[1], W[1], 0.52) + r(17)], r(4.6), r(4.6)) || rod(x, y, [mix(E[0], W[0], 0.5), mix(E[1], W[1], 0.5) + r(16.4)], [W[0] + r(8), W[1] + r(9)], r(2.1), r(2.1))],
    [2.4, (x, y) => plate(x, y, E, W, r(17), r(10.5), 3, 3)],
    [2.4, (x, y) => plate(x, y, S0, E, r(27), r(20), 3, 9)],
    [5.0, (x, y) => rod(x, y, [S0[0], S0[1] + r(36)], [E[0] + r(18), E[1] + r(27)], r(5), r(5))],
    [4.0, (x, y) => { for (const [i, c] of cogs.entries()) if (tooth(x, y, c, c[2], c[3], c[4], 30 + i, 0.4)) return true; return false; }],
  ];
  const back = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), u = ((X + 58) % 128 + 128) % 128; return 0.035 + 0.05 * br + hash(X, Y * 7) * 0.018 + (u < 1 ? -0.04 : u < 2 ? 0.05 : 0); };
  return cells(w, h, [...STEEL, ...GLOW], 7, (X, Y) => {
    const x = X + 0.5, y = Y + 0.5; let z = 0, k; for (; z < PARTS.length; z++) if (PARTS[z][1](x, y)) break; const bg = z === PARTS.length; if (bg) set(back(X, Y)); k = F.k; const { nx, ny, nz } = F;
    let off = 0; for (let j = z - 1; j >= 0; j--) { off += PARTS[j][0]; if (PARTS[j][1](x - 0.9 * off, y - 1.8 * off)) { k *= 0.36; break; } }
    k *= 0.42 + 0.7 * Math.exp(-((X - E[0] + 40 * s) ** 2 + (Y - E[1]) ** 2) / (2 * (110 * s) ** 2)); if (quiet) k *= mix(0.5, 1, sm(quiet[0], quiet[1], X)); k = Math.max(0, k);
    // the light of the signature: white in the line, its colour round it, and on every face turned towards it
    const o = Y * w + X, d = far[o], n = line[near[o]], c = hue(n[2]), lx = (n[0] - x) / (d || 1), ly = (n[1] - y) / (d || 1), warm = Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k); let g, hot = 0;
    if (bg || z === 8) { g = 0.95 * Math.exp(-d / (u * 0.055)) + 0.3 * Math.exp(-d / (u * 0.3)) + 0.12 * Math.exp(-d / (u * 1.1)); if (z === 8) g = g * 0.4 + 0.9 * Math.max(0, nx * lx + ny * ly) * Math.exp(-d / (u * 2.4)) * (nz < 1 ? 1 : 0); if (bg) hot = sm(u * 0.085, u * 0.03, d); } else g = Math.max(0, nx * lx + ny * ly) * (1.15 * Math.exp(-d / (u * 1.9)) + 0.5 * Math.exp(-d / (u * 6))) + nz * 0.26 * Math.exp(-d / (u * 1.1));
    const t = Math.hypot(x - tip[0], y - tip[1]); g += (bg ? 0.5 : 0.25) * Math.exp(-t / (u * 0.35)); hot = Math.max(hot, 0.95 * sm(u * 0.17, u * 0.05, t));
    return [v * 0.96 + warm * 34 + c[0] * g + 255 * hot, v * 0.985 + warm * 18 + c[1] * g + 255 * hot, v * 1.03 - warm * 6 + c[2] * g + 255 * hot];
  });
}

const [out = fileURLToPath(new URL('../legal/art/', import.meta.url)), only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const SET = { sign: [sign, { wide: { w: 640, h: 172, x0: 282, y0: 124, u: 30, s: 1, arm: [[668, -26], [556, 34], [474, 66]], cogs: [[604, 118, 58, 34, 0.1], [520, 6, 34, 20, 0.2], [676, 40, 40, 24, 0.3]], quiet: [150, 330] }, tall: { w: 300, h: 188, x0: 102, y0: 146, u: 18.5, s: 0.74, arm: [[292, 34], [217, 66], [202, 104]], cogs: [[238, 158, 38, 26, 0.1], [274, 96, 24, 18, 0.2]] } }],
   vault: [vault, { wide: { w: 640, h: 172, cx: 428, cy: 92, s: 0.86, quiet: [150, 330] }, tall: { w: 300, h: 188, cx: 157, cy: 145, s: 0.46 } }] };
for (const [k, [draw, boxes]] of Object.entries(SET)) for (const [n, box] of Object.entries(boxes)) if (!only || only === k) writeFileSync(`${out}/${k}-${n}.png`, await png(draw(box), (x) => deflateSync(x, { level: 9 })));
