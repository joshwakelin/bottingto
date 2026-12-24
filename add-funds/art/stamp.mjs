// Draws the picture on the postage stamp on the Add funds page: the homepage's own Seychelles hero, drawn by the homepage's own code,
// framed for a stamp and tied into a loop that has no seam.
//   PLAYWRIGHT=/path/to/playwright node add-funds/art/stamp.mjs   -> add-funds/assets/stamp.png and stamp.webp, stamp-phone.png and stamp-phone.webp
// The .png is one picture. The .webp is the film: six seconds at 12 frames a second, one frame under the other; the page plays it by
// sliding it up. One pixel in a file is one cell, shown at 3 screen pixels with the lines between the cells on top, as on the homepage.
// Run it again when the hero in index.html changes.
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync, existsSync } from 'node:fs'; import { createServer } from 'node:http'; import { fileURLToPath } from 'node:url'; import { deflateSync } from 'node:zlib';
import { png } from '../../blog/art/png.js';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright'), root = fileURLToPath(new URL('../../', import.meta.url)), dir = fileURLToPath(new URL('../assets/', import.meta.url));
// columns, rows, how close the lens is, where the horizon lies (0 top, 1 bottom)
const SHAPES = { stamp: [260, 128, 1, 0.6], 'stamp-phone': [160, 62, 1.45, 0.5] }, SECONDS = 6, FRAMES = 72, STANDS = 2;
// The hero never repeats: its palms, flag, ripples and foam each move at a speed of their own. Here each speed is the nearest one that
// comes round once in the loop, or a whole number of times. The tortoise stands still and the birds are away, as both need longer.
const W = `(${2 * Math.PI / SECONDS})`, SPEEDS = [
  ['a=u*6.2-t*5.4', `a=u*6.2-t*5*${W}`], ['Math.sin(u*13.5-t*8.6+v*2.6)', `Math.sin(u*13.5-t*8*${W}+v*2.6)`], ['Math.sin(u*6.2-t*5.4+1.3)', `Math.sin(u*6.2-t*5*${W}+1.3)`],
  ['Math.sin(t*.37+p.sd)', 'Math.sin(p.sd)'], ['Math.sin(t*.8+f.ph)', `Math.sin(t*${W}+f.ph)`], ['Math.sin(t*2.1+f.ph*1.7)', `Math.sin(t*2*${W}+f.ph*1.7)`], ['Math.sin(t*1.05+f.ph)', `Math.sin(t*${W}+f.ph)`],
  ['cf=((t*4)%CF+CF)%CF', `cf=((t*CF/${SECONDS})%CF+CF)%CF`], ['Math.sin(x*1.7+t*1.3+Math.sin(z*.9-t*.8)*1.4)*Math.sin(z*2.3-t*1.1+x*.4)', `Math.sin(x*1.7+t*${W}+Math.sin(z*.9-t*${W})*1.4)*Math.sin(z*2.3-t*${W}+x*.4)`],
  ['vn(cc*.11+t*.3+rr*7.3,rr*.9)', `vn(cc*.11+.9*Math.sin(t*${W})+rr*7.3,rr*.9)`], ['Math.sin(t*.9+x*.08-z*.015)', `Math.sin(t*${W}+x*.08-z*.015)`], ['Math.sin(t*.85+z*.22)+.25*Math.sin(t*1.6+z*.61)', `Math.sin(t*${W}+z*.22)+.25*Math.sin(t*2*${W}+z*.61)`],
  ['vn(x*7+t*.6,z*3)', `vn(x*7+.6*Math.sin(t*${W}),z*3)`], ['drawFlag(t);yield;drawBirds(t);', 'drawFlag(t);yield;'], ['drawTortoise(t);PF', `drawTortoise(${STANDS});PF`],
];
let src = readFileSync(root + 'index.html', 'utf8'); const swap = (h, a, b) => { if (h.split(a).length !== 2) throw new Error('the hero has changed: ' + a); return h.replace(a, () => b); }; for (const [a, b] of SPEEDS) src = swap(src, a, b);
const page = (cols, rows, zoom, line) => { const box = `position:fixed!important;left:0;top:0;width:${cols * 3}px!important;height:${rows * 3}px!important;min-height:0;z-index:99`; return swap(swap(src.replace('</head>', '<style>#hero{position:static!important}</style><script>window.SEY_T=0</script></head>').replace(/<div class="art/g, '<div class="noart'), 'id="bg" class="scene"', `id="bg" class="scene" style="${box}"`), 'eTop=Math.atan(hr/FF);', `FF*=${zoom};hr=${line}*rows;eTop=Math.atan(hr/FF);`); };
const server = createServer((q, r) => { const u = new URL(q.url, 'http://x'), n = u.pathname.slice(1); if (SHAPES[n]) { r.setHeader('content-type', 'text/html'); return r.end(page(...SHAPES[n])); } const f = root + n; if (!n.includes('..') && existsSync(f) && /\.\w+$/.test(f)) return r.end(readFileSync(f)); r.statusCode = 404; r.end(); }).listen(0, '127.0.0.1'); await new Promise((ok) => server.once('listening', ok));
const browser = await chromium.launch();
const write = async (file, w, h, px) => { const map = new Map(), palette = [], index = new Uint8Array(w * h); for (let i = 0; i < index.length; i++) { const c = (px[i * 3] << 16) | (px[i * 3 + 1] << 8) | px[i * 3 + 2]; if (!map.has(c)) { map.set(c, palette.length); palette.push([px[i * 3], px[i * 3 + 1], px[i * 3 + 2]]); } index[i] = map.get(c); } if (palette.length > 256) throw new Error('too many colours'); writeFileSync(file, await png({ w, h, palette, index }, (raw) => deflateSync(raw, { level: 9 }))); };
await Promise.all(Object.entries(SHAPES).map(async ([name, [cols, rows]]) => {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' }); await p.goto(`http://127.0.0.1:${server.address().port}/${name}`); await p.waitForFunction(() => document.querySelector('#bg canvas').classList.contains('on'), null, { timeout: 60000 }); await p.waitForTimeout(400);
  // a WebP at full quality keeps every cell as it was drawn
  const [film, one] = await p.evaluate(([n, s]) => { const v = document.querySelector('#bg canvas'), { width: w, height: h } = v, c = document.createElement('canvas'), x = c.getContext('2d'); c.width = w; c.height = h * n; for (let k = 0; k < n; k++) { window.SEY_FR(k * s / n); x.drawImage(v, 0, k * h); } const d = x.getImageData(0, 0, w, h).data; let t = ''; for (let i = 0; i < d.length; i += 4) t += String.fromCharCode(d[i], d[i + 1], d[i + 2]); return [c.toDataURL('image/webp', 1).split(',')[1], btoa(t)]; }, [FRAMES, SECONDS]); await p.close();
  writeFileSync(`${dir}${name}.webp`, Buffer.from(film, 'base64')); await write(`${dir}${name}.png`, cols, rows, Buffer.from(one, 'base64'));
}));
await browser.close(); server.close();
