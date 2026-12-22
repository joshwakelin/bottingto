// Draws scenes in Node, off the main thread: pictures(scene, ['hero', 'card']) gives { files: { hero: <png> }, tone }.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { deflateSync } from 'node:zlib'; import { availableParallelism } from 'node:os'; import { fileURLToPath } from 'node:url';
const idle = [], queue = [], most = Math.max(1, Math.min(4, availableParallelism() - 1)); let made = 0;
const start = () => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: 'paint' }); made++;
  w.on('message', (m) => { const job = w.job; w.job = null; w.unref(); idle.push(w); if (m.error) job.no(new Error(m.error)); else job.ok({ files: Object.fromEntries(Object.entries(m.files).map(([k, v]) => [k, Buffer.from(v)])), tone: m.tone }); next(); });
  w.on('error', (e) => { made--; if (w.job) w.job.no(e); next(); }); return w;
};
const next = () => { while (queue.length && (idle.length || made < most)) { const w = idle.pop() || start(); w.job = queue.shift(); w.ref(); w.postMessage({ scene: w.job.scene, names: w.job.names }); } };
export const pictures = (scene, names = ['hero', 'tall', 'card', 'share']) => new Promise((ok, no) => { queue.push({ scene, names, ok, no }); next(); });

if (!isMainThread && workerData === 'paint') {
  const { prepare, view } = await import('./engine.js'), { buffers, trace, develop } = await import('./painter.js'), { build } = await import('./things.js'), { SHAPES, tone } = await import('./shapes.js'), { png } = await import('./png.js');
  parentPort.on('message', async ({ scene, names }) => { try { const W = prepare(scene, build), P = {}, files = {}; for (const n of names) { const s = SHAPES[n], V = view(W, s.w, s.h, s.frame), B = buffers(V); trace(W, V, B, 0, s.h); P[n] = develop(W, V, B); files[n] = await png(P[n], (raw) => deflateSync(raw, { level: 9 })); } parentPort.postMessage({ files, tone: tone(P) }); } catch (e) { parentPort.postMessage({ error: String(e && e.message) }); } });
}
