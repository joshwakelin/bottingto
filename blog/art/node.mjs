// Draws scenes in Node, off the main thread: pictures(scene, ['hero', 'card']) gives { files: { hero: <png> }, tone }, and
// loops(scene, 'hero') the same picture moving, which takes some seconds. Pictures never wait behind loops.
import { png, moving } from './png.js'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { deflateSync, inflateSync } from 'node:zlib'; import { availableParallelism } from 'node:os'; import { fileURLToPath } from 'node:url';
const idle = [], queue = [], most = Math.max(1, Math.min(4, availableParallelism() - 1)); let made = 0;
const start = () => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: 'paint' }); made++;
  w.on('message', (m) => { const job = w.job; w.job = null; w.unref(); idle.push(w); if (m.error) job.no(new Error(m.error)); else if (m.loop) job.ok(Buffer.from(m.loop)); else job.ok({ files: Object.fromEntries(Object.entries(m.files).map(([k, v]) => [k, Buffer.from(v)])), tone: m.tone }); next(); });
  w.on('error', (e) => { made--; if (w.job) w.job.no(e); next(); }); return w;
};
const slow = []; let loop = 0;
const next = () => { while ((queue.length || (slow.length && loop < Math.max(1, most - 1))) && (idle.length || made < most)) { const w = idle.pop() || start(); w.job = queue.shift() || slow.shift(); w.ref(); w.postMessage({ scene: w.job.scene, names: w.job.names, loop: w.job.loop }); if (w.job.loop) loop++; } };
export const pictures = (scene, names = ['hero', 'tall', 'card', 'share']) => new Promise((ok, no) => { queue.push({ scene, names, ok, no }); next(); });
export const loops = (scene, name) => new Promise((ok, no) => { const end = (f) => (v) => { loop--; f(v); }; slow.push({ scene, loop: name, ok: end(ok), no: end(no) }); next(); });

// the picture for shared links at its full size, 1200 by 630, with the lines between the cells
const big = (r, c = 3) => {
  const w = r.w * c, h = r.h * c, n = r.palette.length, index = new Uint8Array(w * h), dim = r.palette.map((p) => p.map((v, i) => Math.round(v * 0.62 + [2, 3, 10][i] * 0.38)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) index[y * w + x] = r.index[((y / c) | 0) * r.w + ((x / c) | 0)] + (x % c && y % c ? 0 : n); return { w, h, palette: [...r.palette, ...dim], index };
};
const squeeze = (raw) => deflateSync(raw, { level: 9 });
// the same for one of the pictures in ready/, which png.js wrote
export async function enlarge(b) {
  let at = 8, w, h, palette, data = []; while (at < b.length) { const n = b.readUInt32BE(at), k = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); if (k === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); } if (k === 'PLTE') palette = Array.from({ length: n / 3 }, (_, i) => [...d.subarray(i * 3, i * 3 + 3)]); if (k === 'IDAT') data.push(d); at += n + 12; }
  const raw = inflateSync(Buffer.concat(data)), index = new Uint8Array(w * h); for (let y = 0; y < h; y++) index.set(raw.subarray(y * (w + 1) + 1, (y + 1) * (w + 1)), y * w); return Buffer.from(await png(big({ w, h, palette, index }), squeeze));
}

if (!isMainThread && workerData === 'paint') {
  const { prepare, view } = await import('./engine.js'), { buffers, trace, develop } = await import('./painter.js'), { build } = await import('./things.js'), { SHAPES, tone } = await import('./shapes.js'), { film } = await import('./motion.js');
  parentPort.on('message', async ({ scene, names, loop }) => { try { const W = prepare(scene, build), P = {}, files = {}; if (loop) { const s = SHAPES[loop], V = view(W, s.w, s.h, s.frame), B = buffers(V); trace(W, V, B, 0, s.h); return parentPort.postMessage({ loop: await moving(film(W, V, B, build), squeeze) }); } for (const n of names) { const s = SHAPES[n], V = view(W, s.w, s.h, s.frame), B = buffers(V); trace(W, V, B, 0, s.h); P[n] = develop(W, V, B); files[n] = await png(n === 'share' ? big(P[n]) : P[n], squeeze); } parentPort.postMessage({ files, tone: tone(P) }); } catch (e) { parentPort.postMessage({ error: String(e && e.message) }); } });
}
