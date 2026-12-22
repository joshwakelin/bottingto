// Draws the default pictures for people who have not chosen one: node blog/art/people.mjs. Sixteen cells across, one figure
// in six skies from the homepage; a username always gets the same one (face() in ../pages.js).
import fs from 'node:fs'; import { fileURLToPath } from 'node:url'; import { png } from './png.js'; import { INK } from './ink.js';
const OUT = fileURLToPath(new URL('../people/', import.meta.url)), N = 16, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// sky from top to bottom, then the figure: its shade, its body, the side the light is on
const SKIES = [
  { sky: ['#2f7fc4', '#6db7e4', '#cfeaf0'], man: ['#123a63', '#1d5688', '#e9f6f2'] }, { sky: ['#5a3a8c', '#d0607c', '#ffbf73'], man: ['#2a1745', '#49245f', '#ffd9a0'] }, { sky: ['#0b2a3f', '#12665f', '#6fe0a8'], man: ['#06121f', '#0d2b3a', '#a6f5cd'] },
  { sky: ['#2a78a8', '#3fb8b0', '#d9f0c4'], man: ['#0e3d4d', '#176070', '#f3f8d8'] }, { sky: ['#26306b', '#6e67b5', '#eab6cf'], man: ['#141a40', '#2a2f66', '#f8d6e2'] }, { sky: ['#a8482f', '#e58a45', '#ffe08f'], man: ['#4a1a22', '#7a2f2b', '#fff0b8'] },
];
const INKS = INK.map((c) => (typeof c === 'string' ? rgb(c) : c)), near = (c) => INKS.reduce((a, b) => { const d = (q) => 2 * (q[0] - c[0]) ** 2 + 4 * (q[1] - c[1]) ** 2 + 3 * (q[2] - c[2]) ** 2; return d(b) < d(a) ? b : a; });
const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
const MAN = ['', '', '', '......####', '.....######', '....########', '....########', '....########', '.....######', '.....######', '......####', '....########', '..############', '.##############', '.##############', '.##############'], body = (x, y) => (MAN[Math.min(y, 15)] || '')[x] === '#';
fs.mkdirSync(OUT, { recursive: true });
for (const [i, S] of SKIES.entries()) {
  const sky = []; for (let k = 0; k <= 8; k++) { const t = k / 4, a = rgb(S.sky[Math.min(1, t | 0)]), b = rgb(S.sky[Math.min(2, (t | 0) + 1)]), f = t - Math.min(1, t | 0); sky.push(near(a.map((v, j) => v + (b[j] - v) * f))); } const pal = [...sky, ...S.man.map((c) => near(rgb(c)))], index = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v; if (body(x, y)) v = !body(x + 1, y) || (x > 8 && y > 0 && !body(x, y - 1)) ? 11 : x + (y > 10 ? 0.5 : 0) < 6.6 + (B[(y & 3) * 4 + (x & 3)] - 0.5) * 2.6 ? 9 : 10; else v = Math.max(0, Math.min(8, Math.floor((y / (N - 1)) * 8 + B[(y & 3) * 4 + (x & 3)] - 0.25))); index[y * N + x] = v; }
  fs.writeFileSync(`${OUT}${i + 1}.png`, await png({ w: N, h: N, palette: pal, index }));
}
