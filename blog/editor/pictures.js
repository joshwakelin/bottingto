// Pictures in the editor: drawing them one after another, keeping them, bringing a new cover in cell by cell, and the
// picture that goes with a link when the post is shared.
import { draw, loop } from '../art/draw.js'; import { png } from '../art/png.js'; import { tone, SHAPES } from '../art/shapes.js'; import { pics } from './store.js'; import { trim, pieces } from '../title.js';
const VERSION = 2, COVER = ['hero', 'tall', 'card', 'share'], here = new Map();
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) >>> 0; b = (Math.imul(b, 31) ^ c) >>> 0; } return a.toString(36) + b.toString(36); };
const gone = () => new DOMException('Stopped', 'AbortError');

// one drawing at a time: the cover goes in front of the scenes inside the post, and anything still in front of anything moving
const queue = []; let now = null;
const slow = [];
const next = () => { if (now || !(queue.length || slow.length)) return; const j = (now = queue.shift() || slow.shift()), end = () => { now = null; next(); }; if (!j.loop) return void draw(j.scene, j.names, { signal: j.signal, onProgress: j.onProgress }).then(j.ok, j.no).finally(end); j.cut = new AbortController(); loop(j.scene, j.loop, { signal: j.cut.signal }).then(j.ok, (e) => { if (j.cut.signal.aborted && !j.signal.aborted) slow.unshift(j); else j.no(e); }).finally(end); };
const drawn = (scene, names, { signal, onProgress, first } = {}) => new Promise((ok, no) => { if (signal && signal.aborted) return no(gone()); const j = { scene, names, signal, onProgress, ok, no }; if (signal) signal.addEventListener('abort', () => { const i = queue.indexOf(j); if (i >= 0) { queue.splice(i, 1); no(gone()); } }, { once: true }); first ? queue.unshift(j) : queue.push(j); if (now && now.loop) now.cut.abort(); next(); });
// a cover moving, as the address of a file. It is drawn when nothing else is, and starts over if something else needs drawing
const looped = (scene, name, signal) => new Promise((ok, no) => { if (signal.aborted) return no(gone()); const j = { scene, loop: name, signal, ok, no }; signal.addEventListener('abort', () => { const i = slow.indexOf(j); if (i >= 0) { slow.splice(i, 1); no(gone()); } else if (now === j) j.cut.abort(); }, { once: true }); slow.push(j); next(); });
export async function loopOf(scene, name, { signal }) { const key = `${VERSION}:loop:${name}:${hash(JSON.stringify(scene))}`; let b = await pics.get(key).catch(() => null); if (!b) { b = await looped(scene, name, signal); pics.put(key, b).catch(() => {}); } if (signal.aborted) throw gone(); return URL.createObjectURL(new Blob([b], { type: 'image/png' })); }
async function kept(scene, names, o) {
  const key = VERSION + ':' + names.join() + ':' + hash(JSON.stringify(scene)); let r = here.get(key) || await pics.get(key).catch(() => null); if (!r) { r = await drawn(scene, names, o); pics.put(key, r).catch(() => {}); } here.set(key, r); if (here.size > 24) here.delete(here.keys().next().value); return r;
}
const colour = (r) => { const d = new Uint8ClampedArray(r.w * r.h * 4); for (let i = 0; i < r.index.length; i++) { const c = r.palette[r.index[i]]; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; } return new ImageData(d, r.w, r.h); };

const loadReady = async (name) => Object.fromEntries(await Promise.all(COVER.map(async (n) => { const { w, h } = SHAPES[n], i = new Image(); i.src = new URL(`../art/ready/${name}-${n}.png`, import.meta.url); await i.decode(); const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d'); x.drawImage(i, 0, 0); return [n, x.getImageData(0, 0, w, h)]; })));
let tones; const toneOf = async (name) => ((tones = tones || await (await fetch(new URL('../art/ready/tones.json', import.meta.url))).json())[name] || {});
// a cover in all its shapes: { pics: { hero, tall, card, share }, tone }
export async function coverOf(cover, o) {
  if (cover.ready) return { pics: await loadReady(cover.ready), tone: await toneOf(cover.ready) };
  const r = await kept(cover.scene, COVER, { ...o, first: true }); return { pics: Object.fromEntries(COVER.map((n) => [n, colour(r[n])])), tone: tone(r) };
}
export async function sceneUrl(scene, o) { const r = await kept(scene, ['inline'], o); return URL.createObjectURL(new Blob([await png(r.inline)], { type: 'image/png' })); }

// the new picture comes in over the old one cell by cell, from the right, where its subject is
const B8 = Array.from({ length: 64 }, (_, i) => { let x = i & 7, y = i >> 3, v = 0; for (let b = 0; b < 3; b++) { v = v * 4 + (((x ^ y) & 1) * 2 + (y & 1)); x >>= 1; y >>= 1; } return v / 64; });
export function reveal(canvas, img, ms = 700) {
  if (!canvas || !img) return; const { width: w, height: h } = img, x = canvas.getContext('2d'); cancelAnimationFrame(canvas.raf);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; ms = 0; } if (!canvas.shown) ms = Math.min(ms, 500); canvas.shown = true;
  if (!ms || matchMedia('(prefers-reduced-motion:reduce)').matches || !canvas.offsetWidth) return x.putImageData(img, 0, 0);
  const cur = x.getImageData(0, 0, w, h), to = new Uint32Array(img.data.buffer), at = new Uint32Array(cur.data.buffer), t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / ms) * 1.7; for (let i = 0, y = 0; y < h; y++) for (let q = 0; q < w; q++, i++) if (B8[(y & 7) * 8 + (q & 7)] + (1 - q / w) * 0.7 <= k) at[i] = to[i]; x.putImageData(cur, 0, 0); if (t - t0 < ms) canvas.raf = requestAnimationFrame(step); else x.putImageData(img, 0, 0); };
  canvas.raf = requestAnimationFrame(step);
}

// 1200 by 630: the art, its grid, and the title with its colours. Nothing else.
const TINT = { green: '#7dffc0', blue: '#a6ceff', gold: '#ffd65a', pink: '#ffb0d6' }, FLAG = [['#fff', [6, 0], [6, 2]], ['#d62828', [6, 0], [6, 1]], ['#fcd856', [4, 0]], ['#003f87', [2, 0]]]; // bands from the bottom left corner, on a flag 6 by 3
export async function shareImage(name, img, shade = 0.2, fills = []) {
  const W = 1200, H = 630, { title, fills: F } = trim(name || 'Untitled', fills), c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d'), a = document.createElement('canvas'); a.width = img.width; a.height = img.height; a.getContext('2d').putImageData(img, 0, 0);
  x.imageSmoothingEnabled = false; x.drawImage(a, 0, 0, W, H); x.fillStyle = 'rgba(2,3,10,.38)'; for (let i = 0; i < W; i += 3) x.fillRect(i, 0, 1, H); for (let i = 0; i < H; i += 3) x.fillRect(0, i, W, 1);
  const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, `rgba(5,7,16,${shade + 0.16})`); g.addColorStop(0.36, `rgba(5,7,16,${shade + 0.1})`); g.addColorStop(0.68, 'rgba(5,7,16,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  const font = (q, z) => { q.font = `400 ${z}px Inter, system-ui, sans-serif`; q.letterSpacing = `${-0.03 * z}px`; q.textBaseline = 'alphabetic'; }; await document.fonts.load('400 80px Inter', title).catch(() => {}); let size = 92, lines;
  for (; size > 40; size -= 4) { font(x, size); lines = ['']; for (const w of title.split(' ')) { const t = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (x.measureText(t).width > 650 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = t; } if (lines.length * size * 1.08 <= 500 && lines.every((l) => x.measureText(l).width <= 660)) break; }
  const shadow = () => { x.shadowColor = 'rgba(4,8,24,.5)'; x.shadowBlur = 24; }, lh = size * 1.08; let at = 0;
  lines.forEach((l, i) => {
    const y = H - 68 - (lines.length - 1 - i) * lh, mine = F.map(([p, q, n]) => [Math.max(0, p - at), Math.min(l.length, q - at), n]).filter(([p, q]) => q > p); at += l.length + 1;
    for (const [words, n, from] of pieces(l, mine).reduce((o, [t, k]) => { o.list.push([t, k, o.n]); o.n += t.length; return o; }, { list: [], n: 0 }).list) {
      const X = 62 + x.measureText(l.slice(0, from)).width; shadow(); if (n !== 'seychelles') { x.fillStyle = TINT[n] || '#fff'; x.fillText(words, X, y); continue; }
      // the flag, stretched to the words and cut to their shape, inside a fine white edge
      const w = x.measureText(words).width, f = Object.assign(document.createElement('canvas'), { width: W, height: H }), q = f.getContext('2d'), top = y - size * 0.769, h = size * 0.8, on = ([u, v]) => [X + (u / 6) * w, top + (v / 3) * h]; x.strokeStyle = '#fff'; x.lineWidth = 3; x.lineJoin = 'round'; x.strokeText(words, X, y); x.shadowColor = 'transparent';
      font(q, size); q.fillStyle = '#007a3d'; q.fillText(words, X, y); q.globalCompositeOperation = 'source-atop'; q.fillRect(0, 0, W, H); for (const [ink, ...far] of FLAG) { q.fillStyle = ink; q.beginPath(); for (const p of [[0, 3], [0, 0], ...far]) q.lineTo(...on(p)); q.fill(); } x.drawImage(f, 0, 0);
    }
  });
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
