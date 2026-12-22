// Paints a scene the way the homepage paints its hero, cell for cell. The light, the tone curve, the sky, the clouds, the
// lagoon, the sand, the granite and the palm fronds are the hero's own; the other skies are the homepage's too (the sunset
// over the phone, the blue hour behind the skyline, the night over the telescopes, the morning at the port, and the
// northern lights that came before the hero). Each cell belongs to one thing only: nothing is blended across an edge.
import { cl, mix, sm, RAD, cast, HIT, normalAt, NR, UV, paint } from './engine.js';
import { INK } from './ink.js';

// ---------- the homepage's noise ----------
const TAU = Math.PI * 2, HYP = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c);
export const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const fb = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; };
const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const threshold = (x, y) => (BY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.6 + (hash(x, y) - 0.5) * 0.4;

// ---------- tone ----------
const GL = new Float32Array(4097); for (let i = 0; i <= 4096; i++) GL[i] = 255 * Math.pow(i / 4096, 1 / 2.2);
const gm = (v) => GL[v <= 0 ? 0 : v >= 1 ? 4096 : (v * 4096 + 0.5) | 0];
// on luminance, so lit colour keeps its strength; a channel past white rolls toward white instead of clipping
const T3 = (r, g, b, o) => { r = r > 0 ? r : 0; g = g > 0 ? g : 0; b = b > 0 ? b : 0; const Y = 0.2126 * r + 0.7152 * g + 0.0722 * b + 1e-6, Yt = Y < 0.72 ? Y : 0.72 + 0.28 * (1 - Math.exp(-(Y - 0.72) / 0.28)), k = Yt / Y; r *= k; g *= k; b *= k; const m = r > g ? (r > b ? r : b) : (g > b ? g : b); if (m > 1) { r /= m; g /= m; b /= m; const yn = Yt / m, w = yn < 1 ? (Yt - yn) / (1 - yn) : 1; r += w * (1 - r); g += w * (1 - g); b += w * (1 - b); } o[0] = gm(r); o[1] = gm(g); o[2] = gm(b); return o; };
const mixTo = (o, c, f) => { o[0] += (c[0] - o[0]) * f; o[1] += (c[1] - o[1]) * f; o[2] += (c[2] - o[2]) * f; return o; };

// ---------- the homepage's times of day ----------
// `sky` runs from the horizon to the top of the picture; `cloud` is lit, middle, shade, base; `amp` is how strongly the cells dither
const SUNSET = [[0, [255, 212, 124]], [0.06, [255, 184, 100]], [0.15, [252, 146, 92]], [0.28, [244, 104, 104]], [0.41, [226, 70, 120]], [0.56, [194, 50, 140]], [0.74, [150, 46, 158]], [1, [100, 48, 166]]];
export const MOOD = {
  day: { az: -55, el: 22, sun: [2.75, 2.08, 1.48], amb: [0.17, 0.27, 0.5], amp: 18, sky: [[0, [192, 212, 238]], [0.035, [156, 192, 236]], [0.09, [114, 160, 226]], [0.18, [76, 128, 210]], [0.32, [46, 97, 188]], [0.5, [29, 74, 166]], [0.72, [18, 54, 140]], [1, [10, 36, 106]]], cloud: [[255, 253, 247], [224, 232, 244], [164, 182, 214], [136, 156, 196]] },
  morning: { az: -50, el: 30, sun: [2.45, 2.12, 1.66], amb: [0.2, 0.3, 0.48], amp: 14, sky: [[0, [214, 226, 234]], [0.1, [186, 208, 230]], [0.25, [146, 182, 220]], [0.45, [104, 150, 206]], [0.7, [70, 120, 190]], [1, [46, 98, 176]]], cloud: [[252, 251, 248], [226, 232, 238], [182, 194, 214], [162, 176, 200]] },
  golden: { az: -58, el: 11, sun: [3.0, 1.45, 0.72], amb: [0.2, 0.12, 0.3], amp: 14, sky: SUNSET, cloud: [[255, 212, 142], [255, 150, 120], [196, 76, 128], [118, 42, 118]], glow: 1 },
  sunset: { az: 172, el: 2.4, sun: [3.2, 1.3, 0.55], amb: [0.27, 0.13, 0.26], amp: 14, sky: SUNSET, cloud: [[255, 212, 142], [255, 128, 116], [170, 58, 124], [118, 42, 118]], glow: 1, disc: 1 },
  dusk: { az: -50, el: 28, sun: [0.42, 0.55, 0.88], amb: [0.075, 0.125, 0.33], amp: 12, sky: [[0, [140, 166, 206]], [0.09, [104, 136, 192]], [0.22, [70, 102, 170]], [0.4, [46, 72, 144]], [0.64, [30, 48, 110]], [1, [19, 31, 78]]], cloud: [[168, 180, 214], [112, 130, 182], [66, 84, 140], [44, 56, 96]], stars: 0.5 },
  night: { az: -62, el: 30, sun: [0.42, 0.52, 0.82], amb: [0.014, 0.024, 0.066], amp: 12, sky: [[0, [32, 44, 76]], [0.12, [30, 42, 68]], [0.3, [18, 28, 52]], [0.55, [11, 17, 36]], [1, [5, 8, 21]]], cloud: [[104, 116, 154], [66, 78, 116], [36, 46, 80], [24, 32, 60]], stars: 1, milky: 1 },
  aurora: { az: -48, el: 34, sun: [0.42, 0.6, 0.82], amb: [0.055, 0.105, 0.23], amp: 20, sky: [[0, [30, 36, 84]], [0.2, [24, 30, 76]], [0.5, [14, 17, 46]], [1, [4, 6, 18]]], cloud: null, stars: 1, lights: 1 },
  space: { az: -58, el: 24, sun: [2.7, 2.4, 2.1], amb: [0.06, 0.085, 0.16], amp: 12, sky: [[0, [10, 14, 34]], [0.4, [7, 10, 26]], [1, [2, 3, 8]]], cloud: null, stars: 1.3, milky: 0.32 },
};

// ---------- what the painter works out once per picture ----------
export function setup(W, V) {
  const s = W.scene, M = MOOD[s.time] || MOOD.day, L = s.light || {}, S = s.sky || {}, az = (L.azimuth ?? M.az) * RAD, el = (L.elevation ?? M.el) * RAD, F = V.F, Q = { M, V, seed: S.seed ?? 1 };
  Q.sun = M.sun; Q.amb = M.amb; Q.tame = Math.min(1, 1.6 / Math.max(...M.sun)); Q.dir = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)]; Q.fwd = Math.atan2(F[0], -F[2]);
  const lum = (c, k) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * k; Q.level = (lum(M.sun, Math.max(0.12, Q.dir[1])) + lum(M.amb, 1)) / 1.07;
  // light thrown back up by the ground; bright sand and snow give the most
  const G = { beach: [0.7, 0.62, 0.48], sea: [0.1, 0.3, 0.35] }[(s.ground || {}).kind] || { alps: [0.6, 0.66, 0.8], dunes: [0.62, 0.46, 0.3], mesa: [0.55, 0.32, 0.2], moon: [0.3, 0.3, 0.32], hills: [0.24, 0.3, 0.14] }[W.land] || [0.02, 0.02, 0.03]; Q.up = G.map((v) => v * Math.min(1, Q.level));
  // the sky's gradient is keyed to how much of it the picture shows, so the top is always deep and a white title reads
  const k = 2 / V.unit / V.k / V.zoom; Q.px = k; Q.top = Math.max(0.12, Math.atan2(F[1] + V.U[1] * V.cy * V.h * k, Math.hypot(F[0] + V.U[0] * V.cy * V.h * k, F[2] + V.U[2] * V.cy * V.h * k)));
  Q.haze = S.haze ?? { alps: 230, hills: 210, mesa: 260, dunes: 260, isles: 230, moon: 0 }[W.land] ?? 700; if (s.time === 'space') Q.haze = 0;
  Q.ink = Math.min(1, Math.max(0.3, V.unit / 158)); Q.puffs = M.cloud && (S.clouds ?? 1) > 0 ? puffs(Q, S.clouds ?? 1) : []; Q.g = s.ground || {}; Q.sea = Q.g.kind === 'sea' || Q.g.kind === 'beach';
  Q.see = W.mats.map((m) => (m.clear > 0 || m.glow > 0 || m.tex === 'cloud' ? 1 : 0)); Q.hid = W.mats.map((m) => (m.ghost ? 1 : 0)); W.bvh.see = Q.see; W.bvh.hid = Q.hid; W.Q = Q;
  // a fixed fan of directions for the soft dark in corners: the same for every cell, so it never turns to grain
  Q.fan = Array.from({ length: 14 }, (_, i) => { const u = (i + 0.5) / 14, a = i * 2.39996, r = Math.sqrt(u); return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - u)]; }); Q.reach = Math.max(0.35, Math.min(1.3, W.size * 0.28));
  return Q;
}

// ---------- the sky ----------
const stops = (T, s, o) => { if (s <= T[0][0]) { o[0] = T[0][1][0]; o[1] = T[0][1][1]; o[2] = T[0][1][2]; return o; } for (let i = 1; i < T.length; i++) if (s <= T[i][0]) { const a = T[i - 1], b = T[i], t = (s - a[0]) / (b[0] - a[0]), u = t * t * (3 - 2 * t); for (let k = 0; k < 3; k++) o[k] = mix(a[1][k], b[1][k], u); return o; } const c = T[T.length - 1][1]; o[0] = c[0]; o[1] = c[1]; o[2] = c[2]; return o; };
const angle = (Q, dx, dz) => { let a = Math.atan2(dx, -dz) - Q.fwd; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
const air = (Q, dx, dy, dz, o) => {
  const e = Math.asin(dy < 0 ? 0 : dy > 1 ? 1 : dy), s = e / Q.top, a = angle(Q, dx, dz); stops(Q.M.sky, s, o);
  if (Q.M.glow) { // around the sun, and thin clouds lit from underneath: the sunset over the phone
    const c = dx * Q.dir[0] + dy * Q.dir[1] + dz * Q.dir[2], an = Q.M.disc ? Math.acos(cl(c, -1, 1)) / RAD : 60, gl = Math.exp(-an / 4.5) * 0.85 + Math.exp(-an / 16) * 0.45 + Math.exp(-an / 48) * 0.16; o[0] += 120 * gl; o[1] += 58 * gl; o[2] += 40 * gl;
    const el = s * 24, az = a / RAD, band = sm(2.6, 5, el) * sm(25, 17, el); if (band > 0) { const n = fb(az * 0.05 + Q.seed * 7, el * 0.42, 4), c0 = sm(0.55, 0.63, n) * band; if (c0 > 0) { const n2 = fb(az * 0.05 + Q.seed * 7, (el - 0.9) * 0.42, 4), lit = cl((n - n2) * 7 + 0.2), lt = Math.exp(-an / 24), m = cl(lit * 0.9 + gl * 0.3); o[0] = mix(o[0], mix(mix(o[0], 118, 0.55), 255, m), c0); o[1] = mix(o[1], mix(mix(o[1], 42, 0.55), mix(112, 212, lt), m), c0); o[2] = mix(o[2], mix(mix(o[2], 118, 0.55), mix(150, 142, lt), m), c0); } }
  } else if (Q.M === MOOD.day || Q.M === MOOD.morning) { const w = Math.exp(-s * 4) * cl(0.5 - a * 0.9); o[0] += 12 * w; o[1] += 9 * w; o[2] += 3 * w; }
  return o;
};
// heaps of lit puffs with flat bases: a big one or two behind the subject, small hazy ones along the horizon
const puffs = (Q, amount) => {
  const V = Q.V, C = [], S = Q.seed * 13 + 5, h = (i) => hash(S + i, 41), T = Q.top / RAD, add = (a, e, w, t, z, i) => C.push([a, e, w, t, S % 97 + i, z]);
  const big = amount > 0.9 ? 3 : amount > 0.45 ? 2 : 1; for (let i = 0; i < big; i++) add([20, 40, 4][i] + (h(i) - 0.5) * 14, T * (0.06 + 0.06 * h(i + 9)), T * (0.26 + 0.16 * h(i + 3)), T * (0.3 + 0.28 * h(i + 6)), i === 2 ? 0.12 : 0.03 * i, i);
  const small = [[-52, 3], [-38, 2.3], [-25, 2.8], [-12, 1.8], [4, 1.6], [58, 3]]; small.forEach(([a, w], i) => { if (h(i + 20) < 0.25) return; add(a + (h(i + 30) - 0.5) * 9, T * 0.018, w * (0.7 + 0.7 * h(i + 40)), w * 0.42 * (0.6 + 0.8 * h(i + 50)), 0.38 + 0.2 * h(i + 60), 10 + i); });
  const out = []; for (const [a0, e0, w, t, sd, hz] of C) {
    const n = Math.round(13 + w * 3.4), q = []; let c0 = 1e9, c1 = -1e9, r0 = 1e9; const at = (a, e) => { const ca = Math.cos(e), g = a + Q.fwd; return project(V, Q, Math.sin(g) * ca, Math.sin(e), -Math.cos(g) * ca, true); }, pb = at(a0 * RAD, e0 * RAD); if (!pb) continue;
    // a lopsided heap: the outline is two or three humps, and the puffs get smaller toward the top and the ends
    const hump = (u) => { let v = 0; for (let j = 0; j < 3; j++) { const c = -0.6 + j * 0.6 + (hash(sd * 3 + j, 8) - 0.5) * 0.4, s = 0.34 + 0.2 * hash(sd * 3 + j, 9), z = 0.5 + 0.5 * hash(sd * 3 + j, 10), d = (u - c) / s; if (Math.abs(d) < 1.6) v = Math.max(v, z * Math.sqrt(Math.max(0, 1 - d * d * 0.39))); } return Math.min(v, Math.pow(Math.max(0, 1 - u * u), 0.5) + 0.06); };
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n * 2 - 1 + (hash(sd * 31 + k, 1) - 0.5) * 0.3, env = hump(u), z = hash(sd * 13 + k, 3), R = t * env * (0.23 + 0.22 * hash(sd * 17 + k, 2)) * (1.15 - 0.45 * z) + 0.16, v = Math.max(R * 0.15, (t * env - R) * (0.05 + 0.95 * z)), p = at((a0 + u * w) * RAD, (e0 + v) * RAD); if (!p) continue; const Rp = R * RAD / Q.px; q.push([p[0], p[1], Rp, ((1 - Math.abs(u)) * 0.5 + hash(sd * 7 + k, 4) * 0.7 + (1 - z) * 0.5) * t * 0.22 * RAD / Q.px]); c0 = Math.min(c0, p[0] - Rp); c1 = Math.max(c1, p[0] + Rp); r0 = Math.min(r0, p[1] - Rp); }
    if (q.length) out.push({ q, c0, c1, r0, r1: pb[1], hz, sd });
  } return out;
};
const HZ = [0, 0, 0];
const cloud = (Q, c, r, o) => {
  let best = -1e9, sec = -1e9, bq = null, bc = null; for (const cp of Q.puffs) { if (c < cp.c0 || c > cp.c1 || r < cp.r0 || r > cp.r1 + 0.5 + (vn(c * 0.21, cp.sd) - 0.5) * 1.5) continue; for (const q of cp.q) { const dx = c - q[0], dy = r - q[1], d2 = dx * dx + dy * dy, R2 = q[2] * q[2]; if (d2 >= R2) continue; const f = Math.sqrt(R2 - d2) + q[3]; if (f > best) { sec = best; best = f; bq = q; bc = cp; } else if (f > sec) sec = f; } } if (!bq) return false;
  const R = bq[2], nx = (c - bq[0]) / R, ny = (bq[1] - r) / R, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), under = Q.M.glow ? -0.3 : 0.5, side = Q.dir[0] * Q.V.R[0] + Q.dir[2] * Q.V.R[2] > 0 ? 0.56 : -0.56, lam = nx * side + ny * under + nz * 0.66, low = cl((r - bc.r0) / Math.max(1, bc.r1 - bc.r0)), [A, B, C, D] = Q.M.cloud;
  let k = sm(-0.3, 0.85, lam); k *= 1 - 0.32 * Math.pow(low, 1.6) * (Q.M.glow ? 0 : 1); k *= 0.9 + 0.1 * sm(0, 0.2, (best - sec) / R); const [a, b, u] = k > 0.6 ? [B, A, (k - 0.6) / 0.4] : k > 0.3 ? [C, B, (k - 0.3) / 0.3] : [D, C, k / 0.3]; for (let j = 0; j < 3; j++) o[j] = mix(a[j], b[j], u); if (bc.hz > 0) { stops(Q.M.sky, 0.03, HZ); mixTo(o, HZ, bc.hz); } return true;
};
const heavens = (Q, dx, dy, dz, c, r, o, plain) => { // all of it, for a cell that looks straight at the sky
  air(Q, dx, dy, dz, o); const s = Math.asin(cl(dy)) / Q.top;
  if (Q.M.milky) { const k = dx * 0.72 + dy * 0.62 + dz * 0.3 - 0.02 - 0.12 * Math.sin(Q.seed), bl = k * 40, ll = (dx * 0.62 - dy * 0.72 + dz * 0.1) * 52, core = Math.exp(-((ll / 34) ** 2)), wd = 6.5 * (1 + 0.7 * core), band = Math.exp(-((bl / wd) ** 2)), cs = mix(fb(ll * 0.11 + Q.seed, bl * 0.2, 5), 0.55, core * 0.45), fine = fb(ll * 0.5, bl * 0.6 + 9, 3), rift = sm(0.5, 0.64, fb(ll * 0.16 + 3, bl * 0.4 + Q.seed, 5)) * Math.exp(-(((bl - 0.8 + 2 * (vn(ll * 0.07, 2) - 0.5)) / (1.5 + 0.8 * core)) ** 2)), mw = band * (0.35 + 0.9 * cs ** 1.6 + 0.3 * fine) * (1 - 0.7 * rift) * (0.6 + 1.05 * core) * sm(-0.04, 0.24, s) * 0.42 * Q.M.milky; o[0] += mix(92, 214, core) * mw; o[1] += mix(116, 178, core) * mw; o[2] += mix(196, 176, core) * mw; }
  if (Q.M.stars && !plain && dy > 0) { const st = hash(c * 13 + 5 + Q.seed, r * 7 + 3), g = 1 - 0.0045 * Q.M.stars; if (st > g) { const m = (110 + 125 * hash(c, r * 5)) * sm(0.1, 0.4, s), t = hash(c + 5, r); o[0] += m * (t < 0.3 ? 1 : 0.86); o[1] += m * (t < 0.3 ? 0.84 : 0.92); o[2] += m * (t < 0.3 ? 0.67 : 1.02); } else if (Q.M.stars >= 1 && st > g - 0.0065) { const m = sm(0.05, 0.3, s); o[0] += 34 * m; o[1] += 40 * m; o[2] += 62 * m; } }
  if (Q.M.disc && !plain) { const an = Math.acos(cl(dx * Q.dir[0] + dy * Q.dir[1] + dz * Q.dir[2], -1, 1)) / RAD, R = 2.3; if (an < R) { const q = an / R, e = sm(1, 0.82, q), l = 1 - 0.2 * q * q; o[0] = mix(o[0], 255, e); o[1] = mix(o[1], 248 * l, e); o[2] = mix(o[2], 220 * l, e); } }
  if (!plain) cloud(Q, c, r, o); return o;
};

// ---------- the camera ----------
const project = (V, Q, x, y, z, dir) => { if (!dir) { x -= V.from[0]; y -= V.from[1]; z -= V.from[2]; } const f = x * V.F[0] + y * V.F[1] + z * V.F[2]; if (f < 0.05) return null; return [V.cx * V.w + (x * V.R[0] + y * V.R[1] + z * V.R[2]) / f / Q.px - 0.5, V.cy * V.h - (x * V.U[0] + y * V.U[1] + z * V.U[2]) / f / Q.px - 0.5, HYP(x, y, z)]; };

// ---------- light on a surface ----------
const L3 = [0, 0, 0];
const shut = (W, x, y, z, dx, dy, dz, far) => cast(W.bvh, x, y, z, dx, dy, dz, far, true);
const lamps = (W, x, y, z, nx, ny, nz, o, hard) => { for (const L of W.lights) { let lx = L.at[0] - x, ly = L.at[1] - y, lz = L.at[2] - z; const d2 = lx * lx + ly * ly + lz * lz, d = Math.sqrt(d2); lx /= d; ly /= d; lz /= d; const c = nx * lx + ny * ly + nz * lz; if (c <= 0) continue; const p = L.power * c / (d2 + 0.05); if (p < 0.004 || (hard && shut(W, x + nx * 3e-3, y + ny * 3e-3, z + nz * 3e-3, lx, ly, lz, d - L.r * 1.05))) continue; o[0] += L.color[0] * p; o[1] += L.color[1] * p; o[2] += L.color[2] * p; } };
const corner = (W, x, y, z, nx, ny, nz) => { const Q = W.Q, sg = nz < 0 ? -1 : 1, a = -1 / (sg + nz), b = nx * ny * a, tx = 1 + sg * nx * nx * a, ty = sg * b, tz = -sg * nx, ux = b, uy = sg + ny * ny * a, uz = -ny, R = Q.reach, ox = x + nx * 4e-3, oy = y + ny * 4e-3, oz = z + nz * 4e-3; let s = 0; for (const [p, q, r] of Q.fan) { const dx = tx * p + ux * q + nx * r, dy = ty * p + uy * q + ny * r, dz = tz * p + uz * q + nz * r; let t = R; if (cast(W.bvh, ox, oy, oz, dx, dy, dz, R, false)) t = HIT.t; if (Q.sea && dy < 0) t = Math.min(t, Math.max(0, -oy / dy)); s += sm(0, 1, t / R); } return 0.16 + 0.84 * s / Q.fan.length; };
// colour c under the sun, the sky, what the ground throws up, and any lamps; `bump` roughens the sun's share only
const light = (W, x, y, z, nx, ny, nz, c, ao, bump, o, thin) => {
  const Q = W.Q, S = Q.sun, A = Q.amb, ndl = nx * Q.dir[0] + ny * Q.dir[1] + nz * Q.dir[2], sh = ndl > 0 && !shut(W, x + nx * 4e-3, y + ny * 4e-3, z + nz * 4e-3, Q.dir[0], Q.dir[1], Q.dir[2], 400) ? 1 : 0, dif = Math.max(0, ndl) * sh * bump, sk = (0.55 + 0.45 * ny) * ao, bo = (0.5 - 0.5 * ny) * 0.5 * ao, tr = thin ? Math.max(0, -ndl) * thin : 0; L3[0] = L3[1] = L3[2] = 0; if (W.lights.length) lamps(W, x, y, z, nx, ny, nz, L3, true);
  for (let k = 0; k < 3; k++) o[k] = c[k] * (S[k] * T.k * (dif + tr) + A[k] * sk + Q.up[k] * bo + L3[k]); light.sh = sh; return o;
};

// ---------- ground and rock ----------
const A3 = [0, 0, 0], T = { c: A3, nx: 0, ny: 1, nz: 0, bump: 1, wet: 0, r: 1, k: 1 };
// detail that stays a few cells across however far away it is, as a pixel painter would keep it
const clump = (x, z, t, Q, k) => { const l = Math.log2(Math.max(1e-3, t * Q.px * k)), a = Math.floor(l), f = 2 ** -a, w = l - a; return mix(vn(x * f + a * 7.3, z * f + a * 3.1), vn(x * f / 2 + a * 7.3 + 7.3, z * f / 2 + a * 3.1 + 3.1), w); };
const sand = (x, z, s, c) => { // coral sand: wind ripples, a wet band by the water, a drift line of seaweed higher up
  const rip = fb(x * 1.9, z * 1.9 + fb(x * 0.4, z * 0.4, 2) * 2, 3), dn = fb(x * 0.25 + 4, z * 0.25, 3); A3[0] = c[0] + 0.07 * (dn - 0.5); A3[1] = c[1] + 0.06 * (dn - 0.5); A3[2] = c[2] + 0.06 * (dn - 0.5);
  if (s < 8) { const dl = Math.abs(s - 3.6 - 0.5 * Math.sin(z * 0.7) - 0.3 * vn(z * 2, 1)), dr = sm(0.16, 0.03, dl) * sm(0.5, 0.6, vn(z * 1.4, x * 0.3 + 3)) * 0.7; mixTo(A3, [0.2, 0.13, 0.07], dr); } if (hash(Math.floor(x * 9) + 3000, Math.floor(z * 9)) > 0.995) { A3[0] = 0.98; A3[1] = 0.96; A3[2] = 0.92; }
  const wet = sm(1.6, 0.15, s); A3[0] = mix(A3[0], A3[0] * 0.58, wet); A3[1] = mix(A3[1], A3[1] * 0.545, wet); A3[2] = mix(A3[2], A3[2] * 0.53, wet); T.wet = wet; T.k = 1; T.bump = 0.8 + 0.5 * (rip - 0.5); T.c = A3; T.nx = 0; T.ny = 1; T.nz = 0;
};
const terrain = (Q, m, x, y, z, nx, ny, nz, t) => {
  const c = m.color, d = m.color2, st = 1 - ny; T.wet = 0; T.bump = 1; T.nx = nx; T.ny = ny; T.nz = nz; const push = (a, k, s = 1) => { const e = t * Q.px * k * 0.5; T.nx -= a * (clump(x + e, z + y * s, t, Q, k) - clump(x - e, z + y * s, t, Q, k)); T.nz -= a * (clump(x, z + y * s + e, t, Q, k) - clump(x, z + y * s - e, t, Q, k)); };
  if (m.land === 'dunes') { const big = fb(x * 0.25 + 4, z * 0.25, 3), rip = fb(x * 1.1, z * 2.6 + fb(x * 0.4, z * 0.4, 2) * 2, 3); for (let k = 0; k < 3; k++) A3[k] = c[k] * (0.96 + 0.1 * (big - 0.5)); T.bump = 0.86 + 0.42 * (rip - 0.5) * (1 / (1 + t * 0.05)); }
  else if (m.land === 'snow') { const q = fb((x - y * 0.6) * 0.42 + 3, (z + y * 1.5) * 0.42, 4), v = clump(x - y * 0.5, z + y * 1.7, t, Q, 5), k = sm(0.3, 0.42, st * 1.05 + (q - 0.5) * 0.95 + (v - 0.5) * 0.34); for (let j = 0; j < 3; j++) A3[j] = mix(c[j] * (0.8 + 0.14 * v), d[j] * (0.5 + 0.8 * v), k); push(0.35 + 0.5 * k, 6); }
  else if (m.land === 'mesa') { const k = sm(0.12, 0.3, st), w = y * 2.1 + 0.8 * fb(x * 0.12, z * 0.12, 3), b = vn(Math.floor(w * 2) * 3.7, 1.3), cr = vn(x * 1.3 + z * 1.3, y * 0.22), a = clump(x, z, t, Q, 5); for (let j = 0; j < 3; j++) A3[j] = mix(c[j] * (0.92 + 0.16 * a), d[j] * (0.72 + 0.62 * b) * (cr < 0.3 ? 0.62 : 1), k); push(0.24 * k, 6, 0.3); }
  else if (m.land === 'moon') { const a = fb(x * 0.4, z * 0.4, 3), v = clump(x, z, t, Q, 4); for (let j = 0; j < 3; j++) A3[j] = c[j] * (0.8 + 0.4 * (a - 0.5) + 0.22 * (v - 0.5)); push(0.16, 5); }
  else { // grass close by; further off, woods and pasture in lit and shaded clumps, with bare granite where it is steep
    const far = sm(12, 30, t), p = fb(x * 0.16 + 9, z * 0.16, 4), v = clump(x, z + y, t, Q, 6), w = m.land === 'dry' ? 0 : sm(0.46, 0.54, fb(x * 0.09 + 5, z * 0.09, 4)) * far, k = sm(0.36, 0.5, st + (p - 0.5) * 0.3); for (let j = 0; j < 3; j++) { const g = c[j] * (0.66 + 0.66 * sm(0.3, 0.7, p)); A3[j] = mix(g * (0.86 + 0.3 * v), c[j] * [0.34, 0.5, 0.5][j] * (0.6 + 0.8 * v), w); A3[j] = mix(A3[j], d[j] * (0.7 + 0.5 * v), k); } push(0.12 + 0.75 * w, 6); }
  const l = HYP(T.nx, T.ny, T.nz); T.nx /= l; T.ny /= l; T.nz /= l; T.c = A3;
};
// the hero's granite boulders: two or three merged lobes, grooved and streaked by rain
const lobe = (l, x, y, z) => { const px = x - l.x, py = y - l.y, pz = z - l.z, lx = px * l.c - pz * l.s, lz = px * l.s + pz * l.c, qx = lx / l.rx, qy = py / l.ry, qz = lz / l.rz, k = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1e-6; return (k - 1) * Math.min(l.rx, l.ry, l.rz) * (0.6 + 0.4 / k) + (qy > 0 ? 0.12 * qy * qy * l.ry : 0); };
export const boulder = (rx, ry, rz, sd) => { const L = [], n = 2 + (sd % 2); for (let k = 0; k < n; k++) { const h1 = hash(sd * 13 + k, 7), h2 = hash(sd * 7 + k, 11), h3 = hash(sd * 5 + k, 3), f = k ? 0.55 + 0.25 * h1 : 1, a = k ? (h2 - 0.5) * 1.6 : 0; L.push({ x: k ? (h2 - 0.5) * rx * 0.9 : 0, y: k ? -(1 - f) * ry * 0.55 + (h1 - 0.5) * ry * 0.3 : 0, z: k ? (h3 - 0.5) * rz * 0.8 : 0, rx: rx * f * (k ? 1.05 : 1), ry: ry * f * (k ? 0.85 : 1) * (1 - 0.12 * h3), rz: rz * f, c: Math.cos(a), s: Math.sin(a) }); } return { rx, ry, rz, sd, L }; };
export const rockAt = (b, x, y, z) => { // how far a point is from the stone
  let d = lobe(b.L[0], x, y, z); for (let j = 1; j < b.L.length; j++) { const e = lobe(b.L[j], x, y, z), k = Math.min(0.55, b.rx * 0.3), h = cl(0.5 + 0.5 * (e - d) / k); d = mix(e, d, h) - k * h * (1 - h); } const sd = b.sd * 7.3, sc = Math.min(b.rx, 4.5) / 2.4, qy = y / b.ry;
  d -= 0.34 * (fb(x * 0.22 + sd, y * 0.26 + z * 0.17, 3) - 0.5) * sc; d -= 0.13 * (fb(x * 0.75 + sd, y * 0.8 + z * 0.7, 2) - 0.5) * sc + 0.04 * (vn(x * 2.6 + sd, y * 2.4 + z * 2.6) - 0.5) * Math.min(1, sc);
  const phi = Math.atan2(z, x), gk = Math.max(b.rx, b.rz) * 3, gx = phi / TAU * gk * 2 + 2.2 * fb(phi * 1.7 + sd, y * 0.21, 3), gi = Math.floor(gx), f = gx - gi - 0.5, dep = hash(gi + b.sd * 31, 5), band = sm(0.62, 0.25, qy + 0.15 * vn(phi * 4, sd)) * sm(-0.75, -0.25, qy); return d + (0.08 + 0.3 * dep * dep) * Math.exp(-(f * f) / (0.018 + 0.03 * hash(gi, b.sd))) * band * Math.min(1, b.rx / 2);
};
const granite = (b, x, y, z, up) => { // colour of the stone at a point in its own frame
  const e = 0.03, d0 = rockAt(b, x, y, z); let nx = rockAt(b, x + e, y, z) - d0, ny = rockAt(b, x, y + e, z) - d0, nz = rockAt(b, x, y, z + e) - d0; { const l = 1 / (HYP(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l; } const sd = b.sd * 3.7, phi = Math.atan2(z, x), o = A3; o[0] = 0.5; o[1] = 0.35; o[2] = 0.295;
  const mt = fb(x * 0.8 + sd, y * 0.8 + z * 0.6, 3), gr = hash(Math.floor(x * 8 + 999) + Math.floor(z * 8) * 57, Math.floor(y * 8)), g2 = hash(Math.floor(x * 15 + 5) + Math.floor(z * 15) * 91, Math.floor(y * 15) + 3), gn = 0.76 + 0.34 * mt + 0.12 * (gr - 0.5) + 0.08 * (g2 - 0.5); o[0] *= gn; o[1] *= gn * 0.99; o[2] *= gn * 0.97;
  const wv = fb(x * 0.22 + sd * 1.3, y * 0.26 + z * 0.2, 3), wm = sm(0.56, 0.72, wv); o[0] = mix(o[0], o[0] * 1.14, wm); o[1] = mix(o[1], o[1] * 1.02, wm); o[2] = mix(o[2], o[2] * 0.9, wm); mixTo(o, [0.4 * gn, 0.38 * gn, 0.37 * gn], sm(0.44, 0.3, wv) * 0.55); mixTo(o, [0.62, 0.55, 0.5], sm(0.58, 0.7, fb(x * 0.38 + sd + 3, y * 0.42 + z * 0.35, 3)) * 0.42); mixTo(o, [0.1, 0.095, 0.1], sm(0.6, 0.68, fb(x * 0.7 + sd * 2, y * 0.6 + z * 0.6 + 7, 4)) * (0.6 + 0.4 * sm(-0.2, 0.6, ny)) * 0.8);
  const ly = y / b.ry, gk = Math.max(b.rx, b.rz) * 3, gx = phi / TAU * gk * 2 + 2.2 * fb(phi * 1.7 + b.sd * 7.3, y * 0.21, 3), fq = gx - Math.floor(gx) - 0.5, arc = phi * Math.max(b.rx, b.rz), stp = sm(-0.3, 0.5, 1 - Math.abs(ny)), n1 = vn(arc * 0.9 + sd * 5 + 0.9 * vn(arc * 0.3 + sd, y * 0.05), y * 0.05 + sd), n2 = vn(arc * 2.6 + sd * 7 + 0.5 * vn(arc, y * 0.1), y * 0.12 + sd * 2), streak = cl(sm(0.6, 0.66, n1) * (0.65 + 0.35 * sm(0.95, 0.35, ly)) + sm(0.7, 0.75, n2) * 0.8 * sm(0.9, 0.3, ly) + Math.exp(-(fq * fq) / 0.012) * 0.5) * stp;
  mixTo(o, [0.042, 0.04, 0.043], streak * 0.93); mixTo(o, [0.58, 0.48, 0.43], sm(0.5, 0.92, ny) * sm(0.2, 0.7, ly) * 0.3); mixTo(o, [0.07, 0.065, 0.06], (1 - sm(0.1, 0.45 + 0.3 * vn(phi * 3 + sd, 1), up)) * 0.6); T.c = o; T.nx = nx; T.ny = ny; T.nz = nz; T.bump = 1; T.wet = 0;
};

// ---------- water ----------
const ETA = 0.75, SIG = [0.45, 0.095, 0.05], LIN = [0.004, 0.04, 0.19];
let CAU = null; const CT = 64; // light refracted through a wavy surface and gathered on the floor, as a tile
const caustics = () => { const W = [[1, 2, 0.9], [3, -1, 0.6], [-2, 3, 0.5], [4, 1, 0.35], [-1, -4, 0.3], [5, -3, 0.2]], A = new Float32Array(CT * CT); for (let y = 0; y < CT; y++) for (let x = 0; x < CT; x++) { const px = x + 0.5 * hash(x, y), py = y + 0.5 * hash(y + 3, x); let gx = 0, gy = 0; for (const [a, b, k] of W) { const kx = a * TAU / CT, ky = b * TAU / CT, g = kx * px + ky * py; gx += k * kx * Math.cos(g); gy += k * ky * Math.cos(g); } const qx = px + gx * 55, qy = py + gy * 55, ix = Math.floor(qx), iy = Math.floor(qy), fx = qx - ix, fy = qy - iy, i = (a, b) => (((iy + b) % CT + CT) % CT) * CT + (((ix + a) % CT + CT) % CT); A[i(0, 0)] += (1 - fx) * (1 - fy); A[i(1, 0)] += fx * (1 - fy); A[i(0, 1)] += (1 - fx) * fy; A[i(1, 1)] += fx * fy; } let s = 0; for (let i = 0; i < A.length; i++) s += A[i] = Math.pow(A[i], 1.6); s /= A.length; return A.map((v) => v / s - 1); };
// the beach runs away from us on the slant, sand on the right; `s` is how far inland a point is
const inland = (Q, x, z) => { const h = 9.5 - z; return x + 2.6 + (Q.g.shore ?? 0) - (0.42 * h - 4.5 + 0.55 * Math.sin(h * 0.21) + 0.3 * Math.sin(h * 0.53 + 1)); };
const offshore = (W, x, z) => { const Q = W.Q; let d = Q.g.kind === 'beach' ? -inland(Q, x, z) * 0.92 : Q.g.open ? 90 : 26; for (const s of W.shores) { const a = Math.atan2((z - s.z), (x - s.x) / 1.35), e = HYP((x - s.x) / 1.35, z - s.z) - s.edge(a); if (e < d) d = Math.max(0, e); } return d; };
const depthAt = (d) => (d < 64 ? 2.2 * (1 - Math.exp(-d / 3.2)) + 0.008 * d : 3 + (d - 64) * 0.9);
const U3 = [0, 0, 0], R3 = [0, 0, 0], C3 = [0, 0, 0], D3 = [0, 0, 0], ONE = [0, 0, 0];
// what a mirrored ray meets: the same colours, lit the same way, without the soft corners
const mirrored = (W, x, y, z, dx, dy, dz, o) => {
  const Q = W.Q; if (!cast(W.bvh, x, y, z, dx, dy, dz, 400, false)) return false; const t = HIT.t, m = W.mats[W.bvh.M[HIT.tri]]; normalAt(W, dx, dy, dz); const X = x + dx * t, Y = y + dy * t, Z = z + dz * t, e = surface(W, m, X, Y, Z, NR[0], NR[1], NR[2], t + 8); if (e > 0) { T3(T.c[0] * e, T.c[1] * e, T.c[2] * e, o); return true; }
  light(W, X, Y, Z, T.nx, T.ny, T.nz, T.c, 0.8, T.bump, D3); T3(D3[0], D3[1], D3[2], o); if (Q.haze) { air(Q, dx, 0, dz, HZ); mixTo(o, HZ, 1 - Math.exp(-t / Q.haze)); } return true;
};
const water = (W, x, z, dx, dy, dz, t, o, c, r) => {
  const Q = W.Q, S = Q.sun, A = Q.amb, V = Q.V, ds = offshore(W, x, z), D = Q.g.depth ? Math.min(depthAt(ds), Q.g.depth) : depthAt(ds), cosi = -dy, cost = Math.sqrt(1 - ETA * ETA * (1 - cosi * cosi)), foot = t * t * Q.px / V.from[1], ra = sm(2.5, 0.4, foot), rough = sm(65, 73, ds), rn = (fb(x * 0.9, z * 2.2, 2) - 0.5) * ra;
  let F = 0.02 + 0.98 * Math.pow(1 - cosi, 5); F = cl(F * (1 + rn * 0.6)); F = mix(F, Math.min(F, 0.38), Math.max(rough, 0.4)); const rx = ETA * dx, ry = -cost, rz = ETA * dz, tf = D / cost; let tv = tf, sh = 0, fx = x + rx * tf, fz = z + rz * tf;
  const swx = Q.dir[0] * ETA, swz = Q.dir[2] * ETA, swy = Math.sqrt(1 - swx * swx - swz * swz);
  if (cast(W.bvh, x, -0.002, z, rx, ry, rz, tf, false)) { tv = HIT.t; const m = W.mats[W.bvh.M[HIT.tri]]; normalAt(W, rx, ry, rz); const Y = ry * tv, q = -Y; surface(W, m, x + rx * tv, Y, z + rz * tv, NR[0], NR[1], NR[2], t); const cl2 = Math.max(0, T.nx * Q.dir[0] + T.ny * Q.dir[1] + T.nz * Q.dir[2]); for (let k = 0; k < 3; k++) U3[k] = T.c[k] * (S[k] * cl2 * 0.8 + A[k] * 0.7) * Math.exp(-SIG[k] * q * 1.2); }
  else { let a = 0.88, b = 0.84, g = 0.72; const rp = 0.9 + 0.1 * (Math.sin(fx * 3.1 + fz * 1.3 + 2.2 * vn(fx * 0.6, fz * 0.6)) * 0.5 + 0.5) + 0.08 * (vn(fx * 0.9, fz * 0.9) - 0.5), gp = sm(0.57, 0.66, fb(fx * 0.13 + 7, fz * 0.13, 3)) * sm(5, 14, ds) * 0.85; a = mix(a * rp, 0.07, gp); b = mix(b * rp, 0.17, gp); g = mix(g * rp, 0.09, gp); sh = Q.dir[1] > 0.05 && !shut(W, fx + swx * D / swy, 0.01, fz + swz * D / swy, Q.dir[0], Q.dir[1], Q.dir[2], 400) ? 1 : 0; const E = Math.max(0.08, Q.dir[1]) * 0.95 * sh, f = [a, b, g]; for (let k = 0; k < 3; k++) U3[k] = f[k] * (S[k] * E * Math.exp(-SIG[k] * D / swy) + A[k] * 0.6 * Math.exp(-SIG[k] * D * 1.2)); }
  for (let k = 0; k < 3; k++) { const v = Math.exp(-SIG[k] * tv); U3[k] = U3[k] * v + (Q.g.tint ? Q.g.tint[k] : LIN[k]) * Math.min(1, Q.level) * (1 - v); } T3(U3[0], U3[1], U3[2], C3); L3[0] = L3[1] = L3[2] = 0; if (W.lights.length) lamps(W, x, 0.02, z, 0, 1, 0, L3, false); if (L3[0] + L3[1] + L3[2] > 0) { C3[0] += 60 * Math.min(2, L3[0]); C3[1] += 60 * Math.min(2, L3[1]); C3[2] += 60 * Math.min(2, L3[2]); }
  const cg = Q.M === MOOD.day || Q.M === MOOD.morning ? sh * (1 - F) * Math.exp(-D * 0.5) * sm(1.4, 0.25, foot) * sm(0.02, 0.2, D) : 0; if (cg > 0) { const a = cg * (CAU = CAU || caustics())[(((fz * 24) | 0) & 63) * CT + (((fx * 24) | 0) & 63)] * 26; C3[0] += a * 0.75; C3[1] += a; C3[2] += a * 0.95; }
  // what the surface throws back: things first, broken up by ripples, else the sky
  const jx = (fb(x * 2.2, z * 7.5, 2) - 0.5) * 0.05, jy = (fb(x * 3.1 + 5, z * 6.1, 2) - 0.5) * 0.03, l = 1 / HYP(dx + jx, -dy + jy, dz); if (mirrored(W, x, 0.002, z, (dx + jx) * l, (-dy + jy) * l, dz * l, R3)) { R3[0] *= 0.85; R3[1] *= 0.88; R3[2] *= 0.95; F = Math.min(0.8, F * 1.15 + 0.12); } else { const ey = -dy + rn * 0.02 + 0.01 + rough * 0.2, e = 1 / HYP(dx, ey, dz); heavens(Q, dx * e, ey * e, dz * e, c, r, R3, true); }
  let rp = ra > 0.01 ? ra * Math.sin(x * 1.7 + Math.sin(z * 0.9) * 1.4) * Math.sin(z * 2.3 + x * 0.4) : 0; if (ra < 0.99) rp += (1 - ra) * (vn(c * 0.11 + r * 7.3, r * 0.9) - 0.5) * 1.3; F = cl(F * 0.92 * (1 + 0.32 * rp) + (Q.M.glow ? 0.26 : 0)); for (let k = 0; k < 3; k++) o[k] = mix(C3[k], R3[k], F);
  // a path of light under a low sun
  if (Q.M.disc) { const hx = Q.dir[0] - dx, hy = Q.dir[1] - dy, hz = Q.dir[2] - dz, h = HYP(hx, hy, hz), n = vn(c * 0.33 + r * 3.1, r * 0.83), g = Math.pow(cl(hy / h), 260 / (1 + foot * 0.2)) * sm(0.32, 0.62, n); o[0] = mix(o[0], 255, g * 0.9); o[1] = mix(o[1], 212, g * 0.8); o[2] = mix(o[2], 140, g * 0.6); }
  const fo = sm(0.3, 0, Math.abs(ds - 0.16 - 0.12 * vn(x * 1.3, z * 1.3))) * (vn(x * 7, z * 3) > 0.38 ? 1 : 0.3) * (ds > 0 ? 1 : 0); if (fo > 0 && ds < 1) { stops(Q.M.sky, 0, HZ); const w = Q.level > 0.6 ? [250, 252, 250] : HZ.map((v) => v * 0.5 + 255 * (0.18 + 0.4 * Math.min(1, Q.level))); mixTo(o, w, fo * 0.9); }
  if (Q.haze) { air(Q, dx, 0, dz, HZ); mixTo(o, HZ, (1 - Math.exp(-t / 2200)) * 0.5); } return o;
};

// ---------- any surface ----------
function surface(W, m, x, y, z, nx, ny, nz, t) { // leaves its colour, slope and roughness in T; gives back how much it glows
  const Q = W.Q; T.k = m.tex === 'boulder' || m.tex === 'trunk' ? 1 : m.tex !== 'terrain' ? Q.tame : m.land === 'snow' ? Math.min(1, Q.tame * 1.12) : m.land === 'dunes' ? Math.min(1, Q.tame * 1.35) : 1; if (m.tex === 'terrain') { terrain(Q, m, x, y, z, nx, ny, nz, t); if (Q.sea && y < 0.32) { const w = sm(0.3, 0.04, y); for (let k = 0; k < 3; k++) A3[k] *= 1 - 0.45 * w; } T.r = 1; return 0; }
  if (m.tex === 'boulder') { const b = W.stones[m.stone], i = b.inv, p = [i[0] * x + i[1] * y + i[2] * z + i[3], i[4] * x + i[5] * y + i[6] * z + i[7], i[8] * x + i[9] * y + i[10] * z + i[11]]; granite(b, p[0], p[1], p[2], y); const a = T.nx, c = T.ny, d = T.nz; T.nx = i[0] * a + i[4] * c + i[8] * d; T.ny = i[1] * a + i[5] * c + i[9] * d; T.nz = i[2] * a + i[6] * c + i[10] * d; T.r = 1; return 0; }
  if (m.tex === 'trunk') { const sl = UV[1] * m.len, rg = sl / 0.2 - Math.floor(sl / 0.2), ring = sm(0, 0.12, rg) * sm(0.38, 0.2, rg), v = 0.82 + 0.36 * vn(sl * 3, Math.atan2(nz, nx) * 2), u = UV[1]; A3[0] = 0.31 * v; A3[1] = 0.28 * v; A3[2] = 0.245 * v; mixTo(A3, [0.12, 0.1, 0.085], ring * 0.7); mixTo(A3, [0.15, 0.13, 0.1], sm(0.12, 0, u) * 0.6); mixTo(A3, [0.3, 0.2, 0.1], sm(0.9, 1, u)); T.c = A3; T.nx = nx; T.ny = ny; T.nz = nz; T.bump = 1; T.r = 1; T.wet = 0; return 0; }
  const s = paint(m, x, y, z, UV[0], UV[1], nx, ny, nz); T.c = A3; A3[0] = s.c[0]; A3[1] = s.c[1]; A3[2] = s.c[2]; T.nx = s.nx; T.ny = s.ny; T.nz = s.nz; T.bump = 1; T.wet = 0; T.r = s.r; return s.e;
}
// one sample of a thing, in screen colour
const sample = (W, ox, oy, oz, dx, dy, dz, ao, o) => {
  const Q = W.Q, t = HIT.t, tri = HIT.tri, m = W.mats[W.bvh.M[tri]]; normalAt(W, dx, dy, dz); const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t, e = surface(W, m, x, y, z, NR[0], NR[1], NR[2], t), nx = T.nx, ny = T.ny, nz = T.nz, r = T.r, wet = T.wet;
  if (e > 0) { const k = Math.max(0.3, Math.min(e, 1 + e * 0.07)); T3(A3[0] * k, A3[1] * k, A3[2] * k, o); return t; }
  const c0 = T.c[0], c1 = T.c[1], c2 = T.c[2], metal = m.metal || 0, puff = m.tex === 'cloud' ? 0.5 : m.tex === 'leaf' || m.tex === 'pine' || m.thin ? 0.3 : 0; light(W, x, y, z, nx, ny, nz, T.c, ao, T.bump, D3, puff); const sh = light.sh; let k = 1 - 0.75 * metal; D3[0] *= k; D3[1] *= k; D3[2] *= k;
  if (r < 0.62 || metal) { // a highlight, and what the surface mirrors
    const d = dx * nx + dy * ny + dz * nz, rx = dx - 2 * d * nx, ry = dy - 2 * d * ny, rz = dz - 2 * d * nz, g = 1 - Math.min(1, r / 0.62), sp = Math.pow(Math.max(0, rx * Q.dir[0] + ry * Q.dir[1] + rz * Q.dir[2]), 18 + 90 * g * g) * sh * (0.25 + 1.3 * g) * 0.8, q = [1, 1, 1].map((v, j) => mix(1, [c0, c1, c2][j], metal)); for (let j = 0; j < 3; j++) D3[j] += Q.sun[j] * sp * q[j] * 0.7; const f0 = metal ? 0.85 : 0.03, F = (f0 + (1 - f0) * Math.pow(1 - Math.min(1, -d), 5)) * (metal ? 0.5 + 0.5 * g : g); T3(D3[0], D3[1], D3[2], o);
    if (F > 0.02) { const X = x + nx * 5e-3, Y = y + ny * 5e-3, Z = z + nz * 5e-3; if (!mirrored(W, X, Y, Z, rx, ry, rz, R3)) { if (Q.sea && ry < 0) { stops(Q.M.sky, 0.3, R3); R3[0] *= 0.6; R3[1] *= 0.85; } else if (ry < 0) T3(Q.up[0] * 0.5, Q.up[1] * 0.5, Q.up[2] * 0.5, R3); else air(Q, rx, ry, rz, R3); } for (let j = 0; j < 3; j++) R3[j] *= metal ? 0.25 + 0.75 * Math.sqrt([c0, c1, c2][j]) : 1; mixTo(o, R3, Math.min(0.92, F)); }
  } else T3(D3[0], D3[1], D3[2], o);
  if (m.rim) { const g = Math.pow(1 - Math.min(1, Math.abs(dx * nx + dy * ny + dz * nz)), 3.2) * m.rim * sm(-0.25, 0.35, nx * Q.dir[0] + ny * Q.dir[1] + nz * Q.dir[2]); mixTo(o, [116, 186, 255], Math.min(0.85, g)); }
  if (wet > 0.05) { air(Q, dx, -dy + 0.15, dz, R3); mixTo(o, R3, 0.14 * wet); } if (Q.haze && t > 6) { air(Q, dx, 0, dz, HZ); mixTo(o, HZ, 1 - Math.exp(-(t - 6) / Q.haze)); } return t;
};

// ---------- one band of rows ----------
export const buffers = (V) => ({ c: new Float32Array(V.w * V.h * 3), z: new Float32Array(V.w * V.h), k: new Float32Array(V.w * V.h) });
const SS = 3, N = SS * SS, own = new Int32Array(N), o1 = [0, 0, 0], o2 = [0, 0, 0];
export function trace(W, V, B, y0, y1) {
  const Q = W.Q && W.Q.V === V ? W.Q : setup(W, V), { w, h, from: O, F, R, U } = V, S = Q.px, D = new Float64Array(N * 3);
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    // nine looks through the cell decide what it shows; thin things win a little early, so ropes and poles do not break up
    let best = -9, bw = 0; for (let s = 0; s < N; s++) { const u = (x + (s % SS + 0.5) / SS - V.cx * w) * S, v = -(y + (((s / SS) | 0) + 0.5) / SS - V.cy * h) * S; let dx = F[0] + R[0] * u + U[0] * v, dy = F[1] + R[1] * u + U[1] * v, dz = F[2] + R[2] * u + U[2] * v; const l = 1 / HYP(dx, dy, dz); dx *= l; dy *= l; dz *= l; D[s * 3] = dx; D[s * 3 + 1] = dy; D[s * 3 + 2] = dz; const g = Q.sea && dy < -1e-6 ? -O[1] / dy : 1e9, hit = cast(W.bvh, O[0], O[1], O[2], dx, dy, dz, Math.min(g, 400), false); own[s] = hit ? W.bvh.M[HIT.tri] : g < 2e4 ? -2 : -1; }
    for (let s = 0; s < N; s++) { let n = 0; for (let q = 0; q < N; q++) if (own[q] === own[s]) n++; const m = own[s] >= 0 ? W.mats[own[s]] : null, k = n * (m && m.tex !== 'terrain' ? 1.7 : 1); if (k > bw) { bw = k; best = own[s]; } }
    const o = y * w + x, i = o * 3; let mid = 4; if (own[4] !== best) mid = own.indexOf(best); const dx = D[mid * 3], dy = D[mid * 3 + 1], dz = D[mid * 3 + 2];
    if (best === -1) { heavens(Q, dx, dy, dz, x, y, o1); B.z[o] = 1e9; B.k[o] = 0; }
    else if (best === -2) { const t = -O[1] / dy, X = O[0] + dx * t, Z = O[2] + dz * t, s = Q.g.kind === 'beach' ? inland(Q, X, Z) : -1; B.z[o] = t; if (s > 0) { sand(X, Z, s, [0.96, 0.88, 0.72]); const wet = T.wet; light(W, X, 0, Z, 0, 1, 0, A3, corner(W, X, 0, Z, 0, 1, 0), 1.3 * T.bump, D3); T3(D3[0], D3[1], D3[2], o1); if (wet > 0.05) { air(Q, dx, -dy + 0.15, dz, R3); mixTo(o1, R3, 0.14 * wet); } if (Q.haze) { air(Q, dx, 0, dz, HZ); mixTo(o1, HZ, 1 - Math.exp(-t / 900)); } B.k[o] = 3; } else { water(W, X, Z, dx, dy, dz, t, o1, x, y); B.k[o] = 2; } }
    else {
      const m = W.mats[best]; cast(W.bvh, O[0], O[1], O[2], dx, dy, dz, 400, false); normalAt(W, dx, dy, dz); const t = HIT.t, ao = m.glow > 0 ? 1 : corner(W, O[0] + dx * t, O[1] + dy * t, O[2] + dz * t, NR[0], NR[1], NR[2]), one = m.tex === 'terrain' || m.tex === 'boulder'; B.z[o] = t; B.k[o] = 1; let n = 0; o1[0] = o1[1] = o1[2] = 0;
      for (let s = 0; s < N; s++) { if (own[s] !== best || (one && s !== mid) || (t > 14 && s !== mid && (s & 1))) continue; const a = D[s * 3], b = D[s * 3 + 1], c = D[s * 3 + 2]; if (!cast(W.bvh, O[0], O[1], O[2], a, b, c, 400, false)) continue; if (m.clear > 0) glass(W, m, O[0], O[1], O[2], a, b, c, ao, o2, x, y); else sample(W, O[0], O[1], O[2], a, b, c, ao, o2); o1[0] += o2[0]; o1[1] += o2[1]; o1[2] += o2[2]; n++; } o1[0] /= n; o1[1] /= n; o1[2] /= n;
    }
    B.c[i] = o1[0]; B.c[i + 1] = o1[1]; B.c[i + 2] = o1[2];
  }
}
// glass: what is behind it, a little of its own colour, and the sky on its curve
const glass = (W, m, ox, oy, oz, dx, dy, dz, ao, o, c, r) => {
  const Q = W.Q, K = [1, 1, 1]; let x = ox, y = oy, z = oz, shine = [0, 0, 0], w = 0; for (let p = 0; p < 6; p++) {
    if (!cast(W.bvh, x, y, z, dx, dy, dz, 400, false)) { const g = Q.sea && dy < 0 ? -y / dy : 1e9; if (g < 2e4) water(W, x + dx * g, z + dz * g, dx, dy, dz, g + 6, o, c, r); else heavens(Q, dx, dy, dz, c, r, o); break; }
    const q = W.mats[W.bvh.M[HIT.tri]]; if (!(q.clear > 0)) { sample(W, x, y, z, dx, dy, dz, ao, o); break; } const t = HIT.t; normalAt(W, dx, dy, dz); const d = Math.abs(dx * NR[0] + dy * NR[1] + dz * NR[2]), f = 0.05 + 0.95 * Math.pow(1 - d, 4), e = dx * NR[0] + dy * NR[1] + dz * NR[2], rx = dx - 2 * e * NR[0], ry = dy - 2 * e * NR[1], rz = dz - 2 * e * NR[2]; if (w < f) { air(Q, rx, Math.abs(ry), rz, R3); const sp = Math.pow(Math.max(0, rx * Q.dir[0] + ry * Q.dir[1] + rz * Q.dir[2]), 60) * 200; shine = [R3[0] + sp, R3[1] + sp, R3[2] + sp]; w = f; } for (let k = 0; k < 3; k++) K[k] *= 1 - (1 - q.color[k]) * (1 - q.clear) * 1.4; x += dx * (t + 2e-3); y += dy * (t + 2e-3); z += dz * (t + 2e-3);
  } for (let k = 0; k < 3; k++) o[k] = mix(o[k] * Math.max(0.2, K[k]), Math.min(255, shine[k]), Math.min(0.85, w));
};

// ---------- drawn on top, a cell at a time: palm fronds, blades of grass, the northern lights ----------
const strokes = (W, V, B) => {
  const Q = W.Q, { w, h } = V, od = new Float32Array(w * h).fill(1e9), oc = new Float32Array(w * h * 3), S = Q.sun, A = Q.amb, LC = [0, 0, 0], HC = [0, 0, 0];
  const plot = (c, r, d, k) => { if (c < 0 || r < 0 || c >= w || r >= h) return; const i = r * w + c; if (d >= od[i] || d >= B.z[i]) return; od[i] = d; oc[i * 3] = k[0]; oc[i * 3 + 1] = k[1]; oc[i * 3 + 2] = k[2]; };
  const line = (a, b, k, wide) => { const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])))); if (n > 900) return; for (let i = 0; i <= n; i++) { const q = i / n, x = Math.round(a[0] + (b[0] - a[0]) * q), y = Math.round(a[1] + (b[1] - a[1]) * q), d = a[2] + (b[2] - a[2]) * q; plot(x, y, d, k); if (wide > 1) { plot(x + 1, y, d, k); if (wide > 2) plot(x, y + 1, d, k); } } };
  const P = (x, y, z) => project(V, Q, x, y, z), haze = (k, d, x, z) => { if (!Q.haze || d < 6) return; const l = HYP(x - V.from[0], z - V.from[2]); air(Q, (x - V.from[0]) / l, 0, (z - V.from[2]) / l, HC); mixTo(k, HC, 1 - Math.exp(-(d - 6) / Q.haze)); };
  for (const p of W.palms) for (let fi = 0; fi < p.fr.length; fi++) { // fronds: a rib with leaflets folded down both sides
    const f = p.fr[fi], [C0, C1, C2] = p.at, ce = Math.cos(f.el), hx = Math.cos(f.az) * ce, hy = Math.sin(f.el), hz = Math.sin(f.az) * ce, L = f.L, dr = f.dead ? 0.05 : 0.56, p0 = P(C0, C1, C2); if (!p0) continue; const sz = 1 / Q.px / p0[2], n = Math.max(5, Math.min(64, Math.round(L * sz * 0.4))), F0 = 0.5 - 0.62 * cl((f.el / RAD + 46) / 96), c = f.dead ? [0.34, 0.2, 0.07] : f.yel ? [0.24, 0.27, 0.04] : f.old ? [0.1, 0.19, 0.035] : [0.15, 0.26, 0.04]; let prev = null;
    for (let k = 1; k <= n; k++) { const s = k / n, rx = C0 + hx * L * s + 0.09 * L * s * s, ry = C1 + hy * L * s - dr * L * s * s, rz = C2 + hz * L * s, tx = hx * L + 0.18 * L * s, ty = hy * L - 2 * dr * L * s, tz = hz * L, tl = HYP(tx, ty, tz), Tx = tx / tl, Ty = ty / tl, Tz = tz / tl, q = P(rx, ry, rz); if (!q) continue;
      if (prev) { const sx = 1 - s * 0.5; T3((0.3 * sx + 0.02) * (S[0] * 0.5 + A[0]), (0.3 * sx + 0.012) * (S[1] * 0.5 + A[1]), 0.05 * sx * (S[2] * 0.5 + A[2]), LC); haze(LC, q[2], rx, rz); line(prev, q, LC, sz * 0.04 > 1.3 ? 2 : 1); } prev = q; const ll = L * (f.dead ? 0.17 : 0.21) * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + s * 0.95)), 0.6); let sxv = Tz, szv = -Tx; const sl = HYP(sxv, szv) || 1; sxv /= sl; szv /= sl;
      for (let sd = -1; sd <= 1; sd += 2) { const hj = hash(k * 13 + (sd > 0 ? 7 : 0), fi * 31 + p.sd * 7); if (hj < 0.07 && !f.dead) continue; const fold = f.dead ? 1.3 : F0 + 0.62 * s + 0.24 * (hj - 0.5), cf = Math.cos(fold), sf = Math.sin(fold); let lx = sxv * sd * cf + Tx * 0.95, ly = -sf + Ty * 0.95, lz = szv * sd * cf + Tz * 0.95; const l2 = HYP(lx, ly, lz); lx /= l2; ly /= l2; lz /= l2; const lj = ll * (0.78 + 0.44 * hash(k * 5 + (sd > 0 ? 3 : 0), fi * 17 + p.sd)), mx = rx + lx * ll * 0.55, my = ry + ly * ll * 0.55 - 0.07 * ll, mz = rz + lz * ll * 0.55;
        let nx = Ty * lz - Tz * ly, ny = Tz * lx - Tx * lz, nz = Tx * ly - Ty * lx; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; } const nl = HYP(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl; const lam = nx * Q.dir[0] + ny * Q.dir[1] + nz * Q.dir[2], cs = sm(-0.55, 0.45, ((mx - C0) * Q.dir[0] + (my - C1) * Q.dir[1] + (mz - C2) * Q.dir[2]) / L + 0.1) * (hash(k * 7 + (sd > 0 ? 1 : 0), (f.ph * 99) | 0) > 0.18 ? 1 : 0.35), v = 0.85 + 0.3 * hash(k * 3 + (sd > 0 ? 5 : 0), p.sd * 31 + ((f.ph * 10) | 0)), dl = Math.max(0, lam) * cs, tr = Math.max(0, -lam) * cs * 0.3, gl = Math.pow(Math.max(0, lam), 6) * cs * 0.22 * Math.min(1, Q.level), sk = 0.5 + 0.4 * ny; T3(c[0] * v * (S[0] * (dl + tr * 1.3) + A[0] * sk) + gl * 1.1, c[1] * v * (S[1] * (dl + tr * 1.5) + A[1] * sk) + gl, c[2] * v * (S[2] * (dl + tr * 0.6) + A[2] * sk) + gl * 0.35, LC); const m = P(mx, my, mz), e = P(rx + lx * lj, ry + ly * lj - (0.18 + 0.2 * s) * lj, rz + lz * lj); if (!m || !e) continue; haze(LC, m[2], mx, mz); line(q, m, LC, sz > 34 ? 2 : 1); line(m, e, LC, 1); } } }
  for (const [a, b, c, thick] of W.blades) { const p = P(...a), q = P(...b); if (!p || !q || p[2] < 1.2) continue; const l = HYP(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, lit = shut(W, a[0], a[1] + 0.05, a[2], Q.dir[0], Q.dir[1], Q.dir[2], 60) ? 0 : 0.42 + 0.3 * Math.abs((b[0] - a[0]) / l); L3[0] = L3[1] = L3[2] = 0; if (W.lights.length) lamps(W, a[0], a[1] + 0.1, a[2], 0, 1, 0, L3, false); T3(c[0] * (S[0] * lit + A[0] + L3[0]), c[1] * (S[1] * lit + A[1] + L3[1]), c[2] * (S[2] * lit + A[2] + L3[2]), LC); haze(LC, p[2], a[0], a[2]); const bias = 0.06 + p[2] * 0.012; p[2] -= bias; q[2] -= bias; line(p, q, LC, thick && 1 / Q.px / p[2] * thick > 1.5 ? 2 : 1); }
  for (let i = 0; i < w * h; i++) if (od[i] < 1e9) { B.c[i * 3] = oc[i * 3]; B.c[i * 3 + 1] = oc[i * 3 + 1]; B.c[i * 3 + 2] = oc[i * 3 + 2]; B.k[i] = 1; }
};
// strands with a sharp bright lower edge and a long fade, blurred copies added for the glow
const STRAND = [[0, 0, 0, 0], [0.012, 128, 43, 85], [0.03, 204, 242, 190], [0.07, 102, 217, 149], [0.22, 28, 129, 80], [0.45, 8, 49, 36], [0.62, 7, 12, 20], [0.78, 23, 6, 14], [0.92, 15, 3, 6], [1, 0, 0, 0]];
const lights = (W, V, B) => {
  const Q = W.Q, { w, h } = V, A = new Float32Array(w * h * 3), sd = Q.seed * 1.7, k0 = hash(Q.seed, 3), tint = (W.scene.sky || {}).aurora_color ? 1 : 0, put = (x, y, c, a) => { const X = Math.round(x), Y = Math.round(y); if (X < 0 || Y < 0 || X >= w || Y >= h) return; const i = (Y * w + X) * 3; A[i] += c[0] * a; A[i + 1] += c[1] * a; A[i + 2] += c[2] * a; }, zx = w * 0.6, zy = -h * 1.6, hor = V.cy * V.h + Math.tan(Math.asin(V.F[1])) / Q.px, L = Math.max(h, w * 0.4);
  const RB = [{ p: (s) => [-0.1 + 1.2 * s + 0.07 * Math.sin(TAU * s * 1.6 + 0.5 + sd), 0.78 - 0.5 * s * (k0 > 0.5 ? 1 : 0.5) + 0.1 * Math.sin(TAU * s * 1.05 + 1 + sd) + 0.03 * Math.sin(TAU * s * 3.1)], len: 0.62, a: 0.22, k: 1, e: (s) => sm(0, 0.1, s) * (1 - 0.4 * sm(0.7, 1, s)) }, { p: (s) => [-0.05 + 1.1 * s, 0.84 + 0.035 * Math.sin(TAU * s * 2 + sd) + 0.015 * Math.sin(TAU * s * 5)], len: 0.2, a: 0.15, k: 2, e: (s) => 0.45 + 0.55 * sm(0.3, 0.7, s) }, { p: (s) => [0.2 + 0.9 * s + 0.03 * Math.sin(TAU * s * 2.3), 0.3 - 0.12 * s + 0.05 * Math.sin(TAU * s * 1.4 + 2 + sd)], len: 0.3, a: 0.09, k: 3, e: (s) => sm(0, 0.25, s) * (1 - sm(0.8, 1, s)) }];
  const C = [0, 0, 0]; for (const b of RB) { const n = Math.ceil(w * 1.7); for (let j = 0; j < n; j++) { const s = j / n, p = b.p(s), x = p[0] * w, y = p[1] * hor; if (x < -20 || x > w + 20) continue; const ray = vn(s * 85, b.k * 10 + sd), br = b.e(s) * (0.55 + 0.45 * vn(s * 4, b.k * 3 + sd)) * (0.35 + 0.65 * ray * ray); if (br < 0.02) continue; const sl = b.len * L * (0.6 + 0.6 * vn(s * 32, b.k * 20 + sd)) * 0.5; let dx = zx - x, dy = zy - y; const l = Math.hypot(dx, dy); dx /= l; dy /= l; const a = Math.min(1, b.a * br * 3) * 1.25; for (let q = 0; q < sl; q++) { const u = q / sl; for (let i = 1; i < STRAND.length; i++) if (u <= STRAND[i][0]) { const f = (u - STRAND[i - 1][0]) / (STRAND[i][0] - STRAND[i - 1][0]); for (let c = 0; c < 3; c++) C[c] = mix(STRAND[i - 1][c + 1], STRAND[i][c + 1], f); break; } if (tint) { const g = C[1]; C[1] = g * 0.38; C[0] = C[0] * 0.8 + g * 0.72; C[2] = C[2] + g * 0.5; } put(x + dx * q, y + dy * q, C, a); } } }
  const soft = (G, r) => { const t = new Float32Array(G.length); for (let y = 0; y < h; y++) for (let k = 0; k < 3; k++) { let s = 0; for (let x = -r; x < w; x++) { if (x + r < w) s += G[(y * w + x + r) * 3 + k]; if (x - r - 1 >= 0) s -= G[(y * w + x - r - 1) * 3 + k]; if (x >= 0) t[(y * w + x) * 3 + k] = s / (2 * r + 1); } } for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) { let s = 0; for (let y = -r; y < h; y++) { if (y + r < h) s += t[((y + r) * w + x) * 3 + k]; if (y - r - 1 >= 0) s -= t[((y - r - 1) * w + x) * 3 + k]; if (y >= 0) G[(y * w + x) * 3 + k] = s / (2 * r + 1); } } return G; }, a = soft(A.slice(), 3), b = soft(a.slice(), 10), G = (i) => A[i] + 0.5 * a[i] + 0.85 * b[i];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, k = B.k[o]; let i = o * 3, f = 1; if (k === 2) { const Y = Math.round(2 * hor - y), X = cl(x + Math.round(Math.sin(y * 0.9 + x * 0.02) * 1.4), 0, w - 1); if (Y < 0 || Y >= h) continue; i = (Y * w + X) * 3; f = 0.45; } else if (k) { const s = (B.c[i] + B.c[i + 1] + B.c[i + 2]) / 765, e = o * 3; for (let c = 0; c < 3; c++) B.c[e + c] += b[(Math.max(0, Math.round(hor * 0.7)) * w + x) * 3 + c] * 0.5 * s; continue; } for (let c = 0; c < 3; c++) B.c[o * 3 + c] += G(i + c) * f; }
};

// ---------- into the homepage's colours ----------
const F1 = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; F1[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
const okl = (r, g, b, o, k) => { const R = F1[r < 0 ? 0 : r > 255 ? 255 : r | 0], G = F1[g < 0 ? 0 : g > 255 ? 255 : g | 0], B = F1[b < 0 ? 0 : b > 255 ? 255 : b | 0], l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B); o[k] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s; o[k + 1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; o[k + 2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s; };
const near = (L, n, a, b, c, use) => { let bi = 0, bd = 1e9; for (let k = 0; k < n; k++) { if (use && !use[k]) continue; const x = a - L[k * 3], y = b - L[k * 3 + 1], z = c - L[k * 3 + 2], d = x * x + y * y + z * z; if (d < bd) { bd = d; bi = k; } } near.d = bd; return bi; };
let IL = null;
// every colour in a cover is one the homepage already uses; each picture takes the hundred or so that suit it best
const choose = (X, n, most) => {
  const K = INK.length; if (!IL) { IL = new Float32Array(K * 3); INK.forEach((c, i) => okl(c[0], c[1], c[2], IL, i * 3)); } const H = new Map(), q = [0, 0, 0]; for (let i = 0; i < n; i++) { const k = ((X[i * 3] < 0 ? 0 : X[i * 3] > 255 ? 255 : X[i * 3]) >> 3 << 10) | ((X[i * 3 + 1] < 0 ? 0 : X[i * 3 + 1] > 255 ? 255 : X[i * 3 + 1]) >> 3 << 5) | ((X[i * 3 + 2] < 0 ? 0 : X[i * 3 + 2] > 255 ? 255 : X[i * 3 + 2]) >> 3); H.set(k, (H.get(k) || 0) + 1); }
  const C = [...H].map(([k, c]) => { okl(((k >> 10) << 3) + 4, (((k >> 5) & 31) << 3) + 4, ((k & 31) << 3) + 4, q, 0); return [q[0], q[1], q[2], Math.pow(c, 0.6), 1e9]; }), D = new Float32Array(K), P = [], use = new Uint8Array(K); // the ones that remove the most error, one at a time
  const T2 = C.map((c) => { const d = new Float32Array(K); for (let k = 0; k < K; k++) { const a = c[0] - IL[k * 3], b = c[1] - IL[k * 3 + 1], e = c[2] - IL[k * 3 + 2]; d[k] = a * a + b * b + e * e; } return d; }); for (let r = 0; r < most; r++) { D.fill(0); C.forEach((c, i) => { const d = T2[i], lim = Math.min(c[4], 0.05), w = c[3]; for (let k = 0; k < K; k++) if (d[k] < lim) D[k] += (lim - d[k]) * w; }); let bi = -1, bv = 1e-6; for (let k = 0; k < K; k++) if (!use[k] && D[k] > bv) { bv = D[k]; bi = k; } if (bi < 0) break; use[bi] = 1; P.push(INK[bi]); C.forEach((c, i) => { if (T2[i][bi] < c[4]) c[4] = T2[i][bi]; }); } return P;
};
export function develop(W, V, B, { colors = 104, palette } = {}) {
  if (!W.Q || W.Q.V !== V) setup(W, V); const { w, h } = V, n = w * h, Q = W.Q; if (Q.M.lights) lights(W, V, B); strokes(W, V, B); halo(W, V, B); if ((W.scene.sky || {}).snow) for (let i = 0; i < n; i++) if (hash((i % w) * 7 + 1, ((i / w) | 0) * 5 + 191) > 0.992) for (let k = 0; k < 3; k++) B.c[i * 3 + k] = mix(B.c[i * 3 + k], 240, 0.8);
  const X = B.c, P = palette || choose(X, n, colors), L = new Float32Array(P.length * 3), q = [0, 0, 0], LU = new Int16Array(32768).fill(-1), out = new Uint8Array(n), c5 = (v) => (v < 0 ? 0 : v >= 255 ? 31 : v >> 3); P.forEach((c, i) => okl(c[0], c[1], c[2], L, i * 3));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * w + x, t = threshold(x, y) * Q.M.amp, k = (c5(X[o * 3] + t) << 10) | (c5(X[o * 3 + 1] + t) << 5) | c5(X[o * 3 + 2] + t); if (LU[k] < 0) { okl(((k >> 10) << 3) + 4, (((k >> 5) & 31) << 3) + 4, ((k & 31) << 3) + 4, q, 0); LU[k] = near(L, P.length, q[0], q[1], q[2]); } out[o] = LU[k]; }
  return { w, h, palette: P, index: out };
}
// a soft ring of light around lamps and lit windows once it is dark
const halo = (W, V, B) => { const Q = W.Q; if (Q.level > 0.55) return; const { w, h } = V; for (const L of W.lights) { const p = project(V, Q, L.at[0], L.at[1], L.at[2]); if (!p) continue; const R = Math.min(h * 0.32, Math.sqrt(L.power) * 1.1 / Q.px / p[2]), k = Math.min(0.5, 0.16 + L.power * 0.03); for (let y = Math.max(0, Math.floor(p[1] - R)); y <= Math.min(h - 1, p[1] + R); y++) for (let x = Math.max(0, Math.floor(p[0] - R)); x <= Math.min(w - 1, p[0] + R); x++) { const d = Math.hypot(x - p[0], y - p[1]) / R; if (d >= 1) continue; const a = (1 - d) ** 2.4 * k * 150, i = (y * w + x) * 3; for (let c = 0; c < 3; c++) B.c[i + c] += Math.min(1, L.color[c]) * a; } } };
