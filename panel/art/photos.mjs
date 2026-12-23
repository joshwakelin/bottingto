// Draws the pictures people can have on their account (the photo in the passport on Account settings, and the small round one in
// the menu) with the blog's pixel art engine:   node panel/art/photos.mjs [tortoise|sailboat|...] [still]
// -> panel/assets/photo-tortoise.png and photo-tortoise-s.png, and so on.
// The large one is a film like the postage stamps in boats.mjs: 48 x 48 cells, six seconds at 15 frames a second, one frame under
// the other. The small one is a single 24 x 24 picture with its own, closer framing. One pixel is one cell, shown at 3 screen pixels.
import { writeFileSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { prepare, view } from '../../blog/art/engine.js'; import { buffers, trace, develop, hash } from '../../blog/art/painter.js'; import { build } from '../../blog/art/things.js'; import { reel, FPS, TURN } from '../../blog/art/motion.js'; import { png } from '../../blog/art/png.js'; import { stage, seeded } from '../../blog/art/compose.js';
// place, light, how tall the subject is, where the camera looks, and what stands there. x is to the right, z towards us.
export const PHOTOS = {
  tortoise: { place: 'beach', mood: 'morning', h: 1.3, frame: { unit: 0.92, y: 0.68, x: 0.36 }, small: { unit: 0.88, y: 0.68, x: 0.35 }, things: [{ kind: 'tortoise', at: [0, 0, 0], turn: -62, size: 1 }] },
  sailboat: { place: 'ocean', mood: 'sunset', h: 3.6, frame: { unit: 1.02, y: 0.62 }, small: { unit: 1.2, y: 0.62 }, things: [{ kind: 'sailboat', at: [0, 0, 0], turn: 16, sail: '#f2ead8', trim: '#234a72' }] },
  palm: { place: 'isles', mood: 'day', h: 4.2, frame: { unit: 1.04, y: 0.6 }, small: { unit: 1.16, x: 0.52 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'sand', radius: 2 }, { kind: 'palm', at: [0.2, 0.34, 0], height: 4.0, lean: -0.5, seed: 22 }, { kind: 'palm', at: [0.7, 0.34, -0.3], height: 3.0, lean: 0.5, seed: 6 }] },
  lighthouse: { place: 'ocean', mood: 'dusk', h: 4.6, frame: { unit: 1.02, y: 0.58 }, small: { unit: 1.3, y: 0.58 }, things: [{ kind: 'islet', at: [0, 0, 0], top: 'rock', radius: 1.7 }, { kind: 'lighthouse', at: [0, 0.36, 0], trim: '#d23a2c', glow: 4 }], light: { azimuth: -48, elevation: 24 } },
  balloon: { place: 'hills', mood: 'golden', h: 4.6, frame: { unit: 1.08, y: 0.6 }, small: { unit: 1.24, y: 0.62 }, things: [{ kind: 'balloon', at: [0, 1.1, 0], colors: 'warm' }] },
  tent: { place: 'forest', mood: 'aurora', h: 1.9, frame: { unit: 0.8, y: 0.66, x: 0.42 }, small: { unit: 0.84, y: 0.66, x: 0.42 }, things: [{ kind: 'tent', at: [-0.2, 0, 0], turn: 26, glow: 1 }, { kind: 'campfire', at: [1.1, 0, 0.9], size: 0.8 }] },
  windmill: { place: 'autumn', mood: 'golden', h: 4.6, frame: { unit: 1.1, y: 0.62 }, small: { unit: 1.25, y: 0.62 }, things: [{ kind: 'windmill', at: [0, 0, 0], turn: -18, spin: 24 }] },
  iceberg: { place: 'ice', mood: 'day', h: 2.6, frame: { unit: 0.78, y: 0.66 }, small: { unit: 0.86, y: 0.66 }, things: [{ kind: 'iceberg', at: [0, 0, 0], size: 1.1, seed: 4 }] },
};
const scene = (k) => { const P = PHOTOS[k]; const s = stage(seeded('photo|' + k + '|' + (P.seed || 1)), { name: k, place: P.place, mood: P.mood, say: k, make: () => P.things, h: P.h }); if (P.cam) Object.assign(s.camera, P.cam); if (P.light) Object.assign(s.light, P.light); if (P.sky) Object.assign(s.sky, P.sky); s.things = s.things.filter((t, i) => i < P.things.length || !((t.fine ?? 0) > 0.5) && !(EDGE.includes(t.kind) && Math.hypot(...t.at) < 9)); return s; };
const EDGE = ['rock', 'palm', 'tree', 'pine', 'cactus', 'iceberg', 'birch', 'poplar'];
const SIZES = { '': 48, '-s': 24 };
const dir = process.env.OUT || fileURLToPath(new URL('../assets/', import.meta.url)), zip = (raw) => deflateSync(raw, { level: 9 }), args = process.argv.slice(2), still = args.includes('still'), only = args.filter((a) => PHOTOS[a]);
for (const k of Object.keys(PHOTOS)) {
  if (only.length && !only.includes(k)) continue;
  for (const [name, n] of Object.entries(SIZES)) {
    const F = { x: 0.5, y: 0.6, unit: 1, ...(PHOTOS[k].frame || {}), ...(name ? PHOTOS[k].small || {} : {}) }, W = prepare(scene(k), build), V = view(W, n, n, { ...F, unit: F.unit * n }), B = buffers(V); trace(W, V, B, 0, n);
    const live = Object.fromEntries(Object.entries(B).map(([q, a]) => [q, a.slice()])), P = develop(W, V, B);
    if (name || still) { writeFileSync(`${dir}photo-${k}${name}.png`, await png(P, zip)); continue; }
    // as in boats.mjs: the end of the film runs on under the start of it, which comes through a cell at a time
    const R = reel(W, V, live, P.palette, build), all = FPS * TURN, over = FPS, film = []; for (let f = 0; f < all + over; f++) film.push(Uint8Array.from(R.draw(f / FPS)));
    for (let f = 0; f < over; f++) for (let c = 0; c < n * n; c++) if (hash(c % n, (c / n) | 0) > (f + 1) / (over + 1)) film[f][c] = film[all + f][c];
    const strip = new Uint8Array(n * n * all); film.slice(0, all).forEach((p, f) => strip.set(p, f * n * n));
    writeFileSync(`${dir}photo-${k}.png`, await png({ w: n, h: n * all, palette: P.palette, index: strip }, zip));
  }
}
