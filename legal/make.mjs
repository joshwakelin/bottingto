// Builds /terms/ and /privacy/ from terms.md and privacy.md:   node legal/make.mjs          (add --art to draw the pictures again)
// Only the .md files need editing. While the top of a file says `draft: yes`, search engines are told to leave the page out.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { deflateSync } from 'node:zlib'; import { fileURLToPath } from 'node:url';
import { shell, header, footer, opts, day, ARROW } from '../blog/pages.js'; import { render } from '../blog/markdown.js';
const at = (p) => fileURLToPath(new URL(p, import.meta.url)), read = (p) => readFileSync(at(p), 'utf8'), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const PAGES = [['terms', 'Terms'], ['privacy', 'Privacy']], o = opts({ root: '../' });
// the site's own icons, taken from the pages that hold them
const icons = ['../panel/index.html', '../settings/index.html', '../admin/index.html'].map(read).join('\n'), glyph = (id) => { const m = icons.match(new RegExp(`<symbol id="${id}" viewBox="([^"]+)">([\\s\\S]*?)</symbol>`)); if (!m) throw new Error('no icon called ' + id); return `<svg width="22" height="22" viewBox="${m[1]}" fill="currentColor" aria-hidden="true">${m[2]}</svg>`; };

function parse(src) {
  const [, head, body] = src.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/), meta = Object.fromEntries(head.split('\n').map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; })), parts = body.split(/^## /m), first = parts.shift().trim();
  const glance = first.split('\n').filter((l) => l.startsWith('* ')).map((l) => l.slice(2).split('|').map((s) => s.trim())), lede = first.split('\n').filter((l) => !l.startsWith('* ')).join('\n').trim();
  const ids = new Set(), sections = parts.map((p) => { const nl = p.indexOf('\n'), title = p.slice(0, nl).trim(); let text = p.slice(nl).trim(), brief = ''; const m = text.match(/^> In short: (.*)\n*/); if (m) { brief = m[1]; text = text.slice(m[0].length); } let id = title.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); ids.add(id); return { title, id, brief, text }; });
  return { ...meta, lede, glance, sections };
}
// sub-headings are numbered with their part, and every cell of a table is told its column, so that a phone can show each row as a small list
const words = (s, n) => {
  let k = 0, html = render(s.text, { anchors: false, ids: new Set([s.id]) }).html.replace(/<h3([^>]*)>/g, (_, a) => { k++; return `<h3 id="${s.id}-${k}"><span class="no">${n}.${k}</span>`; });
  return html.replace(/<table>[\s\S]*?<\/table>/g, (t) => { const H = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')); return t.replace(/<tr>([\s\S]*?)<\/tr>/g, (r) => { let i = 0; return r.replace(/<td/g, () => `<td data-h="${esc(H[i++] || '')}"`); }); });
};
const art = (k) => ['day', 'night'].map((t) => `<div class="cells ${t}"><picture><source media="(max-width:720px)" srcset="${o.root}legal/art/${k}-${t}-strip.png"><img src="${o.root}legal/art/${k}-${t}.png" alt="" loading="lazy"></picture><i class="dots"></i></div>`).join('');
const PRINT = '<svg width="16" height="16" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6.2 1.9h7.6c.9 0 1.6.7 1.6 1.6v1.7H4.6V3.5c0-.9.7-1.600 1.6-1.600zM4 6.600h12c1.500 0 2.600 1.200 2.600 2.700v3.900c0 1.300-1 2.300-2.300 2.300h-.2v-2.200c0-1-.8-1.800-1.800-1.800H5.700c-1 0-1.800.8-1.800 1.800v2.200h-.2c-1.300 0-2.300-1-2.300-2.300V9.300C1.400 7.800 2.500 6.600 4 6.600zM6.700 13h6.600c.6 0 1.100.5 1.100 1.100v2.700c0 .8-.6 1.400-1.400 1.400H7c-.8 0-1.400-.6-1.400-1.400v-2.700c0-.6.5-1.100 1.100-1.100z"/></svg>';

function page(name) {
  const p = parse(read(name + '.md')), other = PAGES.find(([k]) => k !== name), q = parse(read(other[0] + '.md'));
  const list = p.sections.map((s, i) => `<li><a href="#${s.id}"><span class="no">${i + 1}</span>${esc(s.title)}</a></li>`).join('');
  const pick = `<nav class="seg docs" aria-label="Legal pages">${PAGES.map(([k, t]) => `<a class="tab" href="${o.link(`/${k}/`)}"${k === name ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>`;
  const body = `${header(o, 1, '')}
<main id="main" class="legal">
 <article>
  <header class="cover ph low">${art(p.art)}<div class="in"><h1 class="t">${esc(p.title)}</h1><p class="up">Last updated <time datetime="${p.updated}">${day(p.updated)}</time></p></div><i class="fade"></i></header>
  <details class="onp"><summary><span class="in"><span class="now">On this page</span><i></i></span></summary><div class="in"><ol>${list}</ol></div></details>
  <div class="in lg">
   <aside class="side">${pick}<nav class="toc" aria-label="On this page"><ol>${list}</ol></nav></aside>
   <div class="doc">
    <div class="row open"><div>${pick}<p class="lede">${esc(p.lede)}</p></div><div class="nt"><button class="btn plain sm pr" type="button" hidden>${PRINT} Print or save</button></div></div>
    <ul class="gl">${p.glance.map(([g, t, d]) => `<li><span class="ti">${glyph(g)}</span><h2>${esc(t)}</h2><p>${esc(d)}</p></li>`).join('')}</ul>
${p.sections.map((s, i) => `    <section class="row" aria-labelledby="${s.id}">
     <h2 id="${s.id}"><span class="no">${i + 1}</span>${esc(s.title)}<a class="anc" href="#${s.id}" aria-label="Link to ${esc(s.title)}"></a></h2>
     ${s.brief ? `<aside class="nt"><b>In short</b><p>${esc(s.brief)}</p></aside>` : ''}
     <div class="prose">
${words(s, i + 1)}
     </div>
    </section>`).join('\n')}
    <nav class="ends" aria-label="More"><a href="${o.link(`/${other[0]}/`)}"><b>${esc(q.title)}</b><span>${esc(q.about)}</span>${ARROW}</a><a href="${o.link('/contact/')}"><b>Contact</b><span>Ask us anything about this page.</span>${ARROW}</a></nav>
   </div>
  </div>
 </article>
</main>
${footer(o)}`;
  const extra = `\n<link rel="stylesheet" href="${o.root}legal/legal.css">${p.draft === 'yes' ? '<meta name="robots" content="noindex">' : ''}\n<script type="module" src="${o.root}legal/legal.js"></script>`;
  return shell(o, { title: `${p.title} · bots.sc`, name: p.title, about: p.about, url: `https://bots.sc/${name}/`, extra }, body);
}
if (process.argv.includes('--art')) {
  const { SCENES, indexed } = await import('../blog/art/drawn/scenes.js'), { png } = await import('../blog/art/png.js'); mkdirSync(at('art'), { recursive: true });
  for (const k of ['windmill', 'castle']) for (const night of [false, true]) for (const [end, box] of [['', { w: 640, h: 172, cx: 424, y: 130 }], ['-strip', { w: 240, h: 188, cx: 128, y: 150 }]]) writeFileSync(at(`art/${k}-${night ? 'night' : 'day'}${end}.png`), await png(indexed(SCENES[k]({ ...box, night })), (x) => deflateSync(x, { level: 9 })));
}
for (const [k] of PAGES) { mkdirSync(at(`../${k}`), { recursive: true }); writeFileSync(at(`../${k}/index.html`), page(k)); console.log(`${k}/index.html`); }
