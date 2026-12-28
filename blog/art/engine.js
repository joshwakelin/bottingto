// Solid shapes and the rays that find them: what a scene is built from. painter.js turns what the rays meet into cells.
// Plain JavaScript with no page needed, so it runs in a browser, in a worker and in Node.

// ---------- small maths ----------
export const cl = (t, a = 0, b = 1) => (t < a ? a : t > b ? b : t);
export const mix = (a, b, t) => a + (b - a) * t;
export const sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const RAD = Math.PI / 180;
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const h3 = (x, y, z) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y, z) => {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z);
  const a = mix(mix(h3(X, Y, Z), h3(X + 1, Y, Z), u), mix(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v);
  const b = mix(mix(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), mix(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v);
  return mix(a, b, w);
};
export const fbm = (x, y, z, o) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); n += a; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 1.3; a *= 0.5; } return s / n; };
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const hex = (h) => { if (Array.isArray(h)) return h; let s = String(h || '#888').replace('#', ''); if (s.length === 3) s = [...s].map((c) => c + c).join(''); const n = parseInt(s, 16) || 0; return [lin((n >> 16) / 255), lin(((n >> 8) & 255) / 255), lin((n & 255) / 255)]; };

// ---------- shapes ----------
const EYE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const mul = (a, b) => { const r = new Array(12); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r[i * 4 + j] = a[i * 4] * b[j] + a[i * 4 + 1] * b[4 + j] + a[i * 4 + 2] * b[8 + j] + (j === 3 ? a[i * 4 + 3] : 0); return r; };
const place = ({ at = [0, 0, 0], turn = 0, tilt = 0, roll = 0, size = 1 } = {}) => {
  const s = Array.isArray(size) ? size : [size, size, size], cy = Math.cos(turn * RAD), sy = Math.sin(turn * RAD), cx = Math.cos(tilt * RAD), sx = Math.sin(tilt * RAD), cz = Math.cos(roll * RAD), sz = Math.sin(roll * RAD);
  const Y = [cy, 0, sy, at[0], 0, 1, 0, at[1], -sy, 0, cy, at[2]], X = [1, 0, 0, 0, 0, cx, -sx, 0, 0, sx, cx, 0], Z = [cz, -sz, 0, 0, sz, cz, 0, 0, 0, 0, 1, 0];
  return mul(mul(mul(Y, X), Z), [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0]);
};
export class Model {
  constructor() { this.P = []; this.N = []; this.U = []; this.M = []; this.mats = []; this.key = new Map(); this.lights = []; this.palms = []; this.crowns = []; this.blades = []; this.stones = []; this.shores = []; this.m = EYE; this.stack = []; this.mode = 0; this.when = 0; this.mute = false; this.parts = 0; this.part = -1; this.pose = ''; this.poses = []; this.G = []; this.alive = new Map(); this.lit = 1; }
  // A part that moves. `turns` is how many times it goes round in one loop, so a loop ends where it began, and fn is told how
  // far round it is: 0 is the still picture. `steps` makes a slow part go in that many steps, which are then drawn only once.
  move(turns, fn, steps = 0) { const id = this.parts++, was = [this.mute, this.part, this.pose]; let p = this.when * turns % 1; if (p > 0.99999) p = 0; if (steps) p = Math.floor(p * steps + 1e-5) / steps; this.mute = this.mode === 1; this.part = id; this.pose += id + ':' + Math.round(p * 1e4) + ' '; this.poses[id] = this.pose; fn(p); [this.mute, this.part, this.pose] = was; return this; }
  // a part that rocks about where it stands: on water, on a rope, on the wind. A few poses there and back, so each is drawn only once
  sway(fn, { turns = 1, n = 12, beat = 0 } = {}) { const T = Math.PI * 2, h = this.m[3] * 1.7 + this.m[11] * 0.9 + beat, q = (v) => Math.round(v * n) / n, at = this.when * turns * T, a = q(Math.sin(at + h)) - q(Math.sin(h)), c = q(Math.sin(at + h + 1.9)) - q(Math.sin(h + 1.9)), was = this.pose; this.move(0, () => { this.pose = was + (this.parts - 1) + ':' + a.toFixed(2) + ',' + c.toFixed(2) + ' '; this.poses[this.parts - 1] = this.pose; fn(a, c); }); return this; }
  // Lamps answer to the time of day. `lit` is how far they have come on: nothing at noon, some of it in the last of the sun, all of it
  // after dark. Until then a window (`pane`) is dark glass, a lamp (`bulb`) is only its pale lens, and a tent (`lamp`) is only its cloth.
  dayed(o) { if (this.lit >= 1 || !(o.glow > 0) || !(o.pane || o.bulb || o.lamp)) return o; if (this.lit > 0) return { ...o, glow: Math.max(0.45, Math.min(o.glow, 1) * (0.3 + 0.7 * this.lit)) }; const { glow, pane, bulb, lamp, off, ...q } = o; return pane ? { color: '#24384f', rough: 0.2 } : bulb ? { ...q, color: '#e6dfcb', rough: 0.35 } : { ...q, color: off || q.color, rough: 0.9 }; }
  mat(p) { const o = this.dayed(p), k = JSON.stringify(o); let i = this.key.get(k); if (i === undefined) { i = this.mats.length; this.key.set(k, i); this.mats.push({ rough: 0.7, metal: 0, glow: 0, clear: 0, tex: '', scale: 1, ...o, color: hex(o.color), color2: hex(o.color2 || '#222') }); } return i; }
  group(o, fn) { this.stack.push(this.m); this.m = mul(this.m, place(o)); fn(this); this.m = this.stack.pop(); return this; }
  pt(p) { const m = this.m; return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]]; }
  // how much bigger things are here than in the world, and the way back into this frame
  scale() { const m = this.m; return Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]))); }
  back() { const m = this.m, d = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]), i = [m[5] * m[10] - m[6] * m[9], m[2] * m[9] - m[1] * m[10], m[1] * m[6] - m[2] * m[5], 0, m[6] * m[8] - m[4] * m[10], m[0] * m[10] - m[2] * m[8], m[2] * m[4] - m[0] * m[6], 0, m[4] * m[9] - m[5] * m[8], m[1] * m[8] - m[0] * m[9], m[0] * m[5] - m[1] * m[4], 0].map((v) => v / d); for (let r = 0; r < 3; r++) i[r * 4 + 3] = -(i[r * 4] * m[3] + i[r * 4 + 1] * m[7] + i[r * 4 + 2] * m[11]); return i; }
  // one blade, reed or thread, drawn a cell wide
  blade(a, b, color, thick = 0, up = [0, 0]) { this.blades.push([this.pt(a), this.pt(b), hex(color), thick, up]); }
  // what comes out of a window goes away from the wall it is in: onto the ground in front, and hardly at all onto its own wall
  shine(at, color, power, r = 0.1) { const m = this.m, l = Math.hypot(m[2], m[6], m[10]) || 1, n = this.lights.length; this.light(at, color, power * 1.9, r); if (this.lights.length > n) this.lights[n].out = [m[2] / l, m[6] / l, m[10] / l]; }
  // beside the sun a lamp adds nothing you could see, and a fire only a little
  light(at, color, full, r = 0.1, beat = '', always = false) { const power = full * (always ? 1 : this.lit + (1 - this.lit) * ({ fire: 0.35, burn: 0.45, lava: 0.45, glow: 0.12 }[beat] || 0)); if (power > 0) this.lights.push({ at: this.pt(at), color: hex(color), power, full, r, beat }); }
  tri(a, b, c, mat, ta = [0, 0], tb = [1, 0], tc = [0, 1], na, nb, nc) { if (this.mute) return;
    const A = this.pt(a), B = this.pt(b), C = this.pt(c); let x = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]), y = (B[2] - A[2]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[2] - A[2]), z = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); const l = Math.hypot(x, y, z); if (l < 1e-12) return; x /= l; y /= l; z /= l;
    this.P.push(...A, ...B, ...C); if (na) this.N.push(...na, ...nb, ...nc); else this.N.push(x, y, z, x, y, z, x, y, z); this.U.push(...ta, ...tb, ...tc); this.M.push(mat); if (this.mode) this.G.push(this.part);
  }
  // a sheet of points bent into any surface; normals come from its own neighbours, so it shades smoothly
  sheet(nu, nv, f, mat, { wrapU = false, wrapV = false, flip = false } = {}) {
    if (this.mute) return;
    const G = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) G.push(this.pt(f(i / nu, j / nv))); const at = (i, j) => G[j * (nu + 1) + i], N = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = at(i > 0 ? i - 1 : wrapU ? nu - 1 : 0, j), b = at(i < nu ? i + 1 : wrapU ? 1 : nu, j), c = at(i, j > 0 ? j - 1 : wrapV ? nv - 1 : 0), d = at(i, j < nv ? j + 1 : wrapV ? 1 : nv);
      let e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      if (Math.hypot(...e) < 1e-7) { const q = j < nv / 2 ? 1 : nv - 1, s = at((i + 1) % (nu + 1), q), t = at(Math.max(0, i - 1), q); e = [s[0] - t[0], s[1] - t[1], s[2] - t[2]]; }
      if (Math.hypot(...g) < 1e-7) { const q = Math.min(nv, j + 1), s = at(i, q), t = at(i, Math.max(0, j - 1)); g = [s[0] - t[0], s[1] - t[1], s[2] - t[2]]; }
      let x = e[1] * g[2] - e[2] * g[1], y = e[2] * g[0] - e[0] * g[2], z = e[0] * g[1] - e[1] * g[0]; const l = (Math.hypot(x, y, z) || 1) * (flip ? -1 : 1); N.push([x / l, y / l, z / l]);
    }
    const sv = this.m; this.m = EYE;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = [j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i], t = [[i / nu, j / nv], [(i + 1) / nu, j / nv], [(i + 1) / nu, (j + 1) / nv], [i / nu, (j + 1) / nv]], q = flip ? [[0, 2, 1], [0, 3, 2]] : [[0, 1, 2], [0, 2, 3]]; for (const [a, b, c] of q) this.tri(G[k[a]], G[k[b]], G[k[c]], mat, t[a], t[b], t[c], N[k[a]], N[k[b]], N[k[c]]); }
    this.m = sv;
  }
  ball(r, mat, { at = [0, 0, 0], n = 28, bump = 0, bumps = 2, seed = 0, squash = [1, 1, 1] } = {}) {
    this.sheet(n, n >> 1, (u, v) => { const a = u * Math.PI * 2, b = v * Math.PI, d = [Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a)]; const k = bump ? r * (1 + bump * (fbm(d[0] * bumps + seed, d[1] * bumps + seed * 1.7, d[2] * bumps + 9, 4) - 0.5) * 2) : r; return [at[0] + d[0] * k * squash[0], at[1] + d[1] * k * squash[1], at[2] + d[2] * k * squash[2]]; }, mat, { wrapU: true, flip: true });
  }
  // width, height, depth, centred, with rounded edges
  box([w, h, d], mat, { at = [0, 0, 0], round = 0.02, seg = 3 } = {}) {
    if (this.mute) return;
    const H = [w / 2, h / 2, d / 2], r = Math.min(round, H[0], H[1], H[2]), S = r < 1e-4 ? 0 : seg, ax = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];
    for (const [a, b, c] of ax) for (const s of [1, -1]) {
      const line = (L) => { const o = []; if (!S) return [-L, L]; for (let i = 0; i <= S; i++) o.push(-L + r + r * Math.tan((i / S - 1) * Math.PI / 4)); const q = o.map((v) => -v).reverse(); return o.concat(q); };
      const A = line(H[a]), B = line(H[b]), V = [], N = [];
      for (const y of B) for (const x of A) { const p = [0, 0, 0]; p[a] = x; p[b] = y; p[c] = s * H[c]; if (!S) { const n = [0, 0, 0]; n[c] = s; V.push(p); N.push(n); continue; } const q = p.map((v, i) => cl(v, -H[i] + r, H[i] - r)), e = p.map((v, i) => v - q[i]), l = Math.hypot(...e) || 1, n = e.map((v) => v / l); V.push(q.map((v, i) => v + n[i] * r)); N.push(n); }
      const na = A.length, nn = (n) => { const m = this.m, sx = Math.hypot(m[0], m[4], m[8]) || 1, sy = Math.hypot(m[1], m[5], m[9]) || 1, sz = Math.hypot(m[2], m[6], m[10]) || 1, x = n[0] / sx / sx, y = n[1] / sy / sy, z = n[2] / sz / sz, o = [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z], l = Math.hypot(...o) || 1; return o.map((v) => v / l); }, NN = N.map(nn), W = V.map((p) => [p[0] + at[0], p[1] + at[1], p[2] + at[2]]), uv = V.map((p) => { const u = (a === 0 ? p[0] / w : a === 1 ? p[1] / h : p[2] / d) + 0.5, v = (b === 0 ? p[0] / w : b === 1 ? p[1] / h : p[2] / d) + 0.5; return [u, v]; });
      for (let j = 0; j < B.length - 1; j++) for (let i = 0; i < na - 1; i++) { const k = [j * na + i, j * na + i + 1, (j + 1) * na + i + 1, (j + 1) * na + i], q = s > 0 ? [[0, 1, 2], [0, 2, 3]] : [[0, 2, 1], [0, 3, 2]]; for (const [x, y, z] of q) this.tri(W[k[x]], W[k[y]], W[k[z]], mat, uv[k[x]], uv[k[y]], uv[k[z]], NN[k[x]], NN[k[y]], NN[k[z]]); }
    }
  }
  // a profile of [radius, height] points spun around; corners stay crisp
  lathe(pts, mat, { n = 32 } = {}) { for (let k = 0; k < pts.length - 1; k++) { const [r0, y0] = pts[k], [r1, y1] = pts[k + 1]; if (Math.hypot(r1 - r0, y1 - y0) < 1e-6) continue; this.sheet(n, 1, (u, v) => { const a = u * Math.PI * 2, r = Math.max(1e-5, mix(r0, r1, v)); return [Math.sin(a) * r, mix(y0, y1, v), Math.cos(a) * r]; }, mat, { wrapU: true }); } }
  cyl(r, h, mat, { r2 = r, round = Math.min(0.02, r * 0.2, h * 0.2), n = 32, cap = true } = {}) { const R = round, p = []; if (cap) p.push([0, 0]); if (R > 0) for (let i = 0; i <= 3; i++) { const a = i / 3 * Math.PI / 2; p.push([r - R + Math.sin(a) * R, R - Math.cos(a) * R]); } else p.push([r, 0]); if (R > 0) for (let i = 0; i <= 3; i++) { const a = i / 3 * Math.PI / 2; p.push([r2 - R + Math.cos(a) * R, h - R + Math.sin(a) * R]); } else p.push([r2, h]); if (cap) p.push([0, h]); this.lathe(p, mat, { n }); }
  ring(R, r, mat, { n = 40, k = 14, arc = 1 } = {}) { this.sheet(n, k, (u, v) => { const a = u * Math.PI * 2 * arc, b = v * Math.PI * 2, q = R + Math.cos(b) * r; return [Math.cos(a) * q, Math.sin(a) * q, Math.sin(b) * r]; }, mat, { wrapU: arc === 1, wrapV: true }); }
  // a pipe, cable or arm along a smooth path
  tube(path, r, mat, { k = 10, steps = 8, caps = true, r2 = r } = {}) {
    if (this.mute) return;
    const q = [], g = (i) => path[cl(i, 0, path.length - 1)]; for (let i = 0; i < path.length - 1; i++) for (let s = 0; s < steps; s++) { const t = s / steps, a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); q.push([0, 1, 2].map((x) => 0.5 * (2 * b[x] + (c[x] - a[x]) * t + (2 * a[x] - 5 * b[x] + 4 * c[x] - d[x]) * t * t + (3 * b[x] - a[x] - 3 * c[x] + d[x]) * t * t * t))); } q.push(path[path.length - 1]);
    const n = q.length - 1; let up = [0, 1, 0]; const F = q.map((p, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(n, i + 1)]; let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = t.map((v) => v / l); if (Math.abs(up[0] * t[0] + up[1] * t[1] + up[2] * t[2]) > 0.98) up = Math.abs(t[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0]; const d = up[0] * t[0] + up[1] * t[1] + up[2] * t[2]; let u = up.map((v, k) => v - t[k] * d); const m = Math.hypot(...u) || 1; u = u.map((v) => v / m); up = u; return [u, [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]]; });
    const at = (i, a, R) => { const [u, w] = F[i], c = Math.cos(a) * R, s = Math.sin(a) * R; return [q[i][0] + u[0] * c + w[0] * s, q[i][1] + u[1] * c + w[1] * s, q[i][2] + u[2] * c + w[2] * s]; };
    this.sheet(k, n, (u, v) => { const i = Math.round(v * n); return at(i, u * Math.PI * 2, mix(r, r2, v)); }, mat, { wrapU: true });
    if (caps) { this.ball(r, mat, { at: q[0], n: k }); this.ball(r2, mat, { at: q[n], n: k }); }
  }
  // a flat outline of [x, y] points given thickness, edges softened; centred on z
  slab(pts, depth, mat, { round = 0.02, back = true } = {}) {
    if (this.mute) return;
    let A = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; A += a[0] * b[1] - b[0] * a[1]; } const P = A < 0 ? [...pts].reverse() : pts, n = P.length, R = Math.min(round, depth / 2);
    const nr = P.map((p, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n]; let e = [p[1] - a[1], a[0] - p[0]], f = [b[1] - p[1], p[0] - b[0]]; const l = Math.hypot(...e) || 1, m = Math.hypot(...f) || 1; e = [e[0] / l, e[1] / l]; f = [f[0] / m, f[1] / m]; const s = [e[0] + f[0], e[1] + f[1]], q = Math.max(0.35, (s[0] * s[0] + s[1] * s[1]) / 2); return [s[0] / q, s[1] / q, l < 0 ? 0 : Math.acos(cl(e[0] * f[0] + e[1] * f[1], -1, 1)) < 0.7]; });
    const K = R > 1e-4 ? 4 : 0, L = []; for (let i = 0; i <= K; i++) { const a = K ? i / K * Math.PI / 2 : 0; L.push([R - (K ? Math.sin(a) * R : 0), depth / 2 - (K ? (1 - Math.cos(a)) * R : 0), K ? [Math.sin(a), Math.cos(a)] : [1, 0]]); } const rings = [...L, ...[...L].reverse().map(([o, z, k]) => [o, -z, [k[0], -k[1]]])];
    const m = this.m, rot = (x, y, z) => { const o = [m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z], l = Math.hypot(...o) || 1; return o.map((v) => v / l); };
    const pos = (i, [o, z]) => [P[i][0] - nr[i][0] * o, P[i][1] - nr[i][1] * o, z];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } const uv = (p) => [(p[0] - x0) / (x1 - x0), (p[1] - y0) / (y1 - y0)];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, d = [P[j][1] - P[i][1], P[i][0] - P[j][0]], dl = Math.hypot(...d) || 1, fl = [d[0] / dl, d[1] / dl], ni = nr[i][2] ? [nr[i][0], nr[i][1]] : fl, nj = nr[j][2] ? [nr[j][0], nr[j][1]] : fl; for (let k = 0; k < rings.length - 1; k++) { const a = pos(i, rings[k]), b = pos(j, rings[k]), c = pos(j, rings[k + 1]), e = pos(i, rings[k + 1]), u = rings[k][2], v = rings[k + 1][2]; const N = (q, w) => rot(q[0] * w[0], q[1] * w[0], w[1]); this.tri(a, c, b, mat, uv(a), uv(c), uv(b), N(ni, u), N(nj, v), N(nj, u)); this.tri(a, e, c, mat, uv(a), uv(e), uv(c), N(ni, u), N(ni, v), N(nj, v)); } }
    const F = P.map((_, i) => pos(i, rings[0])), id = F.map((_, i) => i), T = [], cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let guard = 0; while (id.length > 3 && guard++ < 4000) { let cut = false; for (let i = 0; i < id.length; i++) { const a = id[(i + id.length - 1) % id.length], b = id[i], c = id[(i + 1) % id.length]; if (cr(F[a], F[b], F[c]) <= 1e-12) continue; if (id.some((k) => k !== a && k !== b && k !== c && cr(F[a], F[b], F[k]) >= 0 && cr(F[b], F[c], F[k]) >= 0 && cr(F[c], F[a], F[k]) >= 0)) continue; T.push([a, b, c]); id.splice(i, 1); cut = true; break; } if (!cut) id.splice(0, 1); } if (id.length === 3) T.push(id);
    const up = rot(0, 0, 1), dn = rot(0, 0, -1); for (const [a, b, c] of T) { this.tri(F[a], F[b], F[c], mat, uv(F[a]), uv(F[b]), uv(F[c]), up, up, up); if (back) { const q = (p) => [p[0], p[1], -p[2]]; this.tri(q(F[a]), q(F[c]), q(F[b]), mat, uv(F[a]), uv(F[c]), uv(F[b]), dn, dn, dn); } }
  }
  bounds() { const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < this.P.length; i += 3) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], this.P[i + k]); b[k + 3] = Math.max(b[k + 3], this.P[i + k]); } return b; }
}

// ---------- a tree over the triangles, so each ray only tests the few it could hit ----------
export const tree = (mo) => {
  const n = mo.M.length, P = new Float32Array(mo.P), C = new Float32Array(n * 3), B = new Float32Array(n * 6), I = new Uint32Array(n);
  for (let i = 0; i < n; i++) { I[i] = i; for (let k = 0; k < 3; k++) { const a = P[i * 9 + k], b = P[i * 9 + 3 + k], c = P[i * 9 + 6 + k]; B[i * 6 + k] = Math.min(a, b, c); B[i * 6 + 3 + k] = Math.max(a, b, c); C[i * 3 + k] = (B[i * 6 + k] + B[i * 6 + 3 + k]) / 2; } }
  const nb = new Float32Array(Math.max(1, n * 2) * 6), ni = new Int32Array(Math.max(1, n * 2) * 2); let used = 1;
  const area = (b) => { const x = b[3] - b[0], y = b[4] - b[1], z = b[5] - b[2]; return x < 0 ? 0 : x * y + y * z + z * x; }, E = () => [1e30, 1e30, 1e30, -1e30, -1e30, -1e30], G = (b, i) => { for (let k = 0; k < 3; k++) { if (B[i * 6 + k] < b[k]) b[k] = B[i * 6 + k]; if (B[i * 6 + 3 + k] > b[k + 3]) b[k + 3] = B[i * 6 + 3 + k]; } }, J = (a, b) => { for (let k = 0; k < 3; k++) { if (b[k] < a[k]) a[k] = b[k]; if (b[k + 3] > a[k + 3]) a[k + 3] = b[k + 3]; } };
  const todo = [[0, 0, n]];
  while (todo.length) {
    const [id, s, e] = todo.pop(), b = E(), c = [1e30, 1e30, 1e30, -1e30, -1e30, -1e30]; for (let i = s; i < e; i++) { G(b, I[i]); for (let k = 0; k < 3; k++) { const v = C[I[i] * 3 + k]; if (v < c[k]) c[k] = v; if (v > c[k + 3]) c[k + 3] = v; } } nb.set(b, id * 6);
    let best = 1e30, ax = -1, sp = 0; const N = 12; if (e - s > 3) for (let k = 0; k < 3; k++) { const w = c[k + 3] - c[k]; if (w < 1e-9) continue; const bb = Array.from({ length: N }, E), cn = new Array(N).fill(0); for (let i = s; i < e; i++) { const q = Math.min(N - 1, ((C[I[i] * 3 + k] - c[k]) / w * N) | 0); cn[q]++; G(bb[q], I[i]); } const R = new Array(N), r = E(); for (let q = N - 1; q > 0; q--) { J(r, bb[q]); R[q] = area(r); } const l = E(); let lc = 0; for (let q = 0; q < N - 1; q++) { J(l, bb[q]); lc += cn[q]; if (!lc || lc === e - s) continue; const v = area(l) * lc + R[q + 1] * (e - s - lc); if (v < best) { best = v; ax = k; sp = c[k] + w * (q + 1) / N; } } }
    if (ax < 0 || (e - s < 7 && best > area(b) * (e - s))) { ni[id * 2] = s; ni[id * 2 + 1] = e - s; continue; }
    let i = s, j = e - 1; while (i <= j) { if (C[I[i] * 3 + ax] < sp) i++; else { const t = I[i]; I[i] = I[j]; I[j] = t; j--; } } if (i === s || i === e) i = (s + e) >> 1;
    const l = used; used += 2; ni[id * 2] = l; ni[id * 2 + 1] = -1 - ax; todo.push([l, s, i], [l + 1, i, e]);
  }
  return { nb, ni, I, n, used, ...laid(mo, I) };
};
const laid = (mo, I) => { const n = I.length, P = mo.P, T = new Float32Array(n * 9), N = new Float32Array(n * 9), U = new Float32Array(n * 6), M = new Uint16Array(n); for (let q = 0; q < n; q++) { const i = I[q]; for (let k = 0; k < 3; k++) { const a = Math.fround(P[i * 9 + k]); T[q * 9 + k] = a; T[q * 9 + 3 + k] = Math.fround(P[i * 9 + 3 + k]) - a; T[q * 9 + 6 + k] = Math.fround(P[i * 9 + 6 + k]) - a; } for (let k = 0; k < 9; k++) N[q * 9 + k] = mo.N[i * 9 + k]; for (let k = 0; k < 6; k++) U[q * 6 + k] = mo.U[i * 6 + k]; M[q] = mo.M[i]; } return { T, N, U, M }; };
// the same thing a moment later: the tree is kept and only its boxes follow, which is many times quicker
export const refit = (t, mo) => {
  if (!t || t.n !== mo.M.length) return tree(mo); const { ni, I, n, used } = t, L = laid(mo, I), T = L.T, nb = new Float32Array(used * 6);
  for (let id = used - 1; id >= 0; id--) { const b = id * 6, f = ni[id * 2], k = ni[id * 2 + 1]; if (k < 0) { for (let q = 0; q < 3; q++) { nb[b + q] = Math.min(nb[f * 6 + q], nb[f * 6 + 6 + q]); nb[b + 3 + q] = Math.max(nb[f * 6 + 3 + q], nb[f * 6 + 9 + q]); } continue; } for (let q = 0; q < 3; q++) { let a = 1e30, c = -1e30; for (let i = f; i < f + k; i++) { const o = i * 9 + q, v = T[o], y = v + T[o + 3], z = v + T[o + 6]; a = Math.min(a, v, y, z); c = Math.max(c, v, y, z); } const e = (Math.abs(a) + Math.abs(c)) * 2e-7; nb[b + q] = a - e; nb[b + 3 + q] = c + e; } }
  return { nb, ni, I, n, used, ...L };
};

// ---------- a scene, built and ready for rays ----------
export function prepare(scene, build) {
  const m = new Model(); build(m, scene); const c = scene.camera || {}, a = c.from || [0, 1.4, 6], b = c.to || [0, 0.8, 0], land = (scene.things || []).find((t) => t && t.kind === 'land');
  return { scene, bvh: tree(m), mats: m.mats, lights: m.lights.slice(0, 14), palms: m.palms, crowns: m.crowns, blades: m.blades, stones: m.stones, shores: m.shores, tris: m.M.length, key: m.key, parts: m.parts, alive: m.alive, long: m.long || 1, size: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2.2, land: land ? land.shape || 'hills' : '' };
}

// ---------- rays ----------
export const HIT = { t: 0, tri: -1, u: 0, v: 0 }, STK = new Int32Array(96);
export const cast = (B, ox, oy, oz, dx, dy, dz, far, any) => {
  const { nb, ni, T } = B; if (!B.n) { HIT.tri = -1; HIT.t = far; return false; } const ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, best = far, bi = -1, bu = 0, bv = 0; STK[sp++] = 0;
  while (sp) {
    const id = STK[--sp], b = id * 6; let a = (nb[b] - ox) * ix, c = (nb[b + 3] - ox) * ix, lo = a < c ? a : c, hi = a < c ? c : a; a = (nb[b + 1] - oy) * iy; c = (nb[b + 4] - oy) * iy; if (a > c) { const t = a; a = c; c = t; } if (a > lo) lo = a; if (c < hi) hi = c; a = (nb[b + 2] - oz) * iz; c = (nb[b + 5] - oz) * iz; if (a > c) { const t = a; a = c; c = t; } if (a > lo) lo = a; if (c < hi) hi = c;
    if (hi < 0 || lo > hi * 1.0000004 + 1e-9 || lo > best) continue; const k = ni[id * 2 + 1], f = ni[id * 2];
    if (k < 0) { const ax = -1 - k, neg = ax === 0 ? dx < 0 : ax === 1 ? dy < 0 : dz < 0; STK[sp++] = neg ? f : f + 1; STK[sp++] = neg ? f + 1 : f; continue; }
    for (let q = f; q < f + k; q++) { const o = q * 9, e1 = T[o + 3], e2 = T[o + 4], e3 = T[o + 5], g1 = T[o + 6], g2 = T[o + 7], g3 = T[o + 8], px = dy * g3 - dz * g2, py = dz * g1 - dx * g3, pz = dx * g2 - dy * g1, det = e1 * px + e2 * py + e3 * pz; if (det > -1e-14 && det < 1e-14) continue; const inv = 1 / det, tx = ox - T[o], ty = oy - T[o + 1], tz = oz - T[o + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e3 - tz * e2, qy = tz * e1 - tx * e3, qz = tx * e2 - ty * e1, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (g1 * qx + g2 * qy + g3 * qz) * inv; if (t > 1e-5 && t < best) { if (any) { if (B.see[B.M[q]]) continue; return true; } if (B.hid[B.M[q]]) continue; best = t; bi = q; bu = u; bv = v; } }
  }
  HIT.t = best; HIT.tri = bi; HIT.u = bu; HIT.v = bv; return bi >= 0;
};

// surface patterns: they change colour, and a little of the shine
const SF = { c: [0, 0, 0], r: 0, nx: 0, ny: 0, nz: 0, e: 0 };
const FLAG = [[33.7, hex('#003F87')], [53.1, hex('#FCD856')], [71.6, hex('#D62828')], [80.5, hex('#ffffff')], [91, hex('#007A3D')]];
export const paint = (m, x, y, z, u, v, nx, ny, nz) => {
  const c = SF.c, s = m.scale || 1; c[0] = m.color[0]; c[1] = m.color[1]; c[2] = m.color[2]; SF.r = m.rough; SF.nx = nx; SF.ny = ny; SF.nz = nz; SF.e = m.glow; const sc = (k) => { c[0] *= k; c[1] *= k; c[2] *= k; }, to = (q, t) => { c[0] = mix(c[0], q[0], t); c[1] = mix(c[1], q[1], t); c[2] = mix(c[2], q[2], t); };
  switch (m.tex) {
    case 'fade': { const t = cl((y - m.y0) / (m.y1 - m.y0)); to(m.color2, 1 - t); break; }
    case 'granite': { const a = fbm(x * 3 * s, y * 1.6 * s, z * 3 * s, 4), b = noise(x * 26 * s, y * 26 * s, z * 26 * s); const st = fbm(x * 5 * s, y * 0.55 * s, z * 5 * s, 3); const e = fbm(x * 1.1 * s + 5, y * 0.9 * s, z * 1.1 * s, 3); sc(0.44 + a * 0.80 + (b - 0.5) * 0.30); to([0.085, 0.062, 0.05], sm(0.50, 0.70, st) * 0.62 * sm(1, 0.3, Math.abs(ny) * 0.6)); to([0.52, 0.27, 0.15], sm(0.52, 0.72, e) * 0.40); if (m.moss) to(hex('#5d6b2f'), sm(0.55, 0.9, ny) * sm(0.45, 0.62, a) * m.moss); break; }
    case 'wood': { const q = fbm(x * 2 * s, y * 2 * s, z * 14 * s, 3) + 0.25 * Math.sin((x + fbm(x * s, y * s, z * 2 * s, 2) * 1.4) * 16 * s); sc(0.72 + q * 0.42); break; }
    case 'grain': { const q = fbm(x * 0.55 * s, y * 3, z * 9 * s, 4), l = 0.5 + 0.5 * Math.sin((z * 21 * s + q * 9)), k2 = noise(x * 2.4 * s, y * 9, z * 58 * s); sc(0.62 + q * 0.42 + l * 0.14 + (k2 - 0.5) * 0.26); break; }
    case 'planks': { const w = 0.34 / s, i = Math.floor(x / w), f = x / w - i, g = fbm(x * 9 * s + i * 5, i * 3.1, z * 1.6 * s, 3); sc((0.70 + h3(i, 3, 7) * 0.34) * (0.72 + g * 0.5) * (f < 0.035 || f > 0.965 ? 0.28 : 1)); break; }
    case 'brushed': sc(0.84 + 0.28 * noise(x * 3 * s, y * 90 * s, z * 3 * s)); break;
    case 'brick': { const a = Math.abs(nx) > 0.5 ? z : x, r = Math.floor(y / 0.16 * s), q = a / 0.42 * s + (r & 1) * 0.5, i = Math.floor(q), f = q - i, g = y / 0.16 * s - r; if (f < 0.045 || g < 0.11) to([0.30, 0.28, 0.27], 0.85); else sc(0.66 + h3(i, r, 5) * 0.55); break; }
    case 'paper': sc(0.93 + 0.1 * noise(x * 40, y * 40, z * 40)); break;
    case 'hide': { const a = fbm(x * 5 * s, y * 5 * s, z * 5 * s, 3), w = noise(x * 16 * s, y * 34 * s, z * 16 * s), c1 = noise(x * 24 * s, y * 24 * s, z * 24 * s); sc((0.66 + 0.5 * a) * (w < 0.3 ? 0.62 : 1) * (0.84 + 0.32 * c1)); const e = 0.04, g = noise(x * 14, y * 26 + e, z * 14) - noise(x * 14, y * 26 - e, z * 14); SF.ny -= g * 3.2; const l = Math.hypot(SF.nx, SF.ny, SF.nz) || 1; SF.nx /= l; SF.ny /= l; SF.nz /= l; break; }
    case 'cactus': { const r = Math.abs(((u * (m.count || 12)) % 1) - 0.5) * 2; sc((0.46 + 0.7 * sm(0.05, 0.85, r)) * (0.86 + 0.26 * noise(x * 9, y * 9, z * 9))); if (r > 0.86 && ((v * (m.len || 1) * 7) % 1) < 0.3) to([0.86, 0.80, 0.58], 0.8); const k = (0.5 - ((u * (m.count || 12)) % 1)) * 1.5, tx = -nz, tz = nx; SF.nx += tx * -k; SF.nz += tz * -k; const l = Math.hypot(SF.nx, SF.ny, SF.nz) || 1; SF.nx /= l; SF.ny /= l; SF.nz /= l; break; }
    // tent cloth: a weave, stitched seams with a shadow beside them, a worn hem, and at night the lamp inside showing through
    case 'canvas': { const q = u * 6, f = q - Math.floor(q), w = noise(x * 30, y * 30, z * 30), a = fbm(x * 2.4, y * 1.1, z * 2.4, 3); sc((0.86 + 0.26 * a + 0.10 * (w - 0.5)) * (f < 0.05 ? 0.66 : f < 0.13 ? 1.12 : 1) * (v < 0.05 ? 0.7 : 1)); if (m.lamp) { const l = Math.exp(-((v - 0.2) ** 2) * 7 - ((u - 0.62) ** 2) * 7); sc(0.46 + 0.95 * l); c[2] *= 0.8 + 0.4 * l; } break; }
    case 'speckle': sc(0.80 + 0.42 * noise(x * 30 * s, y * 30 * s, z * 30 * s)); break;
    case 'stripes': if (Math.floor((v || 0) * (m.count || 6)) & 1) to(m.color2, 1); break;
    case 'bark': { const r = (v * (m.count || 22)) % 1; sc(0.62 + 0.42 * sm(0, 0.55, r) + 0.2 * noise(x * 20, y * 20, z * 20)); break; }
    case 'leaf': sc(0.74 + 0.5 * noise(x * 7 * s, y * 7 * s, z * 7 * s)); break;
    case 'scutes': { if (m.shell) { const T2 = [[0, 0.42, 1], [0.42, 0.80, 8], [0.80, 1.01, 23]], t = v, a = u, R = t < 0.30 ? 0 : t < 0.77 ? 1 : 2, lo = [0, 0.30, 0.77][R], hi = [0.30, 0.77, 1.0][R], n = [5, 11, 24][R], q = a * n + (R === 1 ? 0.25 : 0), i = Math.floor(q), fx = Math.abs(q - i - 0.5) * 2, fy = Math.abs((t - lo) / (hi - lo) - 0.5) * 2, d = R ? Math.max(fx, fy) : Math.max(fx * sm(0.02, 0.2, t), t / 0.30), rg = Math.sin(d * 24) * 0.5 + 0.5, seam = sm(0.90, 0.97, d), wn = fbm(x * 3, y * 3, z * 3, 3); sc((0.72 + 0.44 * h3(i, R, 3)) * (0.86 + 0.20 * rg) * (0.7 + 0.6 * wn)); to([0.30, 0.25, 0.19], sm(0.5, 0.05, d) * 0.55); to([0.018, 0.015, 0.013], seam * 0.9); const b = (0.5 * sm(0.55, 0.92, d) + 0.10 * Math.cos(d * 24)), sx = q - i - 0.5 > 0 ? 1 : -1, th = a * Math.PI * 2; SF.nx += -Math.sin(th) * sx * b * (fx > fy ? 1 : 0.2); SF.nz += Math.cos(th) * sx * b * (fx > fy ? 1 : 0.2); SF.ny += ((t - lo) / (hi - lo) > 0.5 ? -1 : 1) * b * (fy >= fx ? 0.9 : 0.15); const l = Math.hypot(SF.nx, SF.ny, SF.nz) || 1; SF.nx /= l; SF.ny /= l; SF.nz /= l; break; } const a = u * 13, j = v * 3.6 + 0.35, R = Math.floor(j), n = [5, 9, 13, 26][Math.min(3, R)], q = u * n + (R & 1) * 0.5, i = Math.floor(q), fx = Math.abs(q - i - 0.5) * 2, fy = Math.abs(j - R - 0.5) * 2, d = Math.max(fx, fy), e = sm(0.93, 0.80, d); sc((0.42 + 0.58 * e) * (0.82 + 0.26 * Math.abs(Math.sin(d * 11))) * (0.86 + h3(i, R, 3) * 0.28)); break; }
    case 'flag': { const a = Math.atan2(u * 2, 1 - (1 - v) + 1e-5) / RAD; for (const [e, q] of FLAG) if (a < e) { c[0] = q[0]; c[1] = q[1]; c[2] = q[2]; break; } break; }
    case 'glass': break;
    case 'pine': { sc(0.55 + 0.75 * noise(x * 13, y * 13, z * 13)); if (m.snow) { const k = sm(0.18, 0.55, ny + (noise(x * 7, y * 7, z * 7) - 0.5) * 0.7) * m.snow; to([0.86, 0.90, 0.96], k); } break; }
    case 'blocks': { const so = m.soft ?? 1, sv = (v) => sc(1 + (v - 1) * so), a = Math.abs(nx) > Math.abs(nz) ? z : x, h = 0.17 / s, w = 0.40 / s, j = Math.floor(y / h), q = a / w + (j & 1) * 0.5 + h3(j, 1, 2) * 0.3, i = Math.floor(q), f = q - i, k = y / h - j; sv((0.70 + h3(i, j, 5) * 0.46) * (0.84 + 0.3 * noise(x * 9 * s, y * 9 * s, z * 9 * s))); if (Math.abs(ny) < 0.6 && (f < 0.05 || k < 0.10)) sv(0.48); break; }
    case 'shingle': { const a = Math.abs(nx) > Math.abs(nz) ? z : x, h = 0.09 / s, w = 0.13 / s, j = Math.floor(y / h), q = a / w + (j & 1) * 0.5, i = Math.floor(q); sc((0.66 + h3(i, j, 7) * 0.5) * (y / h - j < 0.22 ? 0.5 : 1)); break; }
    case 'beds': { const w = y * 3.1 + 1.1 * fbm(x * 0.5, 1, z * 0.5, 2), i = Math.floor(w), f = w - i, q = fbm(x * 2.2, y * 2.2, z * 2.2, 4), gr = noise(x * 22, y * 22, z * 22), k = h3(i, 3, 8), va = fbm(x * 2.4 + z * 2.4, y * 0.35, 2, 3); sc((0.72 + 0.5 * k) * (0.72 + 0.5 * q + 0.2 * (gr - 0.5)) * (1 - 0.42 * sm(0.82, 1, f))); if (noise(y * 11, 4, x * 0.6) > 0.7) sc(0.84); to([0.09, 0.045, 0.03], sm(0.58, 0.70, va) * sm(0.6, 0.1, ny) * 0.6); to([0.80, 0.56, 0.38], sm(0.45, 0.9, ny) * 0.35); const e = 0.05, a = fbm(x * 2.6 + e, y * 2.6, z * 2.6, 3) - fbm(x * 2.6 - e, y * 2.6, z * 2.6, 3), g = fbm(x * 2.6, y * 2.6 + e, z * 2.6, 3) - fbm(x * 2.6, y * 2.6 - e, z * 2.6, 3); SF.nx -= a * 3; SF.ny -= g * 3; const l = Math.hypot(SF.nx, SF.ny, SF.nz) || 1; SF.nx /= l; SF.ny /= l; SF.nz /= l; break; }
    case 'ice': { const q = fbm(x * 0.9 * s, y * 2.6 * s, z * 0.9 * s, 4), st = noise(x * 5 + z * 5, y * 0.7, z * 2), fi = noise(x * 13, y * 13, z * 13), cr = Math.abs(fbm(x * 0.7 + 4, y * 0.5, z * 0.7, 3) - 0.5); sc(0.80 + q * 0.3 + (st - 0.5) * 0.16 + (fi - 0.5) * 0.10); to([0.16, 0.50, 0.70], sm(0.54, 0.68, q) * 0.45 + sm(0.55, 0.05, y) * 0.35); to([0.05, 0.36, 0.58], sm(0.016, 0.004, cr) * 0.7); to([0.88, 0.93, 0.98], sm(0.30, 0.62, ny + (st - 0.5) * 0.4) * 0.92); const e = 0.05, a = fbm(x * 1.7 + e, y * 1.7, z * 1.7, 3) - fbm(x * 1.7 - e, y * 1.7, z * 1.7, 3), g = fbm(x * 1.7, y * 1.7 + e, z * 1.7, 3) - fbm(x * 1.7, y * 1.7 - e, z * 1.7, 3); SF.nx -= a * 2.2; SF.ny -= g * 2.2; const l = Math.hypot(SF.nx, SF.ny, SF.nz) || 1; SF.nx /= l; SF.ny /= l; SF.nz /= l; break; }
    case 'cells': { const f = (u * (m.count || 6)) % 1, k = (v * (m.count2 || 3)) % 1; if (f < 0.06 || k < 0.07) to([0.55, 0.60, 0.70], 0.75); else sc(0.8 + 0.4 * h3(Math.floor(u * (m.count || 6)), Math.floor(v * (m.count2 || 3)), 3)); break; }
    // a world from above: green and ochre land, pale shallows along the coasts, and weather in curls and bands
    case 'earth': { const L = (a, b, c) => fbm(a * 1.55 + 3.1 + (m.seed || 0), b * 1.55 + 1.2, c * 1.55 + 5.4, 6), a = L(nx, ny, nz), k = a > 0.515 ? 1 : 0; if (k) { const d = fbm(nx * 4 + 9, ny * 4, nz * 4, 3), dry = sm(0.46, 0.62, d) * sm(0.7, 0.2, Math.abs(ny)); to(m.color2, 1); to([0.42, 0.28, 0.13], dry); sc(0.7 + 0.6 * noise(nx * 17, ny * 17, nz * 17)); SF.r = 1; } else to([0.05, 0.3, 0.42], sm(0.485, 0.515, a) * 0.7);
      const w = fbm(nx * 2.2 + 1, ny * 2.2, nz * 2.2, 3) * 2.6, q = fbm(nx * 2.4 + Math.sin(w * 2.4) * 0.6, ny * 6.2 + w, nz * 2.4 + Math.cos(w * 2.4) * 0.6, 5), c = sm(0.53, 0.63, q); to([0.92, 0.94, 0.97], c); if (c > 0.2) SF.r = 1; if (Math.abs(ny) > 0.86) { const p = sm(0.88, 0.93, Math.abs(ny) + (a - 0.5) * 0.2); to([0.88, 0.92, 0.97], p); } break; }
    case 'rockball': { const a = fbm(nx * 2.2 + 4, ny * 5 + 1.5 * fbm(nx * 2, ny * 2, nz * 2, 2), nz * 2.2, 5), d = fbm(nx * 7, ny * 7, nz * 7, 3); to(m.color2, sm(0.42, 0.6, a)); sc(0.7 + 0.6 * d); break; }
    case 'land': { const a = fbm(nx * 1.7 + 3.1 + (m.seed || 0), ny * 1.7 + 1.2, nz * 1.7 + 5.4, 5), k = sm(0.50, 0.515, a); if (k > 0) { to(m.color2, k); sc(1 - k * 0.3 * noise(nx * 9, ny * 9, nz * 9)); SF.r = mix(m.rough, 0.85, k); } if (Math.abs(ny) > 0.90) to([0.8, 0.84, 0.9], sm(0.90, 0.94, Math.abs(ny) + (a - 0.5) * 0.2)); break; }
    case 'screen': { const [W, H] = [m.cols || 44, m.rows || 24], cx = Math.floor(u * W), cy = Math.floor((1 - v) * H), row = cy, ind = 2 + (Math.floor(h3(row >> 0, 9, m.seed || 1) * 4)) * 2, len = 6 + h3(row, 4, m.seed || 1) * (W * 0.62), on = row > 1 && row < H - 2 && row % 2 === 0 && cx >= ind && cx < ind + len && h3(cx, row, 2) > 0.14 && h3(row, 1, 8) > 0.16, k = h3(Math.floor((cx - ind) / 5), row, 11); const p = k < 0.30 ? [0.12, 0.95, 0.55] : k < 0.5 ? [0.95, 0.36, 0.62] : k < 0.62 ? [1, 0.75, 0.25] : [0.62, 0.72, 0.95]; if (on) { c[0] = p[0]; c[1] = p[1]; c[2] = p[2]; SF.e = m.glow * 1.5; } else SF.e = m.glow * 0.5; break; }
    case 'windows': { const a = Math.abs(nx) > 0.5 ? z : x, w = 0.22 / s, i = Math.floor(a / w), j = Math.floor(y / (0.26 / s)), f = a / w - i, g = y / (0.26 / s) - j; if (Math.abs(ny) < 0.5 && f > 0.22 && f < 0.78 && g > 0.25 && g < 0.75) { const on = h3(i, j, 21 + (m.seed || 0)) > (m.dark ?? 0.55); if (on) { c[0] = 1; c[1] = 0.72; c[2] = 0.36; SF.e = m.lit ?? 1.6; } else { sc(0.35); SF.r = 0.1; } } break; }
    case 'vents': { const g = (y * 26 * s) % 1; if (Math.abs(ny) < 0.5 && g < 0.42) sc(0.25); break; }
    case 'cloud': { sc(0.94 + 0.08 * noise(x * 2, y * 2, z * 2)); break; }
    default:
  }
  if (!(m.glow > 0) && !(m.clear > 0) && m.tex !== 'cloud') sc(0.95 + 0.1 * noise(x * 5.3 + 7, y * 5.3, z * 5.3));
  return SF;
};

// ---------- the surface at a hit: which way it faces and where on the shape it is ----------
export const NR = [0, 0, 0], UV = [0, 0];
export const normalAt = (W, dx, dy, dz) => { const o = HIT.tri * 9, N = W.bvh.N, T = W.bvh.T, w = 1 - HIT.u - HIT.v; let x = N[o] * w + N[o + 3] * HIT.u + N[o + 6] * HIT.v, y = N[o + 1] * w + N[o + 4] * HIT.u + N[o + 7] * HIT.v, z = N[o + 2] * w + N[o + 5] * HIT.u + N[o + 8] * HIT.v; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const gx = T[o + 4] * T[o + 8] - T[o + 5] * T[o + 7], gy = T[o + 5] * T[o + 6] - T[o + 3] * T[o + 8], gz = T[o + 3] * T[o + 7] - T[o + 4] * T[o + 6], f = gx * dx + gy * dy + gz * dz; if ((x * gx + y * gy + z * gz) * f > 0) { x = -x; y = -y; z = -z; } NR[0] = x; NR[1] = y; NR[2] = z; const U = W.bvh.U, u = HIT.tri * 6; UV[0] = U[u] * w + U[u + 2] * HIT.u + U[u + 4] * HIT.v; UV[1] = U[u + 1] * w + U[u + 3] * HIT.u + U[u + 5] * HIT.v; };

// ---------- the camera, framed for the picture's shape ----------
export function view(W, w, h, frame = {}) {
  const c = W.scene.camera || {}, from = c.from || [0, 1.4, 6], to = c.to || [0, 0.8, 0], f = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...f), F = f.map((v) => v / l), R = [-F[2], 0, F[0]], rl = Math.hypot(...R); R[0] /= rl; R[2] /= rl;
  const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]], k = 1 / Math.tan((c.fov || 34) * RAD / 2);
  return { w, h, from, F, R, U, k, zoom: frame.zoom ?? 1, cx: frame.x ?? 0.5, cy: frame.y ?? 0.5, unit: frame.unit || h };
}

// the picture at `z` screen pixels a cell, with the site's fine dark grid between the cells
export function paintCells(r, z = 3, grid = 0.38) { const W = r.w * z, H = r.h * z, d = new Uint8ClampedArray(W * H * 4), K = [2, 3, 10]; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = r.palette[r.index[((y / z) | 0) * r.w + ((x / z) | 0)]], n = z > 2 ? (x % z === 0) + (y % z === 0) : 0, k = (1 - grid) ** n, o = (y * W + x) * 4; for (let c = 0; c < 3; c++) d[o + c] = p[c] * k + K[c] * (1 - k); d[o + 3] = 255; } return { w: W, h: H, data: d }; }
