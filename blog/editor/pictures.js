// Pictures in the editor: drawing them one after another, keeping them, bringing a new cover in cell by cell, and the
// picture that goes with a link when the post is shared.
import { draw } from '../art/draw.js'; import { png } from '../art/png.js'; import { tone, SHAPES } from '../art/shapes.js'; import { pics } from './store.js';
const VERSION = 1, COVER = ['hero', 'tall', 'card', 'share'], here = new Map();
const hash = (s) => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (Math.imul(a, 33) ^ c) >>> 0; b = (Math.imul(b, 31) ^ c) >>> 0; } return a.toString(36) + b.toString(36); };
const gone = () => new DOMException('Stopped', 'AbortError');

// one drawing at a time: the cover goes in front of the scenes inside the post
const queue = []; let now = null;
const next = () => { if (now || !queue.length) return; now = queue.shift(); draw(now.scene, now.names, { signal: now.signal, onProgress: now.onProgress }).then(now.ok, now.no).finally(() => { now = null; next(); }); };
const drawn = (scene, names, { signal, onProgress, first } = {}) => new Promise((ok, no) => { if (signal && signal.aborted) return no(gone()); const j = { scene, names, signal, onProgress, ok, no }; if (signal) signal.addEventListener('abort', () => { const i = queue.indexOf(j); if (i >= 0) { queue.splice(i, 1); no(gone()); } }, { once: true }); first ? queue.unshift(j) : queue.push(j); next(); });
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

// 1200 by 630: the art, its grid, and the title. Nothing else.
export async function shareImage(title, img, shade = 0.2) {
  const W = 1200, H = 630, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d'), a = document.createElement('canvas'); a.width = img.width; a.height = img.height; a.getContext('2d').putImageData(img, 0, 0);
  x.imageSmoothingEnabled = false; x.drawImage(a, 0, 0, W, H); x.fillStyle = 'rgba(2,3,10,.38)'; for (let i = 0; i < W; i += 3) x.fillRect(i, 0, 1, H); for (let i = 0; i < H; i += 3) x.fillRect(0, i, W, 1);
  const g = x.createLinearGradient(0, 0, W, 0); g.addColorStop(0, `rgba(5,7,16,${shade + 0.16})`); g.addColorStop(0.36, `rgba(5,7,16,${shade + 0.1})`); g.addColorStop(0.68, 'rgba(5,7,16,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
  await document.fonts.load('400 80px Inter', title).catch(() => {}); const words = String(title || 'Untitled').trim().split(/\s+/); let size = 92, lines;
  for (; size > 40; size -= 4) { x.font = `400 ${size}px Inter, system-ui, sans-serif`; x.letterSpacing = `${-0.03 * size}px`; lines = ['']; for (const w of words) { const t = lines.at(-1) ? lines.at(-1) + ' ' + w : w; if (x.measureText(t).width > 650 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = t; } if (lines.length * size * 1.08 <= 500 && lines.every((l) => x.measureText(l).width <= 660)) break; }
  x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.shadowColor = 'rgba(4,8,24,.5)'; x.shadowBlur = 24; const lh = size * 1.08; lines.forEach((l, i) => x.fillText(l, 62, H - 68 - (lines.length - 1 - i) * lh));
  return new Promise((ok) => c.toBlob(ok, 'image/png'));
}
