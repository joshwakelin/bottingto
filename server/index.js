// Runs the whole site on this computer, with the blog's editor able to publish. It only answers this computer.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { blog } from './blog.js'; import { claude, hasKey } from './claude.js';
const HERE = path.dirname(fileURLToPath(import.meta.url)), SITE = path.dirname(HERE), PORT = +process.env.PORT || 4321, HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', ico: 'image/x-icon', xml: 'text/xml; charset=utf-8', mp4: 'video/mp4', webm: 'video/webm', woff2: 'font/woff2' };

// Anyone who can reach this address is you: it is bound to this computer, and other names for it are refused below.
const handle = blog({ site: SITE, data: path.join(HERE, 'data'), isEditor: async () => true, who: async () => (process.env.BLOG_AUTHOR ? { username: process.env.BLOG_AUTHOR } : null), idea: hasKey() ? claude() : null }); handle.animate();

function file(url, res) {
  const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean); if (parts[0] === 'server' || parts.some((p) => p.startsWith('.') || p.includes('\\') || p.includes('\0'))) return none(res);
  let f = path.join(SITE, ...parts), s = fs.statSync(f, { throwIfNoEntry: false }); if (s && s.isDirectory()) { if (!url.pathname.endsWith('/')) { res.writeHead(302, { location: url.pathname + '/' + url.search }); return res.end(); } f = path.join(f, 'index.html'); s = fs.statSync(f, { throwIfNoEntry: false }); }
  if (!s || !s.isFile()) return none(res); res.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1).toLowerCase()] || 'application/octet-stream', 'content-length': s.size, 'cache-control': 'no-cache' }); fs.createReadStream(f).pipe(res);
}
const none = (res) => { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('There is nothing here.'); };
http.createServer(async (q, res) => {
  try {
    if (!HOSTS.has(q.headers.host)) { res.writeHead(403); return res.end('Open this at localhost.'); } const url = new URL(q.url, `http://${q.headers.host}`);
    if (url.pathname.startsWith('/api/')) { const r = await handle(new Request(url, { method: q.method, headers: q.headers, ...(q.method === 'GET' || q.method === 'HEAD' ? {} : { body: q, duplex: 'half' }) })); if (!r) return none(res); res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(Buffer.from(await r.arrayBuffer())); }
    if (q.method !== 'GET' && q.method !== 'HEAD') return none(res); file(url, res);
  } catch (e) { if (e instanceof URIError || e.code === 'ERR_INVALID_URL') return none(res); console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); }
}).listen(PORT, '127.0.0.1', () => console.log(`The site    http://localhost:${PORT}/\nThe blog    http://localhost:${PORT}/blog/\nThe editor  http://localhost:${PORT}/blog/editor/\nCovers      ${hasKey() ? 'Claude chooses the scene' : 'made from the title here (add ANTHROPIC_API_KEY to server/.env for Claude to choose)'}`));
