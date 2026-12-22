// Words in a title that wear a colour, or a flag. The title itself stays plain text everywhere; a post keeps beside it
// `fills`, a list of [from, to, name] counted in characters. The pages, the editor and the server share this.
import { esc } from './markdown.js';
export const FILLS = { green: 'Green', blue: 'Blue', gold: 'Gold', pink: 'Pink', seychelles: 'Seychelles flag' };

// in order, inside the title, none over another, none only spaces
export function sane(title, fills) {
  const T = String(title || ''), out = []; let last = 0;
  for (const f of (Array.isArray(fills) ? fills : []).filter((f) => Array.isArray(f) && Object.hasOwn(FILLS, f[2]) && Number.isInteger(f[0]) && Number.isInteger(f[1])).map((f) => [f[0], f[1], f[2]]).sort((a, b) => a[0] - b[0]).slice(0, 12)) {
    let [a, b] = [Math.max(last, f[0]), Math.min(T.length, f[1])]; while (a < b && /\s/.test(T[a])) a++; while (b > a && /\s/.test(T[b - 1])) b--; if (b <= a) continue;
    const p = out[out.length - 1]; if (p && p[2] === f[2] && !T.slice(p[1], a).trim()) p[1] = b; else out.push([a, b, f[2]]); last = b;
  }
  return out;
}
// the title as HTML
export function dress(title, fills) { let o = '', at = 0; const T = String(title || ''); for (const [a, b, n] of sane(T, fills)) { o += `${esc(T.slice(at, a))}<span class="fi ${n}">${esc(T.slice(a, b))}</span>`; at = b; } return o + esc(T.slice(at)); }
// the same as pieces, for the picture that is drawn: [[words, name or '']]
export function pieces(title, fills) { const o = [], T = String(title || ''); let at = 0; for (const [a, b, n] of sane(T, fills)) { if (a > at) o.push([T.slice(at, a), '']); o.push([T.slice(a, b), n]); at = b; } if (at < T.length) o.push([T.slice(at), '']); return o; }
// give characters a to b a colour, or take it off with ''
export function fill(title, fills, a, b, name) { const o = []; for (const f of sane(title, fills)) { if (f[1] <= a || f[0] >= b) { o.push(f); continue; } if (f[0] < a) o.push([f[0], a, f[2]]); if (f[1] > b) o.push([b, f[1], f[2]]); } if (name) o.push([a, b, name]); return sane(title, o); }
// the colours keep to their words while the title is typed in
export function follow(was, now, fills) {
  if (was === now || !(fills || []).length) return fills || []; let a = 0; const m = Math.min(was.length, now.length); while (a < m && was[a] === now[a]) a++; let z = 0; while (z < m - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
  const from = a, to = was.length - z, by = now.length - was.length, typed = /^\S*$/.test(now.slice(a, now.length - z));
  // letters typed against the end of a coloured word belong to it; a space ends it
  return sane(now, fills.map(([s, e, n]) => { const S = s >= to ? s + by : s <= from ? s : to + by, E = e < from ? e : e > to || (e === to && e > from) ? e + by : e === from ? (typed && from === to ? e + by : e) : from; return [S, E, n]; }));
}
// spaces tidied the way a saved title has them, with the colours moved to match
export function trim(title, fills) { const T = String(title || ''), map = []; let o = ''; for (let i = 0; i < T.length; i++) { map.push(o.length); const c = /\s/.test(T[i]) ? ' ' : T[i]; if (c === ' ' && (!o || o.endsWith(' '))) continue; o += c; } map.push(o.length); const t = o.trimEnd(); return { title: t, fills: sane(t, sane(T, fills).map(([a, b, n]) => [map[a], map[b], n])) }; }
