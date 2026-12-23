// A small palette PNG, one pixel a cell: a whole cover is some tens of kilobytes. `deflate` is the browser's own unless given one.
const T = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc = (b) => { let c = 0xffffffff; for (const v of b) c = T[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const o = new Uint8Array(data.length + 12), v = new DataView(o.buffer); v.setUint32(0, data.length); for (let i = 0; i < 4; i++) o[4 + i] = type.charCodeAt(i); o.set(data, 8); v.setUint32(data.length + 8, crc(o.subarray(4, data.length + 8))); return o; };
const zip = async (raw) => new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
const SIGN = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), join = (parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const ihdr = (w, h) => { const d = new Uint8Array(13), v = new DataView(d.buffer); v.setUint32(0, w); v.setUint32(4, h); d[8] = 8; d[9] = 3; return chunk('IHDR', d); }, END = () => chunk('IEND', new Uint8Array(0));
const rows = (index, W, x, y, w, h) => { const raw = new Uint8Array((w + 1) * h); for (let r = 0; r < h; r++) raw.set(index.subarray((y + r) * W + x, (y + r) * W + x + w), r * (w + 1) + 1); return raw; };
export const png = async (r, deflate = zip) => join([SIGN, ihdr(r.w, r.h), chunk('PLTE', Uint8Array.from(r.palette.flat())), chunk('IDAT', await deflate(rows(r.index, r.w, 0, 0, r.w, r.h))), END()]);
