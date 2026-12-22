// The blog's pages as strings: the home, a post, the feed and the site map. The editor's preview and the published files
// both come from here. `o.root` is the way back to the top of the site ('../' from /blog/), `o.asset(post, name)` where a
// post's picture is, and `o.link(path)` can send links somewhere else, which the preview uses.
import { esc, render, minutes } from './markdown.js';

export const SITE = 'https://bots.sc';
export const CATEGORIES = ['Product', 'Guides', 'Engineering', 'Company'];
const when = (d) => new Date((String(d).length === 10 ? d + 'T12:00:00Z' : d) || Date.now());
export const day = (d, short) => when(d).toLocaleDateString('en-US', { month: short ? 'short' : 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const iso = (d) => when(d).toISOString().slice(0, 10), byDate = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id));
const live = (P) => P.filter((p) => p.status !== 'draft').sort(byDate);
const opts = (o = {}) => { const root = o.root ?? '../'; return { root, link: (p) => root + p.replace(/^\//, ''), asset: (p, n) => `${root}blog/${p.slug}/${n}.png`, ...o }; };
const ARROW = '<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';

// ---------- shared ----------
const shell = (o, h, body) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(h.title)}</title>
<meta name="description" content="${esc(h.about)}">
<link rel="canonical" href="${esc(h.url)}">
<meta property="og:type" content="${h.type || 'website'}"><meta property="og:site_name" content="bots.sc"><meta property="og:title" content="${esc(h.name || h.title)}"><meta property="og:description" content="${esc(h.about)}"><meta property="og:url" content="${esc(h.url)}">${h.image ? `<meta property="og:image" content="${esc(h.image)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(h.alt || '')}"><meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="alternate" type="application/rss+xml" title="bots.sc blog" href="${o.root}blog/feed.xml">
<link rel="icon" href="${o.root}favicon.ico?v=2" sizes="32x32"><link rel="icon" href="${o.root}brand/icon-192.png?v=2" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="${o.root}brand/apple-touch-icon.png?v=2">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..600&family=Geist:wght@600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${o.root}blog/blog.css"><link rel="stylesheet" href="${o.root}blog/flags.css">${h.extra || ''}
</head>
<body>
${body}
<script type="module">import { enhance } from '${o.root}blog/page.js'; enhance(document);</script>
</body>
</html>
`;
export const header = (o, over) => { const nav = [['Platforms', '/index.html#platforms'], ['Captcha', '/index.html#captcha'], ['Docs', '/index.html#api'], ['Blog', '/blog/']].map(([t, p]) => `<a href="${o.link(p)}"${t === 'Blog' ? ' aria-current="page"' : ''}>${t}</a>`).join(''); return `<a class="skip" href="#main">Skip to the content</a>
<header class="site${over ? '' : ' page solid'}" id="site"${over ? ' data-over' : ''}>
 <div class="in bar">
  <a class="word" href="${o.link('/index.html')}" aria-label="bots.sc home">bots<span>.sc</span></a>
  <nav class="nav" aria-label="Main">${nav}</nav>
  <div class="acts">
   <a class="signin" href="${o.link('/login/')}">Log in</a>
   <a class="btn white sm signup" href="${o.link('/signup/')}">Sign up ${ARROW}</a>
   <button class="btn black sm" id="menu" aria-label="Open menu" aria-expanded="false" aria-controls="links"><span></span><span></span><span></span></button>
  </div>
  <nav id="links" aria-label="Menu">${nav}<hr><a href="${o.link('/login/')}">Log in</a><a href="${o.link('/signup/')}">Sign up</a></nav>
 </div>
</header>`; };
export const footer = (o) => { const L = (t, p) => `<a href="${o.link(p)}">${t}</a>`; return `<div class="end"><i class="fade ink"></i></div>
<footer class="night foot">
 <div class="in fg">
  <div class="fb"><a class="word" href="${o.link('/index.html')}">bots<span>.sc</span></a><p>The infrastructure for programmatic actions.</p></div>
  <nav aria-label="Product"><h4>Product</h4>${L('Roblox accounts', '/index.html#platforms')}${L('Discord accounts', '/index.html#platforms')}${L('Instagram accounts', '/index.html#platforms')}${L('Captcha solving', '/index.html#captcha')}${L('Geotargeting', '/index.html#geo')}</nav>
  <nav aria-label="Developers"><h4>Developers</h4>${L('API reference', '/index.html#api')}${L('Webhooks', '/index.html#api')}</nav>
  <nav aria-label="Blog"><h4>Blog</h4>${L('All posts', '/blog/')}<a href="${o.root}blog/feed.xml">RSS</a></nav>
 </div>
 <div class="in fl"><span>© ${new Date().getUTCFullYear()} bots.sc</span></div>
 <div class="in"><p class="disc">Discord, Roblox, Instagram, reCAPTCHA, hCaptcha, Turnstile and FunCaptcha are trademarks of their respective owners. bots.sc is not affiliated with, endorsed by or sponsored by Discord Inc., Roblox Corporation, Meta Platforms, Inc., Google LLC, Intuition Machines, Inc., Cloudflare, Inc. or Arkose Labs.</p></div>
</footer>`; };
// the art behind a title: the wide picture, or the upright one on a phone
const art = (o, p, kind, eager) => { const load = eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'; return `<div class="cells">${kind === 'card' ? `<img src="${esc(o.asset(p, 'card'))}" alt=""${load}>` : `<picture><source media="(max-width:720px)" srcset="${esc(o.asset(p, 'tall'))}"><img src="${esc(o.asset(p, 'hero'))}" alt=""${load}></picture>`}<i class="dots"></i></div><i class="veil"></i>`; };
const dark = (p) => { const t = (p.cover && p.cover.tone) || {}; return `style="--shade:${+t.shade || 0};--top:${+t.top || 0}"`; };
const meta = (p, more) => `${p.category ? esc(p.category) + ' · ' : ''}<time datetime="${iso(p.date)}">${day(p.date)}</time>${more ? ` · ${minutes(p.markdown)} min read` : ''}`;

// ---------- blog home ----------
const card = (o, p, h = 'h2') => `<li data-c="${esc(p.category || '')}"><a class="cd" href="${o.link(`/blog/${p.slug}/`)}"><div class="cover sm" ${dark(p)}>${art(o, p, 'card')}<${h} class="t">${esc(p.title)}</${h}></div>${p.description ? `<p>${esc(p.description)}</p>` : ''}<p class="by">${meta(p)}</p></a></li>`;
const row = (o, p) => `<li data-c="${esc(p.category || '')}" data-q="${esc(`${p.title} ${p.description || ''}`.toLowerCase())}"><a href="${o.link(`/blog/${p.slug}/`)}"><b>${esc(p.title)}</b><span>${esc(p.category || '')}</span><time datetime="${iso(p.date)}">${day(p.date, 1)}</time></a></li>`;
export function homeBody(posts, options) {
  const o = opts(options), P = live(posts), [first, ...rest] = P, cards = rest.slice(0, rest.length === 1 || rest.length === 3 ? rest.length - 1 || 1 : 4), more = rest.slice(cards.length), cats = CATEGORIES.filter((c) => P.some((p) => p.category === c)).concat([...new Set(P.map((p) => p.category).filter((c) => c && !CATEGORIES.includes(c)))]);
  return `${header(o)}
<main id="main">
 <div class="in bh"><h1>Blog</h1><p>What we ship, how it works and how to use it.</p></div>
 <div class="in" id="posts">
${P.length >= 4 ? `  <div class="find" role="search"><div class="cats" role="group" aria-label="Category"><button type="button" aria-pressed="true" data-cat="">All</button>${cats.map((c) => `<button type="button" aria-pressed="false" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div><label><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.6 10.6 3.2 3.2"/></svg><input type="search" placeholder="Search posts" aria-label="Search posts"></label><a class="rss" href="${o.root}blog/feed.xml">RSS</a></div>
` : ''}${first ? `  <div data-top>
   <a class="cover lead" href="${o.link(`/blog/${first.slug}/`)}" ${dark(first)}>${art(o, first, 'hero', 1)}<div class="tx"><h2 class="t">${esc(first.title)}</h2><p class="m">${meta(first)}</p></div></a>
${cards.length ? `   <ul class="cds">${cards.map((p) => card(o, p)).join('')}</ul>\n` : ''}  </div>
${more.length ? `  <ul class="rows" data-more>${more.map((p) => row(o, p)).join('')}</ul>\n` : ''}${P.length >= 4 ? `  <div data-found hidden><ul class="rows" style="margin-top:0;border-top:0">${P.map((p) => row(o, p)).join('')}</ul><p class="none" hidden>No posts match that.</p></div>\n` : ''}` : `  <p class="none">Nothing here yet. The first post is on its way.</p>
`} </div>
</main>
${footer(o)}`;
}
export function homePage(posts, options) {
  const o = opts({ root: '../', ...options }), first = live(posts)[0];
  return shell(o, { title: 'Blog · bots.sc', name: 'bots.sc blog', about: 'What we ship at bots.sc, how it works and how to use it.', url: SITE + '/blog/', image: first && `${SITE}/blog/${first.slug}/share.png`, alt: first && first.title }, homeBody(posts, o));
}

// ---------- a post ----------
export function postBody(p, posts, options) {
  const o = opts(options), { html, toc } = render(p.markdown || '', { anchors: true, scene: (d, n) => (o.scene ? o.scene(p, d, n) : null), file: (n) => (o.file ? o.file(p, n) : n) }), parts = toc.filter((t) => t.level === 2);
  const others = live(posts || []).filter((q) => q.id !== p.id && q.slug !== p.slug), next = [...others.filter((q) => q.category === p.category), ...others.filter((q) => q.category !== p.category)].slice(0, 2);
  const beside = parts.length > 1 ? `<nav class="toc" aria-label="On this page"><h2>On this page</h2><ol>${parts.map((t) => `<li><a href="#${t.id}">${esc(t.text)}</a></li>`).join('')}</ol><button type="button" class="btn white sm" data-link>Copy link</button></nav>` : '';
  return `${header(o, 1)}
<main id="main">
 <article>
  <header class="cover big ph" ${dark(p)}>${art(o, p, 'hero', 1)}<div class="in"><h1 class="t${p.title.length > 44 ? ' long' : ''}">${esc(p.title)}</h1><p class="m">${meta(p, 1)}</p></div><i class="fade"></i></header>
  <div class="in pb${beside ? '' : ' solo'}"><div>${p.description ? `<p class="lede">${esc(p.description)}</p>` : ''}<div class="prose">
${html}
  </div></div>${beside}</div>
 </article>
 <div class="in">
${next.length ? `  <section class="next" aria-label="Keep reading"><h2>Keep reading</h2><ul class="cds">${next.map((q) => card(o, q, 'h3')).join('')}</ul></section>\n` : ''}  <section class="go"><div><h2>Build on bots.sc</h2><p>Accounts for Roblox, Discord and Instagram, and captcha solving, on one API.</p></div><div class="ctas"><a class="btn black" href="${o.link('/signup/')}">Sign up ${ARROW}</a> <a class="btn white" href="${o.link('/index.html#api')}">Read the docs</a></div></section>
 </div>
</main>
${footer(o)}`;
}
export function postPage(p, posts, options) {
  const o = opts({ root: '../../', ...options }), url = `${SITE}/blog/${p.slug}/`, about = p.description || p.title, image = url + 'share.png';
  const data = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: about, image, datePublished: iso(p.date), dateModified: iso(p.updated || p.date), mainEntityOfPage: url, author: { '@type': 'Organization', name: 'bots.sc', url: SITE }, publisher: { '@type': 'Organization', name: 'bots.sc', url: SITE } };
  return shell(o, { title: `${p.title} · bots.sc`, name: p.title, about, url, image, alt: (p.cover && p.cover.alt) || '', type: 'article', extra: `\n<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` }, postBody(p, posts, o));
}

// ---------- for readers and search engines ----------
export const feed = (posts) => { const P = live(posts); return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>bots.sc blog</title><link>${SITE}/blog/</link><description>What we ship at bots.sc, how it works and how to use it.</description><language>en</language><atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
${P.map((p) => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}/</link><guid isPermaLink="true">${SITE}/blog/${p.slug}/</guid><pubDate>${when(p.date).toUTCString()}</pubDate>${p.category ? `<category>${esc(p.category)}</category>` : ''}<description>${esc(p.description || '')}</description></item>`).join('\n')}
</channel></rss>
`; };
export const sitemap = (posts) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}/blog/</loc></url>
${live(posts).map((p) => `<url><loc>${SITE}/blog/${p.slug}/</loc><lastmod>${iso(p.updated || p.date)}</lastmod></url>`).join('\n')}
</urlset>
`;
