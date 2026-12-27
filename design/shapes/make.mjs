// Makes account/shapes.js: the outline of every country, small enough to sit beside a city's name, with what is needed to put
// a city on it. Only run again to change how they are drawn:
//
//   npm i world-atlas topojson-client i18n-iso-countries   (in any empty folder)
//   node design/shapes/make.mjs <that folder>/node_modules account/shapes.js
//
// The outlines are Natural Earth's, which are in the public domain, as packed by world-atlas (ISC licence).
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const [from, to] = process.argv.slice(2), need = createRequire(path.resolve(from, 'x.js')), W = JSON.parse(fs.readFileSync(path.join(from, 'world-atlas/countries-50m.json')));
const two = Object.fromEntries(need('i18n-iso-countries/codes.json').map(([a2, , n]) => [String(n).padStart(3, '0'), a2.toLowerCase()])), SIZE = 32, PAD = 2, R = Math.PI / 180, r1 = (x) => +x.toFixed(1), sig = (x) => +x.toPrecision(7);
const turn = (d) => ((d + 540) % 360) - 180;

const rings = (f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map((p) => p[0]); // no lakes: too small to see
// how big and where, in degrees made as wide as they are there
const about = (l) => { const x0 = l[0][0][0], xs = l.flat().map((p) => x0 + turn(p[0] - x0)), ys = l.flat().map((p) => p[1]), a = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], c = Math.cos(((a[1] + a[3]) / 2) * R); return { box: a, diag: Math.hypot((a[2] - a[0]) * c, a[3] - a[1]) }; };
const area = (r) => { const x0 = r[0][0]; let s = 0; for (let i = 0; i < r.length - 1; i++) s += turn(r[i][0] - x0) * r[i + 1][1] - turn(r[i + 1][0] - x0) * r[i][1]; return Math.abs(s / 2) * Math.cos(r[0][1] * R); };

// The country itself, then what lies too far from it to share a picture: Alaska, Hawaii, the Canaries. An island joins when what
// it adds is worth what it makes everything else shrink
const parts = (l) => {
  let left = l.map((r) => ({ r, a: area(r) })).sort((a, b) => b.a - a.a); const out = [];
  while (left.length && out.length < 5) {
    let mine = [left.shift()], a = 0, more = true; const a0 = mine[0].a, d0 = about([mine[0].r]).diag;
    while (more) { more = false; for (const p of [...left]) { const d = about([...mine.map((m) => m.r), p.r]).diag; if (d / d0 - 1 <= 0.12 + 1.1 * ((a + p.a) / a0)) { mine.push(p); a += p.a; left = left.filter((x) => x !== p); more = true; } } }
    out.push(mine.map((m) => m.r));
  }
  return out;
};
// Albers' conic, the one maps of single countries mostly use. x = tx + k * rho * sin(t), y = ty + k * rho * cos(t)
const frame = (l) => {
  const { box: [x0, y0, x1, y1] } = about(l), lon = turn((x0 + x1) / 2), h = y1 - y0; let a = y0 + h * 0.2, b = y0 + h * 0.8; if (Math.abs(Math.sin(a * R) + Math.sin(b * R)) < 0.17) a = b = (a + b < 0 ? -1 : 1) * 5;
  const n = (Math.sin(a * R) + Math.sin(b * R)) / 2, c = Math.cos(a * R) ** 2 + 2 * n * Math.sin(a * R), raw = ([x, y]) => { const q = Math.sqrt(Math.max(0, c - 2 * n * Math.sin(y * R))) / n, t = n * turn(x - lon) * R; return [q * Math.sin(t), q * Math.cos(t)]; };
  const P = l.map((r) => r.map(raw)), X = P.flat().map((p) => p[0]), Y = P.flat().map((p) => p[1]), L = Math.min(...X), T = Math.min(...Y), w = Math.max(...X) - L, g = Math.max(...Y) - T, k = (SIZE - 2 * PAD) / Math.max(w, g, 1e-6), tx = SIZE / 2 - k * (L + w / 2), ty = SIZE / 2 - k * (T + g / 2);
  return { p: [n, c, lon, k, tx, ty].map(sig).concat(r1((k * w) / 2), r1((k * g) / 2)), at: P.map((r) => r.map(([x, y]) => [tx + k * x, ty + k * y])) };
};
// fewer points, none of them missed at this size
const thin = (l, e) => { if (l.length < 3) return l; const [a, b] = [l[0], l.at(-1)], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); let far = 0, at = 0; for (let i = 1; i < l.length - 1; i++) { const d = len ? Math.abs(dy * (l[i][0] - a[0]) - dx * (l[i][1] - a[1])) / len : Math.hypot(l[i][0] - a[0], l[i][1] - a[1]); if (d > far) { far = d; at = i; } } return far <= e ? [a, b] : [...thin(l.slice(0, at + 1), e).slice(0, -1), ...thin(l.slice(at), e)]; };
const draw = (rs) => rs.map((r) => {
  const X = r.map((p) => p[0]), Y = r.map((p) => p[1]), w = Math.max(...X) - Math.min(...X), h = Math.max(...Y) - Math.min(...Y);
  return { r, big: w * h, w, h };
}).sort((a, b) => b.big - a.big).filter((x, i) => !i || (x.w > 1 || x.h > 1)).slice(0, 9).map(({ r }) => {
  // tenths of a unit, so there are no points to write
  const [[x0, y0], ...l] = thin(r, 0.35).slice(0, -1).map(([a, b]) => [Math.round(a * 10), Math.round(b * 10)]); let x = x0, y = y0, d = `M${x} ${y}l`;
  for (const [u, v] of l) { if (u === x && v === y) continue; d += `${u - x} ${v - y} `; x = u; y = v; } return d.trimEnd().replace(/ -/g, '-') + 'z';
}).join('');

const { feature } = need('topojson-client'), all = {}, most = {}, d3area = (f) => rings(f).reduce((n, r) => n + area(r), 0);
for (const f of feature(W, W.objects.countries).features) {
  const cc = f.properties.name === 'Kosovo' ? 'xk' : two[f.id]; if (!cc || cc === 'aq' || !f.geometry) continue;
  if ((most[cc] || 0) > d3area(f)) continue; most[cc] = d3area(f); // Australia comes twice: itself, and a reef
  all[cc] = parts(rings(f)).map((l) => { const x = frame(l); return [...x.p, draw(x.at)]; });
}
const code = Object.keys(all).sort().map((cc) => `${cc}:${JSON.stringify(all[cc])}`).join(',\n');
fs.writeFileSync(to, `// Every country's outline in a box of ${SIZE}, and how to put a place on it. Made by design/shapes/make.mjs from Natural Earth's map,\n// which is in the public domain. Each part: [n, c, longitude, k, tx, ty, half its width, half its height, path in tenths].\nwindow.BOTS_SHAPES = {\n${code}\n};\n`);
console.log(Object.keys(all).length, 'countries,', Math.round(fs.statSync(to).size / 1024) + ' KB');
