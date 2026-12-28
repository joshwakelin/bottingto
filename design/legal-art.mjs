// The pictures behind the titles of /terms/ and /privacy/:   node design/legal-art.mjs [OUT]      (writes into legal/art unless told otherwise)
// They are painted exactly as the homepage paints its scenes: its steel, light, shadows, colours and dither, taken from "gears", with things from
// its other scenes in them. Privacy is a vault door driven by cogs. Terms is a pair of scales, with the Earth from the globe in one pan and,
// weighing more, a set of brass weights in the other, the gold of the key in the captcha scene. Nothing is ever out of focus or has a line drawn round it, and colour comes from things that shine or
// are really that colour.
import { writeFileSync, mkdirSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url'; import { png } from '../blog/art/png.js'; import { EARTH } from './from-homepage.js';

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

// ---------- the scales: the terms against the world ----------
// a part sets how lit it is by the key light (k), which way it faces there (for coloured light), a colour of its own if it has one, and what it shines with (e)
const F = { k: 0, nx: 0, ny: 0, nz: 1, c: null, e: null }, set = (k, nx = 0, ny = 0, nz = 1, c = null, e = null) => { F.k = k; F.nx = nx; F.ny = ny; F.nz = nz; F.c = c; F.e = e; return true; };
const edge = (k, e, nx, ny, up) => (e < 1.5 ? set(k + chamfer(e, nx, ny, up), nx * 0.86, ny * 0.86, 0.5) : set(k));
const across = (v, nx, ny) => { const z = Math.sqrt(Math.max(0, 1 - v * v)), d = v * (nx * LX + ny * LY) * 0.82 + z * 0.5; return 0.04 + 0.46 * Math.max(0, d) + 0.6 * Math.max(0, d) ** 14; };
// polished steel: what a bright round thing shows of the room, the key light on its left, a dark band beside it, a thin gleam at the far edge
const chrome = (nx, ny) => { const z = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), d = nx * LX * 0.82 + ny * LY * 0.82 + z * 0.5, b = (c, w) => Math.exp(-(((nx - c) / w) ** 2)); return 0.05 + 0.4 * Math.max(0, d) + 0.5 * Math.max(0, d) ** 12 + 0.34 * b(-0.6, 0.12) - 0.13 * b(-0.2, 0.13) + 0.2 * b(0.74, 0.1) - 0.05 * b(0.4, 0.14); };
// something turned on a lathe: its outline is a list of [row, half width], and the light follows every swell and ring of it
const turned = (P) => { const R = (v) => { for (let i = 1; i < P.length; i++) if (v <= P[i][0]) { const [a, r] = P[i - 1], [b, q] = P[i], t = (v - a) / Math.max(1e-6, b - a); return mix(r, q, t * t * (3 - 2 * t)); } return 0; }, end = P[P.length - 1][0]; return (dx, v) => { if (v < P[0][0] || v >= end) return false; const r = R(v), t = dx / r; if (Math.abs(t) > 1) return false; const s = cl((R(Math.min(end - 0.01, v + 0.7)) - R(Math.max(P[0][0], v - 0.7))) / 1.4, -2.2, 2.2), l = Math.hypot(1, s); return set(chrome(t * 0.98 / l, -s / l * 0.85), t / l, -s / l, Math.sqrt(1 - t * t)); }; };
// a bar bent along a line of points, thinner or thicker as it goes
const bent = (P) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y, r] of P) { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); } return (x, y, dim = 1) => { if (x < x0 || x > x1 || y < y0 || y > y1) return false; let b = 1, B = null; for (let i = 1; i < P.length; i++) { const [ax, ay, ar] = P[i - 1], [bx, by, br] = P[i], dx = bx - ax, dy = by - ay, t = cl(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)), qx = x - ax - dx * t, qy = y - ay - dy * t, r = mix(ar, br, t), d = Math.hypot(qx, qy) / r; if (d < b) { b = d; B = [qx / r, qy / r]; } } if (!B) return false; const z = Math.sqrt(Math.max(0, 1 - b * b)), d = (B[0] * LX + B[1] * LY) * 0.86 + z * 0.46; return set((0.07 + 0.5 * Math.max(0, d) + 0.62 * Math.max(0, d) ** 9 + (B[1] > 0.62 ? 0.1 : 0)) * dim, B[0], B[1], z); }; };
const boss = (x, y, X, Y, R) => { const dx = x - X, dy = y - Y, d = Math.hypot(dx, dy); if (d > R) return false; const a = Math.atan2(dy, dx), nx = dx / (d || 1), ny = dy / (d || 1); let k = 0.27 + sheen(a) * 1.1 + 0.04 * (vn(d * 1.6, 3) - 0.5) + chamfer(R - d, nx, ny, 0.75); if (d < R * 0.74) k = 0.14 + sheen(a) * 0.7 + chamfer(R * 0.74 - d, -nx, -ny, 0.6); if (d < R * 0.4) { const t = d / (R * 0.4), z = Math.sqrt(1 - t * t), q = (nx * t * LX + ny * t * LY) * 0.82 + z * 0.5; k = 0.06 + 0.5 * Math.max(0, q) + 0.8 * Math.max(0, q) ** 14; } return set(k, nx * 0.6, ny * 0.6, 0.6); };
const GLOBE = [[3, 8, 20], [5, 13, 32], [6, 20, 48], [8, 28, 64], [10, 38, 82], [12, 50, 102], [22, 80, 138], [44, 124, 174], [16, 34, 16], [30, 60, 26], [54, 92, 40], [94, 122, 60], [92, 90, 54], [152, 146, 92], [84, 64, 40], [118, 90, 56], [184, 148, 96], [212, 178, 122], [30, 36, 48], [72, 80, 98], [132, 140, 158], [200, 206, 220], [136, 88, 34], [238, 174, 78], [18, 32, 80], [28, 50, 124], [40, 76, 176], [60, 112, 224], [96, 152, 250], [150, 196, 255], [204, 228, 255]];
// brass, the gold of the key in the captcha scene: deep in the shade, pale where the light strikes it
const GOLD = [230, 152, 52], brass = (k) => { const a = cl((k - 0.5) / 0.42); return set(Math.min(1, 0.05 + k ** 1.12 * 1.42), F.nx, F.ny, F.nz, GOLD.map((v, i) => mix(v, [255, 236, 184][i], a * a))); };
const BRASS = [0.1, 0.18, 0.28, 0.4, 0.54, 0.68, 0.84, 1].map((m) => GOLD.map((v) => Math.round(v * m))).concat([[238, 172, 82], [244, 192, 112], [250, 212, 144], [255, 228, 172], [255, 240, 204]]);
const SIGN = [' ### ', '#   #', '#    ', ' ##  ', '#  # ', '#   #', ' #  #', '  ## ', '    #', '#   #', ' ### ']; // a section of the terms
// a weight as they are turned for scales: a foot, a body, a shoulder and a knob to lift it by. Rings curve, as we look a little down on it
const weight = (R, H) => { const P = [[-H, 0.5], [-H * 0.985, R * 0.3], [-H * 0.93, R * 0.45], [-H * 0.86, R * 0.42], [-H * 0.79, R * 0.2], [-H * 0.73, R * 0.22], [-H * 0.69, R * 0.62], [-H * 0.64, R * 0.92], [-H * 0.6, R * 0.95], [-H * 0.585, R * 0.88], [-H * 0.56, R * 0.95], [-H * 0.12, R * 0.95], [-H * 0.105, R * 0.88], [-H * 0.08, R], [0.01, R]], T = turned(P), sag = R * 0.13; return (x, y) => { const u = x / R; if (Math.abs(u) > 1) return false; const v = y - sag * Math.sqrt(Math.max(0, 1 - u * u)); return T(x, v) && brass(F.k); }; };
export function scales({ w, h, cx, py, half, hang, rx, z, floor, load, lean, foot = 1, quiet }) {
  const dip = 5 * z, E = EARTH[load.earth], cells_ = Buffer.from(E.rgb, 'base64'), fat = (r) => Math.max(0.95, r * z);
  // the arms: out of the middle, up, and down again to a scroll at each end that the pan hangs from. The weights, on the right, are the heavier
  // side, so the whole of it leans to them by `lean` degrees; the pans hang straight down whatever it does
  const arm = (g) => { const P = []; for (let i = 0; i <= 44; i++) { const u = i / 44, X = u * (half + 1 * z), Y = -13 * z * Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 1.15 * (1 - 0.35 * u) + 5 * z * u ** 3; P.push([cx + g * X, py + Y, fat(mix(5.2, 2.1, u ** 0.8))]); } const [ex, ey] = P[P.length - 1]; for (let i = 1; i <= 26; i++) { const t = i / 26, a = Math.PI / 2 - t * TAU * 1.12, r = mix(6.4, 2.4, t) * z; P.push([ex + g * Math.cos(a) * r, ey - 6.4 * z + Math.sin(a) * r, fat(mix(2.1, 1.1, t))]); } const c = Math.cos(lean * Math.PI / 180), q = Math.sin(lean * Math.PI / 180); return P.map(([x, y, r]) => [cx + (x - cx) * c - (y - py) * q, py + (x - cx) * q + (y - py) * c, r]); };
  const arms = [arm(-1), arm(1)], left = bent(arms[0]), right = bent(arms[1]), PANS = arms.map((P) => { const [x, y] = P[44]; return { x, tip: y, top: y + 13 * z, pan: y + 13 * z + hang }; }), [L, R] = PANS, ec = [L.x, L.pan - E.r + dip + 3.4 * z];
  // the arch each pan hangs from, wide enough to pass round what stands in it, and the links it hangs by
  const arch = (p) => { const P = []; for (let i = 0; i <= 40; i++) { const a = -Math.PI / 2 + (i / 40) * Math.PI, c = Math.sin(a), e = Math.cos(a); P.push([p.x + Math.sign(c) * Math.abs(c) ** 0.86 * rx * 0.985, p.pan - hang * e ** 0.8, fat(1.5)]); } return bent(P); }, front = PANS.map(arch);
  const link = (x, y, p) => { const v = y - p.tip, l = 13 * z; if (v < 0 || v > l + 1) return false; const q = l / 3, n = Math.floor(v / q), t = (v - n * q) / q * 2 - 1, d = Math.abs(x - p.x), a = Math.max(1.5, 2.2 * z); return n % 2 ? d < 0.8 && set(0.62 - 0.2 * t, 0, 0, 1) : d < a * Math.sqrt(Math.max(0, 1.15 - t * t)) + 0.3 && (d > a * 0.42 || Math.abs(t) > 0.72) && set(x < p.x ? 0.66 : 0.3, 0, 0, 1); };
  const H = floor - py, post = turned([[-27, 0.6], [-22, 1.7], [-18, 2.2], [-17, 6.2], [-12, 7.4], [-7, 5.6], [-5, 3.2], [-2, 6], [10, 6.4], [12, 9.6], [15, 9.6], [16.5, 5.4], [22, 7.6], [28, 8.2], [35, 5.4], [36.5, 8.8], [39, 8.8], [40.5, 4.9], [56, 5.8], [66, 6.8], [68, 10.6], [71, 10.6], [72.5, 7], [76, 8.4], [82, 15]].map(([v, r]) => [v < 0 ? v * z : v * (H - 21 * z) / 82, Math.max(0.6, r * z)]));
  // the foot: three round steps, each with its top seen a little from above
  const step = (x, y, R, y0, T) => { const u = (x - cx) / R; if (Math.abs(u) > 1) return false; const c = Math.sqrt(1 - u * u), e = R * 0.13, a = y0 - e * c, b = y0 + e * c; if (y >= a && y < b) return set(0.2 + 0.3 * Math.exp(-(((u + 0.34) / 0.26) ** 2)) + 0.1 * Math.exp(-(((u - 0.6) / 0.16) ** 2)) + (y > b - 1.2 ? 0.3 * Math.max(0.2, 1 - Math.abs(u + 0.3)) : 0), 0, -0.9, 0.4); return y >= b && y < b + T && set(chrome(u * 0.98, 0) * (y - b > T - 1 ? 0.45 : 0.92), u, 0, c); };
  const rimAt = (x, p, g) => p.pan + g * dip * Math.sqrt(Math.max(0, 1 - ((x - p.x) / rx) ** 2));
  const bowl = (x, y, p) => { const u = (x - p.x) / rx, D = 13 * z; if (Math.abs(u) > 1) return false; const y0 = rimAt(x, p, 1), y1 = y0 + D * (1 - u * u) ** 0.72, T = Math.max(1.9, 2.6 * z), e = y - y0 + 0.6; if (e < 0 || y > Math.max(y1, y0 + T * 0.7)) return false; if (e < T) return set((e < 1.2 ? 0.62 : 0.26) + 0.36 * Math.exp(-(((u + 0.45) / 0.16) ** 2)) + 0.12 * Math.exp(-(((u - 0.7) / 0.1) ** 2)), u * 0.6, e < 1.2 ? -0.7 : 0.3, 0.5); const v = (y - y0) / D; return set((chrome(u * 0.93, 0.12) + 0.02) * (1 - 0.5 * v) + (v > 0.86 ? 0.05 : 0), u * 0.85, 0.5 + 0.4 * v, 0.3); };
  const inside = (x, y, p) => { const u = (x - p.x) / rx; if (Math.abs(u) > 1) return false; const a = rimAt(x, p, -1), b = rimAt(x, p, 1); return y >= a - 0.9 && y <= b && set(y < a + 0.6 ? 0.5 - 0.2 * Math.abs(u) : 0.12 + 0.16 * Math.max(0, u), 0, y < a + 0.6 ? -0.5 : 0.2, 0.6) && ((F.k *= y < a + 0.6 ? 1 : p === R ? Math.min(1, 0.25 + W.reduce((m, [X], i) => Math.min(m, Math.max(0, Math.abs(x - X) / (rx / 46) - [7.6, 12, 18.5][i]) / 9), 1)) : Math.min(1, 0.25 + Math.max(0, Math.abs(x - ec[0]) - E.r * 0.5) / (E.r * 0.7))), true); };
  const earth = (x, y) => { const X = Math.floor(x - ec[0] + E.w / 2), Y = Math.floor(y - ec[1] + E.h / 2); if (Math.hypot(x - ec[0], y - ec[1]) > E.r + 0.3) return false; const i = (Y * E.w + X) * 3; return set(1, 0, 0, 1, [cells_[i], cells_[i + 1], cells_[i + 2]]); };
  // three brass weights, the small ones in front; the large one bears the sign for a section of the terms. A pan is a bowl, so what is in it
  // stands lower than its rim, which hides the foot of it; toward the side the bowl is shallower
  const W = [[-27, 7.6, 22], [21, 12, 34], [-4, 18.5, 56]].map(([x, r, t]) => [R.x + x * rx / 46, R.pan + dip * Math.sqrt(1 - (x / 46) ** 2) + (4.2 - 1.6 * Math.abs(x) / 30) * z, weight(r * rx / 46, t * rx / 46)]), sx = Math.round(W[2][0]) - 2, sy = Math.round(W[2][1] - 56 * rx / 46 * 0.37) - 5 + 1;
  const weights = (x, y) => { for (const [i, [X, Y, f]] of W.entries()) if (f(x - X, y - Y)) { const lit = F.k; for (const [A, B, g] of W.slice(0, i)) if (g(x + 2 * z - A, y - B) || g(x - 2 * z - A, y - 1.5 * z - B)) { f(x - X, y - Y); F.k = lit * 0.5; break; } else f(x - X, y - Y); if (i === 2) { const a = Math.floor(x) - sx, b = Math.floor(y) - sy, cut = (q, w) => SIGN[w] && SIGN[w][q] === '#'; if (cut(a, b)) F.k *= 0.3; else if (cut(a - 1, b - 1)) F.k = Math.min(1, F.k * 1.3); } return true; } return false; };
  const PARTS = [ // from the front: how far it stands off what is behind it
    [1.8, (x, y) => boss(x, y, cx, py, 10.5 * z)],
    [2.0, (x, y) => left(x, y) || right(x, y)],
    [1.0, (x, y) => link(x, y, L) || link(x, y, R)],
    [1.8, (x, y) => bowl(x, y, L) || bowl(x, y, R)],
    [1.2, (x, y) => front[0](x, y) || front[1](x, y)],
    [1.6, (x, y) => weights(x, y) || earth(x, y)],
    [0.8, (x, y) => inside(x, y, L) || inside(x, y, R)],
    [3.4, (x, y) => post(x - cx, y - py) || step(x, y, 20 * z * mix(1, foot, 0.5), floor - 20 * z, 4 * z) || step(x, y, 31 * z * foot, floor - 13 * z, 4.5 * z) || step(x, y, 41 * z * foot, floor - 5 * z, 5 * z)],
  ];
  const back = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = ((X + 24) % pw + pw) % pw, ry = ((Y + 6) % 22 + 22) % 22 - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
  const look = (X, Y) => {
    const x = X + 0.5, y = Y + 0.5; let n = 0; for (; n < PARTS.length; n++) if (PARTS[n][1](x, y)) break; const bg = n === PARTS.length; if (bg) set(back(X, Y)); let k = F.k; const { nx, ny, nz, c, e } = F, world = n === 5 && x < cx;
    if (n === 5) { const p = world ? L : R, q = rimAt(x, p, 1) - y; if (q < 5 * z) { const m = mix(0.45, 1, cl(q / (5 * z))); if (world) F.c = c.map((v) => v * m); else k *= m; } } // the shade at the foot of what stands in a pan
    let off = 0; if (!world) for (let j = n - 1; j >= 0; j--) { off += PARTS[j][0]; if (PARTS[j][1](x - 0.9 * off, y - 1.8 * off)) { k *= bg ? 0.42 : 0.5; break; } }
    if (!world) { k *= 0.62 + 0.8 * Math.exp(-((X - cx + 30 * z) ** 2 / (2 * (170 * z) ** 2) + (Y - py - 34 * z) ** 2 / (2 * (110 * z) ** 2))); if (quiet) k *= mix(0.42, 1, sm(quiet[0], quiet[1], X)); } k = Math.max(0, k);
    // the light of the Earth's own blue edge, on whatever is turned to it
    const wd = Math.hypot(x - ec[0], y - ec[1]) - E.r, wl = Math.max(0, (nx * (ec[0] - x) + ny * (ec[1] - y)) / (wd + E.r || 1)), wg = world ? 0 : wd < 0 ? 0.12 : bg ? 0.62 * Math.exp(-wd / (2.6 * z)) + 0.2 * Math.exp(-wd / (13 * z)) : (0.95 * wl + 0.2 * nz) * Math.exp(-wd / (12 * z));
    const warm = c ? 0 : Math.max(0, k - 0.5) * 1.5, v = 255 * Math.min(1.05, k), base = world ? F.c : c ? c.map((q) => q * Math.min(1.1, k * 1.12)) : [v * 0.96 + warm * 34, v * 0.985 + warm * 18, v * 1.03 - warm * 6];
    return base.map((q, i) => q + [70, 124, 240][i] * wg + (e ? e[i] : 0));
  };
  // the floor is dark and polished: it shows what stands over it, dimmer the further down
  return cells(w, h, [...STEEL, ...GLOW, ...BRASS, ...GLOBE], 7, (X, Y) => { let foot = false; if (Y >= floor) { foot = PARTS[7][1](X + 0.5, Y + 0.5); if (!foot) { const d = Y - floor, up = look(X + Math.round((vn(X * 0.3, Y * 1.7) - 0.5) * 1.6), Math.max(0, Math.round(2 * floor - Y))), q = 0.34 * Math.exp(-d / (26 * z)), g = d < 1 ? 0.1 : 0.03 + 0.02 * hash(X, Y); return up.map((c, i) => c * q + 255 * g * [0.96, 0.985, 1.05][i] * (quiet ? mix(0.42, 1, sm(quiet[0], quiet[1], X)) : 1)); } } return look(X, Y); });
}

const [out = fileURLToPath(new URL('../legal/art/', import.meta.url)), only] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const size = (z, floor) => ({ z, floor, py: Math.round(floor - 107 * z), half: 98 * z, hang: 57 * z, rx: 41 * z, lean: 7 });
const SET = {
  // one drawing for each range of screens (legal/legal.css says which), each as large as the room beside or under the title allows
  scales: [scales, {
    wide: { w: 640, h: 190, cx: 428, ...size(1.15, 160), half: 94, rx: 46, load: { earth: 31 }, quiet: [150, 330] },
    laptop: { w: 460, h: 190, cx: 304, ...size(1.05, 160), half: 76, rx: 41, load: { earth: 28 }, quiet: [50, 190] },
    tablet: { w: 380, h: 190, cx: 252, ...size(0.88, 158), half: 64, rx: 34, load: { earth: 23 }, quiet: [40, 160] },
    stack: { w: 306, h: 200, cx: 153, ...size(0.88, 171), half: 60, rx: 33.5, load: { earth: 23 } },
    phone: { w: 190, h: 194, cx: 95, ...size(0.74, 163), py: 76, half: 38, hang: 47, rx: 27, foot: 0.74, load: { earth: 18 } } }],
  vault: [vault, { wide: { w: 640, h: 190, cx: 428, cy: 92, s: 0.86, quiet: [150, 330] }, tall: { w: 368, h: 188, cx: 191, cy: 145, s: 0.46 } }] };
for (const [k, [draw, boxes]] of Object.entries(SET)) for (const [n, box] of Object.entries(boxes)) if (!only || only === k) writeFileSync(`${out}/${k}-${n}.png`, await png(draw(box), (x) => deflateSync(x, { level: 9 })));
