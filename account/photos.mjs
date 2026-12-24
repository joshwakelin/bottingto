// Draws the pictures people can have on their account, with the blog's pixel art engine:
//   node account/photos.mjs [tortoise|sailboat|...] [films]
// -> account/photos/tortoise.png and so on: 36 x 36 cells, one pixel a cell. They are always shown in a circle, 36 pixels wide in the
// sidebar and the header and 72 in the settings, so a cell is a whole number of screen pixels everywhere. Seen that small, only a big
// clear shape on a quiet sky can be read: one subject, in the middle, nothing behind it, and a colour no other picture has.
// With "films", the moving 48 x 48 ones for the saved passport design instead (design/passport/films/): six seconds at 15 frames a
// second, one frame under the other, like the postage stamp in add-funds/art/stamp.mjs.
import { writeFileSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { prepare, view } from '../blog/art/engine.js'; import { buffers, trace, develop, hash } from '../blog/art/painter.js'; import { build } from '../blog/art/things.js'; import { reel, FPS, TURN } from '../blog/art/motion.js'; import { png } from '../blog/art/png.js'; import { stage, seeded } from '../blog/art/compose.js';
// place, light, how tall the subject is, where the camera looks, and what stands there. x is to the right, z towards us.
export const PHOTOS = {
  tortoise: { place: 'beach', mood: 'morning', h: 1.3, frame: { unit: 0.92, y: 0.68, x: 0.36 }, things: [{ kind: 'tortoise', at: [0, 0, 0], turn: -62, size: 1 }] },
  sailboat: { place: 'ocean', mood: 'sunset', h: 3.6, frame: { unit: 1.02, y: 0.62 }, things: [{ kind: 'sailboat', at: [0, 0, 0], turn: 16, sail: '#f2ead8', trim: '#234a72' }] },
  palm: { place: 'isles', mood: 'day', h: 4.2, frame: { unit: 1.04, y: 0.6 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'sand', radius: 2 }, { kind: 'palm', at: [0.2, 0.34, 0], height: 4.0, lean: -0.5, seed: 22 }, { kind: 'palm', at: [0.7, 0.34, -0.3], height: 3.0, lean: 0.5, seed: 6 }] },
  lighthouse: { place: 'ocean', mood: 'dusk', h: 4.6, frame: { unit: 1.02, y: 0.58 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'rock', radius: 1.7 }, { kind: 'lighthouse', at: [0, 0.36, 0], trim: '#d23a2c', glow: 4 }], light: { azimuth: -48, elevation: 24 } },
  balloon: { place: 'hills', mood: 'golden', h: 4.6, frame: { unit: 1.08, y: 0.6 }, things: [{ kind: 'balloon', at: [0, 1.1, 0], colors: 'warm' }] },
  tent: { place: 'forest', mood: 'aurora', h: 1.9, frame: { unit: 0.8, y: 0.66, x: 0.42 }, things: [{ kind: 'tent', at: [-0.2, 0, 0], turn: 26, glow: 1 }, { kind: 'campfire', at: [1.1, 0, 0.9], size: 0.8 }] },
  windmill: { place: 'autumn', mood: 'golden', h: 4.6, frame: { unit: 1.1, y: 0.62 }, things: [{ kind: 'windmill', at: [0, 0, 0], turn: -18, spin: 24 }] },
  iceberg: { place: 'ice', mood: 'day', h: 2.6, frame: { unit: 0.78, y: 0.66 }, things: [{ kind: 'iceberg', at: [0, 0, 0], size: 1.1, seed: 4 }] },
};
// the same eight, composed for the circle. y is where the ground lies, unit how much of the picture a subject of height h takes
export const ROUND = {
  tortoise: { place: 'beach', mood: 'day', h: 1.3, frame: { unit: 0.76, y: 0.72, x: 0.47 }, things: [{ kind: 'tortoise', at: [0, 0, 0], turn: -30, size: 1 }], light: { azimuth: -30, elevation: 40 }, clear: 1 },
  sailboat: { place: 'ocean', mood: 'sunset', h: 3.6, frame: { unit: 0.98, y: 0.69 }, things: [{ kind: 'sailboat', at: [0, 0, 0], turn: 16, sail: '#f2ead8', trim: '#234a72' }] },
  palm: { place: 'isles', mood: 'morning', h: 4.2, frame: { unit: 1, y: 0.82, x: 0.48 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'sand', radius: 2 }, { kind: 'palm', at: [0.35, 0.3, 0], height: 4, lean: -0.5, seed: 22 }, { kind: 'palm', at: [0.7, 0.34, -0.3], height: 2.8, lean: 0.5, seed: 6 }], clear: 1 },
  lighthouse: { place: 'ocean', mood: 'dusk', h: 4.6, frame: { unit: 1.14, y: 0.82 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'rock', radius: 1.7 }, { kind: 'lighthouse', at: [0, 0.36, 0], trim: '#d23a2c', glow: 4 }], light: { azimuth: -48, elevation: 24 } },
  balloon: { place: 'hills', mood: 'morning', h: 4.6, frame: { unit: 1.2, y: 0.77 }, things: [{ kind: 'balloon', at: [0, 1.1, 0], colors: 'warm' }], clear: 1 },
  tent: { place: 'alps', mood: 'aurora', h: 1.9, frame: { unit: 0.76, y: 0.72 }, things: [{ kind: 'tent', at: [0, 0, 0], turn: 0, glow: 1, color: '#c98a4a' }] },
  windmill: { place: 'hills', mood: 'golden', h: 4.6, frame: { unit: 1.14, y: 0.84 }, things: [{ kind: 'windmill', at: [0, 0, 0], turn: -18, spin: 12 }], clear: 1 },
  iceberg: { place: 'ocean', mood: 'day', h: 2.6, frame: { unit: 0.74, y: 0.72 }, things: [{ kind: 'iceberg', at: [0, 0, 0], size: 1, seed: 12 }], clear: 1 },
};
const args = process.argv.slice(2), films = args.includes('films'), SET = films ? PHOTOS : ROUND;
const scene = (k) => { const P = SET[k]; const s = stage(seeded('photo|' + k + '|' + (P.seed || 1)), { name: k, place: P.place, mood: P.mood, say: k, make: () => P.things, h: P.h }); if (P.cam) Object.assign(s.camera, P.cam); if (P.light) Object.assign(s.light, P.light); if (P.clear) s.sky.clouds = 0; if (!films) { s.things = P.things; return s; } s.things = s.things.filter((t, i) => i < P.things.length || !((t.fine ?? 0) > 0.5) && !(EDGE.includes(t.kind) && Math.hypot(...t.at) < 9)); return s; };
const EDGE = ['rock', 'palm', 'tree', 'pine', 'cactus', 'iceberg', 'birch', 'poplar'];
const n = films ? 48 : 36, dir = process.env.OUT || fileURLToPath(new URL(films ? '../design/passport/films/' : 'photos/', import.meta.url)), zip = (raw) => deflateSync(raw, { level: 9 }), only = args.filter((a) => SET[a]);
for (const k of Object.keys(SET)) {
  if (only.length && !only.includes(k)) continue;
  {
    const F = { x: 0.5, y: 0.6, unit: 1, ...SET[k].frame }, W = prepare(scene(k), build), V = view(W, n, n, { ...F, unit: F.unit * n }), B = buffers(V); trace(W, V, B, 0, n);
    if (!films) W.Q.M = { ...W.Q.M, amp: W.Q.M.amp * 0.45 }; // less grain in the sky than a large picture has
    const live = Object.fromEntries(Object.entries(B).map(([q, a]) => [q, a.slice()])), P = develop(W, V, B);
    if (!films) { writeFileSync(`${dir}${k}.png`, await png(P, zip)); continue; }
    // as in boats.mjs: the end of the film runs on under the start of it, which comes through a cell at a time
    const R = reel(W, V, live, P.palette, build), all = FPS * TURN, over = FPS, film = []; for (let f = 0; f < all + over; f++) film.push(Uint8Array.from(R.draw(f / FPS)));
    for (let f = 0; f < over; f++) for (let c = 0; c < n * n; c++) if (hash(c % n, (c / n) | 0) > (f + 1) / (over + 1)) film[f][c] = film[all + f][c];
    const strip = new Uint8Array(n * n * all); film.slice(0, all).forEach((p, f) => strip.set(p, f * n * n));
    writeFileSync(`${dir}${k}.png`, await png({ w: n, h: n * all, palette: P.palette, index: strip }, zip));
  }
}
