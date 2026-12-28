// The pictures behind the titles of /terms/ and /privacy/:   node design/legal-art.mjs [OUT]      (writes into legal/art unless told otherwise)
// They are painted exactly as the homepage paints its scenes: its steel, light, shadows, colours and dither, taken from "gears", with things from
// its other scenes in them. Privacy is a vault door driven by cogs. Terms is a pair of scales, with a rack of servers from the data centre in
// one pan and the Earth from the globe in the other. Nothing is ever out of focus or has a line drawn round it, and colour comes from things that shine or
// are really that colour.
import { writeFileSync, mkdirSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { png } from '../blog/art/png.js'; import { EARTH } from './earth.js';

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

// ---------- the scales: the servers against the world ----------
// a part sets how lit it is by the key light (k), which way it faces there (for coloured light), a colour of its own if it has one, and what it shines with (e)
const F = { k: 0, nx: 0, ny: 0, nz: 1, c: null, e: null }, set = (k, nx = 0, ny = 0, nz = 1, c = null, e = null) => { F.k = k; F.nx = nx; F.ny = ny; F.nz = nz; F.c = c; F.e = e; return true; };
const edge = (k, e, nx, ny, up) => (e < 1.5 ? set(k + chamfer(e, nx, ny, up), nx * 0.86, ny * 0.86, 0.5) : set(k));
const across = (v, nx, ny) => { const z = Math.sqrt(Math.max(0, 1 - v * v)), d = v * (nx * LX + ny * LY) * 0.82 + z * 0.5; return 0.04 + 0.46 * Math.max(0, d) + 0.6 * Math.max(0, d) ** 14; };
const rod = (x, y, a, b, ra, rb) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, t = (x - a[0]) * ux + (y - a[1]) * uy, o = -(x - a[0]) * uy + (y - a[1]) * ux, q = mix(ra, rb, cl(t / L)); if (t < 0 || t > L || Math.abs(o) > q) return false; const v = o / q; return set(across(v, -uy, ux), -uy * v, ux * v, Math.sqrt(1 - v * v)); };
const disc = (x, y, c, R, seed, bolts = 6) => { const dx = x - c[0], dy = y - c[1], d = Math.hypot(dx, dy); if (d > R) return false; const a = Math.atan2(dy, dx), nx = dx / (d || 1), ny = dy / (d || 1), ring = R * 0.66; let k = 0.24 + sheen(a) + 0.05 * (vn(d * 1.4, seed) - 0.5); if (d < ring) k *= 0.78; k += chamfer(ring - d, -nx, -ny, 0.5); if (bolts) for (let i = 0; i < bolts; i++) { const g = i / bolts * TAU + seed, ex = dx - Math.cos(g) * R * 0.83, ey = dy - Math.sin(g) * R * 0.83, e = Math.hypot(ex, ey), q = R * 0.085 + 0.5; if (e < q) k = e < q * 0.5 ? 0.05 : 0.42 + 0.3 * (ex * LX + ey * LY) / q; } if (d < R * 0.3) k = 0.32 + sheen(a + 0.6) + chamfer(R * 0.3 - d, nx, ny); else if (d < R * 0.3 + 1.2) k = 0.06; return edge(k, R - d, nx, ny); };
const cogwheel = (x, y, [X, Y, R, N, th], seed, dim) => { const m = R * 2 / N, dx = x - X, dy = y - Y, d = Math.hypot(dx, dy) || 1e-4, Ra = R + m, Rf = R - 1.25 * m; if (d > Ra) return false; const a = Math.atan2(dy, dx), nx = dx / d, ny = dy / d, ph = (a - th) * N / TAU, q = ph - Math.round(ph), v = Math.abs(q); let e = Ra - d, ex = nx, ey = ny; if (d > Rf) { const vf = 0.15 + 0.11 * (Ra - d) / (Ra - Rf); if (v > vf) return false; const side = (vf - v) * TAU / N * d; if (side < e) { e = side; const g = q < 0 ? -1 : 1; ex = nx * 0.35 - ny * g; ey = ny * 0.35 + nx * g; const l = Math.hypot(ex, ey); ex /= l; ey /= l; } } else e = v > 0.26 ? Rf - d : 9;
  const rim = Rf - Math.max(1.6, R * 0.16), hub = Math.max(2.2, R * 0.26); let k = 0.25 + 0.05 * (vn(d * 1.4, seed + 0.5) - 0.5) + 0.06 * (fbm(dx * 0.16 + seed, dy * 0.16, 2) - 0.5) + sheen(a); if (d < rim && d > hub) { const ps = (a - th) * 6 / TAU, us = ps - Math.round(ps), hw = R * 0.075 * (1.35 - 0.55 * (d - hub) / (rim - hub)) + Math.max(0, 1.8 - (rim - d)) * 1.2, o = Math.abs(us) * TAU / 6 * d; if (o > hw) return false; if (hw - o < e) { e = hw - o; const g = us < 0 ? -1 : 1; ex = -ny * g; ey = nx * g; } } if (d < hub * 0.4) k = 0.08; edge(k, e, ex, ey); F.k *= dim; return true; };
// a rack of servers from the data centre, standing in the pan: X is its left side, Y the row it stands on
const LAMP = { mint: [125, 255, 192], ice: [170, 214, 255], amber: [255, 190, 84] };
const rack = (x, y, X, Y, W, H, D, up, U) => {
  const u = x - X, v = Y - y, post = W > 20 ? 2 : 1; if (u >= 0 && u < W && v >= 0 && v < H) {
    const t = H - v; if (t < post || v < post + 0.5) return edge(0.3, Math.min(t, v), 0, t < post ? -1 : 1); if (u < post || u >= W - post) return edge(0.27, u < post ? u : W - u, u < post ? -1 : 1, 0, 0.8);
    const q = t - post, n = Math.floor(q / U), r = Math.floor(q - n * U), i = Math.floor(u - post), wide = Math.floor(W - 2 * post), big = wide > 18, bay = big ? 5 : 4;
    // where the little lights are: a few at the right of every machine, one on most of its drives
    const at = (a, b) => { if (a < 0 || a >= wide || n % 4 === 2 && a < wide - 4) return null; const m = wide - 1 - a, h = hash(n * 13 + a, 37); if (b === 2 && m < (big ? 8 : 5) && m % 2 === 1) return h < 0.5 ? 'mint' : h < 0.78 ? 'ice' : h < 0.92 ? 'amber' : null; return b === U - 2 && a < wide - (big ? 9 : 5) && a % bay === bay - 1 && h < 0.72 ? (h < 0.5 ? 'mint' : 'ice') : null; };
    const here = at(i, r); if (here) return set(0, 0, 0, 1, null, LAMP[here]); let e = null; for (const [a, b] of [[i - 1, r], [i + 1, r], [i, r - 1], [i, r + 1]]) { const c = at(a, b); if (c) e = LAMP[c].map((v) => v * 0.24); } // and what each throws on the cells beside it
    if (r === 0) return set(0.34, 0, -0.8, 0.5, null, e); if (r >= U - 1) return set(0, 0, 0, 1, null, [10, 34, 70]); // a lit lip over each machine, and the cold light of the aisle showing between them
    if (n % 4 === 2) return set(i % 2 ? 0.17 : 0.03, 0, 0, 1, null, e); if (i >= wide - (big ? 9 : 5)) return set(0.055, 0, 0, 1, null, e); return set(i % bay === 0 ? 0.02 : r === 1 ? 0.2 : 0.1, 0, 0, 1, null, e); }
  const s = u - W; if (s >= 0 && s < D) { const w = v - s * up / D; if (w >= 0 && w < H) return set(H - w < 1.2 ? 0.42 : s < 1 ? 0.3 : s >= D - 1 ? 0.24 : Math.abs(w - H * 0.5) < 0.6 ? 0.06 : 0.15 + 0.03 * vn(s * 0.8, w * 0.1), 0.9, 0, 0.4); }
  const t = v - H; if (t >= 0 && t < up) { const o = u - t * D / up; if (o >= 0 && o < W) return set(t < 1 ? 0.66 : (Math.floor(o) % 3 === 0 && t > 1 && t < up - 1 ? 0.08 : 0.34), 0, -0.9, 0.4); } return false; };
const GLOBE = [[3, 8, 20], [5, 13, 32], [6, 20, 48], [8, 28, 64], [10, 38, 82], [12, 50, 102], [22, 80, 138], [44, 124, 174], [16, 34, 16], [30, 60, 26], [54, 92, 40], [94, 122, 60], [92, 90, 54], [152, 146, 92], [84, 64, 40], [118, 90, 56], [184, 148, 96], [212, 178, 122], [30, 36, 48], [72, 80, 98], [132, 140, 158], [200, 206, 220], [136, 88, 34], [238, 174, 78], [18, 32, 80], [28, 50, 124], [40, 76, 176], [60, 112, 224], [96, 152, 250], [150, 196, 255], [204, 228, 255]];
const LAMPS = Object.values(LAMP).flatMap((c) => [0.12, 0.25, 0.42, 0.66, 1].map((m) => c.map((v) => Math.round(v * m)))).concat([[6, 14, 28], [10, 28, 56], [18, 50, 96]]);
export function scales({ w, h, cx, py, half, pan, rx, z, load, cogs, quiet }) {
  const Lx = cx - half, Rx = cx + half, dip = 5.5 * z, E = EARTH[load.earth], cells_ = Buffer.from(E.rgb, 'base64'), ec = [Rx, pan - E.r + 1.5 * z], r0 = 60 * z, span = 0.62;
  const beam = (x, y) => { const u = Math.abs(x - cx) / half; if (u > 1) return false; const top = py - (4 + 15 * (1 - u * u)) * mix(z, 1, 0.15), bot = py + (3.5 + 5 * (1 - u)) * mix(z, 1, 0.15); if (y < top || y > bot) return false; const slope = (30 * z * (x - cx)) / (half * half), l = Math.hypot(slope, 1), a = (y - top) / l, b = bot - y, T = Math.max(2.1, 3.3 * z); // a truss: two chords and a zigzag between them
    if (a < T) return edge(0.37 + 0.14 * Math.exp(-(((x - cx + half * 0.35) / (half * 0.3)) ** 2)), a, slope / l, -1 / l, 0.75); if (b < T) return edge(0.24, b, 0, 1); if (T - a > -1.3) return set(0.16, 0, 0.6, 0.6); const step = 19 * z, q = ((Math.abs(x - cx) / step) % 1 + 1) % 1, H = bot - top - 2 * T, f = (y - top - T) / Math.max(1, H), want = q < 0.5 ? q * 2 : 2 - q * 2, d = Math.abs(f - want) * H * 0.62, W = Math.max(1, 1.7 * z); if (H > 3 && d < W) return set(0.27 + 0.2 * (1 - d / W), 0, 0, 1); return H <= 3 ? set(0.24) : false; };
  const chain = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, t = (x - a[0]) * ux + (y - a[1]) * uy, o = Math.abs(-(x - a[0]) * uy + (y - a[1]) * ux), n = Math.floor(t / 3.2), g = t - n * 3.2; if (t < 0 || t > L) return false; return n % 2 ? o < 0.75 && set(0.52, 0, 0, 1) : o < 1.6 && (g < 2.7) && set(o < 0.6 ? 0.1 : 0.34, 0, 0, 1); };
  const rimAt = (x, X, s) => pan + s * dip * Math.sqrt(Math.max(0, 1 - ((x - X) / rx) ** 2));
  const bowl = (x, y, X) => { const u = (x - X) / rx; if (Math.abs(u) > 1) return false; const y0 = rimAt(x, X, 1), D = 15 * z, y1 = y0 + D * (1 - u * u) ** 0.62, T = Math.max(1.8, 2.4 * z); if (y < y0 - 0.5 || y > Math.max(y1, y0 + T)) return false; if (y < y0 + T) { const e = y - y0 + 0.5; return set(0.36 + 0.34 * Math.exp(-(((u + 0.42) / 0.2) ** 2)) + (e < 1.2 ? 0.26 : -0.06), u * 0.6, e < 1.2 ? -0.7 : 0.3, 0.5); } const v = (y - y0) / D; return set((across(u * 0.97, 1, 0) * 1.08 + 0.05) * (1 - 0.5 * v) * (Math.abs(v - 0.42) < 0.05 ? 0.6 : 1), u * 0.85, 0.5 + 0.4 * v, 0.3); };
  const inside = (x, y, X) => { const u = (x - X) / rx; if (Math.abs(u) > 1) return false; const a = rimAt(x, X, -1), b = rimAt(x, X, 1); return y >= a - 0.8 && y <= b && set(y < a + 0.7 ? 0.42 : 0.13 + 0.1 * Math.abs(u), 0, y < a + 0.7 ? -0.5 : 0.2, 0.6); };
  const earth = (x, y) => { const X = Math.floor(x - ec[0] + E.w / 2), Y = Math.floor(y - ec[1] + E.h / 2); if (Math.hypot(x - ec[0], y - ec[1]) > E.r + 0.3) return false; const i = (Y * E.w + X) * 3; return set(1, 0, 0, 1, [cells_[i], cells_[i + 1], cells_[i + 2]]); };
  const servers = (x, y) => rack(x, y, Lx + load.x, pan + 2 * z, load.W, load.H, load.D, load.up, load.U);
  const arc = (x, y) => { const dx = x - cx, dy = y - py, d = Math.hypot(dx, dy), a = Math.atan2(dx, dy); return [d, a, dx / (d || 1), dy / (d || 1)]; };
  const PARTS = [ // from the front: how far it stands off what is behind it
    [2.2, (x, y) => disc(x, y, [cx, py], 15 * z, 1.3) || disc(x, y, [Lx, py], Math.max(4.6, 6.6 * z), 0.4, 0) || disc(x, y, [Rx, py], Math.max(4.6, 6.6 * z), 0.4, 0)],
    [1.8, (x, y) => rod(x, y, [cx, py + 12 * z], [cx, py + r0 - 1], 3.3 * z, 0.85) && ((F.k = 0.2 + F.k * 1.25), true)],
    [2.6, beam],
    [1.4, (x, y) => { for (const X of [Lx, Rx]) { if (rod(x, y, [X, py + 5 * z], [X, py + 16 * z], Math.max(1.2, 1.6 * z), Math.max(1.2, 1.6 * z)) || disc(x, y, [X, py + 17 * z], Math.max(2.4, 3.4 * z), 0.2, 0)) return true; for (const g of [-1, 1]) if (chain(x, y, [X + g * 3 * z, py + 18.5 * z], [X + g * rx * 0.96, pan])) return true; } return false; }],
    [2.0, (x, y) => bowl(x, y, Lx) || bowl(x, y, Rx)],
    [1.6, (x, y) => servers(x, y) || earth(x, y)],
    [0.8, (x, y) => { if (inside(x, y, Lx) || inside(x, y, Rx)) return true; for (const X of [Lx, Rx]) if (chain(x, y, [X, py + 19 * z], [X, pan - dip])) return true; return false; }],
    [2.2, (x, y) => { const [d, a, nx, ny] = arc(x, y); if (d < r0 - 9 * z || d > r0 + 5 * z || Math.abs(a) > span) return false; const M_ = z < 0.8 ? 6 : 12, p = a / span * M_, f = Math.abs(p - Math.round(p)) * span / M_ * d, big = Math.round(p) % (M_ / 2) === 0; if (d < r0 + 2.4 * z && d > r0 - (big ? 5.5 : 1.5) * z && f < (big ? 0.95 : 0.5)) return set(big ? 0.74 : 0.5); return edge(0.23 + 0.5 * sheen(Math.atan2(ny, nx) + 0.55), Math.min(d - r0 + 9 * z, r0 + 5 * z - d), d < r0 - 2 * z ? -nx : nx, d < r0 - 2 * z ? -ny : ny); }],
    [2.0, (x, y) => cogwheel(x, y, [cx, py, 27 * z, 28, 0.06], 4, 0.92)],
    [3.4, (x, y) => { const v = y - py; if (v < 0) return false; for (const [t, R, H] of [[86, 17, 5], [97, 21, 4], [104, 27, 60]]) if (v > t * z && v < (t + H) * z && Math.abs(x - cx) < R * z) return set(across((x - cx) / (R * z), 1, 0) + chamfer(v - t * z, 0, -1), (x - cx) / (R * z), 0, 0.5); const R = mix(9, 12.5, cl(v / (90 * z))) * z; return Math.abs(x - cx) < R && set(across((x - cx) / R, 1, 0), (x - cx) / R, 0, 0.5); }],
    [4.6, (x, y) => { for (const [i, c] of cogs.entries()) if (cogwheel(x, y, c, 30 + i, 0.46)) return true; return false; }],
  ];
  const back = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = ((X + 24) % pw + pw) % pw, ry = ((Y + 6) % 22 + 22) % 22 - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
  return cells(w, h, [...STEEL, ...GLOW, ...LAMPS, ...GLOBE], 7, (X, Y) => {
    const x = X + 0.5, y = Y + 0.5; let n = 0; for (; n < PARTS.length; n++) if (PARTS[n][1](x, y)) break; const bg = n === PARTS.length; if (bg) set(back(X, Y)); let k = F.k; const { nx, ny, nz, c, e } = F, world = n === 5 && x > cx;
    let off = 0; if (!world) for (let j = n - 1; j >= 0; j--) { off += PARTS[j][0]; if (PARTS[j][1](x - 0.9 * off, y - 1.8 * off)) { k *= c ? 0.5 : 0.36; break; } }
    if (!world) { k *= 0.6 + 0.78 * Math.exp(-((X - cx + 30 * z) ** 2 / (2 * (170 * z) ** 2) + (Y - py - 34 * z) ** 2 / (2 * (110 * z) ** 2))); if (quiet) k *= mix(0.42, 1, sm(quiet[0], quiet[1], X)); } k = Math.max(0, k);
    // the light of the Earth's own blue edge, on whatever is turned to it
    const wd = Math.hypot(x - ec[0], y - ec[1]) - E.r, wl = Math.max(0, (nx * (ec[0] - x) + ny * (ec[1] - y)) / (wd + E.r || 1)), wg = world ? 0 : wd < 0 ? 0.12 : bg || n === 10 ? 0.62 * Math.exp(-wd / (2.6 * z)) + 0.2 * Math.exp(-wd / (13 * z)) : (0.95 * wl + 0.2 * nz) * Math.exp(-wd / (12 * z));
    const warm = c ? 0 : Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k), base = world ? c : c ? c.map((q) => q * Math.min(1.1, k * 1.12)) : [v * 0.96 + warm * 34, v * 0.985 + warm * 18, v * 1.03 - warm * 6];
    return base.map((q, i) => q + [70, 124, 240][i] * wg + (e ? e[i] : 0));
  });
}

const [out = fileURLToPath(new URL('../legal/art/', import.meta.url)), only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const SET = {
  scales: [scales, {
    wide: { w: 640, h: 172, cx: 428, py: 45, half: 98, pan: 120, rx: 39, z: 1, load: { earth: 27, x: -23, W: 34, H: 45, D: 12, up: 5, U: 5 }, cogs: [[322, 36, 46, 30, 0.1], [548, 24, 52, 34, 0.16], [372, 146, 34, 22, 0.05], [500, 144, 40, 26, 0.12], [610, 114, 44, 28, 0.2]], quiet: [150, 330] },
    tall: { w: 368, h: 188, cx: 191, py: 74, half: 39, pan: 137, rx: 23.5, z: 0.64, load: { earth: 16, x: -14, W: 21, H: 27, D: 7, up: 3, U: 4 }, cogs: [[112, 112, 32, 22, 0.1], [272, 100, 36, 26, 0.16], [318, 150, 34, 24, 0.05], [58, 158, 34, 24, 0.12], [326, 72, 24, 18, 0.3]] } }],
  vault: [vault, { wide: { w: 640, h: 172, cx: 428, cy: 92, s: 0.86, quiet: [150, 330] }, tall: { w: 368, h: 188, cx: 191, cy: 145, s: 0.46 } }] };
for (const [k, [draw, boxes]] of Object.entries(SET)) for (const [n, box] of Object.entries(boxes)) if (!only || only === k) writeFileSync(`${out}/${k}-${n}.png`, await png(draw(box), (x) => deflateSync(x, { level: 9 })));
