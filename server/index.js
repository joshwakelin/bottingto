// Runs the whole site on this computer: the pages, the blog with its editor able to publish, and the accounts API.
// It only answers this computer.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { blog } from './blog.js'; import { claude, hasKey } from './claude.js'; import { COVERS } from '../blog/pages.js';
import { accounts, readConfig, wanted, clientIp, ConfigError } from './accounts.js';
import { mail } from './mailer.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.dirname(HERE), PORT = +process.env.PORT || 4321, HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
// In production the real domain reaches us through a reverse proxy; accept the host(s) from ORIGIN and PROXY_HOSTS.
if (process.env.ORIGIN) { try { const h = new URL(process.env.ORIGIN).host; HOSTS.add(h); HOSTS.add('www.' + h); } catch {} }
for (const h of (process.env.PROXY_HOSTS || '').split(',').map((s) => s.trim()).filter(Boolean)) HOSTS.add(h);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', xml: 'text/xml; charset=utf-8', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2' };

// Anyone who can reach this address is you: it is bound to this computer, and other names for it are refused below.
const handle = blog({ site: SITE, data: path.join(HERE, 'data'), isEditor: async () => true, who: async () => (process.env.BLOG_AUTHOR ? { username: process.env.BLOG_AUTHOR } : null), idea: hasKey() ? claude() : null,
  // who gets new posts by email is kept with the accounts, so without those nobody does
  readers: wanted(process.env) ? { count: () => api.readers(), announce: (post) => api.announce(post), recall: (id) => api.recall(id) } : null });
const due = () => handle.due().catch((e) => console.error('blog:', e.code || e.message)); setInterval(due, 20_000).unref();

// Accounts, login and settings: /api/v1/auth, /api/v1/me and the rest in accounts.js. They need a database and three
// secrets in server/.env (README.md says how). With none of those set, the pages and the blog still run without them.
let api = null, hops = 0;
if (wanted(process.env)) {
  try {
    const config = readConfig(process.env, { port: PORT }); hops = config.trustProxy; api = await accounts({ config, mail });
    const sweep = () => api.sweep().catch((e) => console.error('sweep:', e.code || e.message)); sweep(); setInterval(sweep, 3_600_000).unref();
    setInterval(() => api.fill().catch((e) => console.error('waitlist:', e.code || e.message)), 60_000).unref();
    const draw = () => api.maps().catch((e) => console.error('city maps:', e.code || e.message)); draw(); setInterval(draw, 15_000).unref();
    setInterval(() => api.collect().catch((e) => console.error('payments:', e.code || e.message)), 60_000).unref();
    setInterval(() => api.letters().catch((e) => console.error('new posts by email:', e.code || e.message)), 60_000).unref();
  } catch (e) { console.error(e instanceof ConfigError ? e.message : `The accounts API will not start: ${e.message}
See server/README.md.`); process.exit(1); }
}
due();

// Sends a web Response back through Node. Each cookie keeps its own Set-Cookie line.
async function send(res, r) {
  const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
  const cookies = r.headers.getSetCookie(); if (cookies.length) h['set-cookie'] = cookies;
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}

// The admin panel's own files go to admins only. Logged out, its page leads to the login; for everybody else there is nothing there.
async function mayAdmin(q) {
  if (!api) return 404;
  const r = await api(new Request(`http://${q.headers.host}/api/v1/admin/me`, { headers: { cookie: q.headers.cookie || '', 'user-agent': q.headers['user-agent'] || '' } }), { ip: clientIp(q.headers, q.socket.remoteAddress, hops) });
  return r ? r.status : 404;
}

async function file(url, res, q) {
  const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean); if ((parts[0] || '').toLowerCase() === 'server' || parts.some((p) => p.startsWith('.') || p.includes('\\') || p.includes('\0'))) return none(res);
  const admins = (parts[0] || '').toLowerCase() === 'admin';
  if (admins) { const a = await mayAdmin(q); if (a === 401 && (parts.length === 1 || parts.length === 2 && parts[1].toLowerCase() === 'index.html')) { res.writeHead(302, { location: '/login/?next=' + encodeURIComponent('/admin/'), 'cache-control': 'no-store' }); return res.end(); } if (a !== 200) return none(res); }
  let f = path.join(SITE, ...parts), s = fs.statSync(f, { throwIfNoEntry: false }); if (s && s.isDirectory()) { if (!url.pathname.endsWith('/')) { res.writeHead(302, { location: '/' + parts.map(encodeURIComponent).join('/') + '/' + url.search }); return res.end(); } f = path.join(f, 'index.html'); s = fs.statSync(f, { throwIfNoEntry: false }); }
  if (!s || !s.isFile()) return none(res); res.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': s.size, 'cache-control': admins ? 'no-store' : 'no-cache', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' }); fs.createReadStream(f).pipe(res);
}
const none = (res) => { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('There is nothing here.'); };
http.createServer(async (q, res) => {
  try {
    if (!HOSTS.has(q.headers.host)) { res.writeHead(403); return res.end('Open this at localhost.'); } if (!q.url.startsWith('/')) { res.writeHead(400); return res.end(); }
    const url = new URL(`http://${q.headers.host}${q.url}`); // the path can never choose the host: "//elsewhere/x" stays a path
    if (url.pathname.startsWith('/api/')) {
      const request = new Request(url, { method: q.method, headers: q.headers, ...(q.method === 'GET' || q.method === 'HEAD' ? {} : { body: q, duplex: 'half' }) });
      // the blog looks first and leaves alone what is not its own; then accounts
      const r = (await handle(request)) || (api && (await api(request, { ip: clientIp(request.headers, q.socket.remoteAddress, hops) })));
      return r ? send(res, r) : none(res);
    }
    if (q.method !== 'GET' && q.method !== 'HEAD') return none(res); await file(url, res, q);
  } catch (e) { if (e instanceof URIError || e.code === 'ERR_INVALID_URL') return none(res); console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
}).listen(PORT, '127.0.0.1', () => console.log(`The site    http://localhost:${PORT}/\nThe blog    http://localhost:${PORT}/blog/\nThe editor  http://localhost:${PORT}/blog/editor/\nCovers      ${!COVERS ? 'plain for now (COVERS in blog/pages.js)' : hasKey() ? 'Claude chooses the scene' : 'made from the title here (add ANTHROPIC_API_KEY to server/.env for Claude to choose)'}\nAccounts    ${api ? `on: sign up at http://localhost:${PORT}/signup/ (emails are printed here)` : 'off (set up the database and server/.env to turn them on: see server/README.md)'}`));
