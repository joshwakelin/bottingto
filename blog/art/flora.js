// Trees and grass, drawn the way the hero draws its palms: leaf by leaf and blade by blade, again on every frame, so the
// wind goes through all of it. land.js says where a tree stands; the leaves themselves are laid out here, once a picture,
// as many as the size of the tree in cells asks for. Each carries its own light, so a frame only has to move them.
import { cl, mix, sm, cast } from './engine.js';
import { hash, vn, fb, project, tone, hazed } from './painter.js';
const TAU = Math.PI * 2, C = [0, 0, 0];

// how hard it blows at a place, 0 to 1: gusts that travel across the land
export const gust = (x, z, t) => { const a = vn(x * 0.16 - t * 0.62 + 40, z * 0.13 + 9), b = vn(x * 0.45 - t * 1.25, z * 0.4 - t * 0.2 + 70); return cl(a * 0.72 + b * 0.4 - 0.06); };

// ---------- laid out once ----------
// a leaf: x y z · colour r g b · how far the light turning on it goes · how much it gives to the wind · its beat · shape · slant
const N = 11;
const sink = (n) => { let A = new Float32Array(n * N), k = 0; return { put(...v) { if ((k + 1) * N > A.length) { const b = new Float32Array(A.length * 2); b.set(A); A = b; } A.set(v, k++ * N); }, done: () => ({ A: A.subarray(0, k * N), n: k }) }; };
const lit = (Q, c, nx, ny, nz, open, shade, v) => { // light on one leaf: sun, the sky above, and a little coming through from behind
  const S = Q.sun, A = Q.amb, d = nx * Q.dir[0] + ny * Q.dir[1] + nz * Q.dir[2], dl = Math.max(0, d) * open, tr = Math.max(0, -d) * open * 0.28, sk = (0.42 + 0.58 * Math.max(0, 0.35 + 0.65 * ny)) * shade;
  if (Q.pk) { const m = (0.3 * c[0] + 0.55 * c[1] + 0.15 * c[2]) * Q.pk, k = 1 - Q.pk; c = [c[0] * k + m * 0.8, c[1] * k + m * 0.98, c[2] * k + m * 1.3]; }
  C[0] = c[0] * v * (S[0] * (dl + tr * 1.2) + A[0] * sk); C[1] = c[1] * v * (S[1] * (dl + tr * 1.35) + A[1] * sk); C[2] = c[2] * v * (S[2] * (dl + tr * 0.5) + A[2] * sk); return C;
};
export function grow(W, V, B) {
  const Q = W.Q, S = Q.px, O = V.from, { w, h } = V, L = sink(4096), o = [0, 0, 0], sun = (x, y, z) => (cast(W.bvh, x, y, z, Q.dir[0], Q.dir[1], Q.dir[2], 60, true) ? 0.12 : 1);
  const seen = (p, r) => { const q = project(V, Q, p[0], p[1], p[2]); if (!q) return null; const m = r / S / q[2]; return q[0] < -m || q[0] > w + m || q[1] < -m || q[1] > h + m ? null : q; };
  const drop = (x, y, z, d, give, beat, shape, slant, twist) => { tone(C[0], C[1], C[2], o); hazed(W, o, x, z, d); L.put(x, y, z, o[0], o[1], o[2], twist, give, beat, shape, slant); };
  for (const t of W.crowns) {
    const k = t.k, mid = [t.at[0], t.at[1] + t.H * k * 0.55, t.at[2]], q = seen(mid, t.H * k * 0.8); if (!q) continue; const d = q[2], cell = S * d, sd = t.seed * 37 + 11, R = (i, j) => hash(i * 7 + sd, j * 13 + sd * 3), c = t.color;
    if (t.kind === 'pine') { // boughs in tiers, drooping, each a flat fan of needles that hangs a little; lit on top, dark inside
      const H = t.H * k, Wd = t.W * k, area = H * Wd / cell / cell, tiers = Math.max(6, Math.min(15, Math.round(6 + H / cell / 14))), needle = 0.13 * k / cell, each = needle < 1.5 ? 1 : needle < 3 ? 2 : needle < 6 ? 3.4 : 5.5, n = Math.min(9000, Math.round(area * 2.6 / each + 14)), open = sun(mid[0], t.at[1] + H * 1.02, mid[2]);
      for (let i = 0; i < n; i++) {
        const u = 1 - Math.sqrt(R(i, 1)) * 0.985, ti = Math.min(tiers - 1, Math.floor(u * tiers)), y0 = 0.13 + 0.85 * (ti + 0.35) / tiers, wide = Wd * Math.pow(1 - y0, 0.82) * (0.9 + 0.2 * R(ti, 5)), nb = 7 + (ti % 3), b = Math.floor(R(i, 2) * nb), ab = (b + 0.5 * (ti & 1) + 0.5 * (R(ti * 9 + b, 6) - 0.5)) / nb * TAU, len = wide * (0.72 + 0.42 * R(ti * 5 + b, 7)), s = Math.pow(R(i, 3), 0.62), side = (R(i, 4) * 2 - 1) * (1 - s * 0.8) * len * 0.42;
        const ca = Math.cos(ab), sa = Math.sin(ab), hang = R(i, 8) * 0.085 * k * (1 - 0.4 * s), x = t.at[0] + ca * s * len - sa * side, z = t.at[2] + sa * s * len + ca * side, y = t.at[1] + y0 * H + 0.10 * H / tiers - s * s * len * 0.30 + s * len * 0.05 - hang - Math.abs(side) * 0.18;
        const up = 0.55, nx = ca * 0.72 + (R(i, 9) - 0.5) * 0.5, nz = sa * 0.72 + (R(i, 10) - 0.5) * 0.5, nl = Math.hypot(nx, up, nz), out = 0.18 + 0.82 * s, under = hang / (0.085 * k), sideLit = sm(-0.6, 0.5, ca * Q.dir[0] + sa * Q.dir[2]), v = (0.72 + 0.56 * R(i, 11)) * (0.5 + 0.5 * out) * (1.12 - 0.5 * under);
        const white = t.snow && under < 0.62 && s > 0.12 && R(i, 12) < t.snow * (0.62 + 0.38 * (1 - under)); lit(Q, white ? SNOW : c, nx / nl, up / nl, nz / nl, open * sideLit * (0.25 + 0.75 * out) * (1 - 0.55 * under), 0.35 + 0.65 * out, white ? 0.92 + 0.1 * R(i, 13) : v);
        drop(x, y, z, d - (ca * (O[0] - t.at[0]) + sa * (O[2] - t.at[2])) / d * s * len * 0, 0.05 * (0.25 + y0) * k + 0.03 * s * k, R(ti * 3 + b, 14) * TAU, needle < 1.5 ? 1 : needle < 3 ? 2 : needle < 6 ? 6 : 7, ca * V.R[0] + sa * V.R[2] > 0 ? 1 : -1, white ? 0.05 : 0.16);
      }
      for (let i = 0; i < Math.ceil(0.12 * H / cell); i++) { lit(Q, c, 0, 0.8, 0.4, open, 1, 1); drop(t.at[0], t.at[1] + H * (0.95 + 0.07 * i / Math.ceil(0.12 * H / cell)), t.at[2], d, 0.06 * k, 0, 1, 1, 0.1); }
    } else if (t.kind === 'hedge') { // a clipped wall of leaves
      const leaf = 0.075 / cell, sh = leaf < 1.4 ? 1 : leaf < 2.4 ? 2 : 3, F = [[t.w, t.d, 0, 1, 0, t.H], [t.w, t.H / 2, 0, 0, 1], [t.w, t.H / 2, 0, 0, -1], [t.d, t.H / 2, 1, 0, 0], [t.d, t.H / 2, -1, 0, 0]]; F.forEach((f, fi) => { const n = Math.min(900, Math.round(f[0] * f[1] * 4 / cell / cell * 1.5 / sh)), NX = t.X[0] * f[2] + t.Z[0] * f[4], NZ = t.X[1] * f[2] + t.Z[1] * f[4]; if (fi && NX * (O[0] - t.at[0]) + NZ * (O[2] - t.at[2]) < 0) return; for (let i = 0; i < n; i++) { const a = R(i, fi + 1) * 2 - 1, c1 = R(i, fi + 9) * 2 - 1, u = fi === 0 ? a * t.w : f[2] ? f[2] * t.w : a * t.w, v2 = fi === 0 ? c1 * t.d : f[4] ? f[4] * t.d : a * t.d, y = fi === 0 ? t.H : (c1 + 1) / 2 * t.H, p = 0.03 * (R(i, 30) - 0.3), nx = NX + (R(i, 31) - 0.5) * 0.9, ny = f[3] + (R(i, 32) - 0.35) * 0.7, nz = NZ + (R(i, 33) - 0.5) * 0.9, l = Math.hypot(nx, ny, nz) || 1, x = t.at[0] + t.X[0] * u + t.Z[0] * v2 + NX * p, z = t.at[2] + t.X[1] * u + t.Z[1] * v2 + NZ * p, op = i % 6 ? drop.o : (drop.o = sun(x + NX * 0.02, t.at[1] + y + 0.03, z + NZ * 0.02)); lit(Q, c, nx / l, ny / l, nz / l, op, fi ? 0.35 + 0.5 * y / t.H : 1, 0.8 + 0.5 * R(i, 34)); drop(x, t.at[1] + y + (fi ? 0 : p), z, d, 0.012, i, sh, i & 1 ? 1 : -1, 0.14); } });
    } else { // heaps of leaves: each heap lit on top and dark beneath, the whole crown darker on the far side from the sun
      const cw = [0, 0, 0]; let rr = 0, tot = 0; for (const g of t.heaps) { for (let j = 0; j < 3; j++) cw[j] += g.p[j]; tot += g.r[0] * g.r[1]; } for (let j = 0; j < 3; j++) cw[j] /= t.heaps.length; for (const g of t.heaps) rr = Math.max(rr, Math.hypot(g.p[0] - cw[0], (g.p[1] - cw[1]) * 1.4, g.p[2] - cw[2]) + g.r[0]);
      const leaf = (t.leaf || 0.085) * k / cell, each = leaf < 1.4 ? 1 : leaf < 2.4 ? 2 : leaf < 3.6 ? 3 : leaf < 5.5 ? 6 : 9, shape = leaf < 1.4 ? 1 : leaf < 2.4 ? 2 : leaf < 3.6 ? 3 : leaf < 5.5 ? 4 : 5; let i = 0; const open = t.lit === undefined ? sun(t.at[0] + cw[0], t.at[1] + cw[1] + rr * 1.3, t.at[2] + cw[2]) : t.lit;
      t.heaps.forEach((g, gi) => {
        const n = Math.min(5200, Math.round(g.r[0] * g.r[1] * Math.PI * (g.full || 1) / cell / cell * 1.75 / each + 5)), hue = 0.9 + 0.2 * R(gi, 20);
        for (let j = 0; j < n; j++, i++) {
          const a = R(i, 1) * TAU, cy = R(i, 2) * 1.75 - 0.75, sy = Math.sqrt(Math.max(0, 1 - Math.min(1, cy * cy))), rad = 0.70 + 0.36 * Math.pow(R(i, 3), 0.7), nx = Math.cos(a) * sy, nz = Math.sin(a) * sy, x = g.p[0] + nx * g.r[0] * rad, y = g.p[1] + cy * g.r[1] * rad, z = g.p[2] + nz * g.r[2] * rad;
          const gx = (x - cw[0]) / rr, gy = (y - cw[1]) / rr, gz = (z - cw[2]) / rr, far = gx * Q.dir[0] + gy * Q.dir[1] + gz * Q.dir[2]; let ax = nx + (R(i, 4) - 0.5) * 0.9, ay = cy * 0.9 + 0.25 + (R(i, 5) - 0.5) * 0.7, az = nz + (R(i, 6) - 0.5) * 0.9; const al = Math.hypot(ax, ay, az) || 1; ax /= al; ay /= al; az /= al;
          const pit = sm(-0.75, 0.35, cy + 0.35 * (rad - 0.85) * 3), v = (0.78 + 0.46 * R(i, 7)) * hue, young = R(i, 8) < 0.16; lit(Q, young ? [c[0] * 1.5, c[1] * 1.25, c[2] * 0.9] : c, ax, ay, az, open * sm(-0.62, 0.42, far + 0.25 * cy) * (0.3 + 0.7 * pit), (0.34 + 0.66 * pit) * (0.62 + 0.38 * sm(-0.8, 0.4, gy)), v);
          drop(t.at[0] + x, t.at[1] + y, t.at[2] + z, d, (0.022 + 0.05 * cl((y + 0.2) / (t.H * k))) * k, a + gi, shape, R(i, 9) < 0.5 ? 1 : -1, young ? 0.3 : 0.18);
        }
      });
    }
  }
  return { ...L.done(), grass: meadow(W, V, B) };
}
const SNOW = [0.86, 0.9, 0.97];

// grass takes its colour from the ground it grows out of, so it lies in the same light and the same shadows
const G = 13; // root x y z · tall · lean · dark r g b · tip r g b · beat · flower
function meadow(W, V, B) {
  const Q = W.Q, S = Q.px, { w, h, from: O, F, R, U } = V, L = sink(2048), put = []; if (!B.m) return { A: new Float32Array(0), n: 0 }; const T = W.mats.map((m) => (m.tex === 'terrain' && m.lawn ? m.lawn : 0)); if (!T.some(Boolean)) return { A: new Float32Array(0), n: 0 };
  const out = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, l = B.k[i] === 1 ? T[B.m[i] | 0] : 0; if (!l) continue; const u = (x + 0.5 - V.cx * w) * S, v = -(y + 0.5 - V.cy * h) * S; let dx = F[0] + R[0] * u + U[0] * v, dy = F[1] + R[1] * u + U[1] * v, dz = F[2] + R[2] * u + U[2] * v; const e = 1 / Math.hypot(dx, dy, dz), t = B.z[i]; dx *= e; dy *= e; dz *= e; const X = O[0] + dx * t, Y = O[1] + dy * t, Z = O[2] + dz * t, patch = fb(X * 0.35 + 3, Z * 0.35, 3), r1 = hash(x * 3 + 1, y * 5 + 2), H = l.tall * (0.35 + 1.3 * sm(0.3, 0.72, patch)) * (0.55 + 0.75 * r1) * mix(0.34, 1, sm(W.size * 0.35, W.size * 0.95, Math.hypot(X, Z - 0.4))), cells = H / S / t; if (cells < 1.3) continue;
    if (hash(x + 17, y * 3) > Math.min(0.85, l.thick * 1.9 / (cells + 0.8))) continue; const r = B.c[i * 3], g = B.c[i * 3 + 1], b = B.c[i * 3 + 2], dim = 0.5 + 0.16 * hash(x, y + 5), q = hash(x * 5, y + 9), gold = q < 0.18 ? 1 : 0, up = 1.12 + 0.42 * hash(x + 7, y * 7), Y0 = 0.3 * r + 0.6 * g + 0.1 * b, sunny = sm(40, 120, Y0);
    let f = 0; if (l.bloom && cells > 3.2) { const pa = fb(X * 0.5 + 20, Z * 0.5 + 4, 2), k = hash(x * 11, y * 13); if (k < l.bloom * sm(0.44, 0.62, pa) * 0.4) f = 1 + Math.floor(hash(x, y * 17) * 4 * sm(0.2, 0.9, hash(Math.floor(X * 0.6), Math.floor(Z * 0.6)) + 0.35)); }
    out.push(X, Y, Z, H * (f ? 1.25 : 1), (hash(x * 9, y) - 0.5) * 0.9, r * dim, g * dim, b * dim, Math.min(255, r * up + (gold ? 30 : 8) * sunny), Math.min(255, g * up + (gold ? 20 : 10) * sunny), Math.min(255, b * up * (gold ? 0.8 : 1)), hash(x, y * 3) * TAU, f);
  }
  return { A: new Float32Array(out), n: out.length / G };
}
const BLOOM = [null, [244, 240, 226], [250, 206, 66], [226, 74, 58], [150, 120, 226]];

// ---------- every frame ----------
// cells to fill for each shape of leaf, as [across, down, brighter]
const SHAPE = [null, [[0, 0, 0]], [[0, 0, 0], [1, 0, 0]], [[0, 0, 0.1], [1, 0, 0], [0, 1, -0.16]], [[0, 0, 0.12], [1, 0, 0.06], [2, 0, 0], [0, 1, -0.05], [1, 1, -0.14], [2, 1, -0.22]], [[0, 0, 0.16], [1, 0, 0.1], [2, 0, 0.05], [-1, 1, 0.05], [0, 1, 0], [1, 1, -0.06], [2, 1, -0.12], [0, 2, -0.2], [1, 2, -0.26]], [[0, 0, 0.1], [1, 0, 0], [2, 1, -0.1]], [[0, 0, 0.12], [1, 0, 0.06], [2, 1, 0], [3, 1, -0.08], [4, 2, -0.2]]];
export function sweep(W, V, B, F, od, oc, t, mirror) {
  const Q = W.Q, { w, h, from: O } = V, f = V.F, r = V.R, u = V.U, S = 1 / Q.px, cx = V.cx * w, cy = V.cy * h, wx = 1, wz = 0.25;
  { const A = F.A; for (let i = 0, e = F.n * N; i < e; i += N) {
    const give = A[i + 7], beat = A[i + 8], x0 = A[i], z0 = A[i + 2], g = t === null ? 0.4 : gust(x0, z0, t), sw = give * ((g - 0.35) * 2.6 + 0.5 * Math.sin((t || 0) * 2.1 + beat) * (0.3 + g)), x = x0 + sw * wx - O[0], y = A[i + 1] - sw * sw * 0.4 - O[1], z = z0 + sw * wz - O[2], d = x * f[0] + y * f[1] + z * f[2]; if (d < 0.3) continue;
    const c = Math.round(cx + (x * r[0] + y * r[1] + z * r[2]) / d * S - 0.5), q = Math.round(cy - (x * u[0] + y * u[1] + z * u[2]) / d * S - 0.5); if (c < -5 || q < -4 || c > w + 5 || q > h + 4) continue; const dist = Math.hypot(x, y, z), turn = 1 + A[i + 6] * Math.sin((t || 0) * (2.6 + 0.4 * beat) + beat * 5) * (0.35 + 0.9 * g), sl = A[i + 10]; 
    for (const [a, b, k] of SHAPE[A[i + 9]]) { const X = c + a * sl, Y = q + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const o = Y * w + X; if (dist >= od[o] || dist >= B.z[o]) continue; od[o] = dist; const m = turn * (1 + k); oc[o * 3] = A[i + 3] * m; oc[o * 3 + 1] = A[i + 4] * m; oc[o * 3 + 2] = A[i + 5] * m; }
    if (mirror) { const y2 = -(A[i + 1] - sw * sw * 0.4) - O[1], d2 = x * f[0] + y2 * f[1] + z * f[2]; if (d2 < 0.3) continue; const X0 = Math.round(cx + (x * r[0] + y2 * r[1] + z * r[2]) / d2 * S - 0.5), Y0 = Math.round(cy - (x * u[0] + y2 * u[1] + z * u[2]) / d2 * S - 0.5); for (const [a, b, k] of SHAPE[A[i + 9]]) { const X = X0 + a * sl, Y = Y0 - b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const o = Y * w + X; if (B.k[o] !== 2 || dist >= mirror.z[o]) continue; mirror.z[o] = dist; const m = turn * (1 + k); mirror.c[o * 3] = A[i + 3] * m; mirror.c[o * 3 + 1] = A[i + 4] * m; mirror.c[o * 3 + 2] = A[i + 5] * m; } }
  } }
  const A = F.grass.A; for (let i = 0, e = F.grass.n * G; i < e; i += G) {
    const X = A[i], Y = A[i + 1], Z = A[i + 2], H = A[i + 3], g = t === null ? 0.4 : gust(X, Z, t), bend = 0.18 + A[i + 4] * 0.5 + (g - 0.3) * 1.15 + (t === null ? 0 : 0.10 * Math.sin(t * 5.2 + A[i + 11]) * (0.4 + g)), x = X - O[0], y = Y - O[1], z = Z - O[2], d = x * f[0] + y * f[1] + z * f[2]; if (d < 0.5) continue; const k = S / d, c0 = cx + (x * r[0] + y * r[1] + z * r[2]) * k - 0.5, r0 = cy - (x * u[0] + y * u[1] + z * u[2]) * k - 0.5, tall = H * k * (1 - 0.18 * bend * bend), push = H * k * bend * r[0], n = Math.max(1, Math.round(Math.max(tall, Math.abs(push)))), dist = Math.hypot(x, y, z) - 0.05 - d * 0.004, sheen = 1 + 0.42 * (g - 0.42);
    for (let j = 0; j <= n; j++) { const s = j / n, C0 = Math.round(c0 + push * s * s), R0 = Math.round(r0 - tall * s); if (C0 < 0 || R0 < 0 || C0 >= w || R0 >= h) continue; const o = R0 * w + C0; if (dist >= od[o] || dist >= B.z[o] + 0.3) continue; od[o] = dist; const m = 1 + (sheen - 1) * s; oc[o * 3] = mix(A[i + 5], A[i + 8], s) * m; oc[o * 3 + 1] = mix(A[i + 6], A[i + 9], s) * m; oc[o * 3 + 2] = mix(A[i + 7], A[i + 10], s) * m; }
    const fl = A[i + 12]; if (fl) { const b = BLOOM[fl], C0 = Math.round(c0 + push), R0 = Math.round(r0 - tall), big = k * 0.055 > 1.5 ? 2 : 1, lum = Math.min(1, (A[i + 9] + 40) / 190); for (let a = 0; a < big; a++) for (let q = 0; q < big; q++) { const X1 = C0 + a, Y1 = R0 - q; if (X1 < 0 || Y1 < 0 || X1 >= w || Y1 >= h) continue; const o = Y1 * w + X1; if (dist - 0.02 >= od[o] || dist >= B.z[o] + 0.3) continue; od[o] = dist - 0.02; const m = lum * (q ? 1 : 0.8); oc[o * 3] = b[0] * m; oc[o * 3 + 1] = b[1] * m; oc[o * 3 + 2] = b[2] * m; } }
  }
}
