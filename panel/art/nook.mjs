// Draws the small scenes that stand in the free corner of a dashboard page, with the blog's pixel art engine:
//   node panel/art/nook.mjs [home|followers|friends|likes|watch]   -> panel/assets/nook-home-day.png, nook-home-night.png and so on
// The tortoises come twice: nook-followers-low-day.png is the one without the palm, for a page that has no room for its crown.
// One pixel in a file is one cell, which panel/nook.js shows at 3 screen pixels with the lines between the cells on top, as on the
// homepage. The sky is left out, so the page is the sky: the day one stands on a light page, the moonlit one on a dark page. The sea
// breaks up into cells towards the horizon here, and towards whatever else is on the page in nook.js.
import { writeFileSync } from 'node:fs'; import { deflateSync, crc32 } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { prepare, view } from '../../blog/art/engine.js'; import { buffers, trace, develop, hash } from '../../blog/art/painter.js'; import { build } from '../../blog/art/things.js'; import { png } from '../../blog/art/png.js';
const W = 200, H = 96, FAR = 13, BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const palm = (x, z, height, lean, seed) => ({ kind: 'palm', at: [x, 0, z], height, lean, seed }), rock = (x, z, size, seed) => ({ kind: 'rock', at: [x, 0, z], size, seed }), tortoise = (x, z, turn, size) => ({ kind: 'tortoise', at: [x, 0, z], turn, size });
// close to the sand, for the tortoises
const BEACH = { ground: { kind: 'beach', shore: 0.9 }, x: 0.75, y: 0.66, unit: 112, from: [0, 1.5, 7.2], to: [0, 1.05, 0] };
// The subject stands on the right, clear of the left half, which gives way first
const SCENES = {
  // an account's page: the place it lives, with the lights on after dark
  home: { ground: { kind: 'beach', shore: -1.2 }, x: 0.77, y: 0.74, unit: 82, from: [0, 1.25, 9], to: [0, 1.25, 0], things: (d) => [{ kind: 'cabin', at: [0.55, 0, -1], size: 1.15, turn: -24, color: '#8a6242', roof: '#6b4a35', glow: d ? 3 : 0.4 }, palm(2.3, -1.8, 4.0, -0.45, 22), palm(-1.25, -2.6, 3.4, 0.5, 7), palm(3, -0.6, 3.3, -0.5, 31), rock(2.5, 0.9, [0.9, 0.6, 0.7], 4), rock(-1.25, 0.8, [0.34, 0.24, 0.3], 9)] },
  // followers: the hero's tortoise, and the ones that follow him
  followers: { ...BEACH, things: () => [tortoise(-1.2, 0.25, 192, 0.76), tortoise(0.18, 0.42, 188, 0.36), tortoise(0.95, 0.3, 184, 0.3), tortoise(1.6, 0.14, 190, 0.26), palm(1.85, -2.5, 3, -0.42, 22), rock(2.3, -1.7, [0.8, 0.5, 0.7], 4)] },
  // friend requests: two of them meet
  friends: { ...BEACH, things: () => [tortoise(-1.2, 0.3, -8, 0.62), tortoise(1.02, 0.1, 188, 0.76), palm(1.85, -2.4, 3.05, -0.42, 12), rock(2.35, -1.6, [0.8, 0.5, 0.7], 14)] },
  // game likes: he likes what somebody built
  likes: { ...BEACH, things: () => [{ kind: 'bricks', at: [0.8, 0, -0.5], size: 0.6, seed: 3, layers: 5 }, tortoise(-1.35, 0.35, -8, 0.66), palm(2.05, -2.4, 3.05, -0.42, 22)] },
  // the admins: somebody keeps the light on
  watch: { ground: { kind: 'sea' }, x: 0.74, y: 0.7, unit: 100, from: [0, 1.6, 10], to: [0, 1.4, 0], things: (d) => [{ kind: 'islet', at: [0.6, 0, 0], top: 'rock', radius: 2.1 }, { kind: 'lighthouse', at: [0.6, 0.4, 0], size: 0.95, glow: d ? 6 : 2 }] },
};
const dir = fileURLToPath(new URL('../assets/', import.meta.url)), only = process.argv.slice(2).filter((a) => SCENES[a]), dots = (x, y) => (BY[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
for (const [name, s] of Object.entries(SCENES)) for (const low of s.from === BEACH.from ? ['', '-low'] : ['']) for (const time of ['day', 'night']) {
  if (only.length && !only.includes(name)) continue; const dark = time === 'night';
  const w = prepare({ time, sky: { seed: 5, clouds: 0 }, light: dark ? { azimuth: -42, elevation: 34 } : { azimuth: -48, elevation: 38 }, ground: s.ground, camera: { from: s.from, to: s.to, fov: 33 }, things: s.things(dark).filter((o) => !low || o.kind !== 'palm'), lamps: [] }, build);
  const V = view(w, W, H, { x: s.x, y: s.y, unit: s.unit }), B = buffers(V); trace(w, V, B, 0, H); w.Q.M = { ...w.Q.M, amp: w.Q.M.amp * 0.8 };
  const kind = B.k.slice(), was = B.c.slice(), P = develop(w, V, B, { colors: 120 });
  // what is sky and stays empty: everything the painter left alone there. The palms are painted over it, and the glow of a lamp thins out in dots
  const on = new Uint8Array(W * H), rim = kind.findIndex((k) => k > 1) / W | 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = Math.abs(B.c[i * 3] - was[i * 3]) + Math.abs(B.c[i * 3 + 1] - was[i * 3 + 1]) + Math.abs(B.c[i * 3 + 2] - was[i * 3 + 2]);
    if (kind[i] > 1) on[i] = (y - rim + 0.5) / FAR >= dots(x, y) * 0.72 + hash(x, y) * 0.28 ? 1 : 0; else if (kind[i] === 1) on[i] = 1; else on[i] = dark && d <= 70 ? (d > 8 && (d - 8) / 90 > dots(x, y) ? 1 : 0) : d > 14 ? 1 : 0;
  }
  // moonlight is turned down a little, as a dark page is darker than a night sky. Colour 0 is the empty one
  const palette = [[0, 0, 0], ...P.palette.map((c) => c.map((v) => Math.round(dark ? v * 0.8 : v)))], index = P.index.map((v, i) => (on[i] ? v + 1 : 0)), file = Buffer.from(await png({ w: W, h: H, palette, index }, (raw) => deflateSync(raw, { level: 9 })));
  const clear = Buffer.alloc(13); clear.writeUInt32BE(1, 0); clear.write('tRNS', 4); clear.writeUInt32BE(crc32(clear.subarray(4, 9)), 9); const at = file.indexOf('IDAT') - 4;
  writeFileSync(`${dir}nook-${name}${low}-${time}.png`, Buffer.concat([file.subarray(0, at), clear, file.subarray(at)]));
}
