// Draws the pictures on the four postage stamps on the Add funds page, smallest amount to largest: a skiff, a sloop, a coaster and a
// container ship. The boats are in ships.mjs; the light, the water and the sky are the blog's pixel art engine, the same recipe as the
// homepage's hero, so a hull is lit by the sun in the picture and mirrored in the sea under it.
//   node add-funds/art/boats.mjs [1|2|3|4] [stamp|wide|phone]   -> add-funds/assets/boat-1.png to boat-4.png, boat-1-wide.png and so on for the receipt,
//                                                    and boat-1-phone.png and so on for a phone, where the boat stands further off so all of it fits
// Each file is a film: six seconds at 15 frames a second, one frame under the other. The page shows the first one, and plays the
// rest by sliding the picture up while a stamp is pointed at or picked.
// One pixel in a file is one cell. The page shows each at 3 screen pixels, with the lines between the cells on top, as everywhere else.
import { writeFileSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { prepare, view } from '../../blog/art/engine.js'; import { MOOD, buffers, trace, develop, hash } from '../../blog/art/painter.js'; import { build } from '../../blog/art/things.js'; import { reel, FPS, TURN } from '../../blog/art/motion.js'; import { png } from '../../blog/art/png.js';
import * as ships from './ships.mjs';

export const SHAPES = { stamp: { w: 128, h: 52, frame: { x: 0.5, y: 0.5, unit: 52 } }, wide: { w: 220, h: 64, frame: { x: 0.5, y: 0.5, unit: 64 } }, phone: { w: 96, h: 44 } };
const isles = (o) => ({ kind: 'land', shape: 'isles', height: 1, near: 26, water: true, trees: 60, tree: 'tree', color: '#4c7a45', front: -9, ...o }), palm = (x, z, height, seed, lean = -0.4, y = 0.3) => ({ kind: 'palm', at: [x, y, z], seed, height, lean }), rock = (x, z, w, h, seed, turn = 0) => ({ kind: 'rock', at: [x, h * 0.12, z], seed, size: [w, h, w * 0.85], stone: 'granite', turn }), floor = (d) => ({ kind: 'box', dims: [90, 0.1, 60], at: [0, -d, 4], color: '#efe2c4' }), SEA = { kind: 'sea', tint: [0.004, 0.17, 0.215] };
MOOD.amber = { ...MOOD.golden, glow: 1, disc: 1, sun: [3.0, 1.7, 0.86], amb: [0.28, 0.2, 0.3], amp: 14, sky: [[0, [255, 226, 160]], [0.05, [255, 206, 132]], [0.13, [246, 170, 108]], [0.26, [220, 128, 104]], [0.44, [168, 92, 110]], [0.68, [104, 66, 112]], [1, [58, 44, 92]]], cloud: [[255, 236, 190], [250, 190, 136], [190, 118, 124], [122, 80, 118]] };
const PIC = {
  1: { phone: { x: 0.5, y: 0.6, unit: 31 }, time: 'morning', light: [-52, 30], cam: [[0, 2.0, 7.6], [0, 1.2, 0], 34], ship: (b, far) => b.group({ at: [-0.35, 0, 0], turn: 150 }, () => ships.skiff(b, far)), sky: { clouds: 0.7, seed: 48 }, things: [floor(1.7), isles({ seed: 547, near: 30, height: 0.7 }), rock(6.6, -6.6, 3.8, 2.1, 14, 20), rock(4.3, -5.2, 1.7, 0.9, 7, 40), palm(5.6, -7.4, 3.0, 26, -0.5, 0.5), palm(7.4, -7.8, 2.6, 6, 0.3, 1.0)] },
  2: { phone: { x: 0.5, y: 0.6, unit: 33 }, time: 'amber', light: [58, 20], cam: [[0, 2.6, 21.5], [0, 5.5, 0], 37], sea: [0.05, 0.07, 0.1], ship: (b) => b.group({ at: [-0.6, 0, 0], turn: 26 }, () => ships.sloop(b)), sky: { clouds: 0, seed: 23, sun: 24 }, things: [floor(6), isles({ seed: 312, near: 70, height: 2.2, color: '#5a5560' })] },
  3: { phone: { x: 0.49, y: 0.62, unit: 28 }, time: 'sunset', light: [-30, 20], cam: [[0, 4.6, 34], [0, 5.0, 0], 33], ship: (b, far) => b.group({ at: [far ? 0.6 : 2.2, 0, 0], turn: 205 }, () => ships.coaster(b)), sky: { clouds: 0.8, seed: 50 }, things: [floor(5), isles({ seed: 88, near: 90, height: 2.2 })] },
  4: { phone: { x: 0.5, y: 0.62, unit: 27 }, time: 'night', light: [-40, 36], cam: [[0, 7.5, 58], [0, 9.2, 0], 35], sea: [0.004, 0.03, 0.07], ship: (b) => b.group({ at: [0, 0, 0], turn: 210 }, () => { ships.liner(b); ships.lampLight(b, 1); }), sky: { clouds: 0, seed: 52 }, things: [floor(9), isles({ seed: 19, near: 160, height: 3 })] },
};
// `far` is the phone's picture: thin things are drawn thicker, and no cloud stands behind the boat
export const picture = (i, far) => { const P = PIC[i]; return { ship: (b) => P.ship(b, far), phone: P.phone, scene: { time: P.time, sky: { sun: 19, ...P.sky, ...(far && i > 1 ? { clouds: 0 } : {}) }, light: { azimuth: P.light[0], elevation: P.light[1] }, ground: P.sea ? { ...SEA, tint: P.sea } : SEA, camera: { from: P.cam[0], to: P.cam[1], fov: P.cam[2] }, things: P.things, lamps: [] } }; };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = fileURLToPath(new URL('../assets/', import.meta.url)), zip = (raw) => deflateSync(raw, { level: 9 }), [only, shape] = process.argv.slice(2);
  for (const i of Object.keys(PIC)) for (const [name, { w, h, frame = PIC[i].phone }] of Object.entries(SHAPES)) {
    if ((only && only !== i) || (shape && shape !== name)) continue;
    let mine = 0; const P = picture(i, name === 'phone'), all = (b, s) => { build(b, s); if (b.mode === 2) b.parts = mine; else mine = b.parts; P.ship(b); };
    const W = prepare(P.scene, all), V = view(W, w, h, frame), B = buffers(V); trace(W, V, B, 0, h); const live = Object.fromEntries(Object.entries(B).map(([n, a]) => [n, a.slice()])), { palette } = develop(W, V, B);
    // The boats and flags come round every six seconds; the water never does. So the end of the film runs on for a second under
    // the start of it, and the start comes through a cell at a time, which nobody can tell from the light on the water.
    const R = reel(W, V, live, palette, all), n = FPS * TURN, over = FPS, film = []; for (let f = 0; f < n + over; f++) film.push(Uint8Array.from(R.draw(f / FPS)));
    for (let f = 0; f < over; f++) for (let c = 0; c < w * h; c++) if (hash(c % w, (c / w) | 0) > (f + 1) / (over + 1)) film[f][c] = film[n + f][c];
    const strip = new Uint8Array(w * h * n); film.slice(0, n).forEach((p, f) => strip.set(p, f * w * h));
    writeFileSync(`${dir}boat-${i}${name === 'stamp' ? '' : '-' + name}.png`, await png({ w, h: h * n, palette, index: strip }, zip));
  }
}
