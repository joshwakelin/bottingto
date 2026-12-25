// Markdown for the blog, with a few blocks of our own. The editor and the published pages both use this file, so what you
// write is what readers get. Everything is escaped first: a post can hold no HTML of its own, only what is written here.
// The blocks are listed in blog/API.md.

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const slug = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');
const safe = (u) => { u = String(u || '').trim(); return /^(https?:\/\/|mailto:|\/(?!\/)|#|\.{1,2}\/|[a-z0-9_-]+(\/|\.|$))/i.test(u) && !/^(javascript|data|vbscript):/i.test(u.replace(/[\s\u0000-\u001f]/g, '')) ? u : '#'; };
export const FLAGS = { au: 'Australia', br: 'Brazil', ca: 'Canada', de: 'Germany', es: 'Spain', fr: 'France', gb: 'United Kingdom', in: 'India', jp: 'Japan', kr: 'South Korea', mx: 'Mexico', nl: 'Netherlands', pl: 'Poland', sc: 'Seychelles', us: 'United States' };

// ---------- split a document into its blocks, each with its own piece of the source ----------
const FENCE = /^ {0,3}(```+|~~~+)(.*)$/, OPEN = /^:::+\s*([a-z]+)\b(.*)$/i, SHUT = /^:::+\s*$/, ITEM = /^( {0,3})([-*+]|\d{1,3}[.)])\s+/, HEAD = /^(#{1,4})\s+(.*?)\s*#*\s*$/, RULE = /^ {0,3}([-*_])( *\1){2,}\s*$/, PIC = /^!\[([^\]]*)\]\(([^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"([^"]*)")?\)\s*$/, DELIM = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;
export function split(src) {
  const L = String(src ?? '').replace(/\r\n?/g, '\n').split('\n'), out = []; let i = 0;
  const add = (type, a, b) => out.push({ type, src: L.slice(a, b).join('\n') });
  const starts = (n) => FENCE.test(L[n]) || OPEN.test(L[n]) || HEAD.test(L[n]) || RULE.test(L[n]) || /^ {0,3}>/.test(L[n]) || ITEM.test(L[n]) || PIC.test(L[n]);
  while (i < L.length) {
    const l = L[i], a = i; if (!l.trim()) { i++; continue; } let m;
    if ((m = FENCE.exec(l))) { const f = m[1]; i++; while (i < L.length && !(L[i].trim().startsWith(f) && !L[i].trim().replace(/[`~]/g, ''))) i++; add('code', a, ++i); }
    else if (OPEN.test(l)) { let d = 1, f = null; i++; while (i < L.length && d) { const q = FENCE.exec(L[i]); if (q && (!f || L[i].trim().startsWith(f))) f = f ? null : q[1]; else if (!f) { if (SHUT.test(L[i])) d--; else if (OPEN.test(L[i])) d++; } i++; } add('box', a, i); }
    else if (HEAD.test(l)) add('head', a, ++i);
    else if (RULE.test(l)) add('rule', a, ++i);
    else if (/^ {0,3}>/.test(l)) { while (i < L.length && /^ {0,3}>/.test(L[i])) i++; add('quote', a, i); }
    else if (PIC.test(l)) add('pic', a, ++i);
    else if (l.includes('|') && i + 1 < L.length && L[i + 1].includes('-') && DELIM.test(L[i + 1])) { i += 2; while (i < L.length && L[i].trim() && L[i].includes('|')) i++; add('table', a, i); }
    else if (ITEM.test(l)) { i++; while (i < L.length) { if (L[i].trim()) { if (ITEM.test(L[i]) || /^\s{2,}/.test(L[i])) i++; else if (L[i - 1].trim() && !starts(i)) i++; else break; } else { let j = i; while (j < L.length && !L[j].trim()) j++; if (j < L.length && (ITEM.test(L[j]) || /^\s{2,}\S/.test(L[j]))) i = j; else break; } } add('list', a, i); }
    else { i++; while (i < L.length && L[i].trim() && !starts(i)) i++; add('text', a, i); }
  }
  return out;
}

// ---------- words inside a line ----------
export function inline(s) {
  const keep = [], put = (h) => '\u0001' + (keep.push(h) - 1) + '\u0002'; s = String(s ?? '').replace(/[\u0001\u0002]/g, '');
  s = s.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_, t, c) => put(`<code>${esc(c.replace(/^ (.*) $/, '$1'))}</code>`)).replace(/\\([\\`*_{}[\]()#+\-.!|~=:>])/g, (_, c) => put(esc(c)));
  s = s.replace(/:key\[([^\]]+)\]/g, (_, k) => put(k.trim().split(/\s+/).map((x) => `<kbd>${esc(x)}</kbd>`).join(' '))).replace(/:flag\[([a-z]{2})\]/gi, (m, c) => { c = c.toLowerCase(); return FLAGS[c] ? put(`<span class="bub sm f-${c}" role="img" aria-label="${FLAGS[c]}"></span>`) : m; });
  s = s.replace(/\[([^\]]+)\]\(([^()\s]*(?:\([^()]*\)[^()\s]*)*)(?:\s+"([^"]*)")?\)/g, (_, t, u, n) => put(`<a href="${esc(safe(u))}"${n ? ` title="${esc(n)}"` : ''}>${inline(t)}</a>`)).replace(/\bhttps?:\/\/[^\s<>"'\u0001]+[^\s<>"'.,;:!?)\u0001]/g, (u) => put(`<a href="${esc(u)}">${esc(u.replace(/^https?:\/\//, ''))}</a>`));
  s = esc(s).replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, '$1<strong>$2</strong>').replace(/\*(?=[^\s*])([^*]*?[^\s*])\*(?!\*)/g, '<em>$1</em>').replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, '$1<em>$2</em>').replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>').replace(/==(?=\S)([\s\S]*?\S)==/g, '<mark>$1</mark>').replace(/( {2,}|\\)\n/g, '<br>');
  let n = 0; while (/\u0001/.test(s) && n++ < 9) s = s.replace(/\u0001(\d+)\u0002/g, (_, i) => keep[i]); return s;
}
export const plain = (s) => inline(s).replace(/<kbd>|<[^>]+>/g, '').replace(/&(amp|lt|gt|quot|#39);/g, (_, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[k]);

// ---------- code, coloured the way the homepage colours it ----------
const KW = /^(import|from|export|default|const|let|var|function|return|if|else|for|while|of|in|new|await|async|class|extends|try|catch|finally|throw|switch|case|break|continue|def|print|with|as|None|True|False|true|false|null|undefined|not|and|or|raise|except|lambda|curl|npm|pip|install|echo|SELECT|FROM|WHERE|INSERT|UPDATE|type|interface|fn|pub|use|struct|package|func)$/;
const paint = (code, lang) => { const hash = /^(py|python|sh|bash|shell|yaml|yml|toml|rb|ruby|env)$/i.test(lang), plainText = /^(text|txt|plain)$/i.test(lang); if (plainText) return esc(code); const re = new RegExp(`(${hash ? '#[^\\n]*' : '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/'})|("(?:\\\\.|[^"\\\\\\n])*"|'(?:\\\\.|[^'\\\\\\n])*'|\`(?:\\\\.|[^\`\\\\])*\`)|([A-Za-z_$][\\w$]*)`, 'g'); let o = '', p = 0, m; while ((m = re.exec(code))) { o += esc(code.slice(p, m.index)); p = re.lastIndex; const c = m[1] ? 'c' : m[2] ? 's' : KW.test(m[3]) ? 'k' : ''; if (m[1] && !hash && code[m.index - 1] === ':') { o += esc(m[0]); continue; } o += c ? m[0].split('\n').map((x) => `<i class="${c}">${esc(x)}</i>`).join('\n') : esc(m[0]); } return o + esc(code.slice(p)); };
const NAMES = { js: 'JavaScript', javascript: 'JavaScript', node: 'Node', ts: 'TypeScript', py: 'Python', python: 'Python', sh: 'Shell', bash: 'Shell', curl: 'cURL', json: 'JSON', html: 'HTML', css: 'CSS', go: 'Go', rb: 'Ruby', sql: 'SQL', yaml: 'YAML', yml: 'YAML', text: 'Text', '': 'Code' };
const COPY = '<button type="button" class="btn white sm" data-copy><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 14.5c0-3.3 0-4.95 1.025-5.975S11.2 7.5 14.5 7.5s4.95 0 5.975 1.025S21.5 11.2 21.5 14.5s0 4.95-1.025 5.975S17.8 21.5 14.5 21.5s-4.95 0-5.975-1.025S7.5 17.8 7.5 14.5"/><path d="M7.5 16.5c-1.396 0-2.095 0-2.656-.196a3.5 3.5 0 0 1-2.148-2.148C2.5 13.595 2.5 12.896 2.5 11.5v-2c0-3.3 0-4.95 1.025-5.975S6.2 2.5 9.5 2.5h2c1.396 0 2.095 0 2.656.196a3.5 3.5 0 0 1 2.148 2.148c.196.561.196 1.26.196 2.656"/></svg><span>Copy</span></button>';
const fence = (src) => { const L = src.split('\n'), m = FENCE.exec(L[0]), info = (m ? m[2] : '').trim(), end = L.length > 1 && FENCE.test(L[L.length - 1]) ? -1 : undefined, lines = new Set(); const lang = (/^[\w+#-]+/.exec(info) || [''])[0], file = (/title="([^"]*)"/.exec(info) || [])[1], hl = (/\{([\d,\s-]+)\}/.exec(info) || [])[1]; if (hl) hl.split(',').forEach((r) => { const [a, b] = r.split('-').map(Number); for (let i = a; i <= Math.min(b || a, a + 400); i++) lines.add(i); }); return { lang, file, lines, code: L.slice(1, end).join('\n') }; };
const pre = (f, attrs = '') => `<pre${f.lines.size ? ' class="foc"' : ''}${attrs} tabindex="0"><code>${paint(f.code, f.lang).split('\n').map((l, i) => `<span class="ln${f.lines.has(i + 1) ? ' f' : ''}">${l || ' '}\n</span>`).join('')}</code></pre>`;
const codeBox = (f) => `<div class="code"><div class="ch"><span class="fn${f.file ? ' file' : ''}">${esc(f.file || NAMES[f.lang.toLowerCase()] || f.lang)}</span>${COPY}</div>${pre(f)}</div>`;

// ---------- our blocks ----------
// the callouts' icons: Hugeicons, like every icon on the site
const ICON = {
  note: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4m.125-3.75H12m.25 0a.25.25 0 1 0-.5 0a.25.25 0 0 0 .5 0"/>',
  tip: '<path d="M8 16.5A6.05 6.05 0 0 1 6 12a6 6 0 1 1 12 0a6.05 6.05 0 0 1-2 4.5"/><path d="M12 12v4.5M9.5 19h5m-4 2.5h3M3.5 12h-1m3.484-6.024l-.75-.746m12.786.746l.75-.746M21.5 12h-1M12 2.5v1"/>',
  warning: '<path d="M13.925 21h-3.85c-4.63 0-6.945 0-7.799-1.506c-.853-1.506.331-3.503 2.7-7.495L6.9 8.753C9.176 4.918 10.313 3 12 3s2.824 1.918 5.1 5.753L19.023 12c2.369 3.992 3.553 5.989 2.7 7.495C20.87 21 18.555 21 13.924 21M12 9v4"/><path d="M12.125 16.75H12m.25 0a.25.25 0 1 1-.5 0a.25.25 0 0 1 .5 0"/>',
  danger: '<path d="M2.25 12c0 5.523 4.477 10 10 10s10-4.477 10-10s-4.477-10-10-10s-10 4.477-10 10m3-7l14 14"/>',
};
const attrs = (s) => { const o = { _: [] }; String(s).replace(/([a-z]+)="([^"]*)"|(\S+)/gi, (_, k, v, w) => { if (k) o[k.toLowerCase()] = v; else o._.push(w); return ''; }); return o; };
const num = (s) => { const m = /-?\d[\d,]*(\.\d+)?/.exec(s); return m ? parseFloat(m[0].replace(/,/g, '')) : NaN; };
const nice = (v) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 100) / 100));
const rowsOf = (body) => body.split('\n').map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean).map((l) => { const i = l.lastIndexOf(':'); if (i < 0) return null; let v = l.slice(i + 1).trim(); const star = /\*$/.test(v); if (star) v = v.slice(0, -1).trim(); return { name: l.slice(0, i).trim(), text: v, v: num(v), star }; }).filter((r) => r && Number.isFinite(r.v));

const BOX = {
  steps: (b, a, c) => { const parts = sections(b); return parts.length ? `<ol class="steps">${parts.map((p) => `<li><h3>${inline(p.title)}</h3>${html(p.body, c)}</li>`).join('')}</ol>` : warn('Start each step with ### and its name.'); },
  tabs: (b) => { const F = split(b).filter((x) => x.type === 'code').map((x) => fence(x.src)); if (!F.length) return warn('Put two or more code blocks inside.'); const id = 't' + hashOf(b); return `<div class="code" data-tabs><div class="ch"><div class="seg" role="tablist" aria-label="Code samples">${F.map((f, i) => `<button type="button" class="tab" role="tab" id="${id}-${i}" aria-controls="${id}-p${i}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${esc(f.file || NAMES[f.lang.toLowerCase()] || f.lang)}</button>`).join('')}</div>${COPY}</div>${F.map((f, i) => pre(f, ` role="tabpanel" id="${id}-p${i}" aria-labelledby="${id}-${i}"${i ? ' hidden' : ''}`)).join('')}</div>`; },
  figures: (b) => { const R = b.split('\n').map((l) => l.trim().replace(/^[-*]\s+/, '')).filter(Boolean).map((l) => l.split('|').map((x) => x.trim())); return R.length ? `<dl class="figs" style="--n:${Math.min(4, R.length)}">${R.map(([v, t]) => `<div><dt>${inline(t || '')}</dt><dd>${inline(v)}</dd></div>`).join('')}</dl>` : warn('Write one figure a line: 98% | what it means.'); },
  compare: (b, a, c) => { const p = sections(b); return p.length ? `<div class="cmp">${p.slice(0, 3).map((x) => `<section><h3>${inline(x.title)}</h3>${html(x.body, c)}</section>`).join('')}</div>` : warn('Start each side with ### and its name.'); },
  toggle: (b, a, c, t) => `<details class="tog"><summary>${inline(t || 'More')}</summary><div>${html(b, c)}</div></details>`,
  buttons: (b) => { const R = [...b.matchAll(/\[([^\]]+)\]\(([^()\s]+)\)/g)]; return R.length ? `<div class="ctas">${R.map((m, i) => `<a class="btn ${i % 2 ? 'white' : 'black'} sm" href="${esc(safe(m[2]))}">${esc(m[1])}${i ? '' : ' <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>'}</a>`).join('')}</div>` : warn('Write one link a line: [Start building](/signup/).'); },
  chart: (b, a) => (a._.includes('line') ? line : bars)(rowsOf(b), a),
  map: (b, a) => { const P = b.split('\n').map((l) => /^\s*(?:[-*]\s+)?(.+?):\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*(?:\|\s*(.+))?$/.exec(l)).filter(Boolean).map((m) => ({ name: m[1].trim(), x: (Math.max(-180, Math.min(180, +m[3])) + 180) / 360, y: (80 - Math.max(-58, Math.min(80, +m[2]))) / 138, note: (m[4] || '').trim() })); return P.length ? worldMap(P, a) : warn('Write one place a line: Victoria: -4.62, 55.45 | 38 ms.'); },
};
const warn = (t) => `<p class="hint">${esc(t)}</p>`;
const hashOf = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const sections = (b) => { const out = []; let cur = null, f = false; for (const l of b.split('\n')) { if (FENCE.test(l)) f = !f; const m = !f && /^###\s+(.*)$/.exec(l); if (m) out.push((cur = { title: m[1], L: [] })); else if (cur) cur.L.push(l); } return out.map((p) => ({ title: p.title, body: p.L.join('\n') })); };
const cap = (a) => (a.title ? `<figcaption>${inline(a.title)}${a.unit ? ` <span>${esc(a.unit)}</span>` : ''}</figcaption>` : '');

function bars(R, a) {
  if (!R.length) return warn('Write one bar a line: Name: 12.'); const top = Math.max(...R.map((r) => r.v), 0) || 1, one = R.some((r) => r.star);
  return `<figure class="chart">${cap(a)}<dl class="bars">${R.map((r) => `<div${one && !r.star ? ' class="q"' : ''}><dt>${inline(r.name)}</dt><dd><i style="--n:${(Math.max(0, r.v) / top).toFixed(4)}"></i><b>${esc(r.text)}</b></dd></div>`).join('')}</dl></figure>`;
}
// a line drawn in cells: 160 across, 56 up
function line(R, a) {
  if (R.length < 2) return warn('Write two or more points: Jan: 12.'); const W = 160, H = 56, vs = R.map((r) => r.v), lo = Math.min(0, ...vs), raw = Math.max(...vs) - lo || 1, st = [1, 2, 2.5, 5, 10].map((k) => k * 10 ** Math.floor(Math.log10(raw / 3))).find((s) => s * 3 >= raw) || raw / 3, hi = lo + st * 3;
  const X = R.map((_, i) => Math.round(1 + i / (R.length - 1) * (W - 4))), Y = vs.map((v) => Math.round((1 - (v - lo) / (hi - lo)) * (H - 2))), top = []; for (let i = 0; i < R.length - 1; i++) for (let x = X[i]; x < X[i + 1]; x++) top[x] = Y[i] + (Y[i + 1] - Y[i]) * (x - X[i]) / (X[i + 1] - X[i]); top[X[R.length - 1]] = Y[R.length - 1];
  let d = '', f = ''; for (let x = X[0]; x <= X[R.length - 1]; x++) { const y = Math.round(top[x]), p = x > X[0] ? Math.round(top[x - 1]) : y, a0 = Math.min(y, p > y ? y : p + (p < y ? 1 : 0)), h = Math.max(1, Math.abs(y - p)); d += `M${x} ${a0}h1v${h + 1}h-1z`; for (let q = y + 3 + ((x + y) & 1); q < H; q += 2) if ((q - y) < 14 && (((x >> 1) + q) & 1) === 0 && (q - y < 7 || (x & 3) === 0)) f += `M${x} ${q}h1v1h-1z`; }
  const every = Math.ceil(R.length / 7), last = R.length - 1;
  return `<figure class="chart">${cap(a)}<div class="line" data-line='${esc(JSON.stringify(R.map((r, i) => [r.name, r.text, +(X[i] / W * 100).toFixed(2), +(Y[i] / H * 100).toFixed(2)])))}'><div class="plot">${[0, 1, 2, 3].map((k) => `<span class="gy" style="top:${(1 - k / 3) * (H - 2) / H * 100}%"><em>${nice(lo + st * k)}</em></span>`).join('')}<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><path class="ar" d="${f}"/><path class="ln" d="${d}"/></svg>${R.map((r, i) => (i === last ? `<b class="pt" style="left:${X[i] / W * 100}%;top:${Y[i] / H * 100}%"></b>` : '')).join('')}</div><div class="gx" aria-hidden="true">${R.map((r, i) => (i % every === 0 || i === last ? (i !== last && last - i < every * 0.6 ? '' : `<em style="left:${X[i] / W * 100}%"${i === 0 ? ' class="a"' : i === last ? ' class="z"' : ''}>${esc(r.name)}</em>`) : '')).join('')}</div></div><table class="vh"><caption>${esc(a.title || 'Data')}</caption>${R.map((r) => `<tr><th scope="row">${esc(r.name)}</th><td>${esc(r.text)}</td></tr>`).join('')}</table></figure>`;
}
// places on the world, with a name beside each one where there is room for it
function worldMap(P, a) {
  const W = 660, H = W * 69 / 180, took = P.map((p) => [p.x * W - 8, p.y * H - 8, p.x * W + 8, p.y * H + 8]); let all = true;
  const tag = (p) => { const w = p.name.length * 7.6 + (p.note ? p.note.length * 7.4 + 8 : 0) + 6, x = p.x * W, y = p.y * H; for (const [k, b] of [['r', [x + 10, y - 11, x + 12 + w, y + 11]], ['l', [x - 12 - w, y - 11, x - 10, y + 11]], ['t', [x - w / 2, y - 32, x + w / 2, y - 10]], ['b', [x - w / 2, y + 10, x + w / 2, y + 32]]]) if (b[0] >= 0 && b[2] <= W && b[1] >= 0 && b[3] <= H && !took.some((t) => t[0] < b[2] && t[2] > b[0] && t[1] < b[3] && t[3] > b[1] && !(t[0] === x - 8 && t[1] === y - 8))) { took.push(b); return k; } all = false; return ''; };
  const T = P.map(tag), name = (p) => `${inline(p.name)}${p.note ? ` <span>${inline(p.note)}</span>` : ''}`;
  return `<figure class="map${all ? ' all' : ''}">${cap(a)}<div class="world" aria-hidden="true"><i class="land"></i>${P.map((p, i) => `<b class="at" style="left:${(p.x * 100).toFixed(2)}%;top:${(p.y * 100).toFixed(2)}%">${T[i] ? `<em class="${T[i]}">${name(p)}</em>` : ''}</b>`).join('')}</div><ul class="places">${P.map((p) => `<li>${name(p)}</li>`).join('')}</ul></figure>`;
}

// ---------- blocks to HTML ----------
const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
function list(src, c) {
  const L = src.split('\n'), m = ITEM.exec(L[0]), num0 = /\d/.test(m[2]), items = []; let loose = false, blank = false;
  for (const l of L) { const q = ITEM.exec(l); if (q && q[1].length < 2) { if (blank && items.length) loose = true; items.push([l.slice(q[0].length)]); blank = false; } else if (!l.trim()) { blank = true; items[items.length - 1].push(''); } else { items[items.length - 1].push(l.replace(/^(\s{1,4}|\t)/, '')); blank = false; } }
  const body = (it) => { const B = split(it.join('\n')); return !loose && B.length && B[0].type === 'text' ? inline(B[0].src) + B.slice(1).map((b) => block(b, c)).join('') : B.map((b) => block(b, c)).join(''); };
  const tag = num0 ? 'ol' : 'ul', from = num0 ? parseInt(m[2], 10) : 1; return `<${tag}${from > 1 ? ` start="${from}"` : ''}>${items.map((it) => `<li>${body(it)}</li>`).join('')}</${tag}>`;
}
export function block(b, c = {}) {
  const s = b.src; let m;
  switch (b.type) {
    case 'head': { m = HEAD.exec(s); const n = Math.max(2, Math.min(4, m[1].length)), t = plain(m[2]); let id = slug(t) || 'part'; if (c.ids) { const k = id; let i = 2; while (c.ids.has(id)) id = k + '-' + i++; c.ids.add(id); } if (c.toc) c.toc.push({ id, text: t, level: n }); return `<h${n} id="${id}">${inline(m[2])}${c.anchors ? `<a class="anc" href="#${id}" aria-label="Link to this part"></a>` : ''}</h${n}>`; }
    case 'rule': return '<hr>';
    case 'code': return codeBox(fence(s));
    case 'list': return list(s, c);
    case 'pic': { m = PIC.exec(s); const alt = m[1], capt = m[3]; if (/^scene(:.*)?$/.test(m[2])) { const src = c.scene ? c.scene(alt, m[2].slice(6)) : null; return `<figure class="pic"><div class="px" role="img" aria-label="${esc(alt || 'Pixel art scene')}">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : ''}<i class="dots"></i></div>${capt ? `<figcaption>${inline(capt)}</figcaption>` : ''}</figure>`; } const u = c.file && !/^(https?:|\/|data:)/.test(m[2]) ? c.file(m[2]) : safe(m[2]); return `<figure class="pic">${/\.(mp4|webm)$/i.test(m[2]) ? `<video src="${esc(u)}" aria-label="${esc(alt)}" controls playsinline preload="metadata"></video>` : `<img src="${esc(u)}" alt="${esc(alt)}" loading="lazy" decoding="async">`}${capt ? `<figcaption>${inline(capt)}</figcaption>` : ''}</figure>`; }
    case 'table': { const L = s.split('\n'), h = cells(L[0]), al = cells(L[1]).map((x) => (/^:-+:$/.test(x) ? 'center' : /-:$/.test(x) ? 'right' : '')), at = (i) => (al[i] ? ` style="text-align:${al[i]}"` : ''); return `<div class="tbl" tabindex="0" role="group" aria-label="Table"><table><thead><tr>${h.map((x, i) => `<th scope="col"${at(i)}>${inline(x)}</th>`).join('')}</tr></thead><tbody>${L.slice(2).map((l) => { const r = cells(l); return `<tr>${h.map((_, i) => `<td${at(i)}>${inline(r[i] || '')}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`; }
    case 'quote': { const t = s.split('\n').map((l) => l.replace(/^ {0,3}> ?/, '')); m = /^\[!(note|tip|warning|danger)\]\s*(.*)$/i.exec(t[0]); if (m) { const k = m[1].toLowerCase(); return `<aside class="call ${k}" role="note"><svg class="hi" width="24" height="24" viewBox="0 0 24 24" stroke-width="2" aria-hidden="true">${ICON[k]}</svg><div><p class="ct">${inline(m[2] || { note: 'Note', tip: 'Tip', warning: 'Careful', danger: 'Stop' }[k])}</p>${html(t.slice(1).join('\n'), c)}</div></aside>`; } const by = /^(--|—)\s*(.+)$/.exec(t[t.length - 1]); return `<blockquote>${html((by ? t.slice(0, -1) : t).join('\n'), c)}${by ? `<cite>${inline(by[2])}</cite>` : ''}</blockquote>`; }
    case 'box': { const L = s.split('\n'); m = OPEN.exec(L[0]); const k = m[1].toLowerCase(), end = L.length > 1 && SHUT.test(L[L.length - 1]) ? -1 : undefined, body = L.slice(1, end).join('\n'); return BOX[k] ? BOX[k](body, attrs(m[2]), c, m[2].trim()) : warn(`There is no block called “${k}”. Type / to see them all.`); }
    default: return `<p>${inline(s)}</p>`;
  }
}
export const html = (src, c) => split(src).map((b) => block(b, c)).join('\n');
export function render(src, opts = {}) { const c = Object.assign({ ids: new Set(), toc: [] }, opts), h = html(src, c); return { html: h, toc: c.toc }; }
// the words a reader reads, without the marks around them
export const textOf = (src) => split(src).filter((b) => b.type !== 'code').map((b) => plain(b.src.replace(/^:::.*$/gm, '').replace(/^[#>\-*+\s\d.)|]+/gm, ' ').replace(/^\[!\w+\]/gm, ''))).join(' ').replace(/\s+/g, ' ').trim();
export const minutes = (src) => Math.max(1, Math.round((textOf(src).split(' ').filter(Boolean).length + split(src).filter((b) => b.type === 'code').length * 40) / 225));

// ---------- the "/" menu ----------
// | marks where the cursor lands
export const MENU = [
  { name: 'Text', hint: 'Plain paragraph', words: 'paragraph', src: '|' },
  { name: 'Heading', hint: 'Starts a part, listed beside the post', words: 'h2 title section', src: '## |' },
  { name: 'Small heading', hint: 'Inside a part', words: 'h3 subheading', src: '### |' },
  { name: 'List', hint: 'Bullets', words: 'bullet ul points', src: '- |' },
  { name: 'Numbered list', hint: '1, 2, 3', words: 'ol ordered', src: '1. |' },
  { name: 'Quote', hint: 'End with -- for who said it', words: 'blockquote cite', src: '> |\n> -- Name' },
  { name: 'Code', hint: 'File name and lit lines are optional', words: 'snippet pre fence', src: '```js title="index.js" {1}\n|\n```' },
  { name: 'Code tabs', hint: 'The same thing in several languages', words: 'languages node python', src: ':::tabs\n```js title="Node"\n|\n```\n```python title="Python"\n\n```\n:::' },
  { name: 'Steps', hint: 'A guide, one thing at a time', words: 'tutorial how guide numbered', src: ':::steps\n### |First step\nWhat to do.\n\n### Second step\nWhat to do next.\n:::' },
  { name: 'Note', hint: 'Worth knowing', words: 'callout info aside', src: '> [!note] Good to know\n> |' },
  { name: 'Tip', hint: 'Saves time', words: 'callout hint', src: '> [!tip] Tip\n> |' },
  { name: 'Careful', hint: 'Could go wrong', words: 'callout warning caution', src: '> [!warning] Careful\n> |' },
  { name: 'Stop', hint: 'Will go wrong', words: 'callout danger error', src: '> [!danger] Stop\n> |' },
  { name: 'Pixel scene', hint: 'Drawn from what you write', words: 'art image picture illustration', src: '![|A lighthouse at night](scene "")' },
  { name: 'Image or video', hint: 'A file or a link, with a caption', words: 'photo picture upload', src: '![|What it shows](image.png "Caption")' },
  { name: 'Bar chart', hint: 'End a line with * to light one bar', words: 'graph data', src: ':::chart bars title="|Title" unit="seconds"\nFirst: 12\nSecond: 4 *\n:::' },
  { name: 'Line chart', hint: 'One point a line', words: 'graph data trend', src: ':::chart line title="|Title" unit="per day"\nMon: 4\nTue: 7\nWed: 12\n:::' },
  { name: 'Map', hint: 'Places lit on a pixel world', words: 'world region country city', src: ':::map title="|Title"\nVictoria: -4.62, 55.45\nFrankfurt: 50.11, 8.68\n:::' },
  { name: 'Figures', hint: 'Two to four big numbers', words: 'stats numbers metrics', src: ':::figures\n|12 | what it counts\n34 | what it counts\n:::' },
  { name: 'Compare', hint: 'Two or three things side by side', words: 'versus columns before after', src: ':::compare\n### |Before\n- One thing\n\n### After\n- One thing\n:::' },
  { name: 'Toggle', hint: 'Opens when pressed', words: 'details faq accordion', src: ':::toggle |A question\nThe answer.\n:::' },
  { name: 'Buttons', hint: 'Our glossy ones', words: 'cta link action', src: ':::buttons\n[|Start building](/signup/)\n[Read the docs](/#api)\n:::' },
  { name: 'Table', hint: 'Rows and columns', words: 'grid', src: '| | | |\n|---|---|\n| | |' },
  { name: 'Line across', hint: 'A break between parts', words: 'divider rule hr', src: '---' },
];
