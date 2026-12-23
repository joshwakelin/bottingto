// Makes a painted cover live, the way the homepage's hero is: drawn again and again in its own colours for as long as it is
// looked at, never a loop. Only what would move is worked out again: ripples and what they mirror, waves on the sand, clouds,
// stars, the northern lights, every leaf and blade of grass, flames, flags, sails, wings and things afloat.
import { Model, tree, refit, cast, HIT } from './engine.js';
import { cell, moved, afresh, back, wave, star, heavens, cloud, drift, over, inked, beat, project, hash, vn, setup } from './painter.js';
export const FPS = 15, TURN = 6; // the hero's own rate; a sail or a wheel takes six seconds, or a simple part of it, to come round
const TAU = Math.PI * 2;

// the scene again: 1 without its moving parts, 2 only those, at a moment
const again = (W, build, mode, when = 0) => { const m = new Model(); m.mats = W.mats; m.key = W.key; m.mode = mode; m.mute = mode === 2; m.when = when; if (mode === 2) m.alive = W.alive; build(m, W.scene); return m; };
const see = (W, t) => { const Q = W.Q; for (let i = Q.see.length; i < W.mats.length; i++) { const m = W.mats[i]; Q.see[i] = m.clear > 0 || m.glow > 0 || m.tex === 'cloud' ? 1 : 0; Q.hid[i] = m.ghost ? 1 : 0; } t.see = Q.see; t.hid = Q.hid; return t; };
// what stands still and what moves in one tree, where the moving side can be swapped without building the rest again
const joined = (A, room) => {
  const cap = Math.max(64, room), n = A.used + cap * 2 + 4, J = { nb: new Float32Array(n * 6), ni: new Int32Array(n * 2), T: new Float32Array((A.n + cap) * 9), N: new Float32Array((A.n + cap) * 9), U: new Float32Array((A.n + cap) * 6), M: new Uint16Array(A.n + cap), n: 1, cap, first: A.n };
  for (const k of ['T', 'N', 'U', 'M']) J[k].set(A[k]); const slot = (d, from, i, up, off) => { for (let k = 0; k < 6; k++) J.nb[d * 6 + k] = from.nb[i * 6 + k]; const a = from.ni[i * 2], c = from.ni[i * 2 + 1]; J.ni[d * 2] = c < 0 ? a + up : a + off; J.ni[d * 2 + 1] = c; };
  if (A.n) for (let i = 0; i < A.used; i++) slot(i ? i + 2 : 1, A, i, 2, 0); else { for (let k = 0; k < 3; k++) { J.nb[6 + k] = 1e30; J.nb[9 + k] = -1e30; } J.ni[2] = 0; J.ni[3] = 0; }
  J.ni[0] = 1; J.ni[1] = -1; const at = A.used + 1;
  J.put = (D) => { if (D.n > cap) return false; for (const [k, m] of [['T', 9], ['N', 9], ['U', 6], ['M', 1]]) J[k].set(D[k], A.n * m); for (let i = 0; i < D.used; i++) slot(i ? i + at : 2, D, i, at, A.n); for (let k = 0; k < 3; k++) { J.nb[k] = Math.min(J.nb[6 + k], J.nb[12 + k]); J.nb[3 + k] = Math.max(J.nb[9 + k], J.nb[15 + k]); } return true; }; return J;
};
const only = (m, part) => { const o = { P: [], N: [], U: [], M: [] }; for (let i = 0; i < m.M.length; i++) if (m.G[i] === part) { for (let k = 0; k < 9; k++) { o.P.push(m.P[i * 9 + k]); o.N.push(m.N[i * 9 + k]); } for (let k = 0; k < 6; k++) o.U.push(m.U[i * 6 + k]); o.M.push(m.M[i]); } return o; };

// reel(...).draw(t) gives the picture as it is `t` seconds in, as cells into the still's palette. B is what trace() painted,
// before develop(). Wind, water, sky and light run on without ever coming round again; only a machine's own turning repeats.
export function reel(W, V, B, palette, build) {
  if (!W.Q || W.Q.V !== V) setup(W, V); const Q = W.Q, { w, h } = V, n = w * h, base = { c: B.c.slice(), z: B.z.slice(), k: B.k.slice(), m: B.m.slice() }, now = { c: new Float32Array(n * 3), z: new Float32Array(n), k: new Float32Array(n), m: base.m }, one = { c: new Float32Array(n * 3), z: new Float32Array(n), k: new Float32Array(n) }, o = [0, 0, 0], o2 = [0, 0, 0], F = V.F, S = Q.px;
  const look = (x, y, d) => { const u = (x + 0.5 - V.cx * w) * S, v = -(y + 0.5 - V.cy * h) * S; for (let k = 0; k < 3; k++) d[k] = F[k] + V.R[k] * u + V.U[k] * v; const l = 1 / Math.hypot(d[0], d[1], d[2]); d[0] *= l; d[1] *= l; d[2] *= l; return d; }, D = [0, 0, 0];

  // ---- the parts that move, and the picture without them
  const stamp = new Uint32Array(n); let mark = 0, still = null, J = null, all = null, W0 = W, W1 = null, W2 = null, sunny = null;
  const under = (m) => { mark++; const L = []; for (let i = 0; i < m.M.length; i++) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, ok = true; for (let k = 0; k < 3; k++) { const q = project(V, Q, m.P[i * 9 + k * 3], m.P[i * 9 + k * 3 + 1], m.P[i * 9 + k * 3 + 2]); if (!q) { ok = false; break; } x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } if (!ok) continue; x0 = Math.max(0, Math.floor(x0 - 0.5)); x1 = Math.min(w - 1, Math.ceil(x1 + 0.5)); y0 = Math.max(0, Math.floor(y0 - 0.5)); y1 = Math.min(h - 1, Math.ceil(y1 + 0.5)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = y * w + x; if (stamp[c] !== mark) { stamp[c] = mark; L.push(c); } } } return L; };
  const wet = new Map(); W.wet = null;
  if (W.parts) {
    still = see(W, tree(again(W, build, 1))); const m0 = again(W, build, 2, 0), t0 = see(W, tree(m0)), room = Math.ceil(m0.M.length * 1.1) + 64;
    J = see(W, joined(still, room)); all = see(W, joined(still, room)); all.put(t0); W0 = { ...W, bvh: still, deep: { ...W, bvh: all } }; W1 = { ...W, bvh: J, first: still.n }; W2 = { ...W, bvh: all };
    // where a moving thing stands or throws its shadow in the still picture, paint what is behind it
    const go = (c) => { cell(W0, V, base, c % w, (c / w) | 0); }; under(m0).forEach(go);
    // cells the sun reaches, and could be kept from by something that moves
    const b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const f of [0, 0.25, 0.5, 0.75]) { const m = f ? again(W, build, 2, f * (W.long || 1)) : m0, q = m.bounds(); for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], q[k] - 0.12); b[k + 3] = Math.max(b[k + 3], q[k + 3] + 0.12); } }
    const s = Q.dir, box = (x, y, z) => { let lo = 0, hi = 400; const P = [x, y, z]; for (let k = 0; k < 3; k++) { let a = (b[k] - P[k]) / (s[k] || 1e-9), c = (b[k + 3] - P[k]) / (s[k] || 1e-9); if (a > c) [a, c] = [c, a]; if (a > lo) lo = a; if (c < hi) hi = c; } return lo <= hi; };
    sunny = []; if (Math.max(...Q.sun) > 0.2) for (let c = 0; c < n; c++) { if (base.k[c] !== 1 && base.k[c] !== 3) continue; look(c % w, (c / w) | 0, D); const z = base.z[c]; if (z > 120) continue; const x = V.from[0] + D[0] * z, y = V.from[1] + D[1] * z, q = V.from[2] + D[2] * z; if (box(x, y, q)) sunny.push([c, x + s[0] * 0.02 - D[0] * 0.012, y + s[1] * 0.02 - D[1] * 0.012, q + s[2] * 0.02 - D[2] * 0.012]); }
    const hid = shade(t0); hid.forEach(go);
  }
  function shade(t) { const L = []; for (const [c, x, y, z] of sunny) if (castAny(t, x, y, z, Q.dir)) L.push(c); return L; }

  // ---- water: every cell of it, and which of them mirror something
  const deep = W0.deep || W, live = []; { const keep = new Array(n), R = { ...W0, wet: keep, deep }; for (let c = 0; c < n; c++) if (base.k[c] === 2) { cell(R, V, base, c % w, (c / w) | 0); if (base.k[c] === 2 && keep[c]) wet.set(c, keep[c]); } }
  for (const [c, q] of wet) { const sky = q.hit ? null : [q.r0, q.r1, q.r2]; let hit = q.hit; if (sky) q.sky = sky; if (!hit) for (const p of [0.15, 0.4, 0.65, 0.9]) { back(deep, q, p); if (q.hit) { hit = true; break; } } if (hit) { live.push(q); } back(deep, q, 0); }

  // ---- stars, and the clouds on a strip that slides past behind everything
  const dots = [], sky = [], clear = new Float32Array(n * 3), M = 34, strip = drift(Q, look, w, h, M), over1 = new Float32Array(n * 3); let slid = null; for (let c = 0; c < n; c++) if (base.k[c] === 0) {
    const x = c % w, y = (c / w) | 0; look(x, y, D); if (strip) { let hit = false; for (let s = 0; s <= 2 * M && !hit; s += 2) hit = strip.A[y * strip.L + x + s] > 0; if (hit) { sky.push(c); Q.bare = true; heavens(Q, D[0], D[1], D[2], x, y, o, false); Q.bare = false; clear[c * 3] = o[0]; clear[c * 3 + 1] = o[1]; clear[c * 3 + 2] = o[2]; } }
    if (Q.M.stars && D[1] > 0 && !cloud(Q, x, y, o2)) { o[0] = o[1] = o[2] = 0; const m = star(Q, D[1], x, y, o, 1); if (m > 8 && hash(x + 31, y + 7) < 0.7) dots.push([c, o[0], o[1], o[2], 1 + Math.floor(hash(x, y + 11) * 4), hash(x + 3, y) * TAU, 0.25 + 0.4 * hash(x, y + 5)]); }
  }
  // ---- the last of each wave, running up the sand and sinking in
  const wash = []; if (Q.g.kind === 'beach') for (let c = 0; c < n; c++) if (base.k[c] === 3 && base.m[c] < 1.9) { look(c % w, (c / w) | 0, D); const z = base.z[c]; wash.push([c, base.m[c], V.from[2] + D[2] * z, vn(c % w * 0.21, (c / w | 0) * 0.5), V.from[0] + D[0] * z]); }

  // ---- ground lit by a flame, which brightens and dims with it
  const lit = []; if (Q.level < 0.55) for (const L of W.lights) { if (!['fire', 'burn', 'glow', 'lava'].includes(L.beat)) continue; const lum = Q.level * 0.6 + 0.02, power = L.power * (0.2126 * L.color[0] + 0.7152 * L.color[1] + 0.0722 * L.color[2]); for (let c = 0; c < n; c++) { if (base.k[c] !== 1 && base.k[c] !== 3) continue; look(c % w, (c / w) | 0, D); const z = base.z[c], x = L.at[0] - V.from[0] - D[0] * z, y = L.at[1] - V.from[1] - D[1] * z, q = L.at[2] - V.from[2] - D[2] * z, d = x * x + y * y + q * q, e = power * 0.5 / (d + 0.05), k = e / (e + lum); if (k > 0.12 && base.c[c * 3] > 14) lit.push([c, k * 0.55, L.beat]); } }

  // ---- what the wind and the fires carry: sand, snow, autumn leaves, embers. All of it is in the air only between one start of the loop and the next
  const specks = [], wind = hash(Q.seed, 71) > 0.5 ? 1 : -1, land = W.land, dry = !W.scene.ground || W.scene.ground.kind === 'none', H = (i, k) => hash(i * 7 + 3 + Q.seed, k * 13 + 5), floor = W0.bvh;
  const ground = (x, z) => (cast(floor, x, 3.2, z, 0, -1, 0, 12) && HIT.t > 2 ? 3.2 - HIT.t : null), side = (a, d) => [V.from[0] + F[0] * d + V.R[0] * a, V.from[2] + F[2] * d + V.R[2] * a];
  if (dry && ['dunes', 'mesa', 'alps'].includes(land)) for (let i = 0; i < 150; i++) { const d = 2.6 + 11 * H(i, 1) ** 1.4, wide = d * w * S * 0.62, a = (H(i, 2) * 2 - 1) * wide, way = wind * (2.2 + 2.4 * H(i, 3)), lift = 0.02 + (H(i, 9) < 0.35 ? 1.1 : 0.24) * H(i, 4) ** 2, path = []; for (let k = 0; k <= 8; k++) { const [x, z] = side(a + way * (k / 8 - 0.5), d + 0.4 * (k / 8 - 0.5)), y = ground(x, z); path.push(y === null || y > 1.6 ? null : [x, y + lift, z]); } const life = 0.24 + 0.14 * H(i, 5); specks.push({ kind: 'dust', path, t: 0.03 + (0.93 - life) * H(i, 6), life, a: 0.6 + 0.35 * H(i, 7), len: 0.10 + 0.08 * H(i, 8) }); }
  if (dry && (W.scene.things || []).some((t) => t && t.kind === 'land' && t.tree === 'autumn')) for (let i = 0; i < 26; i++) { const d = 3 + 8 * H(i, 1), wide = d * w * S * 0.62, a = (H(i, 2) * 2 - 1) * wide, life = 0.5 + 0.2 * H(i, 5), y0 = 1.3 + 2.2 * H(i, 3), path = []; for (let k = 0; k <= 16; k++) { const u = k / 16, [x, z] = side(a + wind * (u - 0.3) * (1.6 + H(i, 4)) + 0.12 * Math.sin(u * 17 + i), d), g = ground(x, z) || 0; path.push([x, Math.max(g + 0.04, y0 * (1 - u) ** 0.8 + g + 0.05 * Math.sin(u * 22 + i * 2)), z]); } specks.push({ kind: 'leaf', path, t: 0.02 + (0.95 - life) * H(i, 6), life, a: 1, c: [[0.62, 0.16, 0.05], [0.72, 0.34, 0.06], [0.5, 0.09, 0.05], [0.74, 0.5, 0.12]][i % 4] }); }
  W.lights.forEach((L, j) => { if (L.beat !== 'fire' && L.beat !== 'lava') return; const s = Math.sqrt(L.power / 5), n = L.beat === 'lava' ? 26 : 13; for (let i = 0; i < n; i++) { const q = i + j * 40, life = 0.2 + 0.16 * H(q, 5), path = [], g = H(q, 2) * TAU, r = (L.beat === 'lava' ? 0.5 : 0.14) * s; for (let k = 0; k <= 8; k++) { const u = k / 8; path.push([L.at[0] + Math.cos(g) * r * (1 + u) + wind * 0.5 * s * u * u + 0.07 * s * Math.sin(u * 9 + q), L.at[1] + (0.1 + (L.beat === 'lava' ? (2.2 + H(q, 3)) * (u * 1.9 - 1.3 * u * u) : 1.5 * u * (0.6 + 0.5 * H(q, 3)))) * s, L.at[2] + Math.sin(g) * r]); } specks.push({ kind: 'ember', path, t: 0.02 + (0.95 - life) * H(q, 6), life, a: 1 }); } });
  const hue = [0, 0, 0], tint = Q.level > 0.6 ? [150, 196, 196] : Q.M.sky[1][1]; { const g = []; for (const q of specks) if (q.kind === 'dust') for (const p of q.path) { const c = p && project(V, Q, p[0], p[1], p[2]); if (!c) continue; const x = c[0] | 0, y = c[1] | 0, i = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && base.k[i] === 1 && Math.abs(base.z[i] - c[2]) < 1) g.push([base.c[i * 3], base.c[i * 3 + 1], base.c[i * 3 + 2]]); } g.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]); const top = g.slice(0, Math.max(1, g.length >> 2)); for (const c of top) for (let k = 0; k < 3; k++) hue[k] += c[k] / top.length; for (let k = 0; k < 3; k++) hue[k] = hue[k] * 1.14 + (land === 'alps' ? 34 : 22); }
  const along = (P, u) => { const s = Math.max(0, Math.min(0.9999, u)) * (P.length - 1), i = s | 0, f = s - i, a = P[i], b = P[i + 1]; return a && b && [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
  const dot = (x, y, z, c, a) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= w || y >= h) return; const i = y * w + x; if (z > now.z[i] + 0.12) return; for (let k = 0; k < 3; k++) now.c[i * 3 + k] += (c[k] - now.c[i * 3 + k]) * a; };
  const speck = (q, p) => { const u = (p - q.t) / q.life; if (u <= 0 || u >= 1) return; const m = along(q.path, u); if (!m) return; const s = project(V, Q, m[0], m[1], m[2]); if (!s) return;
    if (q.kind === 'dust') { const b = along(q.path, u - q.len), e = b && project(V, Q, b[0], b[1], b[2]); if (!e) return; const n = Math.max(1, Math.min(14, Math.round(Math.hypot(s[0] - e[0], s[1] - e[1])))), a = q.a * Math.sin(Math.PI * u); for (let i = 0; i <= n; i++) dot(s[0] + (e[0] - s[0]) * i / n, s[1] + (e[1] - s[1]) * i / n, s[2], hue, a * (1 - i / (n + 1))); }
    else if (q.kind === 'leaf') { const k = Math.sin(u * 31 + q.t * 90), lit = 0.55 + 0.45 * k, C = [0, 1, 2].map((i) => q.c[i] * (Q.sun[i] * lit * 0.8 + Q.amb[i])), c = C.map((v) => 255 * Math.min(1, v / (v + 0.35) * 1.35) ** 0.8), a = Math.min(1, u * 6, (1 - u) * 5); dot(s[0], s[1], s[2], c, a); if (1 / S / s[2] * 0.05 > 1.2 || k > 0.3) dot(s[0] + 1, s[1], s[2], c, a * 0.9); }
    else { const a = Math.min(1, (1 - u) * 1.8) * (Math.sin(u * 40 + q.t * 77) > -0.55 ? 1 : 0.25); dot(s[0], s[1], s[2], [255, 190 - 90 * u, 92 - 60 * u], a); } };

  let first = null, tick = 0; const own = new Map(), seen = new Map(), dark = new Map(), zed = new Float32Array(n), foam = Q.level > 0.6 ? [250, 252, 250] : Q.M.sky[0][1].map((v) => v * 0.5 + 255 * (0.18 + 0.4 * Math.min(1, Q.level))), LONG = FPS * TURN * (W.long || 1);
  // the moving parts at a moment, each with its shadow. Working out a new pose costs several frames' time, so the first time
  // round only every other step is new; the steps between are filled in the next time, and from then on all of them are to hand. Where
  // many things move at once, one takes its new pose in a frame and the others keep theirs until their own turn
  const turns = new Array(LONG), held = new Map(); let skip = true, whole = true;
  function posed(m) {
    const done = [], ids = [...m.poses.keys()], from = tick % Math.max(1, ids.length); let made = 0; whole = true; for (const id of [...ids.slice(from), ...ids.slice(0, from)]) {
      const pose = m.poses[id]; if (!pose) continue; const key = id + '|' + pose; let r = seen.get(key); if (!r && made && held.has(id)) { r = held.get(id); whole = false; } if (!r) { made++; const g = only(m, id); if (!g.M.length) continue; const t = see(W, refit(own.get(id), g)); if (!own.has(id)) own.set(id, t); r = { c: [], v: [], z: [], s: sunny.length ? shade(t) : [] }; afresh();
        if (J.put(t)) for (const c of under(g)) if (moved(W1, t, V, one, c % w, (c / w) | 0, base)) { r.c.push(c); r.z.push(one.z[c]); r.v.push(one.c[c * 3], one.c[c * 3 + 1], one.c[c * 3 + 2]); } r = { c: Int32Array.from(r.c), z: Float32Array.from(r.z), v: Float32Array.from(r.v), s: Int32Array.from(r.s) }; seen.set(key, r); }
      held.set(id, r); done.push(r);
    } return done;
  }
  function draw(t) {
    const p = t / TURN, X = now.c; now.c.set(base.c); now.z.set(base.z); now.k.set(base.k); let m = null, done = null; const f = Math.floor(t * FPS + 1e-6) % LONG, mirror = live.length && !(tick & 1);
    if (W.parts) { done = turns[f] || (!skip && turns[f ? f - 1 : LONG - 1]) || null; skip = !skip; if (!done || mirror) m = again(W, build, 2, f / (FPS * TURN)); if (!done) { skip = false; done = posed(m); if (whole) turns[f] = done; } }
    // water: the ripples every time, what they mirror every other
    if (mirror) { if (m) all.put(see(W, first = refit(first, m))); const half = (tick >> 1) & 1; for (let i = half; i < live.length; i += 2) back(deep, live[i], p); } tick++;
    for (const [c, q] of wet) { wave(W, q, p, o); X[c * 3] = o[0]; X[c * 3 + 1] = o[1]; X[c * 3 + 2] = o[2]; }
    for (const [c, s, z, g, x] of wash) { const a = t * 0.82 + 1.1 * Math.sin(z * 0.16 + 0.4), up = Math.sin(a), run = 0.34 + 0.62 * Math.max(-0.4, up) + 0.16 * Math.sin(z * 0.9 + a * 0.3) + 0.10 * (vn(z * 2.1, a * 0.12) - 0.5), i = c * 3; if (s < run) { const e = run - s, k = 0.30 + 0.34 * Math.min(1, e * 1.1), l = Math.max(0, 1 - e / (up > 0 && Math.cos(a) > 0 ? 0.16 : 0.09)), lace = l * 0.92 + (vn(x * 5 + a, z * 3) > 0.63 && e < 0.9 ? 0.34 * (1 - e) : 0); for (let j = 0; j < 3; j++) { const v = X[i + j] * (1 - k) + tint[j] * k; X[i + j] = v + (foam[j] - v) * Math.min(0.95, lace); } } else if (s < run + 0.5) { const k = 1 - 0.13 * (1 - (s - run) / 0.5); X[i] *= k; X[i + 1] *= k; X[i + 2] *= k; } }
    // sky
    if (strip) { const s = M - Math.round(M * 0.8 * Math.sin(p * TAU / 52)); if (s !== slid) { slid = s; for (const c of sky) { const x = c % w, y = (c / w) | 0, i = c * 3, j = y * strip.L + x + s, a = strip.A[j]; for (let k = 0; k < 3; k++) over1[i + k] = clear[i + k] + (strip.C[j * 3 + k] - clear[i + k]) * a; } } for (const c of sky) { const i = c * 3; X[i] = over1[i]; X[i + 1] = over1[i + 1]; X[i + 2] = over1[i + 2]; } }
    for (const [c, r, g, b, k, ph, a] of dots) { const v = Math.max(-0.85, a * Math.sin(TAU * k * p + ph) - a * 0.4), i = c * 3; X[i] += r * v; X[i + 1] += g * v; X[i + 2] += b * v; }
    for (const [c, k, kind] of lit) { const v = 1 + k * (beat(kind, p) - 1), i = c * 3; X[i] *= v; X[i + 1] *= v; X[i + 2] *= v; }
    if (done) { // shadows first, then the things themselves, nearest on top
      zed.fill(1e9);
      for (const r of done) for (const c of r.s) { let d = dark.get(c); if (!d) { Q.dim = true; cell(W0, V, one, c % w, (c / w) | 0); Q.dim = false; d = [one.c[c * 3], one.c[c * 3 + 1], one.c[c * 3 + 2]]; dark.set(c, d); } X[c * 3] = d[0]; X[c * 3 + 1] = d[1]; X[c * 3 + 2] = d[2]; }
      for (const r of done) for (let i = 0; i < r.c.length; i++) { const c = r.c[i]; if (r.z[i] >= zed[c]) continue; zed[c] = r.z[i]; now.z[c] = r.z[i]; now.k[c] = 1; X[c * 3] = r.v[i * 3]; X[c * 3 + 1] = r.v[i * 3 + 1]; X[c * 3 + 2] = r.v[i * 3 + 2]; }
    }
    over(W, V, now, p); for (const q of specks) speck(q, p % 1); return inked(W, V, X, palette);
  }
  return { draw, info: { water: wet.size, live: live.length, sky: sky.length, dots: dots.length, lit: lit.length, sunny: sunny ? sunny.length : 0, wash: wash.length, seen } };
}
const castAny = (t, x, y, z, d) => cast(t, x, y, z, d[0], d[1], d[2], 400, true);
