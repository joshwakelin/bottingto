import { prepare, view } from './engine.js';
import { buffers, trace, develop } from './painter.js';
import { build } from './things.js';
import { film, span } from './motion.js';
import { moving } from './png.js';
let W, key;
onmessage = ({ data: m }) => {
  try {
    if (m.scene) { W = prepare(m.scene, build); key = m.key; return postMessage({ ready: m.key, span: span(W) }); }
    if (m.key !== key) return postMessage({ job: m.job, stale: true });
    if (m.develop) { const r = develop(W, view(W, m.w, m.h, m.frame), m.develop); return postMessage({ job: m.job, r: { w: r.w, h: r.h, palette: r.palette, index: r.index } }, [r.index.buffer]); }
    if (m.film) { const r = film(W, view(W, m.w, m.h, m.frame), m.film, build, m.from, m.to, () => postMessage({ job: m.job, tick: 1 })); return postMessage({ job: m.job, r }, r.frames.map((f) => f.buffer)); }
    if (m.pack) return moving(m.pack).then((b) => postMessage({ job: m.job, r: b }, [b.buffer]), (e) => postMessage({ job: m.job, error: String((e && e.message) || e) }));
    const V = view(W, m.w, m.h, m.frame), B = buffers(V), o = {}; trace(W, V, B, m.y0, m.y1);
    for (const k in B) { const c = B[k].length / (m.w * m.h); o[k] = B[k].slice(m.y0 * m.w * c, m.y1 * m.w * c); }
    postMessage({ job: m.job, band: o }, Object.values(o).map((a) => a.buffer));
  } catch (e) { postMessage({ job: m.job, error: String((e && e.message) || e) }); }
};
