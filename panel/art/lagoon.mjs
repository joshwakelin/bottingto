// Draws the strip of lagoon that fills up on an order's page as the order is sent, in the hero's own water colours.
//   node panel/art/lagoon.mjs   -> panel/assets/lagoon.png (the water) and lagoon-edge.png (where it thins out)
// Each file is a film: six seconds at 10 frames a second, one frame under the other. One pixel in a file is one cell, which the
// page shows at 3 screen pixels. The water joins up with itself side by side, so it can be as long as it needs to be.
import { writeFileSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { png } from '../../blog/art/png.js'; import { hash } from '../../blog/art/painter.js';
const W = 180, H = 8, N = 60, EDGE = 14, CLEAR = 8, TAU = Math.PI * 2;
// from the deep to the light on top of it, then its shallows
const SEA = ['#1f5f93', '#2f74a8', '#3f83bb', '#4f92c9', '#4d9bb8', '#5cabc4', '#78bcd8', '#a3d3ea', '#d6eef5', '#ffffff'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
// light on shallow water: thin bright lines where waves going different ways meet. Whole numbers of waves across and in time, so it loops.
const WAVES = [[3, 0.55, 1, 0.4], [5, -0.8, -1, 2.1], [8, 1.15, 1, 4.4], [2, 0.35, -1, 5.2], [13, -0.6, 2, 1.3]];
const water = (x, y, t) => {
  let a = 0, b = 0; const u = x / W * TAU, s = t / N * TAU;
  WAVES.forEach(([k, m, w, p], i) => { const v = Math.sin(u * k + y * m + s * w + p + 1.1 * Math.sin(u * 2 - s + y * 0.3)); if (i % 2) a += v; else b += v; });
  const ridge = Math.max(0, 1 - Math.abs(a * 0.62 + b * 0.24)) ** 3, swell = 0.5 + 0.5 * Math.sin(u * 3 - s + y * 0.5);
  return 1.5 + (1 - y / (H - 1)) * 1.5 + swell * 1.3 + ridge * 2.6;
};
// a cell takes the nearest colour, and a fixed grain decides the close calls, so nothing crawls
const cell = (x, y, t) => Math.max(0, Math.min(7, Math.floor(water(x, y, t) + hash(x % W, y) * 0.9)));
const sea = new Uint8Array(W * H * N), edge = new Uint8Array(EDGE * H * N);
for (let t = 0; t < N; t++) for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) sea[(t * H + y) * W + x] = cell(x, y, t);
  // the end: the same water getting lighter as it gets shallower, and thinner cell by cell until what is under it shows. It laps out
  // and back a cell or two, each row a little out of step with the next. The page fades the whole of it out as well.
  const s = t / N * TAU, reach = 6 + 1.4 * Math.sin(s + y * 0.8) + 1.1 * Math.sin(y * 1.9 + 0.7 + Math.sin(s) * 0.5);
  for (let x = 0; x < EDGE; x++) { const thin = Math.max(0, Math.min(1, (x - reach) / 6 + (hash(x, y + 31) - 0.5) * 0.3)), light = Math.min(8, cell(x, y, t) * (1 - x / EDGE * 0.5) + x / EDGE * 5.5); edge[(t * H + y) * EDGE + x] = Math.round(thin * CLEAR) * SEA.length + Math.round(light); }
}
const dir = fileURLToPath(new URL('../assets/', import.meta.url)), zip = (raw) => deflateSync(raw, { level: 9 });
writeFileSync(dir + 'lagoon.png', await png({ w: W, h: H * N, palette: SEA, index: sea }, zip));
// every colour nine times over, from solid to clear: a tRNS chunk straight after the colours says how clear each one is
const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const chunk = (type, data) => { const o = Buffer.alloc(data.length + 12); o.writeUInt32BE(data.length, 0); o.write(type, 4, 'latin1'); Buffer.from(data).copy(o, 8); let c = 0xffffffff; for (const v of o.subarray(4, data.length + 8)) c = crcT[(c ^ v) & 255] ^ (c >>> 8); o.writeUInt32BE((c ^ 0xffffffff) >>> 0, data.length + 8); return o; };
const LEVELS = [...Array(CLEAR + 1).keys()], e = Buffer.from(await png({ w: EDGE, h: H * N, palette: LEVELS.flatMap(() => SEA), index: edge }, zip)), at = e.indexOf('IDAT', 0, 'latin1') - 4;
writeFileSync(dir + 'lagoon-edge.png', Buffer.concat([e.subarray(0, at), chunk('tRNS', LEVELS.flatMap((l) => SEA.map(() => Math.round(255 * (1 - l / CLEAR))))), e.subarray(at)]));
