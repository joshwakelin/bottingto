// The blog's server side: drafts, pictures and publishing. blog({ site, data, isEditor, idea }) gives a handler that takes a
// web Request and answers with a Response, or null when the address is not its own, so it fits any Node framework.
// handle.due() puts out the posts whose time has come: run it every minute.
// Published posts are plain files under /blog/, so readers never need this server.
import fs from 'node:fs/promises'; import { existsSync } from 'node:fs'; import path from 'node:path'; import { randomBytes } from 'node:crypto';
import { homePage, postPage, feed, index, sitemap } from '../blog/pages.js'; import { slug as slugOf, split } from '../blog/markdown.js'; import { trim } from '../blog/title.js'; import { compose } from '../blog/art/compose.js'; import { SCENES } from '../blog/art/scenes.js'; import { pictures, enlarge } from '../blog/art/node.mjs';

const AT = '/api/v1/blog', ID = /^[a-z0-9]{6,32}$/, SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/, FILE = /^[a-z0-9][a-z0-9-]{0,60}\.(png|jpe?g|webp|gif|avif|mp4|webm)$/, OWN = new Set(['art', 'editor', 'index', 'feed', 'mail', 'page', 'pages', 'people', 'search', 'title']), COVER = ['hero', 'tall', 'card', 'share'], TAKEN = /^(hero|tall|card|share|scene-\d+)\.png$/;
class Refused extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
const text = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').slice(0, n);
// a file is what its first bytes say it is, whatever it is called
const sniff = (b) => { const h = b.subarray(0, 12).toString('latin1'); if (h.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'; if (h.startsWith('\xff\xd8\xff')) return 'image/jpeg'; if (h.startsWith('GIF8')) return 'image/gif'; if (h.startsWith('RIFF') && h.slice(8, 12) === 'WEBP') return 'image/webp'; if (h.slice(4, 8) === 'ftyp') return h.slice(8, 11) === 'avi' ? 'image/avif' : 'video/mp4'; if (h.startsWith('\x1a\x45\xdf\xa3')) return 'video/webm'; return null; };
const ENDS = { 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg'], 'image/gif': ['gif'], 'image/webp': ['webp'], 'image/avif': ['avif'], 'video/mp4': ['mp4'], 'video/webm': ['webm'] };
const write = async (f, v) => { await fs.mkdir(path.dirname(f), { recursive: true }); const t = `${f}.${randomBytes(4).toString('hex')}.tmp`; await fs.writeFile(t, v); await fs.rename(t, f); };
const read = async (f) => { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
const inScenes = (md) => [...String(md).matchAll(/^!\[([^\]]*)\]\(scene(?::[^)\s]*)?(?:\s+"[^"]*")?\)\s*$/gm)].map((m) => m[1]);

// a post as the page sent it, with nothing in it that should not be there
function clean(p) {
  const c = p.cover && typeof p.cover === 'object' ? p.cover : null, tone = (c && c.tone) || {}, num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : 0), { title, fills } = trim(text(p.title, 200), p.fills); let cover = null;
  if (c) { const about = { alt: text(c.alt, 300), by: c.by === 'hand' ? 'hand' : 'title', text: text(c.text, 400), seed: Math.max(1, Math.min(1e6, parseInt(c.seed, 10) || 1)), from: c.from === 'claude' ? 'claude' : 'us', tried: (Array.isArray(c.tried) ? c.tried : []).slice(0, 14).map((x) => text(x, 60)), tone: { shade: num(tone.shade), top: num(tone.top), small: num(tone.small) } }; if (Object.hasOwn(SCENES, c.ready)) cover = { ...about, ready: c.ready, scene: null }; else if (c.scene && typeof c.scene === 'object' && (Array.isArray(c.scene.things) || typeof c.scene.studio === 'string')) { if (JSON.stringify(c.scene).length > 200_000) throw new Refused(413, 'too_big', 'That scene is too large'); cover = { ...about, scene: c.scene }; } }
  const date = /^\d{4}-\d{2}-\d{2}/.test(p.date) && !Number.isNaN(Date.parse(String(p.date).slice(0, 10))) ? String(p.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
  return { id: p.id, slug: slugOf(p.slug || title), ownSlug: p.ownSlug === true, title, fills, description: text(p.description, 400).replace(/\s+/g, ' ').trim(), details: text(p.details, 400).replace(/\s+/g, ' ').trim(), category: text(p.category, 40).trim(), date, markdown: text(p.markdown, 400_000), cover };
}

// who a post is by: only what a page shows, and only pictures a page may load
const person = (a) => { const username = text(a && a.username, 40).trim(), line = (v, n) => text(v, n).replace(/\s+/g, ' ').trim(); return username ? { username, picture: /^(https:\/\/|\/(?!\/))[^\s"'<>\\]+$/.test(a.picture || '') ? String(a.picture).slice(0, 400) : null, role: line(a.role, 60), bio: line(a.bio, 240) } : null; };

export function blog({ site, data, isEditor = async () => false, who = async () => null, idea = null, readers = null, origin = null }) {
  const LIVE = path.join(site, 'blog'), draftAt = (id) => path.join(data, 'posts', id + '.json'), filesAt = (id) => path.join(data, 'files', id), shareAt = (id) => path.join(data, 'share', id + '.png');
  // changes happen one after another
  let last = Promise.resolve(); const alone = (f) => { const p = last.then(f, f); last = p.catch(() => {}); return p; }; let asking = 0;
  const draft = async (id) => { const p = await read(draftAt(id)); if (!p) throw new Refused(404, 'not_found', 'That post is not here any more'); return p; };
  const drafts = async () => { let n = []; try { n = await fs.readdir(path.join(data, 'posts')); } catch (e) { if (e.code !== 'ENOENT') throw e; } return (await Promise.all(n.filter((f) => /^[a-z0-9]+\.json$/.test(f)).map((f) => read(path.join(data, 'posts', f))))).filter(Boolean); };
  const live = async () => { const o = []; for (const d of await fs.readdir(LIVE, { withFileTypes: true })) if (d.isDirectory() && SLUG.test(d.name) && !OWN.has(d.name)) { const p = await read(path.join(LIVE, d.name, 'post.json')); if (p && p.slug === d.name) o.push(p); } return o.sort((a, b) => b.date.localeCompare(a.date) || String(b.first || '').localeCompare(String(a.first || ''))); };
  // every page again, since posts point at each other
  const render = async () => { const P = await live(); await Promise.all(P.map((p) => { let n = 0; return write(path.join(LIVE, p.slug, 'index.html'), postPage(p, P, { scene: () => `scene-${++n}.png` })); })); await Promise.all([write(path.join(LIVE, 'index.html'), homePage(P)), write(path.join(LIVE, 'feed.xml'), feed(P)), write(path.join(LIVE, 'search.json'), index(P)), write(path.join(LIVE, 'sitemap.xml'), sitemap(P))]); };
  const takeDown = async (id) => { for (const p of await live()) if (p.id === id) await fs.rm(path.join(LIVE, p.slug), { recursive: true }); };
  const shared = (s) => { if (s == null) return null; const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(s), b = m && Buffer.from(m[1], 'base64'); if (!b || b.length > 6e6 || sniff(b) !== 'image/png' || b.readUInt32BE(16) !== 1200 || b.readUInt32BE(20) !== 630) throw new Refused(400, 'bad_picture', 'The share picture has to be a PNG of 1200 by 630'); return b; };

  // A cover takes seconds to draw, so it is started while the post is still being written and is there when it is published.
  const drawn = new Map(), soon = new Map(), draw = (scene, names) => { const k = names.join() + JSON.stringify(scene); let r = drawn.get(k); if (!r) { r = pictures(scene, names); drawn.set(k, r); r.catch(() => drawn.delete(k)); if (drawn.size > 12) drawn.delete(drawn.keys().next().value); } return r; };
  const ahead = (p) => { clearTimeout(soon.get(p.id)); if (p.cover && p.cover.scene) soon.set(p.id, setTimeout(async () => { soon.delete(p.id); const was = await read(path.join(LIVE, p.slug, 'post.json')).catch(() => null); if (!was || !was.made || was.made.cover !== JSON.stringify(p.cover.scene)) draw(p.cover.scene, COVER).catch(() => {}); }, 1500).unref()); };
  // is it fit to go out? Gives where it goes, and what is there now
  const ready = async (p) => { if (!p.title || !p.markdown.trim()) throw new Refused(422, 'not_ready', 'A post needs a title and some words first'); if (!p.slug || OWN.has(p.slug)) throw new Refused(422, 'bad_address', 'Choose another address for this post'); const dir = path.join(LIVE, p.slug), was = await read(path.join(dir, 'post.json')); if (existsSync(dir) && (!was || was.id !== p.id)) throw new Refused(409, 'address_taken', 'Another post has that address'); return { dir, was }; };
  // what a share picture shows, so that one made for an older title is never used
  const shows = (p) => JSON.stringify([p.title, p.fills, p.cover && (p.cover.ready || p.cover.scene)]);

  // Puts a post down to go out by itself. It goes out as it is saved at that moment, so it can be written on until then.
  async function schedule(id, share, at, email) {
    const p = await draft(id), pic = shared(share), t = typeof at === 'string' ? Date.parse(at) : NaN; if (p.status === 'published') throw new Refused(409, 'published', 'This post is already on the blog'); if (!Number.isFinite(t) || t > Date.now() + 730 * 86_400_000) throw new Refused(400, 'bad_time', 'Choose a day and a time'); if (t <= Date.now()) throw new Refused(400, 'past', 'That time has already passed'); await ready(p);
    if (pic) await write(shareAt(id), pic); const { why, ...rest } = p, q = { ...rest, status: 'scheduled', at: new Date(t).toISOString(), email: !!email, share: pic ? shows(p) : p.share || null, changed: false }; await write(draftAt(id), JSON.stringify(q)); return { post: q };
  }

  async function publish(id, share, email) {
    const p = await draft(id), { dir, was } = await ready(p), pic = shared(share) || (p.share && p.share === shows(p) ? await fs.readFile(shareAt(id)).catch(() => null) : null);
    // it never says it came out on a day that is still to come, wherever the writer is
    if (p.date > new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10)) p.date = new Date().toISOString().slice(0, 10);
    // the pictures: only what changed is drawn again
    const near = p.cover ? [] : (await live()).filter((q) => q.id !== id && q.cover && q.cover.scene && q.cover.scene.mark).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 14).map((q) => q.cover.scene.mark);
    const cover = p.cover || (() => { const scene = compose(p.title, { avoid: near }); return { scene, alt: scene.alt, by: 'title', text: p.title, tone: {} }; })(), key = cover.ready || JSON.stringify(cover.scene), wants = inScenes(p.markdown), old = (was && was.made) || {}, have = (f) => existsSync(path.join(dir, f)), out = {}, jobs = [];
    if (cover.ready) for (const n of COVER) { const b = await fs.readFile(path.join(LIVE, 'art/ready', `${cover.ready}-${n}.png`)); out[n + '.png'] = n === 'share' ? await enlarge(b) : b; } else if (old.cover !== key || !COVER.every((n) => have(n + '.png'))) jobs.push(draw(cover.scene, COVER).then((r) => { for (const n of COVER) out[n + '.png'] = r.files[n]; cover.tone = r.tone; }, (e) => { throw new Refused(422, 'bad_scene', 'That picture could not be drawn. Pick another one'); }));
    wants.forEach((d, i) => { const f = `scene-${i + 1}.png`; if ((old.scenes || [])[i] !== d || !have(f)) jobs.push(pictures(compose(d, { seed: 3, details: d }), ['inline']).then((r) => { out[f] = r.files.inline; })); }); await Promise.all(jobs); if (pic) out['share.png'] = pic;
    for (const b of split(p.markdown)) for (const m of b.src.matchAll(/\]\(([a-z0-9][a-z0-9-]*\.[a-z0-9]+)[\s)]/g)) if (FILE.test(m[1]) && !TAKEN.test(m[1])) { const f = path.join(filesAt(id), m[1]); if (existsSync(f)) out[m[1]] = await fs.readFile(f); }
    const now = new Date().toISOString(), { at, email: asked, share: mark, why, told, ...draft0 } = p, { ownSlug, rev, status, changed, updated, details, ...rest } = draft0, post = { ...rest, cover: { ready: cover.ready, scene: cover.scene, alt: cover.alt, tone: cover.tone }, status: 'published', first: (was && was.first) || now, updated: now, made: { cover: key, scenes: wants } };
    for (const f in out) await write(path.join(dir, f), out[f]); await write(path.join(dir, 'post.json'), JSON.stringify(post)); await render(); const q = { ...draft0, ...(told ? { told } : {}), cover: { ...p.cover, ...cover }, status: 'published', changed: false }; await write(draftAt(id), JSON.stringify(q)); await fs.rm(shareAt(id), { force: true });
    // told once, the first time it comes out. The post is up by now, so trouble with this is said but does not undo it
    let sent = 0; if (email && readers && !was && !told) try { sent = await readers.announce({ id, slug: p.slug, title: p.title, description: p.description }); q.told = true; await write(draftAt(id), JSON.stringify(q)); } catch (e) { console.error('blog: readers could not be told of a post:', e.code || e.message); sent = null; }
    return { post: q, url: `/blog/${p.slug}/`, sent };
  }

  // off the blog, or no longer going out, and back to being a draft
  const pull = async (id) => { const { at, email, share, why, told, ...p } = await draft(id); await takeDown(id); await render(); await fs.rm(shareAt(id), { force: true }); const again = !told || (readers && (await readers.recall(id).catch(() => false))); const q = { ...p, ...(again ? {} : { told: true }), status: 'draft', changed: false }; await write(draftAt(id), JSON.stringify(q)); return { post: q }; };
  const people = async () => (readers ? readers.count().catch(() => null) : null);

  const body = async (req, most) => { if (+(req.headers.get('content-length') || 0) > most) throw new Refused(413, 'too_big', 'That is too large'); const R = req.body && req.body.getReader(), C = []; let n = 0; if (R) for (;;) { const { done, value } = await R.read(); if (done) break; n += value.length; if (n > most) { R.cancel().catch(() => {}); throw new Refused(413, 'too_big', 'That is too large'); } C.push(value); } return Buffer.concat(C); };
  const parsed = async (req, most) => { if (!/^application\/json\b/.test(req.headers.get('content-type') || '')) throw new Refused(415, 'not_json', 'Send JSON'); let v; try { v = JSON.parse((await body(req, most)).toString('utf8')); } catch (e) { if (e instanceof Refused) throw e; throw new Refused(400, 'bad_json', 'That was not JSON'); } if (!v || typeof v !== 'object') throw new Refused(400, 'bad_json', 'That was not JSON'); return v; };

  async function answer(req, url) {
    const [what, id, act, name] = url.pathname.slice(AT.length + 1).split('/').map(decodeURIComponent), M = req.method;
    // a page on another site cannot use an editor's sign-in
    if (M !== 'GET') { const o = req.headers.get('origin'); if (o && o !== (origin || url.origin)) throw new Refused(403, 'other_site', 'That came from another site'); }
    if (!(await isEditor(req))) throw new Refused(401, 'not_signed_in', 'Log in with an account that can edit the blog');
    if (what === 'status' && M === 'GET') return { claude: !!idea, publish: true, readers: await people(), user: person(await who(req)) };
    if (what === 'cover' && M === 'POST') { const q = await parsed(req, 20_000), title = text(q.title, 200).trim(), details = text(q.details, 400).trim(), avoid = (Array.isArray(q.avoid) ? q.avoid : []).slice(0, 14).map((x) => text(x, 60)).filter((x) => /^[a-z ]+\/[a-z]+\/[a-z]+$/.test(x)); if (!title && !details) throw new Refused(400, 'no_title', 'Send a title or some scene details'); if (!idea) return { scene: null }; if (asking > 2) throw new Refused(429, 'busy', 'A few covers are already being thought up'); asking++; try { return { scene: await idea({ title, description: text(q.description, 400), details, avoid }) }; } finally { asking--; } }
    if (what !== 'posts') throw new Refused(404, 'not_found', 'There is nothing here'); if (!id) { if (M !== 'GET') throw new Refused(405, 'no', 'Not that way'); const P = await drafts(); return { posts: P.sort((a, b) => String(b.updated).localeCompare(String(a.updated))).map(({ markdown, cover, share, ...p }) => ({ ...p, cover: cover && cover.scene ? { scene: { mark: text(cover.scene.mark, 60) } } : null })) }; }
    if (!ID.test(id)) throw new Refused(400, 'bad_id', 'That is not a post');
    if (!act && M === 'GET') return { post: await draft(id) };
    if (!act && M === 'PUT') { const q = await parsed(req, 1_000_000); if (q.id !== id) throw new Refused(400, 'bad_id', 'That is another post'); const me = person(await who(req)); return alone(async () => { const was = await read(draftAt(id)), on = was && was.status === 'published', due = was && was.status === 'scheduled'; if (was && was.rev !== q.rev) throw new Refused(409, 'changed', 'This post was changed somewhere else'); const p = clean(q); if (on) p.slug = was.slug; Object.assign(p, { author: (was && was.author) || me, rev: ((was && was.rev) || 0) + 1, updated: new Date().toISOString(), status: on ? 'published' : due ? 'scheduled' : 'draft', changed: !!on, ...(due ? { at: was.at, email: was.email, share: was.share } : {}), ...(was && was.told ? { told: true } : {}) }); await write(draftAt(id), JSON.stringify(p)); ahead(p); return { rev: p.rev, updated: p.updated, changed: p.changed, status: p.status }; }); }
    if (!act && M === 'DELETE') return alone(async () => { await draft(id); await takeDown(id); await render(); await fs.rm(draftAt(id)); await fs.rm(filesAt(id), { recursive: true, force: true }); await fs.rm(shareAt(id), { force: true }); if (readers) await readers.recall(id).catch(() => {}); return { deleted: true }; });
    if (act === 'publish' && M === 'POST') { const q = await parsed(req, 9_000_000); return alone(() => (q.at == null ? publish(id, q.share, q.email === true) : schedule(id, q.share, q.at, q.email === true))); }
    if (act === 'unpublish' && M === 'POST') { await parsed(req, 1000); return alone(() => pull(id)); }
    if (act === 'files' && name) { if (!FILE.test(name) || TAKEN.test(name)) throw new Refused(400, 'bad_name', 'That name cannot be used'); const f = path.join(filesAt(id), name); if (M === 'GET') { let b; try { b = await fs.readFile(f); } catch { throw new Refused(404, 'not_found', 'That file is not here'); } return new Response(b, { headers: { 'content-type': sniff(b) || 'application/octet-stream', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cache-control': 'private, max-age=3600' } }); } if (M === 'POST') { if (!/^(image|video)\//.test(req.headers.get('content-type') || '')) throw new Refused(415, 'bad_file', 'Send a picture or a video'); await draft(id); const b = await body(req, 12_000_000), t = sniff(b); if (!t || !ENDS[t].some((e) => name.endsWith('.' + e))) throw new Refused(415, 'bad_file', 'That kind of file cannot go in a post'); await write(f, b); return { name }; } }
    throw new Refused(404, 'not_found', 'There is nothing here');
  }
  const handle = async (req) => { const url = new URL(req.url); if (url.pathname !== AT && !url.pathname.startsWith(AT + '/')) return null; try { const r = await answer(req, url); return r instanceof Response ? r : json(r); } catch (e) { if (e instanceof Refused) return json({ error: { code: e.code, message: e.message } }, e.status); if (e instanceof URIError) return json({ error: { code: 'bad_address', message: 'That is not an address' } }, 400); console.error(e); return json({ error: { code: 'broken', message: 'Something went wrong on the server' } }, 500); } };
  handle.render = () => alone(render);
  // One that cannot go out, because its address was taken meanwhile, goes back to being a draft that says why. Trouble of our own is tried again.
  handle.due = (now = Date.now()) => alone(async () => { const P = (await drafts()).filter((p) => p.status === 'scheduled' && Date.parse(p.at) <= now).sort((a, b) => a.at.localeCompare(b.at)); let out = 0; for (const p of P) try { await publish(p.id, null, p.email); out++; } catch (e) { if (!(e instanceof Refused)) { console.error('blog: a post could not go out:', e.message); continue; } const { at, email, share, ...q } = await draft(p.id); await write(draftAt(p.id), JSON.stringify({ ...q, status: 'draft', why: e.message })); } return out; });
  return handle;
}
