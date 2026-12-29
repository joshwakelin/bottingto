// Finds posts by what somebody types: whole words, the start of a word, other forms of it (proxy, proxies) and small slips (webhok).
// Titles count for most, then what a post is about, then the words inside it. The page and the tests share this.
const fold = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '');
export const words = (s) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);
// one form for every form of a word. It need not be a real word, only the same one each time
export const stem = (w) => { if (w.length < 4 || /\d/.test(w)) return w; let s = w.replace(/ies$/, 'y').replace(/(s|x|z|ch|sh)es$/, '$1').replace(/([^su])s$/, '$1'); if (s.length > 5) s = s.replace(/([a-z]{3,})(?:ing|ed)$/, '$1').replace(/([^aeiouls])\1$/, '$1'); return s.replace(/e$/, '').replace(/y$/, 'i'); };
// how many slips apart two words are: a letter wrong, missing, extra, or two swapped. Gives up past `most`
export const slips = (a, b, most) => { if (Math.abs(a.length - b.length) > most) return most + 1; let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const r = [i]; let low = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, r[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); r.push(v); if (v < low) low = v; } if (low > most) return most + 1; p2 = p; p = r; } return p[b.length]; };
const room = (w) => (w.length > 8 ? 2 : w.length > 3 ? 1 : 0);
// how well one typed word fits one word of a post: 1 the same word, less for its start, less again for a slip, 0 not at all
export const fits = (q, w) => { if (q === w) return 1; const a = stem(q), b = stem(w); if (a === b) return 0.95; if (q.length > 1 && w.startsWith(q)) return 0.8; const n = room(q); if (n && a[0] === b[0]) { const d = slips(a, b, n); if (d <= n) return d === 1 ? 0.5 : 0.35; } return 0; };

const FIELDS = [['title', 10], ['category', 4], ['author', 4], ['description', 5], ['text', 1.4]], cut = new WeakMap();
const parts = (p) => { let c = cut.get(p); if (!c) cut.set(p, (c = FIELDS.map(([f]) => { const m = new Map(); for (const w of words(p[f])) m.set(w, (m.get(w) || 0) + 1); return m; }))); return c; };
// the posts that have every word, best first, each with the piece of its text that has them
export function search(posts, typed) {
  const Q = [...new Set(words(typed))]; if (!Q.length) return posts.map((post) => ({ post, score: 0, hit: new Set() }));
  return posts.map((post, at) => {
    const P = parts(post), hit = new Set(); let score = 0; for (const q of Q) { let best = 0; P.forEach((m, i) => { for (const [w, n] of m) { const f = fits(q, w); if (!f) continue; hit.add(w); best = Math.max(best, f * FIELDS[i][1] * (1 + Math.min(4, n - 1) * 0.12)); } }); if (!best) return null; score += best; }
    if (fold(post.title).includes(fold(typed).trim())) score += 6; return { post, score: score - at * 0.001, hit };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
}
// a line from inside the post with the words that matched, as pieces: [text, is it a match]. Null when they are not in its text
export function piece(text, hit, typed, long = 150) {
  const T = String(text || ''), M = [...T.matchAll(/[\p{L}\p{N}'’]+/gu)].filter((m) => words(m[0]).some((w) => hit.has(w))); if (!M.length) return null;
  // where the most of them stand together
  let from = M[0].index, most = 0; for (const m of M) { const s = new Set(M.filter((x) => x.index >= m.index && x.index < m.index + long * 0.7).map((x) => stem(words(x[0])[0] || ''))); if (s.size > most) { most = s.size; from = m.index; } }
  let a = Math.max(0, from - 40); if (a) { const sp = T.indexOf(' ', a); a = sp >= 0 && sp < from ? sp + 1 : a; } let b = Math.min(T.length, a + long); if (b < T.length) { const sp = T.lastIndexOf(' ', b); if (sp > from) b = sp; }
  const out = a ? [['…', false]] : []; let at = a; for (const m of M) { if (m.index < a || m.index + m[0].length > b) continue; if (m.index > at) out.push([T.slice(at, m.index), false]); out.push([m[0], true]); at = m.index + m[0].length; } if (at < b) out.push([T.slice(at, b), false]); if (b < T.length) out.push(['…', false]); return out;
}
