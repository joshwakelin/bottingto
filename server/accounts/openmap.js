// Reads single squares out of a map of the whole world that is one big file on another site: the PMTiles format, version 3
// (github.com/protomaps/PMTiles), with Mapbox vector tiles in it. Only the bytes needed are asked for. What comes back is
// somebody else's: its size is limited, and only numbers and short words are taken from it.
import { gunzip } from 'node:zlib'; import { promisify } from 'node:util';
const unzip = promisify(gunzip), MOST = 8_000_000, OPEN = (b) => unzip(b, { maxOutputLength: 40_000_000 });

// One after another through the bytes: numbers of 7 bits a byte, and the fields of a protocol buffer
class Bytes {
  constructor(b) { this.b = b; this.i = 0; }
  num() { let v = 0, m = 1, x; do { if (this.i >= this.b.length || m > 2 ** 56) throw new Error('map: cut short'); x = this.b[this.i++]; v += (x & 127) * m; m *= 128; } while (x > 127); return v; }
  part() { const n = this.num(), a = this.i; if (a + n > this.b.length) throw new Error('map: cut short'); this.i += n; return this.b.subarray(a, a + n); }
  // calls take[field](value) for the fields it knows, with bytes for the ones that have a length
  each(take) { while (this.i < this.b.length) { const k = this.num(), f = Math.floor(k / 8), w = k & 7; let v; if (w === 0) v = this.num(); else if (w === 2) v = this.part(); else if (w === 1 || w === 5) { const n = w === 1 ? 8 : 4; if (this.i + n > this.b.length) throw new Error('map: cut short'); v = n === 8 ? this.b.readDoubleLE(this.i) : this.b.readFloatLE(this.i); this.i += n; } else throw new Error('map: not a tile'); if (Object.hasOwn(take, f)) take[f](v); } }
}
const all = (b) => { const r = new Bytes(b), out = []; while (r.i < b.length) out.push(r.num()); return out; }, signed = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
const lines = (g) => { const out = []; let x = 0, y = 0, l = null; for (let i = 0; i < g.length;) { const c = g[i++], op = c & 7; let n = Math.floor(c / 8); if (op === 7) { if (l) l.push(l[0]); continue; } if (op !== 1 && op !== 2) break; while (n-- > 0 && i + 1 < g.length) { x += signed(g[i++]); y += signed(g[i++]); if (op === 1) out.push(l = []); if (l) l.push([x, y]); } } return out; };

// One tile: { water: [{ type: 1 point, 2 line or 3 area, is: { kind … }, lines() }] …}, for the layers in `want`. Points go from 0 to 1
export function tileOf(buf, want) {
  const out = {};
  new Bytes(buf).each({ 3: (b) => {
    let name = '', size = 4096; const feats = [], keys = [], vals = [];
    new Bytes(b).each({ 1: (v) => { name = String(v); }, 2: (v) => feats.push(v), 3: (v) => keys.push(v.toString('utf8')), 5: (v) => { size = v || 4096; }, 4: (v) => { let x = null; new Bytes(v).each({ 1: (s) => { x = s.toString('utf8').slice(0, 200); }, 2: (n) => { x = n; }, 3: (n) => { x = n; }, 4: (n) => { x = n; }, 5: (n) => { x = n; }, 6: (n) => { x = signed(n); }, 7: (n) => { x = !!n; } }); vals.push(x); } });
    if (!want.includes(name)) return;
    out[name] = feats.map((v) => { let tags = [], type = 0, geo = null; new Bytes(v).each({ 2: (t) => { tags = all(t); }, 3: (n) => { type = n; }, 4: (g) => { geo = g; } }); const is = new Map(); for (let i = 0; i + 1 < tags.length; i += 2) is.set(keys[tags[i]], vals[tags[i + 1]]); return { type, is, lines: () => (geo ? lines(all(geo)).map((l) => l.map(([x, y]) => [x / size, y / size])) : []) }; });
  } });
  return out;
}

// Where a square is in the file: they are numbered along a Hilbert curve, zoom after zoom
export function tileId(z, x, y) { let id = (4 ** z - 1) / 3; for (let s = 2 ** (z - 1); s >= 1; s /= 2) { const rx = x & s ? 1 : 0, ry = y & s ? 1 : 0; id += s * s * ((3 * rx) ^ ry); x &= s - 1; y &= s - 1; if (!ry) { if (rx) { x = s - 1 - x; y = s - 1 - y; } [x, y] = [y, x]; } } return id; }
const folder = (b) => { const r = new Bytes(b), n = r.num(); if (n > 100_000) throw new Error('map: not a folder'); const l = Array.from({ length: n }, () => ({})); let id = 0; for (const e of l) e.id = id += r.num(); for (const e of l) e.run = r.num(); for (const e of l) e.size = r.num(); l.forEach((e, i) => { const v = r.num(); e.at = v ? v - 1 : l[i - 1].at + l[i - 1].size; }); return l; };

// openMap(address) opens the file: get(z, x, y, layers) is one tile, or null where there is nothing. Made anew for each round of
// work: the file is replaced now and then, and when that happens half way, it stops.
export async function openMap(url, { ask = fetch, wait = 15_000 } = {}) {
  let mark = null; const kept = new Map();
  const read = async (at, size) => {
    if (!(size > 0 && size <= MOST) || !Number.isSafeInteger(at)) throw new Error('map: a part of a size that cannot be');
    const r = await ask(url, { headers: { range: `bytes=${at}-${at + size - 1}` }, signal: AbortSignal.timeout(wait) });
    if (r.status !== 206) { await r.body?.cancel(); throw new Error('map: answered ' + r.status); }
    const e = r.headers.get('etag'); if (mark === null) mark = e; else if (e !== mark) { await r.body?.cancel(); throw new Error('map: replaced while reading'); }
    const b = Buffer.from(await r.arrayBuffer()); if (b.length !== size) throw new Error('map: cut short'); return b;
  };
  const h = await read(0, 127), n = (i) => Number(h.readBigUInt64LE(i)); if (h.toString('latin1', 0, 7) !== 'PMTiles' || h[7] !== 3 || h[97] !== 2 || h[98] !== 2 || h[99] !== 1) throw new Error('map: not a file this can read');
  const list = (at, size) => { if (!kept.has(at)) { const p = read(at, size).then(OPEN).then(folder); kept.set(at, p); p.catch(() => kept.delete(at)); } return kept.get(at); }, top = await list(n(8), n(16));
  const get = async (z, x, y, layers) => {
    const w = 2 ** z, id = y >= 0 && y < w ? tileId(z, ((x % w) + w) % w, y) : -1; if (id < 0 || z > h[101]) return null;
    for (let l = top, deep = 0; deep < 4; deep++) {
      let a = 0, b = l.length - 1; while (a < b) { const m = Math.ceil((a + b) / 2); if (l[m].id <= id) a = m; else b = m - 1; } const e = l[a]; if (!e || e.id > id) return null;
      if (e.run) return id < e.id + e.run ? tileOf(await OPEN(await read(n(56) + e.at, e.size)), layers) : null;
      l = await list(n(40) + e.at, e.size);
    }
    return null;
  };
  return { get };
}
