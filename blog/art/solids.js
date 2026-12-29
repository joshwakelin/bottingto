// The shapes that things in a close-up are made of (studio.js paints them, props.js builds with them). A shape says how far a point is
// from it, in centimetres: x to the right, y up, z towards us. Each has a ball round it, so that most are never looked at.
export const TAU = Math.PI * 2, RAD = Math.PI / 180, cl = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], at = (a, r, z = 0) => [Math.cos(a) * r, Math.sin(a) * r, z];
// two directions across an axis
export const across = (ax, up) => { const A = unit(ax), U = unit(crs(up || (Math.abs(A[1]) < 0.9 ? Y : X), A)); return [A, U, crs(A, U)]; };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];

// a box with round edges: its middle, the way its length runs, the way its face looks, and half its length, width and thickness
export const box = (c, along, face, hx, hy, hz, r, m) => { const A = unit(along), B = unit(crs(face, A)), C = crs(A, B); return { c, R: Math.hypot(hx, hy, hz) + 0.05, m, X: A, Y: B, F: C, H: [hx, hy, hz], d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = Math.abs(p * A[0] + q * A[1] + s * A[2]) - hx + r, v = Math.abs(p * B[0] + q * B[1] + s * B[2]) - hy + r, w = Math.abs(p * C[0] + q * C[1] + s * C[2]) - hz + r, a = u > 0 ? u : 0, b = v > 0 ? v : 0, e = w > 0 ? w : 0; return Math.sqrt(a * a + b * b + e * e) + Math.min(0, Math.max(u, v, w)) - r; } }; };
// a round bar or a flat disc: its middle, the way it runs, how wide and half how long
export const pin = (c, ax, r, h, m, e = 0.12) => { const A = unit(ax); return { c, R: Math.hypot(r, h) + 0.05, m, X: A, disc: 1, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = p * A[0] + q * A[1] + s * A[2], v = Math.sqrt(Math.max(0, p * p + q * q + s * s - u * u)) - r + e, k = Math.abs(u) - h + e, a = v > 0 ? v : 0, b = k > 0 ? k : 0; return Math.min(0, Math.max(v, k)) + Math.sqrt(a * a + b * b) - e; } }; };
// a bar with round ends, which may be thicker at one of them
export const cone = (a, b, ra, rb, m) => { const ab = sub(b, a), L = dot(ab, ab) || 1e-6, c = mid(a, b); return { c, R: Math.sqrt(L) / 2 + Math.max(ra, rb) + 0.05, m, X: unit(ab), d: (x, y, z) => { const p = x - a[0], q = y - a[1], s = z - a[2], t = cl((p * ab[0] + q * ab[1] + s * ab[2]) / L), i = p - ab[0] * t, j = q - ab[1] * t, k = s - ab[2] * t; return (Math.sqrt(i * i + j * j + k * k) - ra - (rb - ra) * t) * 0.98; } }; };
export const ball = (c, r, m) => ({ c, R: r + 0.05, m, d: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r });
export const hoop = (c, ax, R, r, m) => { const A = unit(ax); return { c, R: R + r + 0.05, m, X: A, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = p * A[0] + q * A[1] + s * A[2], v = Math.sqrt(Math.max(0, p * p + q * q + s * s - u * u)) - R; return Math.sqrt(u * u + v * v) - r; } }; };
// a disc with ridges round its edge, to be gripped
export const ridged = (c, ax, r, h, n, deep, m, e = 0.12) => { const [A, U, V] = across(ax); return { c, R: Math.hypot(r, h) + 0.05, m, X: A, disc: 1, d: (x, y, z) => { const p = x - c[0], q = y - c[1], s = z - c[2], u = p * A[0] + q * A[1] + s * A[2], g = Math.atan2(p * V[0] + q * V[1] + s * V[2], p * U[0] + q * U[1] + s * U[2]), w = Math.sqrt(Math.max(0, p * p + q * q + s * s - u * u)), v = w - r + e + deep * sm(0.1, 0.55, Math.cos(g * n) * 0.5 + 0.5), k = Math.abs(u) - h + e, a = v > 0 ? v : 0, b = k > 0 ? k : 0; return (Math.min(0, Math.max(v, k)) + Math.sqrt(a * a + b * b) - e) * 0.72; } }; };
// a triangle with some depth, its point up: half as wide as its bottom, half as tall and half as deep
export const prism = (c, hx, hy, hz, m) => { const l = Math.hypot(2 * hy, hx), nx = (2 * hy) / l, ny = hx / l; return { c, R: Math.hypot(hx, hy, hz) + 0.05, m, d: (x, y, z) => { const q = y - c[1]; return Math.max(Math.abs(x - c[0]) * nx + (q - hy) * ny, -q - hy, Math.abs(z - c[2]) - hz); } }; };
// the same all the way round: a cone with a flat bottom and a sharp top
export const spire = (c, r, h, m) => { const l = Math.hypot(2 * h, r), nx = (2 * h) / l, ny = r / l; return { c, R: Math.hypot(r, h) + 0.05, m, d: (x, y, z) => { const q = y - c[1]; return Math.max(Math.hypot(x - c[0], z - c[2]) * nx + (q - h) * ny, -q - h); } }; };
export const tube = (pts, r, m) => pts.slice(1).map((p, i) => cone(pts[i], p, r, r, m));
// a curve through some points, for cables
export const curve = (pts, n = 6) => { const P = [pts[0], ...pts, pts.at(-1)], o = []; for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < n; k++) { const t = k / n, [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]]; o.push([0, 1, 2].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); } o.push(pts.at(-1)); return o; };
// some shapes somewhere else: turned by `yaw` (round y), `pitch` (round x) and `roll` (round z), in degrees, then moved
export const place = (P, { to = [0, 0, 0], yaw = 0, pitch = 0, roll = 0 } = {}) => {
  const [a, b, g] = [yaw * RAD, pitch * RAD, roll * RAD], ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const turn = ([x, y, z]) => { [x, y] = [x * cg - y * sg, x * sg + y * cg]; [y, z] = [y * cb - z * sb, y * sb + z * cb]; return [x * ca + z * sa, y, -x * sa + z * ca]; }, [E, F, G] = [turn(X), turn(Y), turn(Z)];
  return P.map((p) => ({ ...p, H: p.H, c: add(turn(p.c), to), X: p.X && turn(p.X), Y: p.Y && turn(p.Y), F: p.F && turn(p.F), d: (x, y, z) => { x -= to[0]; y -= to[1]; z -= to[2]; return p.d(x * E[0] + y * E[1] + z * E[2], x * F[0] + y * F[1] + z * F[2], x * G[0] + y * G[1] + z * G[2]); } }));
};
// many things at once: the parts of each are kept together under one ball, so that a crowd is as quick to look through as a few
export const together = (P) => { const c = [0, 1, 2].map((i) => P.reduce((s, p) => s + p.c[i], 0) / P.length), g = { c, R: Math.max(...P.map((p) => Math.hypot(p.c[0] - c[0], p.c[1] - c[1], p.c[2] - c[2]) + p.R)) }; g.P = P; for (const p of P) p.of = g; return P; };
// everything in a place moved at once, or each thing on its own when `how` is a function of where it stands
export const moved = (P, how) => { const G = new Map(), out = []; for (const p of P) if (p.of) { if (!G.has(p.of)) G.set(p.of, []); G.get(p.of).push(p); } else out.push(...place([p], typeof how === 'function' ? how(p.c) : how)); for (const [g, L] of G) out.push(...together(place(L, typeof how === 'function' ? how(g.c) : how))); return out; };
