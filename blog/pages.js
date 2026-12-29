// The blog's pages as strings: the home, a post, the feed and the site map. The editor's preview and the published files
// both come from here. `o.root` is the way back to the top of the site ('../' from /blog/), `o.asset(post, name)` where a
// post's picture is, and `o.link(path)` can send links somewhere else, which the preview uses.
import { esc, render, minutes, textOf } from './markdown.js'; import { dress, sane } from './title.js'; import { far } from './art/shapes.js';

export const SITE = 'https://bots.sc';
export const CATEGORIES = ['Product', 'Guides', 'Engineering', 'Company'];
const when = (d) => new Date((String(d).length === 10 ? d + 'T12:00:00Z' : d) || Date.now());
export const day = (d, short) => when(d).toLocaleDateString('en-US', { month: short ? 'short' : 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const iso = (d) => when(d).toISOString().slice(0, 10), byDate = (a, b) => String(b.date).localeCompare(String(a.date)) || String(b.id).localeCompare(String(a.id));
const live = (P) => P.filter((p) => !['draft', 'scheduled'].includes(p.status)).sort(byDate);
// Pictures on the blog are off for now: every cover is plain, with its title, and nothing is drawn or fetched. true brings them back.
export const COVERS = false;
export const opts = (o = {}) => { const root = o.root ?? '../'; return { root, link: (p) => root + p.replace(/^\//, ''), asset: (p, n) => `${root}blog/${p.slug}/${n}.png`, covers: COVERS, ...o }; };
export const ARROW = '<svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.1 2.8 9.3 7l-4.2 4.2" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---------- shared ----------
export const shell = (o, h, body) => `<!DOCTYPE html>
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
<link rel="stylesheet" href="${o.root}account/buttons.css"><link rel="stylesheet" href="${o.root}blog/blog.css"><link rel="stylesheet" href="${o.root}blog/flags.css">
<link rel="stylesheet" href="${o.root}account/menu.css"><script src="${o.root}account/menu.js"></script>${h.extra || ''}
</head>
<body>
${body}
<script type="module">import { enhance } from '${o.root}blog/page.js'; enhance(document);</script>
</body>
</html>
`;
export const header = (o, over, here = 'Blog') => { const nav = [['Platforms', '/index.html#platforms'], ['Captcha', '/index.html#captcha'], ['Docs', '/docs/'], ['Blog', '/blog/']].map(([t, p]) => `<a href="${o.link(p)}"${t === here ? ' aria-current="page"' : ''}>${t}</a>`).join(''); return `<a class="skip" href="#main">Skip to the content</a>
<header class="site${over ? '' : ' page solid'}" id="site"${over ? ' data-over' : ''}>
 <div class="in bar">
  <a class="word" href="${o.link('/index.html')}" aria-label="bots.sc home">bots<span>.sc</span></a>
  <nav class="nav" aria-label="Main">${nav}</nav>
  <div class="acts">
   <a class="signin" href="${o.link('/login/')}">Log in</a>
   <a class="btn prime sm signup" href="${o.link('/signup/')}">Sign up ${ARROW}</a>
   <button class="btn plain sm" id="menu" aria-label="Open menu" aria-expanded="false" aria-controls="links"><span></span><span></span><span></span></button>
  </div>
  <nav id="links" aria-label="Menu">${nav}<hr><a href="${o.link('/login/')}">Log in</a><a href="${o.link('/signup/')}">Sign up</a></nav>
 </div>
</header>
<script>BotsAccount.header()</script>`; };
export const footer = (o) => { const L = (t, p) => `<a href="${o.link(p)}">${t}</a>`; return `<div class="end"><i class="fade ink"></i></div>
<footer class="night foot">
 <div class="in fg">
  <div class="fb"><a class="word" href="${o.link('/index.html')}">bots<span>.sc</span></a><p>The infrastructure for programmatic actions.</p></div>
  <nav aria-label="Product"><h4>Product</h4>${L('Roblox accounts', '/index.html#platforms')}${L('Discord accounts', '/index.html#platforms')}${L('Instagram engagement', '/index.html#platforms')}${L('Captcha solving', '/index.html#captcha')}${L('Geotargeting', '/index.html#geo')}</nav>
  <nav aria-label="Developers"><h4>Developers</h4>${L('Docs', '/docs/')}${L('API', '/index.html#api')}${L('Status', '/status/')}</nav>
  <nav aria-label="Company"><h4>Company</h4>${L('About', '/about/')}${L('Blog', '/blog/')}${L('Contact', '/contact/')}</nav>
 </div>
 <div class="in fl"><span>© ${new Date().getUTCFullYear()} bots.sc</span><span>${L('Privacy', '/privacy/')}${L('Terms', '/terms/')}</span></div>
 <div class="in"><p class="disc">Discord, Roblox, Instagram, reCAPTCHA, hCaptcha, Turnstile and FunCaptcha are trademarks of their respective owners. bots.sc is not affiliated with, endorsed by or sponsored by Discord Inc., Roblox Corporation, Meta Platforms, Inc., Google LLC, Intuition Machines, Inc., Cloudflare, Inc. or Arkose Labs.</p></div>
</footer>`; };
// the art behind a title: the wide picture, or the upright one on a phone. It carries its scene, so page.js can play it live on top
const art = (o, p, kind, eager) => { if (!o.covers) return ''; const load = eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'; const m = p.cover && p.cover.scene && !p.cover.ready ? ` data-shape="${kind}" data-scene="${esc(JSON.stringify(p.cover.scene))}"` : ''; return `<div class="cells${kind === 'card' && !(p.cover && p.cover.ready) && far(p.cover && p.cover.scene) ? ' far' : ''}"${m}>${kind === 'card' ? `<img src="${esc(o.asset(p, 'card'))}" alt=""${load}>` : `<picture><source media="(max-width:720px)" srcset="${esc(o.asset(p, 'tall'))}"><img src="${esc(o.asset(p, 'hero'))}" alt=""${load}></picture>`}<i class="dots"></i></div><i class="veil"></i>`; };
// Words in a title with a colour on need a little more dark behind them than white ones do
const dark = (p, o) => { if (!o.covers) return ''; const t = (p.cover && p.cover.tone) || {}; const lift = (v) => Math.round(((+v || 0) + (sane(p.title, p.fills).length ? 0.08 : 0)) * 100) / 100; return `style="--shade:${lift(t.shade)};--top:${lift(t.top)};--small:${lift(t.small)}"`; };
// who wrote it: { username, picture, role, bio }. Somebody without a picture gets the one everybody starts with
const pic = (o, a, size) => `<span class="av${size ? ' ' + size : ''}"><img src="${esc(a.picture || o.root + 'account/photos/default.svg')}" alt="" width="48" height="48"></span>`;
// changed on a later day than it came out
const edited = (p) => (p.updated && iso(p.updated) > [iso(p.date), p.first ? iso(p.first) : ''].sort()[1] ? p.updated : null);
// the line under the picture. The editor shows the same one
export const byline = (p, options) => { const o = opts(options), a = p.author; return `<div class="who">${a ? pic(o, a) : ''}<div>${a ? `<b>${esc(a.username)}</b>` : ''}<p>${[`<time datetime="${iso(p.date)}">${day(p.date, 1)}</time>`, `${minutes(p.markdown)} min read`, p.category && (o.link ? `<a href="${esc(o.link('/blog/#in=' + encodeURIComponent(p.category)))}">${esc(p.category)}</a>` : esc(p.category)), edited(p) && `Updated <time datetime="${iso(p.updated)}">${day(p.updated, 1)}</time>`].filter(Boolean).map((t) => `<span>${t}</span>`).join(' ')}</p></div></div>`; };
const LINK = '<button type="button" class="btn plain sm" data-link><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13.229q.213.349.504.654a3.56 3.56 0 0 0 4.454.59q.391-.24.73-.59l3.239-3.372c1.43-1.49 1.43-3.904 0-5.394a3.564 3.564 0 0 0-5.183 0l-.714.743"/><path d="m10.97 18.14l-.713.743a3.564 3.564 0 0 1-5.184 0c-1.43-1.49-1.43-3.905 0-5.394l3.24-3.372a3.564 3.564 0 0 1 5.183 0q.291.305.504.654"/></svg><span>Copy link</span></button>';
// and who that was, once the post has been read
const about = (o, p, others) => { const a = p.author, more = a && others.some((q) => q.author && q.author.username === a.username); return a ? `<section class="bio" aria-label="Written by ${esc(a.username)}">${pic(o, a, 'l')}<div><b>${esc(a.username)}</b>${a.role ? `<span>${esc(a.role)}</span>` : ''}${a.bio ? `<p>${esc(a.bio)}</p>` : ''}${more ? `<a href="${esc(o.link('/blog/#by=' + encodeURIComponent(a.username)))}">More by ${esc(a.username)}</a>` : ''}</div>${LINK}</section>` : ''; };
const meta = (p) => `${p.category ? esc(p.category) + ' · ' : ''}<time datetime="${iso(p.date)}">${day(p.date, 1)}</time>`, small = (o, p) => (p.author ? `${pic(o, p.author, 's')}<span><b>${esc(p.author.username)}</b> · ${meta(p)}</span>` : meta(p));

// the parts of a long page: beside the words where there is room, and folded into a bar that stays in reach where there is not. page.js
// marks the one being read. list: { id, text, no? }
export const contents = (list) => { const L = list.map((t) => `<li><a href="#${t.id}">${t.no ? `<span class="no">${t.no}</span>` : ''}${esc(t.text)}</a></li>`).join(''); return { bar: `<details class="onp"><summary><span class="in"><span class="now">On this page</span><span class="of"></span><i></i></span></summary><div class="in"><ol>${L}</ol></div></details>`, side: `<nav class="side" aria-labelledby="otp"><h2 id="otp">On this page</h2><ol>${L}</ol></nav>` }; };

// asking for new posts by email. page.js sends it, and says what happened where the form was
const ask = `<form class="ask1" data-mail novalidate><div><label class="em"><span>Email address</span><input type="email" name="email" id="_email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="Email address" aria-describedby="_email-n"></label><button class="btn prime">Get new posts</button></div><p id="_email-n" role="status"></p></form>`;

// ---------- blog home ----------
const card = (o, p, h = 'h2') => `<li data-c="${esc(p.category || '')}"><a class="cd" href="${o.link(`/blog/${p.slug}/`)}"><div class="cover sm" ${dark(p, o)}>${art(o, p, 'card')}<${h} class="t">${dress(p.title, p.fills)}</${h}></div>${p.description ? `<p>${esc(p.description)}</p>` : ''}<p class="by">${small(o, p)}</p></a></li>`;
const row = (o, p) => `<li data-c="${esc(p.category || '')}" data-s="${esc(p.slug)}" data-d="${esc(p.description || '')}" data-a="${esc(p.author ? p.author.username : '')}"><a href="${o.link(`/blog/${p.slug}/`)}"><b>${esc(p.title)}</b><span>${esc(p.category || '')}</span><time datetime="${iso(p.date)}">${day(p.date, 1)}</time></a></li>`;
export function homeBody(posts, options) {
  const o = opts(options), P = live(posts), [first, ...rest] = P, cards = rest.slice(0, rest.length === 1 || rest.length === 3 ? rest.length - 1 || 1 : 4), more = rest.slice(cards.length), cats = CATEGORIES.filter((c) => P.some((p) => p.category === c)).concat([...new Set(P.map((p) => p.category).filter((c) => c && !CATEGORIES.includes(c)))]);
  return `${header(o)}
<main id="main">
 <div class="in bh"><div><h1>Blog</h1><p>What we ship, how it works and how to use it.</p></div>${ask}</div>
 <div class="in" id="posts">
${P.length >= 4 ? `  <div class="find" role="search"><div class="cats" role="group" aria-label="Category"><button type="button" aria-pressed="true" data-cat="">All</button>${cats.map((c) => `<button type="button" aria-pressed="false" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div><label><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 17l4 4m-2-10a8 8 0 1 0-16 0a8 8 0 0 0 16 0"/></svg><input type="search" placeholder="Search posts" aria-label="Search posts"></label><a class="rss" href="${o.root}blog/feed.xml">RSS</a></div>
` : ''}${first ? `  <div data-top>
   <div class="led"><a class="cover lead" href="${o.link(`/blog/${first.slug}/`)}" ${dark(first, o)}>${art(o, first, 'hero', 1)}<div class="tx"><h2 class="t">${dress(first.title, first.fills)}</h2><p class="m">${small(o, first)}</p></div></a></div>
${cards.length ? `   <ul class="cds">${cards.map((p) => card(o, p)).join('')}</ul>\n` : ''}  </div>
${more.length ? `  <ul class="rows" data-more>${more.map((p) => row(o, p)).join('')}</ul>\n` : ''}${P.length >= 4 ? `  <div data-found hidden><ul class="rows" style="margin-top:0;border-top:0">${P.map((p) => row(o, p)).join('')}</ul><p class="none" role="status" hidden></p></div>\n` : ''}` : `  <p class="none">No posts yet.</p>
`} </div>
</main>
${footer(o)}`;
}
export function homePage(posts, options) {
  const o = opts({ root: '../', ...options }), first = live(posts)[0];
  return shell(o, { title: 'Blog · bots.sc', name: 'bots.sc blog', about: 'What we ship at bots.sc, how it works and how to use it.', url: SITE + '/blog/', image: first && (o.covers || first.shared) && `${SITE}/blog/${first.slug}/share.png`, alt: first && first.title }, homeBody(posts, o));
}

// ---------- a post ----------
export function postBody(p, posts, options) {
  const o = opts(options), { html, toc } = render(p.markdown || '', { anchors: true, scene: (d, n) => (o.covers && o.scene ? o.scene(p, d, n) : null), file: (n) => (o.file ? o.file(p, n) : n) }), parts = toc.filter((t) => t.level === 2);
  const others = live(posts || []).filter((q) => q.id !== p.id && q.slug !== p.slug), next = [...others.filter((q) => q.category === p.category), ...others.filter((q) => q.category !== p.category)].slice(0, 2);
  const C = parts.length > 1 ? contents(parts) : { bar: '', side: '' }, beside = C.side;
  return `${header(o, 1)}
<main id="main">
 <article>
  <header><div class="cover big ph" ${dark(p, o)}>${art(o, p, 'hero', 1)}<div class="in"><h1 class="t${p.title.length > 44 ? ' long' : ''}">${dress(p.title, p.fills)}</h1></div><i class="fade"></i></div>
  <div class="in top">${byline(p, o)}${LINK}</div></header>
${C.bar ? `  ${C.bar}\n` : ''}  <div class="in pb${beside ? '' : ' solo'}"><div>${p.description ? `<p class="lede">${esc(p.description)}</p>` : ''}<div class="prose">
${html}
  </div>${about(o, p, others)}
  <section class="mail" aria-labelledby="_mail"><h2 id="_mail">Get the next one by email</h2><p>One email for each new post, and nothing else.</p>${ask}</section></div>${beside}</div>
 </article>
 <div class="in">
${next.length ? `  <section class="next" aria-label="Keep reading"><h2>Keep reading</h2><ul class="cds">${next.map((q) => card(o, q, 'h3')).join('')}</ul></section>\n` : ''}  <section class="go"><div><h2>Build on bots.sc</h2><p>Accounts for Roblox and Discord, engagement for Instagram, and captcha solving, on one API.</p></div><div class="ctas"><a class="btn prime" href="${o.link('/signup/')}">Sign up ${ARROW}</a> <a class="btn plain" href="${o.link('/docs/')}">Read the docs</a></div></section>
 </div>
</main>
${footer(o)}`;
}
export function postPage(p, posts, options) {
  const o = opts({ root: '../../', ...options }), url = `${SITE}/blog/${p.slug}/`, about = p.description || p.title, image = o.covers || p.shared ? url + 'share.png' : null;
  const data = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: about, ...(image ? { image } : {}), datePublished: iso(p.date), dateModified: iso(edited(p) || p.date), mainEntityOfPage: url, author: p.author ? { '@type': 'Person', name: p.author.username, ...(p.author.role ? { jobTitle: p.author.role } : {}) } : { '@type': 'Organization', name: 'bots.sc', url: SITE }, publisher: { '@type': 'Organization', name: 'bots.sc', url: SITE } };
  return shell(o, { title: `${p.title} · bots.sc`, name: p.title, about, url, image, alt: (p.cover && p.cover.alt) || '', type: 'article', extra: `\n<meta property="article:published_time" content="${iso(p.date)}">${edited(p) ? `<meta property="article:modified_time" content="${iso(p.updated)}">` : ''}${p.author ? `<meta name="author" content="${esc(p.author.username)}"><meta name="twitter:label1" content="Written by"><meta name="twitter:data1" content="${esc(p.author.username)}">` : ''}<meta name="twitter:label2" content="Reading time"><meta name="twitter:data2" content="${minutes(p.markdown)} min">\n<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` }, postBody(p, posts, o));
}

// ---------- the page the links in our emails open ----------
export const MAIL = { studio: 'post', rig: 'lamp', seed: 7, mark: 'post/lamp/right', idea: 'Letters in the sorting office', alt: 'Pixel art of a wall of letters in a sorting office' };
// It asks before it does anything: programs that check the links in an email open them too, and must not answer for somebody
export function mailPage(options) {
  const o = opts({ root: '../../', ...options }), p = { slug: 'mail', title: 'New posts by email', cover: { scene: MAIL, tone: { shade: 0, top: 0.5 } } }, say = (k, h, t, b, hide = ' hidden') => `<section data-say="${k}"${hide}><h2>${h}</h2><p>${t}</p>${b}</section>`, home = `<div class="ctas"><a class="btn plain" href="${o.link('/blog/')}">Go to the blog</a></div>`;
  return shell(o, { title: 'New posts by email · bots.sc', name: 'New posts by email', about: 'Start or stop getting new posts from the bots.sc blog by email.', url: `${SITE}/blog/mail/`, extra: '\n<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">\n<script type="module" src="mail.js"></script>' }, `${header(o, 1)}
<main id="main">
 <div class="cover big ph short" ${dark(p, o)}>${art({ ...o, asset: (q, n) => `${n}.png` }, p, 'hero', 1)}<div class="in"><h1 class="t">${p.title}</h1></div><i class="fade"></i></div>
 <div class="in says">
  ${say('none', 'Open this from an email', 'This page needs the link from one of our emails. To get new posts, leave your email address on the blog.', home, '')}
  ${say('confirm', 'Send you new posts?', 'We’ll email you once for each new post, and nothing else.', '<div class="ctas"><button type="button" class="btn prime" data-do="confirm">Yes, send them</button></div>')}
  ${say('confirmed', 'You’re in', 'The next post will come to <b data-who></b>.', home)}
  ${say('stop', 'Stop getting new posts?', 'We’ll take your email address off the list and delete it.', '<div class="ctas"><button type="button" class="btn prime" data-do="stop">Stop the emails</button></div>')}
  ${say('stopped', 'Stopped', 'Your email address is off the list, and you won’t get any more posts from us.', home)}
  ${say('old', 'That link has run out', 'It works for three days. Leave your email address on the blog again and we’ll send a new one.', home)}
  <p class="bad" role="alert"></p>
 </div>
</main>
${footer(o)}`);
}

// ---------- for readers and search engines ----------
// a post as other programs show it: only its words and pictures, with addresses that work from anywhere
const whole = (p) => { const at = `${SITE}/blog/${p.slug}/`; let n = 0; return render(COVERS ? p.markdown || '' : String(p.markdown || '').replace(/^!\[[^\]]*\]\(scene[^\n]*$/gm, ''), { scene: () => `${at}scene-${++n}.png`, file: (f) => at + f }).html
  .replace(/<div class="px"[^>]*aria-label="([^"]*)"><img src="([^"]*)" alt=""/g, '<div><img src="$2" alt="$1"')  .replace(/<button[\s\S]*?<\/button>|<svg[\s\S]*?<\/svg>|<a class="anc"[^>]*><\/a>|<i class="dots"><\/i>/g, '').replace(/<(\/?)(?:i|span)(?: [^>]*)?>/g, '').replace(/ (?:class|style|tabindex|role|loading|decoding|hidden|data-[a-z]+|aria-[a-z]+|id)(?:="[^"]*")?(?=[ >])/g, '').replace(/href="\/(?!\/)/g, `href="${SITE}/`); };
export const feed = (posts) => { const P = live(posts); return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>bots.sc blog</title><link>${SITE}/blog/</link><description>What we ship at bots.sc, how it works and how to use it.</description><language>en</language><atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
${P.map((p, i) => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}/</link><guid isPermaLink="true">${SITE}/blog/${p.slug}/</guid><pubDate>${when(p.date).toUTCString()}</pubDate>${p.author ? `<dc:creator>${esc(p.author.username)}</dc:creator>` : ''}${p.category ? `<category>${esc(p.category)}</category>` : ''}<description>${esc(p.description || '')}</description>${i < 20 ? `<content:encoded><![CDATA[${whole(p).replace(/]]>/g, ']]]]><![CDATA[>')}]]></content:encoded>` : ''}</item>`).join('\n')}
</channel></rss>
`; };
// what the search box looks through (search.js), fetched when somebody first uses it
export const index = (posts) => JSON.stringify(live(posts).map((p) => ({ slug: p.slug, title: p.title, description: p.description || '', category: p.category || '', author: p.author ? p.author.username : '', text: textOf(p.markdown || '').slice(0, 20_000) }))) + '\n';
export const sitemap = (posts) => `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}/blog/</loc></url>
${live(posts).map((p) => `<url><loc>${SITE}/blog/${p.slug}/</loc><lastmod>${iso(edited(p) || p.date)}</lastmod></url>`).join('\n')}
</urlset>
`;
