// Paints a scene, or part of it, away from the page. Which painter it needs depends on the scene, and only that one is fetched.
export const painterFor = (scene) => import(scene.studio === 'stage' ? './stage.js' : scene.studio ? './studio.js' : './outdoor.js');
let E, W, V, B, key, R, ink;
const framed = (m) => { const shape = JSON.stringify(m.frame); if (!V || V.w !== m.w || V.h !== m.h || V.shape !== shape) { V = E.view(W, m.w, m.h, m.frame); V.shape = shape; B = null; } return V; };
onmessage = async ({ data: m }) => {
  try {
    if (m.scene) { E = await painterFor(m.scene); W = E.prepare(m.scene); key = m.key; V = R = null; return postMessage({ ready: m.key }); }
    if (m.key !== key) return postMessage({ job: m.job, stale: true });
    // a picture that plays: got ready once, then drawn for any moment it is asked for
    if (m.live) { framed(m); const c = {}; for (const k in m.live) c[k] = m.live[k].slice(); const p = E.develop(W, V, c).palette; ink = Uint32Array.from(p, (q) => (0xff000000 | (q[2] << 16) | (q[1] << 8) | q[0]) >>> 0); R = E.reel(W, V, m.live, p); return postMessage({ live: true }); }
    if (m.buf) { const f = R.draw(m.at), o = new Uint32Array(m.buf); for (let i = 0; i < o.length; i++) o[i] = ink[f[i]]; return postMessage({ frame: m.buf }, [m.buf]); }
    if (m.develop) { const r = E.develop(W, framed(m), m.develop); return postMessage({ job: m.job, r: { w: r.w, h: r.h, palette: r.palette, index: r.index } }, [r.index.buffer]); }
    framed(m); B = B || E.buffers(V); const o = {}; E.trace(W, V, B, m.y0, m.y1);
    for (const k in B) { const c = B[k].length / (m.w * m.h); o[k] = B[k].slice(m.y0 * m.w * c, m.y1 * m.w * c); }
    postMessage({ job: m.job, band: o }, Object.values(o).map((a) => a.buffer));
  } catch (e) { postMessage({ job: m.job, error: String((e && e.message) || e) }); }
};
