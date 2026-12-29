// Draws scenes in Node, off the main thread, a few pictures at a time: pictures(scene, ['hero', 'card']) gives { files: { hero: <png> }, tone }.
import { png } from './png.js'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { deflateSync, inflateSync } from 'node:zlib'; import { availableParallelism } from 'node:os'; import { fileURLToPath } from 'node:url';
const idle = [], queue = [], most = Math.max(1, Math.min(4, availableParallelism() - 1)); let made = 0;
const start = () => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: 'paint' }); made++;
  w.on('message', (m) => { const job = w.job; w.job = null; w.unref(); idle.push(w); if (m.error) job.no(new Error(m.error)); else job.ok(m); next(); });
  w.on('error', (e) => { made--; if (w.job) w.job.no(e); next(); }); return w;
};
const next = () => { while (queue.length && (idle.length || made < most)) { const w = idle.pop() || start(); w.job = queue.shift(); w.ref(); w.postMessage({ scene: w.job.scene, name: w.job.name }); } };
export const pictures = (scene, names = ['hero', 'tall', 'card', 'share']) => Promise.all(names.map((name) => new Promise((ok, no) => { queue.push({ scene, name, ok, no }); next(); }))).then((R) => ({ files: Object.fromEntries(R.map((r, i) => [names[i], Buffer.from(r.file)])), tone: { ...Object.assign({}, ...R.map((r) => r.tone)), shade: Math.max(...R.map((r) => r.tone.shade)) } }));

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
  const { SHAPES, tone, frameOf } = await import('./shapes.js'), painter = {};
  parentPort.on('message', async ({ scene, name }) => { try { const k = scene.studio === 'stage' ? 'stage' : scene.studio ? 'studio' : 'outdoor', { prepare, view, buffers, trace, develop } = (painter[k] = painter[k] || (await import(`./${k}.js`))), W = prepare(scene), s = SHAPES[name], V = view(W, s.w, s.h, frameOf(scene, s)), B = buffers(V); trace(W, V, B, 0, s.h); const p = develop(W, V, B); parentPort.postMessage({ file: await png(name === 'share' ? big(p) : p, squeeze), tone: tone({ [name]: p }, scene) }); } catch (e) { parentPort.postMessage({ error: String(e && e.message) }); } });
}
