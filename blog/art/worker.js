import { prepare, view } from './engine.js';
import { buffers, trace, develop } from './painter.js';
import { build } from './things.js';
import { reel } from './motion.js';
let W, V, B, key, R, ink;
const framed = (m) => { if (!V || V.w !== m.w || V.h !== m.h || V.shape !== m.frame.x + ' ' + m.frame.unit) { V = view(W, m.w, m.h, m.frame); V.shape = m.frame.x + ' ' + m.frame.unit; B = null; } return V; };
onmessage = ({ data: m }) => {
  try {
    if (m.scene) { W = prepare(m.scene, build); key = m.key; V = R = null; return postMessage({ ready: m.key }); }
    if (m.key !== key) return postMessage({ job: m.job, stale: true });
    // a picture that plays: got ready once, then drawn for any moment it is asked for
    if (m.live) { framed(m); const c = {}; for (const k in m.live) c[k] = m.live[k].slice(); const p = develop(W, V, c).palette; ink = Uint32Array.from(p, (q) => (0xff000000 | (q[2] << 16) | (q[1] << 8) | q[0]) >>> 0); R = reel(W, V, m.live, p, build); return postMessage({ live: true }); }
    if (m.buf) { const f = R.draw(m.at), o = new Uint32Array(m.buf); for (let i = 0; i < o.length; i++) o[i] = ink[f[i]]; return postMessage({ frame: m.buf }, [m.buf]); }
    if (m.develop) { const r = develop(W, framed(m), m.develop); return postMessage({ job: m.job, r: { w: r.w, h: r.h, palette: r.palette, index: r.index } }, [r.index.buffer]); }
    framed(m); B = B || buffers(V); const o = {}; trace(W, V, B, m.y0, m.y1);
    for (const k in B) { const c = B[k].length / (m.w * m.h); o[k] = B[k].slice(m.y0 * m.w * c, m.y1 * m.w * c); }
    postMessage({ job: m.job, band: o }, Object.values(o).map((a) => a.buffer));
  } catch (e) { postMessage({ job: m.job, error: String((e && e.message) || e) }); }
};
