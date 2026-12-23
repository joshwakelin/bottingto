// A small palette PNG, one pixel a cell: a whole cover is some tens of kilobytes. `deflate` is the browser's own unless given one.
const T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const o = new Uint8Array(data.length + 12), v = new DataView(o.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); o.set(data, 8); v.setUint32(data.length + 8, crc(o.subarray(4, data.length + 8))); return o; };
const zip = async (raw) => new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const SIGN = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const ihdr = (w, h) => { const d = new Uint8Array(13), v = new DataView(d.buffer); v.setUint32(0, w); v.setUint32(4, h); d[8] = 8; d[9] = 3; return chunk('IHDR', d); }, END = () => chunk('IEND', new Uint8Array(0));
const rows = (index, W, x, y, w, h) => { const raw = new Uint8Array((w + 1) * h); for (let r = 0; r < h; r++) raw.set(index.subarray((y + r) * W + x, (y + r) * W + x + w), r * (w + 1) + 1); return raw; };
export const png = async (r, deflate = zip) => join([SIGN, ihdr(r.w, r.h), chunk('PLTE', Uint8Array.from(r.palette.flat())), chunk('IDAT', await deflate(rows(r.index, r.w, 0, 0, r.w, r.h))), END()]);

// A moving one: the first frame whole, then only the cells that change, in the smallest box that holds them. Browsers play it like any
// picture. `frames` is an array of cells, all in one palette of at most 255 colours
export async function moving({ w, h, palette, frames, fps }, deflate = zip) {
  const none = palette.length, N = [], n = w * h; let last = frames[0]; N.push({ x: 0, y: 0, w, h, raw: rows(last, w, 0, 0, w, h), hold: 1 });
  for (let f = 1; f < frames.length; f++) {
    const now = frames[f], d = new Uint8Array(n).fill(none); let x0 = w, x1 = -1, y0 = h, y1 = -1; for (let i = 0; i < n; i++) if (now[i] !== last[i]) { d[i] = now[i]; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) N[N.length - 1].hold++; else N.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, raw: rows(d, w, x0, y0, x1 - x0 + 1, y1 - y0 + 1), hold: 1 }); last = now;
  }
  const Z = await Promise.all(N.map((q) => deflate(q.raw))), see = new Uint8Array(none + 1).fill(255), ac = new Uint8Array(8); see[none] = 0; new DataView(ac.buffer).setUint32(0, N.length); let seq = 0;
  const out = [SIGN, ihdr(w, h), chunk('acTL', ac), chunk('PLTE', Uint8Array.from([...palette, palette[0]].flat())), chunk('tRNS', see)];
  N.forEach((q, i) => { const d = new Uint8Array(26), v = new DataView(d.buffer); [seq++, q.w, q.h, q.x, q.y].forEach((k, j) => v.setUint32(j * 4, k)); v.setUint16(20, q.hold); v.setUint16(22, fps); d[25] = i ? 1 : 0; out.push(chunk('fcTL', d)); if (!i) return out.push(chunk('IDAT', Z[0])); const b = new Uint8Array(Z[i].length + 4); new DataView(b.buffer).setUint32(0, seq++); b.set(Z[i], 4); out.push(chunk('fdAT', b)); });
  out.push(END()); return join(out);
}
