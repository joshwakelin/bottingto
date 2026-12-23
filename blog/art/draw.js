// Draws a scene in the browser on all its spare cores. draw(scene, ['hero', 'card']) gives { hero: { w, h, palette, index }, ... }
// and loop(scene, 'hero') the same picture moving, as the bytes of one file any <img> plays.
import { SHAPES } from './shapes.js';
let pool = null, serial = 0;
const start = () => { const n = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)); return Array.from({ length: n }, () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' })); };
export function stop() { const p = pool; pool = null; if (!p) return; p.forEach((w) => w.terminate()); if (p.busy && p.end) p.end(new DOMException('Stopped', 'AbortError')); }

export const loop = (scene, name, o) => draw(scene, [name], o, true);
export function draw(scene, names = ['hero', 'card'], { signal, onProgress, onShape } = {}, move = false) {
  return new Promise((done, fail) => {
    if (signal && signal.aborted) return fail(new DOMException('Stopped', 'AbortError'));
    if (pool && pool.busy) stop(); // a newer drawing replaces the one under way
    pool = pool || start(); pool.busy = true;
    const mine = pool, key = ++serial, out = {}, jobs = [], buf = {}, left = {}; let cells = 0, drawn = 0, frames = 0, ticks = 0, parts = [], live = 0;
    for (const n of names) { const s = SHAPES[n], step = Math.max(4, Math.round(5200 / s.w)); cells += s.w * s.h; buf[n] = {}; left[n] = 0; for (let y = 0; y < s.h; y += step) { jobs.push({ job: n + ':' + y, n, y0: y, y1: Math.min(s.h, y + step) }); left[n]++; } }
    const later = [], finish = (e, r) => { if (signal) signal.removeEventListener('abort', halt); mine.busy = false; if (e) { if (pool === mine) stop(); fail(e); } else done(r); };
    mine.end = finish; const halt = () => finish(new DOMException('Stopped', 'AbortError')); if (signal) signal.addEventListener('abort', halt, { once: true });
    const next = (w) => { const j = jobs.shift(); if (j) { const s = SHAPES[j.n]; return w.postMessage({ key, job: j.job, w: s.w, h: s.h, frame: s.frame, y0: j.y0, y1: j.y1 }); } const n = later.shift(); if (n && n.post) { live++; return w.postMessage({ key, ...n.post }); } if (n) { const s = SHAPES[n]; return w.postMessage({ key, job: 'develop:' + n, w: s.w, h: s.h, frame: s.frame, develop: buf[n] }); } w.idle = true; };
    const wake = () => mine.forEach((w) => { if (w.idle) { w.idle = false; next(w); } });
    for (const w of mine) {
      w.idle = false;
      w.onerror = (e) => finish(new Error(e.message || 'The drawing could not start'));
      w.onmessage = ({ data: m }) => {
        if (m.ready) { frames = m.span; return m.ready === key && next(w); } if (m.stale) return; if (m.tick) { ticks++; if (onProgress) onProgress(0.25 + 0.75 * ticks / frames); return; } if (m.error) return finish(new Error(m.error));
        const [a, b] = m.job.split(':');
        if (m.band) { const s = SHAPES[a], B = buf[a]; for (const k in m.band) { const c = m.band[k].length / ((Math.min(s.h, +b + Math.max(4, Math.round(5200 / s.w))) - +b) * s.w); (B[k] = B[k] || new Float32Array(s.w * s.h * c)).set(m.band[k], +b * s.w * c); } drawn += m.band.z.length; if (onProgress) onProgress(drawn / cells * (move ? 0.25 : 1)); if (!--left[a]) { if (move) { const c = Math.ceil(frames / mine.length); for (let f = 0; f < frames; f += c) later.push({ post: { job: 'film:' + f, w: s.w, h: s.h, frame: s.frame, film: B, from: f, to: f + c } }); } else later.push(a); wake(); } }
        else if (a === 'film') { parts.push([+b, m.r]); if (!--live && !later.length) { parts.sort((p, q) => p[0] - q[0]); later.push({ post: { job: 'pack:0', pack: { ...parts[0][1], frames: parts.flatMap((p) => p[1].frames) } } }); wake(); } }
        else if (a === 'pack') return finish(null, m.r);
        else { out[b] = m.r; if (onShape) onShape(b, m.r); if (names.every((n) => out[n])) return finish(null, out); }
        next(w);
      };
      w.postMessage({ scene, key });
    }
  });
}
