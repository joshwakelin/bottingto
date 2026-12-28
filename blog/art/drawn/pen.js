// Pixel art drawn flat, a cell at a time: no models, no camera. A sheet holds one thing; it is given its outline and laid on the picture.
// Light always comes from the upper left. Every material is a ramp of six colours, dark to light, whose darks lean to violet and whose
// lights lean to yellow; a surface is only ever painted with steps of its ramp.
export const hash = (x, y = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export const noise = (x, y) => { const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v), p = hash(a, b), q = hash(a + 1, b), r = hash(a, b + 1), w = hash(a + 1, b + 1); return p + (q - p) * s + (r - p) * t + (p - q - r + w) * s * t; };
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const dots = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
export const hex = (s) => parseInt(s.slice(1), 16), rgb = (c) => [c >> 16, (c >> 8) & 255, c & 255], pack = (r, g, b) => (Math.max(0, Math.min(255, Math.round(r))) << 16) | (Math.max(0, Math.min(255, Math.round(g))) << 8) | Math.max(0, Math.min(255, Math.round(b)));
export const ramp = (s) => s.split(' ').map(hex), at = (R, i) => R[Math.max(0, Math.min(R.length - 1, Math.round(i)))];
// the line round a thing: its own colour, deep and turned to violet
export const ink = (c, k = 0.36) => { const [r, g, b] = rgb(c); return pack(r * k + 10, g * k * 0.86 + 6, b * k + 24); };

export class Sheet {
  constructor(w, h) { this.w = w; this.h = h; this.c = new Int32Array(w * h).fill(-1); }
  get(x, y) { return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : this.c[y * this.w + x]; }
  set(x, y, c) { x |= 0; y |= 0; if (c >= 0 && x >= 0 && y >= 0 && x < this.w && y < this.h) this.c[y * this.w + x] = c; }
  // every cell in a box for which fn gives a colour
  each(x0, y0, x1, y1, fn) { x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(this.w - 1, Math.ceil(x1)); y1 = Math.min(this.h - 1, Math.ceil(y1)); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const c = fn(x, y); if (c >= 0) this.c[y * this.w + x] = c; } return this; }
  rect(x, y, w, h, c) { return this.each(x, y, x + w - 1, y + h - 1, typeof c === 'function' ? c : () => c); }
  line(x0, y0, x1, y1, c, wide = 1) { const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) { const x = Math.round(x0 + (x1 - x0) * i / n), y = Math.round(y0 + (y1 - y0) * i / n); for (let k = 0; k < wide; k++) this.set(x + k, y, c); } return this; }
  // a drawing in letters: each stands for a colour, a space for nothing
  stamp(x, y, rows, key, flip) { rows.forEach((r, j) => [...r].forEach((q, i) => { if (q !== ' ' && key[q] !== undefined) this.set(x + (flip ? r.length - 1 - i : i), y + j, key[q]); })); return this; }
  // outlined: a line all round, lighter where the light falls, so that it holds the shape without shouting
  lined(k = 0.36, { under = true } = {}) { const s = this.c.slice(), { w, h } = this; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (s[i] >= 0) continue; const u = y ? s[i - w] : -1, d = y < h - 1 ? s[i + w] : -1, l = x ? s[i - 1] : -1, r = x < w - 1 ? s[i + 1] : -1; const c = d >= 0 ? d : r >= 0 ? r : l >= 0 ? l : under ? u : -1; if (c >= 0) this.c[i] = ink(c, d >= 0 || r >= 0 ? k * 1.35 : k); } return this; }
  onto(p, dx = 0, dy = 0) { for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) { const c = this.c[y * this.w + x]; if (c >= 0) p.set(x + dx, y + dy, c); } return p; }
}
// how lit a round upright thing is across its width, t from -1 to 1: the bright band sits left of the middle, a little light comes back at the far edge
export const round = (t) => (t < -0.86 ? 3 : t < -0.62 ? 4 : t < -0.22 ? 5 : t < 0.2 ? 4 : t < 0.55 ? 3 : t < 0.86 ? 2 : 1);
