// Plays a cover live over its still picture, the way the homepage's hero is: drawn again fifteen times a second for as long as it is
// looked at, never a loop. The work is done off the page's own thread, so scrolling never waits for it, and while nobody is looking
// nothing is drawn. play(scene, 'hero', { ready }) calls ready(canvas) once the first picture is on it.
import { SHAPES, frameOf } from './shapes.js';
const RATE = 1000 / 15, crewOf = (n) => Array.from({ length: n }, () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }));
export function play(scene, name, { ready = () => {}, failed = () => {} } = {}) {
  const { w, h } = SHAPES[name], frame = frameOf(scene, SHAPES[name]), canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), cx = canvas.getContext('2d', { alpha: false }), size = { w, h, frame }, step = Math.max(4, Math.round(5200 / w)), jobs = [], B = {};
  let t = 0, last = 0, on = true, up = false, busy = false, over = false, timer = 0, buf = new ArrayBuffer(w * h * 4), left = 0; for (let y = 0; y < h; y += step) { jobs.push(y); left++; }
  // a big picture is worked out by a few at once; one of them stays to keep drawing it
  const crew = crewOf(w * h < 4e4 ? 1 : Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))), lead = crew[0];
  const stop = () => { if (over) return; over = true; clearTimeout(timer); document.removeEventListener('visibilitychange', wake); crew.forEach((k) => k.terminate()); }, fail = (e) => { if (over) return; stop(); failed(e); };
  const ask = () => { clearTimeout(timer); if (over || !up || busy || !on || document.hidden) return; const now = performance.now(); t += Math.min(0.2, (now - last) / 1000); last = now; busy = true; lead.postMessage({ key: 1, at: t, buf }, [buf]); }, wake = () => { last = performance.now(); ask(); };
  const next = (k) => { const y = jobs.shift(); if (y !== undefined) k.postMessage({ key: 1, job: String(y), ...size, y0: y, y1: Math.min(h, y + step) }); else if (k !== lead) k.terminate(); };
  for (const k of crew) {
    k.onerror = (e) => fail(new Error(e.message || 'The picture could not start')); k.onmessage = ({ data: m }) => {
      if (over) return; if (m.error) return fail(new Error(m.error)); if (m.ready) return next(k);
      if (m.band) { for (const n in m.band) { const c = m.band[n].length / ((Math.min(h, +m.job + step) - m.job) * w); (B[n] = B[n] || new Float32Array(w * h * c)).set(m.band[n], m.job * w * c); } if (--left) return next(k); if (k !== lead) k.terminate(); return lead.postMessage({ key: 1, live: B, ...size }, Object.values(B).map((a) => a.buffer)); }
      if (m.live) { up = true; last = performance.now(); return ask(); }
      busy = false; buf = m.frame; if (on || ready) cx.putImageData(new ImageData(new Uint8ClampedArray(buf), w, h), 0, 0); if (ready) { ready(canvas); ready = null; } timer = setTimeout(ask, Math.max(0, RATE - (performance.now() - last)));
    }; k.postMessage({ scene, key: 1 });
  }
  document.addEventListener('visibilitychange', wake);
  return { canvas, stop, hold: (yes) => { if (on === !yes) return; on = !yes; if (on) wake(); } };
}
