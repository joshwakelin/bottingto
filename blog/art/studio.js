// Paints a built place, full of small things, the way the homepage paints its own scenes: one hard light, crisp shadows, its cells and its
// dither, and nothing out of focus or outlined. places.js has the places, solids.js the shapes they are made of, RIGS the kinds of light.
// prepare(scene) → W, view(W, shape) → V, buffers(V) → B, trace(W, V, B, from row, to row), develop(W, V, B) → { w, h, palette, index }
import { TAU, RAD, cl, mix, sm, sub, dot, unit, crs } from './solids.js';
import { PROPS } from './places.js'; 
const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; export const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
export const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; }, thr = (x, y) => (BY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.6 + (hash(x, y) - 0.5) * 0.4;
const band = (a, c, q) => Math.exp(-(((a - c) / q) ** 2)), hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }, blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------- what things are made of ----------
// d: how much plain light it gives back; e: how much of the room it mirrors; s, g: how bright and how small its glints are; r: its lit edge
const METAL = [0.96, 0.985, 1.03], M = (d, e, s, r, o = {}) => ({ a: METAL, metal: 1, d, e, s, r, g: 26, ...o }), MATS = {
  steel: M(0.31, 0.56, 0.9, 1), gun: M(0.21, 0.46, 0.9, 1.5), dark: M(0.025, 0.05, 0.2, 0.2), chrome: M(0.34, 0.6, 1, 1.2, { bands: 1 }), black: { a: [0.07, 0.072, 0.085], d: 1, e: 0.2, s: 0.3, g: 20, r: 0.7 },
};
// paint: '#c23b2e' is glossy, '~#c23b2e' is flat, '*#ffc070' is lit from inside
const made = new Map(), mat = (m) => MATS[m] || made.get(m) || (made.set(m, m[0] === '*' ? { a: hex(m.slice(1)), lit: 1, d: 0, e: 0, s: 0, g: 1, r: 0 } : m[0] === '~' ? { a: hex(m.slice(1)), d: 1, e: 0.03, s: 0.06, g: 10, r: 0.35 } : { a: hex(m), d: 1, e: 0.2, s: 0.7, g: 60, r: 0.6 }), made.get(m));

// ---------- the light, and what is behind ----------
// key, fill, rim: where each light is, and its colour. amb: the light that is everywhere. room(R, o): what a mirror facing R would show.
// wall(p, X, Y, V, o) and floor(p, X, Y, V, o, lit): the surface the place is built on. back(X, Y, V, o): the cell behind, where there is no wall
const LX = -0.45, LY = -0.893, plates = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = (((X + 24) % pw) + pw) % pw, ry = ((((Y + 6) % 22) + 22) % 22) - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; }, plus = (o, a, k) => { o[0] += a[0] * k; o[1] += a[1] * k; o[2] += a[2] * k; };
const stars = (X, Y, o, k = 1, few = 0.986) => { const s = hash(X * 13 + 5, Y * 7 + 3); if (s > few) { const m = (0.25 + 0.75 * hash(X, Y * 5) ** 2) * k, t = hash(X + 5, Y); plus(o, t < 0.3 ? [1, 0.86, 0.7] : t > 0.75 ? [0.7, 0.84, 1] : [1, 1, 1], m); } };
const slabs = (t) => (p, X, Y, V, o, lit) => { const a = Math.abs(((p[2] / 6) % 1 + 1) % 1 - 0.5), b = Math.abs(((p[0] / 6 + 0.5) % 1 + 1) % 1 - 0.5), k = ((a > 0.488 || b > 0.49 ? 0.018 : 0.05 + 0.02 * fbm(p[0] * 0.8, p[2] * 0.8, 3)) + 0.03 * lit) * V.pool(X, Y); set(o, t, k); }, hollow = (X, Y, V, o) => set(o, [0.022, 0.024, 0.03], V.pool(X, Y));
export const RIGS = {
  // the cogs: a lamp high on the left, a cold edge from behind on the right, riveted plate
  steel: { dim: 1, key: [-0.5, 0.78, 0.62], light: [1, 1, 1], amb: [0.13, 0.13, 0.13], fill: [0.7, 0.55, 0.5], fills: [0.42, 0.42, 0.42], rim: [0.75, 0.35, -0.55], rims: [0.24, 0.31, 0.44], hold: 0.42,
    room: (R, o) => { const k = 0.05 + 0.55 * sm(0.35, 0.8, R[1] * 0.8 - R[0] * 0.45 + R[2] * 0.2) - 0.05 * band(R[1], 0.2, 0.12) + 0.12 * band(R[1], -0.45, 0.16); o[0] = o[1] = o[2] = k; },
    wall: (p, X, Y, V, o) => set(o, METAL, plates(X, Y) * V.fall(X, Y)), shade: 0.5, floor: slabs([0.95, 1, 1.1]), gloss: 0.3, back: hollow },
  lamp: { dim: 1, key: [-0.5, 0.72, 0.66], light: [1.12, 0.95, 0.72], amb: [0.13, 0.125, 0.15], fill: [0.7, 0.45, 0.5], fills: [0.24, 0.32, 0.5], rim: [0.75, 0.35, -0.55], rims: [0.24, 0.3, 0.42], hold: 0.5, room: (R, o) => { RIGS.steel.room(R, o); o[0] *= 1.12; o[2] *= 0.78; }, wall: (p, X, Y, V, o) => set(o, [1.12, 0.98, 0.84], plates(X, Y) * V.fall(X, Y)), shade: 0.5, floor: slabs([1.12, 0.96, 0.8]), gloss: 0.3, back: hollow },
  night: { dim: 1, key: [-0.55, 0.74, 0.6], light: [0.7, 0.86, 1.16], amb: [0.1, 0.13, 0.2], fill: [0.75, 0.1, 0.5], fills: [0.34, 0.24, 0.2], rim: [0.75, 0.35, -0.55], rims: [0.2, 0.32, 0.55], hold: 0.5, room: (R, o) => { RIGS.steel.room(R, o); o[0] *= 0.74; o[2] *= 1.3; }, wall: (p, X, Y, V, o) => set(o, [0.72, 0.9, 1.32], plates(X, Y) * V.fall(X, Y)), back: (X, Y, V, o) => { const t = Y / V.h; set(o, blend([0.012, 0.018, 0.045], [0.05, 0.085, 0.16], t * t)); stars(X, Y, o, 0.8 * (1 - t), 0.9925); }, twinkle: 1, shade: 0.5, floor: slabs([0.72, 0.92, 1.3]), gloss: 0.3 },
  // the padlock: a black mat ruled in fine lines, one soft light overhead
  mat: { dim: 1, key: [-0.42, 0.86, 0.5], light: [0.98, 1, 1.03], amb: [0.15, 0.16, 0.18], fill: [0.8, 0.3, 0.5], fills: [0.22, 0.3, 0.4], rim: [0.7, 0.3, -0.62], rims: [0.26, 0.36, 0.48], hold: 0.55,
    room: (R, o) => { const k = 0.04 + 0.8 * sm(0.55, 0.75, R[1]) * sm(0.75, 0.3, Math.abs(R[0] + 0.2)) + 0.16 * band(R[1], 0.08, 0.1); o[0] = k * 0.95; o[1] = k; o[2] = k * 1.06; },
    back: (X, Y, V, o) => { const k = 0.012 + 0.05 * sm(0, V.h, Y) ** 1.5; o[0] = k; o[1] = k * 1.04; o[2] = k * 1.25; },
    floor: (p, X, Y, V, o, lit) => { const u = Math.abs(((p[0] / 7) % 1 + 1) % 1 - 0.5), v = Math.abs(((p[2] / 7) % 1 + 1) % 1 - 0.5), far = Math.exp(-Math.max(0, -p[2] - 6) / 60) * Math.exp(-((Math.hypot(p[0], p[2]) / 75) ** 2)), w = 0.018 + Math.max(0, -p[2]) * 0.0004, k = (0.034 + 0.1 * lit * far + (u > 0.5 - w || v > 0.5 - w ? 0.055 * far : 0)) * (0.9 + 0.2 * fbm(p[0] * 0.7, p[2] * 0.7, 2)); o[0] = k * 0.95; o[1] = k; o[2] = k * 1.16; }, gloss: 0.1 },
  // the Discord desk: a white screen in front, violet on the wall behind, blue from one side and pink from the other
  neon: { dim: 1, key: [-0.35, 0.5, 0.86], light: [0.8, 0.82, 1.02], amb: [0.1, 0.08, 0.2], fill: [0.9, 0.12, 0.3], fills: [0.12, 0.3, 1], rim: [-0.86, 0.22, -0.4], rims: [0.6, 0.12, 0.54], hold: 0.7,
    room: (R, o) => { const p = band(R[0], -0.78, 0.2) * sm(-0.7, 0, R[1]), b = band(R[0], 0.74, 0.22) * sm(-0.7, 0, R[1]), w = sm(0.5, 0.62, R[1]) * sm(0.5, 0.3, Math.abs(R[0] + 0.1)); o[0] = 0.03 + p * 0.86 + b * 0.12 + w * 0.62; o[1] = 0.025 + p * 0.16 + b * 0.34 + w * 0.64; o[2] = 0.09 + p * 0.76 + b * 1.05 + w * 0.8; },
    back: (X, Y, V, o) => { const g = Math.exp(-(((X - V.cx + V.half * 0.5) / (V.half * 1.7)) ** 2) - (((Y - V.cy + V.half * 0.1) / (V.half * 0.95)) ** 2)), q = Math.exp(-(((X - V.cx - V.half * 1.5) / (V.half * 0.9)) ** 2) - (((Y - V.cy) / V.half) ** 2)); o[0] = 0.028 + 0.3 * g + 0.03 * q; o[1] = 0.024 + 0.05 * g + 0.08 * q; o[2] = 0.085 + 0.44 * g + 0.34 * q; },
    floor: (p, X, Y, V, o, lit) => { const f = Math.exp(-(((p[2] + 10) / 55) ** 2)); o[0] = 0.03 + 0.06 * f * lit; o[1] = 0.026 + 0.045 * f * lit; o[2] = 0.07 + 0.11 * f * lit; }, gloss: 0.42 },
};

// ---------- getting ready ----------
export const MORE = {}; // other places than those in places.js: stage.js adds the scenes Claude stages, for the pages that show one
export function prepare(scene) {
  const p = Object.hasOwn(MORE, scene.studio) ? MORE[scene.studio](scene.design) : Object.hasOwn(PROPS, scene.studio) && PROPS[scene.studio]; if (!p) throw new Error('Nothing here is called ' + scene.studio); const rigName = p.rigs.includes(scene.rig) ? scene.rig : p.rigs[0], rig = RIGS[rigName], look = p.look;
  const W = { scene, rig, rigName, prop: p, seed: ((scene.seed || 1) * 0.618) % 7, parts: p.build(scene), turn: (look.turn ?? -24) * (scene.flip ? -0.75 : 1) + (scene.turn || 0), pitch: look.pitch ?? 0, size: look.size, wall: rig.wall || p.set ? look.wall : undefined, floor: rig.floor ? look.floor : undefined };
  for (const q of W.parts) { q.k = mat(q.m); } W.groups = [...new Set(W.parts.map((q) => q.of || q))]; let lamps = 0; W.lamps = [null]; for (const q of W.parts) if (q.k.lit) { const g = q.eye && q.of; if (g && g.lamp) { q.lamp = g.lamp; continue; } W.lamps[(q.lamp = ++lamps)] = q; if (g) g.lamp = q.lamp; } const L = unit(look.key || rig.key); W.L = L; W.aL = Math.atan2(-L[1], L[0]); W.near = look.many ? 1 : 3; W.many = !!look.many; if (p.set) W.set = p.set(W); return W;
}
export function view(W, w, h, { x = 0.5, y = 0.5, half, whole, quiet, menu, stage } = {}) {
  const small = whole && W.prop.look.whole && whole < half; if (whole && W.prop.look.whole) half = whole;
  const look = W.prop.look || {}, a = W.turn * RAD, b = W.pitch * RAD, dist = look.dist || 95, F = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], V = { W, w, h, dist, cx: x * w + ((small && look.small) ?? look.dx ?? 0) * half, cy: y * h + (look.dy || 0) * half, half, s: half / W.size, quiet, menu, eye: [F[0] * dist, F[1] * dist + (b ? 0 : 3), F[2] * dist], R: [Math.cos(a), 0, -Math.sin(a)], U: b ? [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)] : [0, 1, 0] };
  if (W.set && stage) W.set.frame(V, stage.map((v, i) => v * (i < 2 ? w : h)));
  // the lamp lights one part of the place best, near its close edge, and the rest falls into shade
  const at = W.prop.look.lamp || [0.05, -0.05], k = W.prop.look.even || 0; V.pool = (X, Y) => { const u = (X - V.cx - at[0] * half) / (1.15 * half), v = (Y - V.cy - at[1] * half) / (0.82 * half), d = u * u * (u < 0 ? 0.55 : 1) + v * v, g = 0.44 + 1.16 * Math.exp(-d * 0.6); return k ? mix(V.fall(X, Y), 1.25, 0.45) : (W.prop.look.aisle || W.prop.look.hush) && quiet ? g * mix(0.1, 1, sm(quiet[0] * (W.prop.look.hush ? 1.6 : 0.6), quiet[1] * 1.12, X)) : g; };
  V.fall = (X, Y) => (0.6 + 0.8 * Math.exp(-((X - V.cx + 6) ** 2) / (2 * (1.9 * half) ** 2) - (Y - V.cy + 10) ** 2 / (2 * (0.95 * half) ** 2))) * (quiet ? mix(0.42, 1, sm(quiet[0], quiet[1], X)) : 1);
  // for scenes: which way a cell looks, and where on the picture a point is, with how much smaller it is there than in the middle
  V.toward = (X, Y) => { ray(V, X, Y); return [D[0], D[1], D[2]]; }; V.spot = (p) => { const v = sub(p, V.eye), z = -dot(v, F); return z > 1 ? [V.cx + (dot(v, V.R) * V.s * dist) / z, V.cy - (dot(v, V.U) * V.s * dist) / z, dist / z] : null; }; return V;
}
export const buffers = (V) => ({ c: new Float32Array(V.w * V.h * 3), a: new Float32Array(V.w * V.h), g: new Float32Array(V.w * V.h * 8), z: new Float32Array(V.w * V.h), l: new Float32Array(V.w * V.h * 4) });

// ---------- finding what a ray meets ----------
let HIT = null; const nearest = (P, n, x, y, z) => { let b = 1e9; HIT = null; for (let i = 0; i < n; i++) { const p = P[i], c = p.c, dx = x - c[0], dy = y - c[1], dz = z - c[2], q = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.R; if (q >= b) continue; if (q > 1.2) { b = q; continue; } const d = p.d(x, y, z); if (d < b) { b = d; HIT = p; } } return b; };
// between which two points a ray could touch a part: the ball round it, or for a box its own sides
let G0 = 0, G1 = 0; const gate = (p, o, d) => {
  const c = p.c, x = c[0] - o[0], y = c[1] - o[1], z = c[2] - o[2], b = x * d[0] + y * d[1] + z * d[2], h = p.R * p.R - (x * x + y * y + z * z - b * b); if (h <= 0) return false; const s = Math.sqrt(h); G0 = b - s; G1 = b + s; if (!p.H) return true;
  for (let i = 0; i < 3; i++) { const a = i ? (i === 1 ? p.Y : p.F) : p.X, e = x * a[0] + y * a[1] + z * a[2], f = d[0] * a[0] + d[1] * a[1] + d[2] * a[2], r = p.H[i] + 0.004; if (f > 1e-7 || f < -1e-7) { const u = (e - r) / f, v = (e + r) / f; if (u < v) { if (u > G0) G0 = u; if (v < G1) G1 = v; } else { if (v > G0) G0 = v; if (u < G1) G1 = u; } if (G0 > G1) return false; } else if (e > r || e < -r) return false; } return true;
};
const march = (P, n, o, d, t0, t1, eps) => {
  let k = 0, best = t1, hit = -1; for (let i = 0; i < n; i++) { const p = P[i]; if (!gate(p, o, d) || G1 <= t0) continue; const from = G0 > t0 ? G0 : t0, to = G1; if (from >= best) continue; let j = k++; while (j > 0 && IN[j - 1] > from) { IN[j] = IN[j - 1]; UT[j] = UT[j - 1]; WHO[j] = WHO[j - 1]; j--; } IN[j] = from; UT[j] = to; WHO[j] = p; }
  for (let i = 0; i < k && IN[i] < best; i++) { const q = WHO[i].d, to = Math.min(UT[i], best); let t = IN[i]; for (let m = 0; m < 90 && t <= to; m++) { const v = q(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < eps) { best = t; hit = t; MET = WHO[i]; break; } t += v * 0.94 > 0.012 ? v * 0.94 : 0.012; } } return hit;
}, IN = [], UT = [], WHO = []; let MET = null;
// whether anything at all is in the way
const blocked = (P, n, o, d, t0, t1, eps) => { for (let i = 0; i < n; i++) { const p = P[i]; if (!gate(p, o, d) || G1 <= t0) continue; const to = G1 < t1 ? G1 : t1; let t = G0 > t0 ? G0 : t0; for (let m = 0; m < 90 && t <= to; m++) { const v = p.d(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < eps) return true; t += v * 0.94 > 0.012 ? v * 0.94 : 0.012; } } return false; };
// seen from the light, the scene is a flat map of squares, and each square knows which parts lie over it
const mapped = (W, L) => { const [, U, Q] = wheel(L), size = W.many ? 0.9 : 3, M = new Map(), big = []; for (const p of W.parts) { if (p.k.lit) continue; const u = dot(p.c, U), v = dot(p.c, Q), r = p.R; if (r > size * 14) { big.push(p); continue; } for (let a = Math.floor((u - r) / size); a <= Math.floor((u + r) / size); a++) for (let b = Math.floor((v - r) / size); b <= Math.floor((v + r) / size); b++) { const k = a * 8192 + b; let l = M.get(k); if (!l) M.set(k, (l = [])); l.push(p); } } return { L, U, Q, size, M, big }; };
const shadow = (W, p, L, far = 60) => { let m = W.map; if (!m || m.L !== L) m = W.map = mapped(W, L); const a = m.M.get(Math.floor(dot(p, m.U) / m.size) * 8192 + Math.floor(dot(p, m.Q) / m.size)), t0 = W.many ? 0.05 : 0.12, e = W.many ? 0.01 : 0.02; return (a && blocked(a, a.length, p, L, t0, far, e)) || (m.big.length && blocked(m.big, m.big.length, p, L, t0, far, e)) ? 0 : 1; };
// ---------- the light on a surface ----------
const O = [0, 0, 0], RR = [0, 0, 0], PALE = [1, 1, 1];
export const shine = (W, k, n, d, sh, ao, fall, ang, br, L, out) => {
  const G = W.rig; if (k.lit) { set(out, k.a, 1.05); return; }
  let v = dot(n, d), nl = Math.max(0, dot(n, L)) * sh, fl = Math.max(0, dot(n, W.F)); if (W.many) { nl = nl > 0.62 ? 0.95 : nl > 0.34 ? 0.6 : nl > 0.08 ? 0.3 : 0; fl = fl > 0.55 ? 0.8 : fl > 0.2 ? 0.4 : 0; ao = ao > 0.8 ? 1 : ao > 0.55 ? 0.72 : 0.45; if (!k.metal && !k.clear) k = k.flat || (k.flat = { ...k, e: 0, s: 0, r: 0.3 }); } RR[0] = d[0] - 2 * v * n[0]; RR[1] = d[1] - 2 * v * n[1]; RR[2] = d[2] - 2 * v * n[2]; G.room(RR, O);
  const rl = Math.max(0, dot(RR, L)) ** k.g * sh * 0.8 * k.s, rf = 0.3 * Math.max(0, dot(RR, W.F)) ** 9 * k.e, fr = k.metal ? 1 : 0.25 + 0.75 * (1 - Math.abs(v)) ** 3, lit = (0.35 + 0.65 * sh) * k.e, dark = 0.25 + 0.75 * ao, over = k.metal ? k.a : PALE, rim = Math.max(0, dot(n, W.K)) * (1 - Math.abs(v)) ** 1.5 * k.r * ao;
  let extra = 0.02 * (k.metal ? 1 : 0) + br * k.d * (k.metal ? 1 : 0.12); if (k.bands) { const b = n[0] * 0.8 - n[1] * 0.35; extra += (0.34 * band(b, -0.62, 0.13) - 0.3 * band(b, -0.22, 0.17) - 0.16 * band(b, 0.42, 0.14) + 0.22 * band(b, 0.78, 0.08)) * (0.45 + 0.55 * sh); }
  if (k.sheen && ang > -8) { const c = Math.abs(Math.cos(ang - Math.atan2(-L[1], L[0]))); extra += (0.3 * c ** 5 + 0.16 * c ** 40) * 1.25 * k.sheen * sh; }
  for (let i = 0; i < 3; i++) { const D = G.amb[i] + nl * G.light[i] + G.fills[i] * fl, S = (O[i] * lit + rl * G.light[i] + rf * G.fills[i] * 2.4) * fr; out[i] = Math.max(0, (k.a[i] * k.d * D + over[i] * S + (extra * over[i] * (G.light[i] + 0.12))) * dark * fall + rim * G.rims[i]); }
  // the bright parts are held back, so that little of a picture is ever white
  const y = 0.3 * out[0] + 0.5 * out[1] + 0.2 * out[2]; if (y > G.hold) { const f = (G.hold + (y - G.hold) * 0.62) / y; out[0] *= f; out[1] *= f; out[2] *= f; }
};

// ---------- a cell ----------
const NE = [], D = [0, 0, 0], N = [0, 0, 0], C = [0, 0, 0], T = [0, 0, 0], P2 = [0, 0, 0], ray = (V, X, Y) => { const u = (X - V.cx) / V.s, v = (V.cy - Y) / V.s, { eye, R, U } = V; let x = R[0] * u + U[0] * v - eye[0], y = R[1] * u + U[1] * v - eye[1], z = R[2] * u + U[2] * v - eye[2]; const l = 1 / Math.sqrt(x * x + y * y + z * z); D[0] = x * l; D[1] = y * l; D[2] = z * l; };
const surface = (W, V, near, nn, t, fall, out, G) => { // what is at the end of this ray, lit
  const o = V.eye, p = [o[0] + D[0] * t, o[1] + D[1] * t, o[2] + D[2] * t]; const part = MET, k = part.k; let m = 0; const reach = W.many ? 0.55 : 2.5; for (let i = 0; i < nn; i++) { const q = near[i], a = p[0] - q.c[0], b = p[1] - q.c[1], c = p[2] - q.c[2], r = q.R + reach; if (a * a + b * b + c * c < r * r) NE[m++] = q; }
  const e = W.many ? 0.012 : 0.03, own = part.d, f = (x, y, z) => nearest(NE, m, x, y, z); N[0] = own(p[0] + e, p[1], p[2]) - own(p[0] - e, p[1], p[2]); N[1] = own(p[0], p[1] + e, p[2]) - own(p[0], p[1] - e, p[2]); N[2] = own(p[0], p[1], p[2] + e) - own(p[0], p[1], p[2] - e); const l = 1 / (Math.sqrt(dot(N, N)) || 1); N[0] *= l; N[1] *= l; N[2] *= l;
  const n = N, L = W.L; let ao = 1; if (!k.lit) { for (const [r, a] of W.many ? AO2 : AO) ao -= a * (1 - cl(f(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r) / r)); if (W.floor !== undefined) ao *= mix(0.55, 1, sm(0, 3, p[1] - W.floor)); ao = Math.max(0.12, ao); }
  let sh = 0; if (!k.lit && dot(n, L) > 0) { const q = [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05]; sh = shadow(W, q, L); }
  let br = 0, ang = -9; if (!k.lit) { const q = sub(p, part.c); if (part.X) { const y = part.Y || W.Y1; br = (vn(dot(q, y) * 9 + 40, dot(q, part.X) * 0.5 + 9) - 0.5) * 0.34; } if (k.metal) br += (fbm(p[0] * 0.55 + part.c[1] * 3, p[1] * 0.55 + p[2] * 0.5 + part.c[0], 3) - 0.5) * 0.5; if (k.sheen && part.X && Math.abs(dot(n, part.X)) > 0.9) { const [, A, B] = part.ax || (part.ax = wheel(part.X)); ang = Math.atan2(-dot(q, B), dot(q, A)); } }
  let K = k; if (part.tex) { const c = part.tex(p[0] - part.c[0], p[1] - part.c[1], p[2] - part.c[2], part); if (c) K = { ...k, a: c, metal: 0, d: 1, lit: c.lit, flat: null }; }
  shine(W, K, n, D, sh, ao, fall, ang, br, L, out); if (W.set) { if (!K.lit) W.set.light(p, n, K, out, V); else { const f = Math.min(1, 0.22 + fall); out[0] *= f; out[1] *= f; out[2] *= f; } if (V.dist) W.set.haze(t, V, out); } if (G) { G[0] = n[0]; G[1] = n[1]; G[2] = n[2]; G[3] = sh; G[4] = ao * fall; G[5] = ang; G[6] = br; G[7] = 1; } return part;
}, AO = [[0.35, 0.5], [1.1, 0.32], [2.4, 0.16]], AO2 = [[0.15, 0.5], [0.5, 0.35]], wheel = (A) => { const U = Math.abs(A[1]) < 0.9 ? unit(crs([0, 1, 0], A)) : [1, 0, 0]; return [A, U, crs(A, U)]; };
const TILE = 8, SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]], SH2 = [];
// one ray: its colour goes into C, and it answers with the thing it met (or 1 the wall, 2 the floor, 3 nothing)
const look = (W, V, x, y, X, Y, near, from, to, keep) => {
  const G = W.rig, eye = V.eye, n = near.length, fall = V.pool(x, y); ray(V, X, Y); const t = n ? march(near, n, eye, D, from, to, 0.012) : -1;
  let tb = 1e9; const tw = W.wall !== undefined ? (W.wall - eye[2]) / D[2] : -1, tf = W.floor !== undefined && D[1] < 0 ? (W.floor - eye[1]) / D[1] : -1; if (tw > 0) tb = tw; if (tf > 0 && tf < tb) tb = tf;
  if (t >= 0 && t < tb) return surface(W, V, near, n, t, fall, C, keep);
  if (tb === 1e9) { if (W.set) W.set.sky(D, x, y, V, C); else if (W.prop.look.aisle) hollow(x, y, V, C); else if (G.back) G.back(x, y, V, C); else G.wall([0, 0, 0], x, y, V, C, 1); return 3; }
  P2[0] = eye[0] + D[0] * tb; P2[1] = eye[1] + D[1] * tb; P2[2] = eye[2] + D[2] * tb; const s = shadow(W, P2, W.L, 90);
  if (tb !== tf && W.set) { W.set.wall(P2, s, x, y, V, C); return 1; }
  if (tb !== tf) { G.wall(P2, x, y, V, C, s); if (!s && G.shade) { C[0] *= G.shade; C[1] *= G.shade; C[2] *= G.shade; } return 1; }
  if (W.set) W.set.ground(P2, D, tb, s, x, y, V, C); else G.floor(P2, x, y, V, C, s); let ao = 1; const shiny = W.set ? W.set.gloss : G.gloss; const close = (q) => Math.hypot(P2[0] - q.c[0], P2[1] - q.c[1], P2[2] - q.c[2]) - q.R < W.near, foot = W.near; for (const g of W.groups) if (close(g)) for (const q of g.P || [g]) if (close(q)) { const dd = q.d(P2[0], P2[1], P2[2]); if (dd < foot) ao = Math.min(ao, 0.35 + 0.65 * sm(0, foot, dd)); } for (let i = 0; i < 3; i++) C[i] *= ao;
  // a polished floor shows what stands on it
  if (shiny) { const q = [P2[0], P2[1] + 0.02, P2[2]], R2 = [D[0], -D[1], D[2]]; if (W.set && W.set.ripple) { R2[0] += W.set.ripple(P2); R2[1] += Math.abs(W.set.ripple(P2)) * 0.6; const l = Math.hypot(...R2); R2[0] /= l; R2[1] /= l; R2[2] /= l; } let m = 0; const on = (z) => { const c = sub(z.c, q), u = dot(c, R2); return u > -z.R && dot(c, c) - u * u < z.R * z.R; }; for (const g of W.groups) if (on(g)) for (const z of g.P || [g]) if (on(z)) SH2[m++] = z; const tr = m ? march(SH2, m, q, R2, 0.1, 70, 0.03) : -1; if (tr > 0) { D[1] = -D[1]; surface(W, { eye: q }, SH2, m, tr, fall, T, null); D[1] = -D[1]; if (W.set && W.set.ripple) { const k = 0.72 * Math.exp(-tr / 60); C[0] = mix(C[0], T[0] * 0.8, k); C[1] = mix(C[1], T[1] * 0.8, k); C[2] = mix(C[2], T[2] * 0.8, k); } else plus(C, T, shiny * Math.exp(-tr / 22) * (0.4 + 0.6 * (1 + D[1]) ** 2)); } }
  return 2;
};
export function trace(W, V, B, y0, y1) {
  const G = W.rig, { w, h, eye } = V; W.F = unit(G.fill); W.K = unit(G.rim); W.Y1 = [0, 1, 0]; const halo = W.set ? W.set.halo(V, (q) => { const v = sub(q.at, eye), l = Math.hypot(...v), d = v.map((a) => a / l), P = W.parts.filter((p) => p.of !== q.of); return !blocked(P, P.length, eye, d, 1, l - 0.1, 0.02); }) : []; if (!W.ids) { W.ids = new Map(); W.mats = []; for (const p of W.parts) if (!W.ids.has(p.k)) { W.ids.set(p.k, W.mats.length); W.mats.push(p.k); } } if (y0 >= y1) return;
  // what a lamp alone puts in a cell, and which lamp, so that it can go out
  const glow = (m, i, k) => { if (!m.k || !m.k.lit || m.tex) return; const l = i * 4; B.l[l] += C[0] * k; B.l[l + 1] += C[1] * k; B.l[l + 2] += C[2] * k; B.l[l + 3] = m.lamp; };
  // one ray for every cell, and for the row above and below, to know where there is an edge
  const a0 = Math.max(0, y0 - 1), a1 = Math.min(h, y1 + 1), first = new Float32Array((a1 - a0) * w * 3), met = new Array((a1 - a0) * w), lists = [], cols = Math.ceil(w / TILE);
  for (let ty = a0; ty < a1; ty += TILE) for (let tx = 0; tx < w; tx += TILE) {
    // only what a few cells could see is looked at from them
    ray(V, tx + TILE / 2, ty + TILE / 2); const A = [D[0], D[1], D[2]], wide = (TILE * 0.75) / V.s / (V.dist * 0.8), near = []; let from = 1e9, to = 0; const seen = (p) => { const a = sub(p.c, eye), t = dot(a, A), r = Math.sqrt(Math.max(0, dot(a, a) - t * t)); return r < p.R + wide * t + 0.05 ? t : 0; }; for (const g of W.groups) if (seen(g)) for (const p of g.P || [g]) { const t = seen(p); if (t) { near.push(p); from = Math.min(from, t - p.R - 0.5); to = Math.max(to, t + p.R + 0.5); } } lists.push([near, from, to]);
    for (let y = ty; y < Math.min(a1, ty + TILE); y++) for (let x = tx; x < Math.min(w, tx + TILE); x++) { const i = y * w + x, o = (y - a0) * w + x, mine = y >= y0 && y < y1, m = look(W, V, x, y, x + 0.5, y + 0.5, near, from, to, mine ? B.g.subarray(i * 8, i * 8 + 8) : null); met[o] = m; first[o * 3] = C[0]; first[o * 3 + 1] = C[1]; first[o * 3 + 2] = C[2]; if (mine) { B.g[i * 8 + 7] = typeof m === 'number' || m.tex ? 0 : 1 + W.ids.get(m.k); B.a[i] = typeof m === 'number' ? 0 : 1; glow(m, i, 1); } }
  }
  // then four more wherever two neighbours are not alike
  const unlike = (o, q) => met[o] !== met[q] || Math.abs(first[o * 3] - first[q * 3]) + Math.abs(first[o * 3 + 1] - first[q * 3 + 1]) + Math.abs(first[o * 3 + 2] - first[q * 3 + 2]) > 0.11;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = (y - a0) * w + x; let r = first[o * 3], g = first[o * 3 + 1], b = first[o * 3 + 2];
    if (met[o] !== 3 || (x > 0 && met[o - 1] !== 3) || (x < w - 1 && met[o + 1] !== 3) || (y > a0 && met[o - w] !== 3) || (y < a1 - 1 && met[o + w] !== 3)) if ((x > 0 && unlike(o, o - 1)) || (x < w - 1 && unlike(o, o + 1)) || (y > a0 && unlike(o, o - w)) || (y < a1 - 1 && unlike(o, o + w))) {
      const [near, from, to] = lists[Math.floor((y - a0) / TILE) * cols + Math.floor(x / TILE)]; let n = 0; r = g = b = 0; const l = i * 4; B.l[l] = B.l[l + 1] = B.l[l + 2] = 0; for (const [sx, sy] of SUB) { const m = look(W, V, x, y, x + sx, y + sy, near, from, to, null); if (typeof m !== 'number') n++; r += C[0] / 4; g += C[1] / 4; b += C[2] / 4; glow(m, i, 0.25); } B.a[i] = n / 4; }
    if (G === RIGS.steel) { const k = Math.max(0, r - 0.5) * 0.2; r += k; g += k * 0.55; b -= k * 0.2; }
    for (const q of halo) { const u = (x - q.x) / q.r, v = (y - q.y) / q.r, d = u * u + v * v; if (d < 4) { const k = q.k * Math.exp(-d * 2.2); r += q.c[0] * k; g += q.c[1] * k; b += q.c[2] * k; } }
    if (V.menu && G.dim) { const q = mix(V.menu, 1, sm(12, 46, y)); r *= q; g *= q; b *= q; } B.c[i * 3] = r; B.c[i * 3 + 1] = g; B.c[i * 3 + 2] = b; B.z[i] = 1;
  }
}


// ---------- into cells, in a few dozen colours fitted to the picture itself, as the homepage's are ----------
export function fit(c, n, most = 60) {
  const H = new Map(); for (let i = 0; i < n; i++) { const k = (cl(c[i * 3] * 255, 0, 255) >> 3 << 10) | (cl(c[i * 3 + 1] * 255, 0, 255) >> 3 << 5) | (cl(c[i * 3 + 2] * 255, 0, 255) >> 3); H.set(k, (H.get(k) || 0) + 1); }
  let P = [...H].map(([k, v]) => [(k >> 10) * 8 + 4, ((k >> 5) & 31) * 8 + 4, (k & 31) * 8 + 4, v ** 0.55]), Q = [P]; const wt = [1.4, 2, 1.7];
  while (Q.length < most) { let bi = -1, bs = 0, bx = 0; Q.forEach((q, i) => { if (q.length < 2) return; for (let a = 0; a < 3; a++) { let s = 0, m = 0, v = 0; for (const p of q) { s += p[3]; m += p[a] * p[3]; } m /= s; for (const p of q) v += (p[a] - m) ** 2 * p[3]; v *= wt[a]; if (v > bs) { bs = v; bi = i; bx = a; } } }); if (bi < 0) break; const q = Q[bi].sort((a, b) => a[bx] - b[bx]); let t = 0, s = 0, j = 0; for (const p of q) t += p[3]; while (j < q.length - 1 && s < t / 2) s += q[j++][3]; Q.splice(bi, 1, q.slice(0, Math.max(1, j)), q.slice(Math.max(1, j))); }
  let K = Q.map((q) => { let s = 0, r = [0, 0, 0]; for (const p of q) { s += p[3]; for (let a = 0; a < 3; a++) r[a] += p[a] * p[3]; } return r.map((v) => v / s); });
  for (let it = 0; it < 4; it++) { const S = K.map(() => [0, 0, 0, 0]); for (const p of P) { let b = 1e9, bi = 0; for (let i = 0; i < K.length; i++) { const x = p[0] - K[i][0], y = p[1] - K[i][1], z = p[2] - K[i][2], d = 2 * x * x + 4 * y * y + 3 * z * z; if (d < b) { b = d; bi = i; } } const s = S[bi]; s[3] += p[3]; for (let a = 0; a < 3; a++) s[a] += p[a] * p[3]; } K = K.map((k, i) => (S[i][3] ? [0, 1, 2].map((a) => S[i][a] / S[i][3]) : k)); }
  return K.map((k) => k.map(Math.round));
}
const inks = (pal) => { const L = new Int16Array(32768).fill(-1); return (k) => { let i = L[k]; if (i < 0) { const r = (k >> 10) * 8 + 4, g = ((k >> 5) & 31) * 8 + 4, b = (k & 31) * 8 + 4; let bd = 1e12; for (let j = 0; j < pal.length; j++) { const p = pal[j], x = r - p[0], y = g - p[1], z = b - p[2], d = 2 * x * x + 4 * y * y + 3 * z * z; if (d < bd) { bd = d; i = j; } } L[k] = i; } return i; }; };
const AMP = 8, five = (v) => (v < 0 ? 0 : v > 255 ? 31 : v >> 3);
export function develop(W, V, B) {
  const { w, h } = V, pal = fit(B.c, w * h), ink = inks(pal), index = new Uint8Array(w * h); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const t = thr(x, y) * AMP; index[i] = ink((five(B.c[i * 3] * 255 + t) << 10) | (five(B.c[i * 3 + 1] * 255 + t) << 5) | five(B.c[i * 3 + 2] * 255 + t)); } return { w, h, palette: pal, index };
}

// ---------- alive ----------
// reel(...).draw(t) is the picture `t` seconds in. Lamps blink, each in its own time; windows go dark and light again; robots blink; stars
// twinkle. It starts from exactly the still.
const lit = (q, id, t) => {
  if (q.steady) return true; const a = hash(id * 7 + 1, 11), b = hash(id * 13 + 5, 29); if (q.eye) { const p = 3 + a * 5; return (t + p * (0.2 + 0.75 * b)) % p > 0.16; }
  if (q.R > 0.9 || q.slow) { const u = t / 11 + b; return Math.floor(u) === 0 || hash(Math.floor(u), id) > 0.16; } if (a > 0.5) return true;
  const u = t * (a < 0.12 ? 7 : 0.5 + b * 0.9) + b; return Math.floor(u) === 0 || hash(Math.floor(u), id * 3 + 7) > 0.42;
};
export function reel(W, V, B, palette) {
  const { w, h } = V, n = w * h, out = new Uint8Array(n), ink = inks(palette), TH = new Float32Array(n), now = new Float32Array(n * 3), glows = [], tw = [], on = new Uint8Array(W.lamps.length); for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) TH[i] = thr(x, y) * AMP;
  for (let i = 0; i < n; i++) { const l = B.l[i * 4 + 3]; if (l && B.l[i * 4] + B.l[i * 4 + 1] + B.l[i * 4 + 2] > 0.02) glows.push([i, l, (V.menu && W.rig.dim ? mix(V.menu, 1, sm(12, 46, (i / w) | 0)) : 1) * 0.8]); }
  if ((W.rig.twinkle || W.set) && W.wall === undefined && !W.prop.look.aisle) for (let i = 0; i < n; i++) if (B.a[i] === 0 && hash((i % w) * 13 + 5, ((i / w) | 0) * 7 + 3) > 0.9925) tw.push([i, hash(i, 3) * TAU, 0.6 + 2.2 * hash(i, 9)]);
  return { draw(t) {
    now.set(B.c); for (let l = 1; l < on.length; l++) on[l] = lit(W.lamps[l], l, t) ? 1 : 0; for (const [i, l, k] of glows) if (!on[l]) for (let e = 0; e < 3; e++) now[i * 3 + e] -= B.l[i * 4 + e] * k;
    for (const [i, a, f] of tw) { const k = (0.72 + 0.28 * Math.sin(t * f + a)) / (0.72 + 0.28 * Math.sin(a)); for (let e = 0; e < 3; e++) now[i * 3 + e] *= k; }
    for (let i = 0; i < n; i++) { const d = TH[i]; out[i] = ink((five(now[i * 3] * 255 + d) << 10) | (five(now[i * 3 + 1] * 255 + d) << 5) | five(now[i * 3 + 2] * 255 + d)); } return out;
  } };
}
