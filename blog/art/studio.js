// Paints a thing seen close up, the way the homepage paints its own scenes: hard light, crisp shadows, its cells and its dither, and nothing
// out of focus or outlined. Seven kinds of light, each taken from one of them (RIGS). props.js has the things, solids.js their shapes.
// prepare(scene) → W, view(W, shape) → V, buffers(V) → B, trace(W, V, B, from row, to row), develop(W, V, B) → { w, h, palette, index }
import { TAU, RAD, cl, mix, sm, sub, dot, unit, crs } from './solids.js';
import { PROPS } from './props.js';
const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; }, thr = (x, y) => (BY[(y & 3) * 4 + (x & 3)] / 16 - 0.47) * 0.6 + (hash(x, y) - 0.5) * 0.4;
const band = (a, c, q) => Math.exp(-(((a - c) / q) ** 2)), hex = (s) => { const n = parseInt(s.slice(1), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; }, blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// ---------- what things are made of ----------
// d: how much plain light it gives back; e: how much of the room it mirrors; s, g: how bright and how small its glints are; r: its lit edge
const METAL = [0.96, 0.985, 1.03], M = (d, e, s, r, o = {}) => ({ a: METAL, metal: 1, d, e, s, r, g: 26, ...o }), MATS = {
  steel: M(0.31, 0.56, 0.9, 1), gun: M(0.21, 0.46, 0.9, 1.5), disc: M(0.24, 0.34, 0.5, 0.8, { sheen: 1.15 }), gundisc: M(0.16, 0.3, 0.5, 1.2, { sheen: 0.85 }), joint: M(0.1, 0.3, 0.6, 0.9), dark: M(0.025, 0.05, 0.2, 0.2), rod: M(0.42, 1, 1, 1), chrome: M(0.34, 0.6, 1, 1.2, { bands: 1 }), screw: M(0.1, 0.3, 0.4, 0.3),
  black: { a: [0.07, 0.072, 0.085], d: 1, e: 0.2, s: 0.3, g: 20, r: 0.7 }, rubber: { a: [0.055, 0.055, 0.065], d: 1, e: 0.03, s: 0.1, g: 8, r: 0.5 }, glass: { a: [0.02, 0.025, 0.04], d: 1, e: 1.15, s: 1.6, g: 160, r: 0.5, clear: 1 },
};
// paint: '#c23b2e' is glossy, '~#c23b2e' is flat, '*#ffc070' is lit from inside
const made = new Map(), mat = (m) => MATS[m] || made.get(m) || (made.set(m, m[0] === '*' ? { a: hex(m.slice(1)), lit: 1, d: 0, e: 0, s: 0, g: 1, r: 0 } : m[0] === '~' ? { a: hex(m.slice(1)), d: 1, e: 0.03, s: 0.06, g: 10, r: 0.35 } : { a: hex(m), d: 1, e: 0.2, s: 0.7, g: 60, r: 0.6 }), made.get(m));

// ---------- the light, and what is behind ----------
// key, fill, rim: where each light is, and its colour. amb: the light that is everywhere. room(R, o): what a mirror facing R would show.
// back(X, Y, V, o): the cell behind everything; where that is alive it is in two halves, form(X, Y, V, f): how much cloud or wave is there, which
// drifts, and tint(X, Y, V, f, o): what it looks like from here, which does not. wall(p, V, o) or floor(p, V, o): a surface the thing is on
const LX = -0.45, LY = -0.893, plates = (X, Y) => { const br = fbm(X * 0.09, Y * 0.012, 3), pw = 96, u = (((X + 24) % pw) + pw) % pw, ry = ((((Y + 6) % 22) + 22) % 22) - 11; let k = 0.05 + 0.075 * br + hash(X, Y * 7) * 0.022; if (u < 1) k = 0.012; else if (u < 2) k += 0.07; for (const c of [8, pw - 8]) { const e = Math.hypot(u - c, ry); if (e < 2.2) k = 0.13 + 0.2 * Math.max(-0.4, ((u - c) * LX + ry * LY) / 2.2); } return k; };
const set = (o, a, k = 1) => { o[0] = a[0] * k; o[1] = a[1] * k; o[2] = a[2] * k; }, plus = (o, a, k) => { o[0] += a[0] * k; o[1] += a[1] * k; o[2] += a[2] * k; };
const stars = (X, Y, o, k = 1, few = 0.986) => { const s = hash(X * 13 + 5, Y * 7 + 3); if (s > few) { const m = (0.25 + 0.75 * hash(X, Y * 5) ** 2) * k, t = hash(X + 5, Y); plus(o, t < 0.3 ? [1, 0.86, 0.7] : t > 0.75 ? [0.7, 0.84, 1] : [1, 1, 1], m); } };
const DUSK = [[0, [0.13, 0.07, 0.26]], [0.35, [0.4, 0.12, 0.36]], [0.65, [0.8, 0.27, 0.34]], [0.87, [0.98, 0.52, 0.28]], [1, [1, 0.74, 0.42]]], FM = [0, 0];
export const RIGS = {
  // the cogs: a lamp high on the left, a cold edge from behind on the right, riveted plate
  steel: { dim: 1, key: [-0.5, 0.78, 0.62], light: [1, 1, 1], amb: [0.13, 0.13, 0.13], fill: [0.7, 0.55, 0.5], fills: [0.42, 0.42, 0.42], rim: [0.75, 0.35, -0.55], rims: [0.24, 0.31, 0.44], hold: 0.42, moves: 1,
    room: (R, o) => { const k = 0.05 + 0.55 * sm(0.35, 0.8, R[1] * 0.8 - R[0] * 0.45 + R[2] * 0.2) - 0.05 * band(R[1], 0.2, 0.12) + 0.12 * band(R[1], -0.45, 0.16); o[0] = o[1] = o[2] = k; },
    wall: (p, X, Y, V, o) => set(o, METAL, plates(X, Y) * V.fall(X, Y)), shade: 0.5 },
  // the padlock: a black mat ruled in fine lines, one soft light overhead
  mat: { dim: 1, key: [-0.42, 0.86, 0.5], light: [0.98, 1, 1.03], amb: [0.15, 0.16, 0.18], fill: [0.8, 0.3, 0.5], fills: [0.22, 0.3, 0.4], rim: [0.7, 0.3, -0.62], rims: [0.26, 0.36, 0.48], hold: 0.55, moves: 1,
    room: (R, o) => { const k = 0.04 + 0.8 * sm(0.55, 0.75, R[1]) * sm(0.75, 0.3, Math.abs(R[0] + 0.2)) + 0.16 * band(R[1], 0.08, 0.1); o[0] = k * 0.95; o[1] = k; o[2] = k * 1.06; },
    back: (X, Y, V, o) => { const k = 0.012 + 0.05 * sm(0, V.h, Y) ** 1.5; o[0] = k; o[1] = k * 1.04; o[2] = k * 1.25; },
    floor: (p, X, Y, V, o, lit) => { const u = Math.abs(((p[0] / 7) % 1 + 1) % 1 - 0.5), v = Math.abs(((p[2] / 7) % 1 + 1) % 1 - 0.5), far = Math.exp(-Math.max(0, -p[2] - 6) / 60) * Math.exp(-((Math.hypot(p[0], p[2]) / 75) ** 2)), w = 0.018 + Math.max(0, -p[2]) * 0.0004, k = (0.034 + 0.1 * lit * far + (u > 0.5 - w || v > 0.5 - w ? 0.055 * far : 0)) * (0.9 + 0.2 * fbm(p[0] * 0.7, p[2] * 0.7, 2)); o[0] = k * 0.95; o[1] = k; o[2] = k * 1.16; }, gloss: 0.1 },
  // the Discord desk: a white screen in front, violet on the wall behind, blue from one side and pink from the other
  neon: { dim: 1, key: [-0.35, 0.5, 0.86], light: [0.8, 0.82, 1.02], amb: [0.1, 0.08, 0.2], fill: [0.9, 0.12, 0.3], fills: [0.12, 0.3, 1], rim: [-0.86, 0.22, -0.4], rims: [0.6, 0.12, 0.54], hold: 0.7, moves: 1,
    room: (R, o) => { const p = band(R[0], -0.78, 0.2) * sm(-0.7, 0, R[1]), b = band(R[0], 0.74, 0.22) * sm(-0.7, 0, R[1]), w = sm(0.5, 0.62, R[1]) * sm(0.5, 0.3, Math.abs(R[0] + 0.1)); o[0] = 0.03 + p * 0.86 + b * 0.12 + w * 0.62; o[1] = 0.025 + p * 0.16 + b * 0.34 + w * 0.64; o[2] = 0.09 + p * 0.76 + b * 1.05 + w * 0.8; },
    back: (X, Y, V, o) => { const g = Math.exp(-(((X - V.cx + V.half * 0.5) / (V.half * 1.7)) ** 2) - (((Y - V.cy + V.half * 0.1) / (V.half * 0.95)) ** 2)), q = Math.exp(-(((X - V.cx - V.half * 1.5) / (V.half * 0.9)) ** 2) - (((Y - V.cy) / V.half) ** 2)); o[0] = 0.028 + 0.3 * g + 0.03 * q; o[1] = 0.024 + 0.05 * g + 0.08 * q; o[2] = 0.085 + 0.44 * g + 0.34 * q; },
    floor: (p, X, Y, V, o, lit) => { const f = Math.exp(-(((p[2] + 10) / 55) ** 2)); o[0] = 0.03 + 0.06 * f * lit; o[1] = 0.026 + 0.045 * f * lit; o[2] = 0.07 + 0.11 * f * lit; }, gloss: 0.42 },
  // the bricks: low sun through a window, whose bars fall across the wall and the thing alike
  sun: { key: [-0.62, 0.52, 0.6], light: [1.2, 1.0, 0.68], amb: [0.27, 0.29, 0.4], fill: [0.8, 0.4, 0.45], fills: [0.14, 0.2, 0.34], rim: [0.7, 0.3, -0.62], rims: [0.2, 0.26, 0.4], hold: 0.9, panes: 1,
    room: (R, o) => { const w = sm(0.2, 0.3, -R[0]) * sm(0.86, 0.78, -R[0]) * sm(0.02, 0.1, R[1]) * sm(0.86, 0.78, R[1]) * (Math.abs(-R[0] - 0.53) < 0.03 ? 0.2 : 1), s = 0.16 + 0.16 * R[1]; o[0] = s + w * 1.15; o[1] = s * 1.04 + w * 0.95; o[2] = s * 1.3 + w * 0.62; },
    wall: (p, X, Y, V, o, lit) => { const n = 0.95 + 0.1 * fbm(p[0] * 0.9, p[1] * 0.9, 3) + (hash(X, Y) - 0.5) * 0.02, t = V.W.tint; for (let i = 0; i < 3; i++) o[i] = t[i] * n * ([0.3, 0.33, 0.45][i] + lit * [0.92, 0.76, 0.48][i]); }, shade: 0,
    floor: (p, X, Y, V, o, lit) => { const n = 0.94 + 0.12 * fbm(p[0] * 0.5, p[2] * 2.4, 3), t = V.W.ground; for (let i = 0; i < 3; i++) o[i] = t[i] * n * ([0.3, 0.33, 0.45][i] + lit * [0.86, 0.7, 0.44][i]); }, gloss: 0.12 },
  // the beach: a high white sun, a deep sky with clouds standing on the horizon
  sky: { key: [-0.55, 0.72, 0.5], light: [1.12, 1.04, 0.9], amb: [0.26, 0.33, 0.46], fill: [0.6, -0.5, 0.5], fills: [0.2, 0.2, 0.2], rim: [0.8, 0.4, -0.5], rims: [0.3, 0.42, 0.6], hold: 0.8,
    room: (R, o) => { const u = R[1]; if (u > 0) { const t = sm(0, 0.8, u); o[0] = mix(0.72, 0.1, t); o[1] = mix(0.88, 0.26, t); o[2] = mix(1, 0.66, t); } else { const t = sm(0, -0.5, u); o[0] = mix(0.5, 0.2, t); o[1] = mix(0.5, 0.18, t); o[2] = mix(0.48, 0.17, t); } const s = sm(0.955, 0.985, -0.55 * R[0] + 0.72 * R[1] + 0.42 * R[2]); plus(o, [1, 0.96, 0.85], s); },
    form: (X, Y, V, f) => { const n = V.h / 105, den = (x, y) => fbm(x * 0.021 / n + V.W.seed * 7.3, y * 0.034 / n + V.W.seed, 5) - mix(0.72, 0.4, sm(0.42, 0.98, y / V.h)), d = den(X, Y); f[0] = d; f[1] = d > -0.03 ? cl(0.5 + (d - den(X - 5 * n, Y - 7 * n)) * 5.5) : 0; }, flow: () => 1.6,
    // heaps of cloud: lit from the upper left, flat and blue underneath, none of them where the title goes
    tint: (X, Y, V, f, o) => { const v = Y / V.h, a = [0.045, 0.135, 0.46], b = [0.1, 0.33, 0.7], c = [0.42, 0.7, 0.9], l = f[1]; set(o, v < 0.6 ? blend(a, b, sm(0, 0.6, v)) : blend(b, c, sm(0.6, 1.05, v))); if (f[0] > 0) set(o, blend(o, blend([0.5, 0.63, 0.82], [1, 0.985, 0.95], l > 0.66 ? 1 : l > 0.42 ? 0.72 : l > 0.24 ? 0.4 : 0.12), sm(0, 0.022, f[0]))); } },
  // the camera on the shore: the sun going down behind, everything towards us in violet
  dusk: { key: [-0.8, 0.16, 0.42], light: [1.25, 0.6, 0.32], amb: [0.2, 0.12, 0.27], fill: [0.7, 0.5, 0.5], fills: [0.16, 0.12, 0.34], rim: [-0.6, 0.3, -0.74], rims: [1.1, 0.55, 0.28], hold: 0.8,
    room: (R, o) => { const u = R[1], a = Math.abs(u); if (u >= 0) { const t = sm(0, 0.75, a); set(o, t < 0.4 ? blend([1.05, 0.62, 0.3], [0.85, 0.3, 0.36], t / 0.4) : blend([0.85, 0.3, 0.36], [0.2, 0.1, 0.34], (t - 0.4) / 0.6)); } else set(o, blend([0.55, 0.22, 0.3], [0.1, 0.05, 0.16], sm(0, 0.5, a))); const f = 0.35 + 0.65 * sm(0.5, -0.6, R[0]); o[0] *= f; o[1] *= f; o[2] *= f; },
    form: (X, Y, V, f) => { const v = Y / V.h, n = V.h / 105; f[0] = v < 0.8 ? fbm(X * 0.012 / n + V.W.seed * 3, Y * 0.13 / n, 4) - mix(0.66, 0.52, v / 0.8) : fbm(X * 0.03, Y * 0.9 + (v - 0.8) * 15, 3); f[1] = 0; }, flow: (Y, V) => { const v = Y / V.h; return v < 0.8 ? 1.4 : (Y & 1 ? 1 : -1) * (2 + 12 * (v - 0.8)); },
    tint: (X, Y, V, f, o) => { const hz = 0.8, v = Y / V.h; if (v < hz) { const t = v / hz, S = DUSK; let i = 1; while (S[i][0] < t) i++; set(o, blend(S[i - 1][1], S[i][1], (t - S[i - 1][0]) / (S[i][0] - S[i - 1][0]))); if (f[0] > 0) set(o, blend(o, blend([0.95, 0.42, 0.42], [1, 0.72, 0.5], t), sm(0, 0.03, f[0]) * 0.62)); }
      else { const t = (v - hz) / (1 - hz), g = f[0], s = Math.exp(-(((X - V.cx + V.half * 1.1) / (V.half * (0.12 + 0.5 * t))) ** 2)); set(o, blend([0.62, 0.24, 0.34], [0.2, 0.08, 0.25], t)); if (g > 0.56) plus(o, [0.3, 0.13, 0.08], 1); if (g > 0.47 && s > 0.3) plus(o, [0.7, 0.42, 0.2], s); }
      const d = Math.hypot(X - V.cx + V.half * 1.1, Y - hz * V.h + V.half * 0.1) / (V.half * 0.2); if (d < 1 && v < hz) set(o, [1, 0.95, 0.74]); } },
  // the Earth from orbit: one hard sun and no air
  space: { key: [-0.72, 0.42, 0.55], light: [1.12, 1.08, 1], amb: [0.025, 0.03, 0.05], fill: [0.4, -0.8, 0.45], fills: [0.05, 0.13, 0.3], rim: [0.75, 0.2, -0.62], rims: [0.12, 0.34, 0.9], hold: 0.8, twinkle: 1,
    room: (R, o) => { const s = sm(0.93, 0.97, -0.6 * R[0] + 0.45 * R[1] + 0.66 * R[2]), b = band(R[1], -0.6, 0.22); o[0] = 0.02 + b * 0.1 + s; o[1] = 0.025 + b * 0.3 + s; o[2] = 0.04 + b * 0.62 + s; },
    back: (X, Y, V, o) => { const n = fbm(X * 0.011 + V.W.seed, Y * 0.016, 4), q = Math.max(0, n - 0.48) * 0.5; set(o, [0.012 + q * 0.28, 0.014 + q * 0.4, 0.032 + q]); stars(X, Y, o); const air = (V.W.prop.look || {}).air; if (air) { const dx = X - V.cx, dy = Y - V.cy, l = Math.hypot(dx, dy) || 1, r = l / V.s - air; if (r > -0.5) plus(o, [0.1, 0.36, 1], (Math.exp(-r / 0.55) * 0.9 + Math.exp(-r / 2.6) * 0.3) * (0.25 + 0.75 * sm(0.7, -0.8, (dx * 0.72 + dy * 0.42) / l * 0.9))); } } },
};
for (const r of Object.values(RIGS)) if (r.form) r.back = (X, Y, V, o) => { r.form(X, Y, V, FM); r.tint(X, Y, V, FM, o); };
const WALLS = ['#2f7f86', '#c7683a', '#d9a441', '#3f6fb0', '#b9503f', '#5b8a5a'], GROUND = { '#2f7f86': '#d9c7a4', '#c7683a': '#e2cda6', '#d9a441': '#c9b48e', '#3f6fb0': '#d8c6a8', '#b9503f': '#dcc7a2', '#5b8a5a': '#d9c6a0' };

// ---------- getting ready ----------
export function prepare(scene) {
  const p = Object.hasOwn(PROPS, scene.studio) && PROPS[scene.studio]; if (!p) throw new Error('Nothing here is called ' + scene.studio); const rig = RIGS[p.rigs.includes(scene.rig) ? scene.rig : p.rigs[0]], look = p.look || {}, walls = look.walls || WALLS, c = walls[(scene.seed || 1) % walls.length];
  const W = { scene, rig, prop: p, seed: ((scene.seed || 1) * 0.618) % 7, tint: hex(c), ground: hex(GROUND[c]), parts: p.build({ ...scene, paint: /^#[0-9a-f]{6}$/i.test(scene.paint || '') ? scene.paint : null }, rig), turn: (look.turn ?? -24) * (scene.flip ? -0.75 : 1) + (scene.turn || 0), pitch: look.pitch ?? 0, size: look.size, wall: rig.wall ? look.wall : undefined, floor: rig.floor ? look.floor : undefined };
  for (const q of W.parts) { q.k = mat(q.m); } W.groups = [...new Set(W.parts.map((q) => q.of || q))]; const L = unit(look.key || rig.key); W.L = L; W.aL = Math.atan2(-L[1], L[0]); W.near = look.many ? 1 : 3; W.many = !!look.many; return W;
}
export function view(W, w, h, { x = 0.5, y = 0.5, half, quiet, menu } = {}) {
  const look = W.prop.look || {}, a = W.turn * RAD, b = W.pitch * RAD, dist = look.dist || 95, F = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], V = { W, w, h, dist, cx: x * w + (look.dx || 0) * half, cy: y * h + (look.dy || 0) * half, half, s: half / W.size, quiet, menu, eye: [F[0] * dist, F[1] * dist + (b ? 0 : 3), F[2] * dist], R: [Math.cos(a), 0, -Math.sin(a)], U: b ? [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)] : [0, 1, 0] };
  V.fall = (X, Y) => (0.6 + 0.8 * Math.exp(-((X - V.cx + 6) ** 2) / (2 * (1.9 * half) ** 2) - (Y - V.cy + 10) ** 2 / (2 * (0.95 * half) ** 2))) * (quiet ? mix(0.42, 1, sm(quiet[0], quiet[1], X)) : 1); return V;
}
export const buffers = (V) => ({ c: new Float32Array(V.w * V.h * 3), a: new Float32Array(V.w * V.h), g: new Float32Array(V.w * V.h * 8), z: new Float32Array(V.w * V.h), l: new Float32Array(V.w * V.h * 5) });

// ---------- finding what a ray meets ----------
let HIT = null; const nearest = (P, n, x, y, z) => { let b = 1e9; HIT = null; for (let i = 0; i < n; i++) { const p = P[i], c = p.c, dx = x - c[0], dy = y - c[1], dz = z - c[2], q = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.R; if (q >= b) continue; if (q > 1.2) { b = q; continue; } const d = p.d(x, y, z); if (d < b) { b = d; HIT = p; } } return b; };
const march = (P, n, o, d, t0, t1, eps) => { let t = t0; for (let i = 0; i < 130 && t < t1; i++) { const v = nearest(P, n, o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); if (v < eps) return t; t += v * 0.94 > 0.012 ? v * 0.94 : 0.012; } return -1; };
const SH = [], NE = []; // what could stand between a point and the light, and what is close by
const shadow = (W, p, L, far = 60) => { let n = 0; const by = (q) => { const dx = q.c[0] - p[0], dy = q.c[1] - p[1], dz = q.c[2] - p[2], t = dx * L[0] + dy * L[1] + dz * L[2]; return t > -q.R && t < far + q.R && dx * dx + dy * dy + dz * dz - t * t < q.R * q.R; }; for (const g of W.groups) if (by(g)) { if (!g.P) { if (!g.k.lit) SH[n++] = g; } else for (const q of g.P) if (!q.k.lit && by(q)) SH[n++] = q; } return n && march(SH, n, p, L, 0.12, far, 0.02) >= 0 ? 0 : 1; };
// the sun comes through a window: whether this point is behind one of its bars
const pane = (p, L, size) => { const t = (62 - p[2]) / L[2], x = p[0] + L[0] * t + 64 - 24 * size / 21, y = p[1] + L[1] * t - 45, bar = (v, w, n) => Math.abs((((v / w) % 1) + 1) % 1 - 0.5) * w > w / 2 - n; WX[0] = x; WX[1] = y; return Math.abs(x) < 45 && Math.abs(y) < 33 && !bar(x + 45, 30, 0.8) && !bar(y + 33, 33, 0.8) ? 1 : 0; }, WX = [0, 0], SUN = [0, 0, 0];

// and past the leaves of a tree outside, which hang into its upper right corner and sway: 1 where the sun gets by, less behind a leaf
const LEAF = []; for (let k = 0; k < 5; k++) for (let i = 0; i < 9; i++) { const a = 205 + k * 16 + i * 1.6, r = 5 + i * (3.4 + k * 0.25), side = i & 1 ? 1 : -1, d = a * RAD; LEAF.push([Math.cos(d) * r - Math.sin(d) * side * 1.7, Math.sin(d) * r + Math.cos(d) * side * 1.7, (a + side * (38 + 9 * hash(i, k))) * RAD, 2.7 + 1.1 * hash(k, i), 1 + 0.35 * hash(i * 3, k), r, hash(k * 7, i) * TAU]); }
const dapple = (x, y, t) => { x -= 47; y -= 35; if (x < -46 || y < -46 || x * x + y * y > 1900) return 1; const s = 0.035 * Math.sin(t * 0.7) + 0.02 * Math.sin(t * 1.63 + 1), u = x - y * s, v = y + x * s; let k = 0; for (const [cx, cy, a, l, w, r, f] of LEAF) { const q = a + 0.09 * Math.sin(t * 1.9 + f) * (r / 20), dx = u - cx - 0.35 * Math.sin(t * 1.3 + f) * (r / 20), dy = v - cy; if (dx * dx + dy * dy > l * l) continue; const c = Math.cos(q), n = Math.sin(q), e = (dx * c + dy * n) / l, g = (dy * c - dx * n) / (w * (1 - 0.45 * e)), m = e * e + g * g; if (m < 1) { k = Math.max(k, m < 0.8 ? 1 : (1 - m) * 5); if (k === 1) break; } } return 1 - 0.74 * k; };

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
const E3 = [0, 0, 0], D = [0, 0, 0], N = [0, 0, 0], C = [0, 0, 0], T = [0, 0, 0], P2 = [0, 0, 0], ray = (V, X, Y) => { const u = (X - V.cx) / V.s, v = (V.cy - Y) / V.s, { eye, R, U } = V; let x = R[0] * u + U[0] * v - eye[0], y = R[1] * u + U[1] * v - eye[1], z = R[2] * u + U[2] * v - eye[2]; const l = 1 / Math.sqrt(x * x + y * y + z * z); D[0] = x * l; D[1] = y * l; D[2] = z * l; };
const surface = (W, V, near, nn, t, fall, out, G) => { // what is at the end of this ray, lit
  const o = V.eye, p = [o[0] + D[0] * t, o[1] + D[1] * t, o[2] + D[2] * t]; nearest(near, nn, p[0], p[1], p[2]); const part = HIT, k = part.k; let m = 0; for (let i = 0; i < nn; i++) { const q = near[i], a = p[0] - q.c[0], b = p[1] - q.c[1], c = p[2] - q.c[2]; if (Math.sqrt(a * a + b * b + c * c) - q.R < 2.5) NE[m++] = q; }
  const e = 0.03, f = (x, y, z) => nearest(NE, m, x, y, z); N[0] = f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]); N[1] = f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]); N[2] = f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e); const l = 1 / (Math.sqrt(dot(N, N)) || 1); N[0] *= l; N[1] *= l; N[2] *= l;
  const n = N, L = W.L; let ao = 1; if (!k.lit) { for (const [r, a] of W.many ? AO2 : AO) ao -= a * (1 - cl(f(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r) / r)); if (W.floor !== undefined) ao *= mix(0.55, 1, sm(0, 3, p[1] - W.floor)); ao = Math.max(0.12, ao); }
  let sh = 0; if (!k.lit && dot(n, L) > 0) { const q = [p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05]; sh = (W.rig.panes ? pane(q, L, W.size) : 1) && shadow(W, q, L); }
  let br = 0, ang = -9; if (!k.lit) { const q = sub(p, part.c); if (part.X) { const y = part.Y || W.Y1; br = (vn(dot(q, y) * 9 + 40, dot(q, part.X) * 0.5 + 9) - 0.5) * 0.34; } if (k.metal) br += (fbm(p[0] * 0.55 + part.c[1] * 3, p[1] * 0.55 + p[2] * 0.5 + part.c[0], 3) - 0.5) * 0.5; if (k.sheen && part.X && Math.abs(dot(n, part.X)) > 0.9) { const [, A, B] = part.ax || (part.ax = wheel(part.X)); ang = Math.atan2(-dot(q, B), dot(q, A)); } }
  let K = k; if (part.tex) { const c = part.tex(p[0] - part.c[0], p[1] - part.c[1], p[2] - part.c[2], part); if (c) K = { ...k, a: c, metal: 0, d: 1, lit: c.lit }; }
  shine(W, K, n, D, sh, ao, fall, ang, br, L, out); if (W.rig.panes) { SUN[0] = SUN[1] = SUN[2] = 0; if (sh) { shine(W, K, n, D, 0, ao, fall, ang, br, L, E3); const k = dapple(WX[0], WX[1], 0); for (let i = 0; i < 3; i++) { SUN[i] = out[i] - E3[i]; out[i] = E3[i] + SUN[i] * k; } } } if (G) { G[0] = n[0]; G[1] = n[1]; G[2] = n[2]; G[3] = sh; G[4] = ao * fall; G[5] = ang; G[6] = br; G[7] = 1; } return part;
}, AO = [[0.35, 0.5], [1.1, 0.32], [2.4, 0.16]], AO2 = [[0.15, 0.5], [0.5, 0.35]], wheel = (A) => { const U = Math.abs(A[1]) < 0.9 ? unit(crs([0, 1, 0], A)) : [1, 0, 0]; return [A, U, crs(A, U)]; };
const TILE = 8, SUB = [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]], SH2 = [];
// one ray: its colour goes into C, and it answers with the thing it met (or 1 the wall, 2 the floor, 3 nothing)
const look = (W, V, x, y, X, Y, near, from, to, keep) => {
  const G = W.rig, eye = V.eye, n = near.length, fall = mix(V.fall(x, y), 1.25, 0.45); ray(V, X, Y); const t = n ? march(near, n, eye, D, from, to, 0.012) : -1;
  let tb = 1e9; const tw = W.wall !== undefined ? (W.wall - eye[2]) / D[2] : -1, tf = W.floor !== undefined && D[1] < 0 ? (W.floor - eye[1]) / D[1] : -1; if (tw > 0) tb = tw; if (tf > 0 && tf < tb) tb = tf;
  if (t >= 0 && t < tb) return surface(W, V, near, n, t, fall, C, keep);
  SUN[0] = SUN[1] = SUN[2] = 0; if (tb === 1e9) { if (G.back) G.back(x, y, V, C); else G.wall([0, 0, 0], x, y, V, C, 1); return 3; }
  P2[0] = eye[0] + D[0] * tb; P2[1] = eye[1] + D[1] * tb; P2[2] = eye[2] + D[2] * tb; const s = (G.panes ? pane(P2, W.L, W.size) : 1) && shadow(W, P2, W.L, 90);
  const sunny = (f) => { if (!G.panes || !s) return; const a = WX[0], b = WX[1], k = dapple(a, b, 0); f(E3, 0); for (let i = 0; i < 3; i++) { SUN[i] = C[i] - E3[i]; C[i] = E3[i] + SUN[i] * k; } };
  if (tb !== tf) { G.wall(P2, x, y, V, C, s); sunny((o, v) => G.wall(P2, x, y, V, o, v)); if (!s && G.shade) { C[0] *= G.shade; C[1] *= G.shade; C[2] *= G.shade; } return 1; }
  G.floor(P2, x, y, V, C, s); sunny((o, v) => G.floor(P2, x, y, V, o, v)); let ao = 1; const close = (q) => Math.hypot(P2[0] - q.c[0], P2[1] - q.c[1], P2[2] - q.c[2]) - q.R < W.near, foot = W.near; for (const g of W.groups) if (close(g)) for (const q of g.P || [g]) if (close(q)) { const dd = q.d(P2[0], P2[1], P2[2]); if (dd < foot) ao = Math.min(ao, 0.35 + 0.65 * sm(0, foot, dd)); } for (let i = 0; i < 3; i++) { C[i] *= ao; SUN[i] *= ao; }
  // a polished floor shows what stands on it
  if (G.gloss) { const q = [P2[0], P2[1] + 0.02, P2[2]], R2 = [D[0], -D[1], D[2]]; let m = 0; const on = (z) => { const c = sub(z.c, q), u = dot(c, R2); return u > -z.R && dot(c, c) - u * u < z.R * z.R; }; for (const g of W.groups) if (on(g)) for (const z of g.P || [g]) if (on(z)) SH2[m++] = z; const tr = m ? march(SH2, m, q, R2, 0.1, 70, 0.03) : -1; if (tr > 0) { D[1] = -D[1]; surface(W, { eye: q }, SH2, m, tr, fall, T, null); D[1] = -D[1]; plus(C, T, G.gloss * Math.exp(-tr / 22) * (0.4 + 0.6 * (1 + D[1]) ** 2)); } }
  return 2;
};
export function trace(W, V, B, y0, y1) {
  const G = W.rig, { w, h, eye } = V; W.F = unit(G.fill); W.K = unit(G.rim); W.Y1 = [0, 1, 0]; if (!W.ids) { W.ids = new Map(); W.mats = []; for (const p of W.parts) if (!W.ids.has(p.k)) { W.ids.set(p.k, W.mats.length); W.mats.push(p.k); } } if (y0 >= y1) return;
  // one ray for every cell, and for the row above and below, to know where there is an edge
  const a0 = Math.max(0, y0 - 1), a1 = Math.min(h, y1 + 1), first = new Float32Array((a1 - a0) * w * 3), met = new Array((a1 - a0) * w), lists = [], cols = Math.ceil(w / TILE);
  for (let ty = a0; ty < a1; ty += TILE) for (let tx = 0; tx < w; tx += TILE) {
    // only what a few cells could see is looked at from them
    ray(V, tx + TILE / 2, ty + TILE / 2); const A = [D[0], D[1], D[2]], wide = (TILE * 0.75) / V.s / (V.dist * 0.8), near = []; let from = 1e9, to = 0; const seen = (p) => { const a = sub(p.c, eye), t = dot(a, A), r = Math.sqrt(Math.max(0, dot(a, a) - t * t)); return r < p.R + wide * t + 0.05 ? t : 0; }; for (const g of W.groups) if (seen(g)) for (const p of g.P || [g]) { const t = seen(p); if (t) { near.push(p); from = Math.min(from, t - p.R - 0.5); to = Math.max(to, t + p.R + 0.5); } } lists.push([near, from, to]);
    for (let y = ty; y < Math.min(a1, ty + TILE); y++) for (let x = tx; x < Math.min(w, tx + TILE); x++) { const i = y * w + x, o = (y - a0) * w + x, mine = y >= y0 && y < y1, m = look(W, V, x, y, x + 0.5, y + 0.5, near, from, to, mine ? B.g.subarray(i * 8, i * 8 + 8) : null); met[o] = m; first[o * 3] = C[0]; first[o * 3 + 1] = C[1]; first[o * 3 + 2] = C[2]; if (mine) { B.g[i * 8 + 7] = typeof m === 'number' || m.tex ? 0 : 1 + W.ids.get(m.k); B.a[i] = typeof m === 'number' ? 0 : 1; if (G.panes) { const l = i * 5; B.l[l] = SUN[0]; B.l[l + 1] = SUN[1]; B.l[l + 2] = SUN[2]; B.l[l + 3] = WX[0]; B.l[l + 4] = WX[1]; } } }
  }
  // then four more wherever two neighbours are not alike
  const unlike = (o, q) => met[o] !== met[q] || Math.abs(first[o * 3] - first[q * 3]) + Math.abs(first[o * 3 + 1] - first[q * 3 + 1]) + Math.abs(first[o * 3 + 2] - first[q * 3 + 2]) > 0.11;
  for (let y = y0; y < y1; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, o = (y - a0) * w + x; let r = first[o * 3], g = first[o * 3 + 1], b = first[o * 3 + 2];
    if (met[o] !== 3 || (x > 0 && met[o - 1] !== 3) || (x < w - 1 && met[o + 1] !== 3) || (y > a0 && met[o - w] !== 3) || (y < a1 - 1 && met[o + w] !== 3)) if ((x > 0 && unlike(o, o - 1)) || (x < w - 1 && unlike(o, o + 1)) || (y > a0 && unlike(o, o - w)) || (y < a1 - 1 && unlike(o, o + w))) {
      const [near, from, to] = lists[Math.floor((y - a0) / TILE) * cols + Math.floor(x / TILE)]; let n = 0; r = g = b = 0; const l = i * 5; if (G.panes) B.l[l] = B.l[l + 1] = B.l[l + 2] = 0; for (const [sx, sy] of SUB) { const m = look(W, V, x, y, x + sx, y + sy, near, from, to, null); if (typeof m !== 'number') n++; r += C[0] / 4; g += C[1] / 4; b += C[2] / 4; if (G.panes) { B.l[l] += SUN[0] / 4; B.l[l + 1] += SUN[1] / 4; B.l[l + 2] += SUN[2] / 4; } } B.a[i] = n / 4; }
    if (G === RIGS.steel) { const k = Math.max(0, r - 0.5) * 0.2; r += k; g += k * 0.55; b -= k * 0.2; }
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
// reel(...).draw(t) is the picture `t` seconds in. The lamp sways a little, so that light runs over the metal; leaves move in
// the window; clouds drift and water shimmers; stars twinkle.
export function reel(W, V, B, palette) {
  const { w, h } = V, n = w * h, G = W.rig, out = new Uint8Array(n), ink = inks(palette), TH = new Float32Array(n), L1 = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0]; if (!W.mats) trace(W, V, buffers(V), 0, 0);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) TH[i] = thr(x, y) * AMP;
  const metal = []; if (G.moves) for (let i = 0; i < n; i++) { const m = B.g[i * 8 + 7]; if (m && !W.mats[m - 1].lit) metal.push(i); }
  const base = new Float32Array(metal.length * 3); metal.forEach((i, j) => { const g = B.g.subarray(i * 8, i * 8 + 8); ray(V, (i % w) + 0.5, ((i / w) | 0) + 0.5); shine(W, W.mats[g[7] - 1], g, D, g[3], g[4], 1, g[5], g[6], W.L, a); base.set(a, j * 3); });
  // clouds and waves for a wider picture than this one, to slide along behind it
  const far = G.form ? 260 : 0, W2 = w + far * 2, S = far && new Float32Array(W2 * h * 2), sky = []; if (far) { for (let y = 0; y < h; y++) for (let x = 0; x < W2; x++) { G.form(x - far, y, V, FM); S.set(FM, (y * W2 + x) * 2); } for (let i = 0; i < n; i++) if (B.a[i] < 1) sky.push(i); }
  const leafy = []; if (G.panes) for (let i = 0; i < n; i++) if (B.l[i * 5] + B.l[i * 5 + 1] > 0.01) leafy.push(i); const still = leafy.map((i) => dapple(B.l[i * 5 + 3], B.l[i * 5 + 4], 0));
  const now = new Float32Array(n * 3), tw = []; if (G.twinkle) for (let i = 0; i < n; i++) if (B.a[i] === 0 && hash((i % w) * 13 + 5, ((i / w) | 0) * 7 + 3) > 0.986) tw.push([i, hash(i, 3) * TAU, 0.6 + 2.2 * hash(i, 9)]);
  return { draw(t) {
    now.set(B.c); if (metal.length) { const p = 0.3 * Math.sin(t * 0.41) + 0.12 * Math.sin(t * 0.93), q = 0.1 * Math.sin(t * 0.57); const L = W.L, c = Math.cos(p), s = Math.sin(p); L1[0] = L[0] * c + L[2] * s; L1[1] = L[1] + q; L1[2] = L[2] * c - L[0] * s; const l = Math.hypot(...L1); L1[0] /= l; L1[1] /= l; L1[2] /= l;
      for (let j = 0; j < metal.length; j++) { const i = metal[j], o = i * 8, g = B.g; N[0] = g[o]; N[1] = g[o + 1]; N[2] = g[o + 2]; ray(V, (i % w) + 0.5, ((i / w) | 0) + 0.5); shine(W, W.mats[g[o + 7] - 1], N, D, g[o + 3], g[o + 4], 1, g[o + 5], g[o + 6], L1, b); const k = B.a[i]; for (let e = 0; e < 3; e++) now[i * 3 + e] += (b[e] - base[j * 3 + e]) * k; } }
    let row = -1, u = 0, f = 0; for (const i of sky) { const y = (i / w) | 0, x = i - y * w; if (y !== row) { row = y; const q = G.flow(y, V) * t, m = 2 * far - 2, z = far - Math.abs(((q % m) + m) % m - far + 1) * Math.sign(q || 1); u = Math.floor(Math.abs(q) < far - 2 ? q : z); f = Math.abs(q) < far - 2 ? q - u : 0; u = Math.max(-far, Math.min(far - 2, u)); }
      const o = (y * W2 + x + far) * 2, p = o + u * 2, k = 1 - B.a[i]; FM[0] = S[o]; FM[1] = S[o + 1]; G.tint(x, y, V, FM, a); FM[0] = S[p] * (1 - f) + S[p + 2] * f; FM[1] = S[p + 1] * (1 - f) + S[p + 3] * f; G.tint(x, y, V, FM, b); for (let e = 0; e < 3; e++) now[i * 3 + e] += (b[e] - a[e]) * k; }
    for (let j = 0; j < leafy.length; j++) { const i = leafy[j], l = i * 5, k = dapple(B.l[l + 3], B.l[l + 4], t) - still[j]; if (k) for (let e = 0; e < 3; e++) now[i * 3 + e] += B.l[l + e] * k; }
    for (const [i, a, f] of tw) { const k = (0.72 + 0.28 * Math.sin(t * f + a)) / (0.72 + 0.28 * Math.sin(a)); for (let e = 0; e < 3; e++) now[i * 3 + e] *= k; }
    for (let i = 0; i < n; i++) { const d = TH[i]; out[i] = ink((five(now[i * 3] * 255 + d) << 10) | (five(now[i * 3 + 1] * 255 + d) << 5) | five(now[i * 3 + 2] * 255 + d)); } return out;
  } };
}
