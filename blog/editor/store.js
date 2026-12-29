// Where posts are kept. With the blog's server running, that is the server; without it, this browser, so drafts can still
// be written. Both have the same methods. What each address takes and gives back is in blog/API.md.
const fail = (code, message) => Object.assign(new Error(message), { code });

// ---------- this browser ----------
const open = () => new Promise((ok, no) => {
  let r; try { r = indexedDB.open('bots.sc blog', 1); } catch (e) { return no(e); }
  r.onupgradeneeded = () => { for (const s of ['posts', 'files', 'pics']) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(fail('blocked', 'The browser is holding on to an older copy'));
});
let base; const mem = { posts: new Map(), files: new Map(), pics: new Map() };
const db = () => (base = base || open().catch(() => null));
const run = async (name, mode, f, m) => {
  const d = await db(); if (!d) return m(mem[name]);
  return new Promise((ok, no) => { const t = d.transaction(name, mode), r = f(t.objectStore(name)); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error || fail('full', 'This browser has no room left')); });
};
const kv = (name) => ({
  get: (k) => run(name, 'readonly', (s) => s.get(k), (m) => m.get(k)), put: (k, v) => run(name, 'readwrite', (s) => s.put(v, k), (m) => { m.set(k, v); }), del: (k) => run(name, 'readwrite', (s) => s.delete(k), (m) => { m.delete(k); }),
  all: () => run(name, 'readonly', (s) => s.getAll(), (m) => [...m.values()]),
});
const posts = kv('posts'), files = kv('files');
// drawn covers, so a post opens with its picture already there
export const pics = kv('pics');
export const lasting = async () => !!(await db());

export const local = () => ({
  kind: 'local', status: async () => ({ claude: false, publish: false }),
  list: async () => (await posts.all()).sort((a, b) => String(b.updated).localeCompare(String(a.updated))), get: (id) => posts.get(id),
  save: async (p) => { const was = await posts.get(p.id); if (was && was.rev !== p.rev) throw fail('changed', 'This post was changed in another tab'); const q = { ...p, rev: (p.rev || 0) + 1, updated: new Date().toISOString() }; await posts.put(p.id, q); return { rev: q.rev, updated: q.updated }; },
  remove: async (id) => { await posts.del(id); }, publish: async () => { throw fail('no_server', 'There is no server to publish to'); },
  addFile: async (id, name, blob) => { await files.put(id + '/' + name, blob); return { name }; }, file: async (id, name) => { const b = await files.get(id + '/' + name); return b ? URL.createObjectURL(b) : null; },
});

// ---------- the server ----------
export const remote = (at = '/api/v1/blog') => {
  const call = async (method, path, body, type) => {
    let r; try { r = await fetch(at + path, { method, credentials: 'same-origin', headers: { accept: 'application/json', ...(body === undefined ? {} : { 'content-type': type || 'application/json' }) }, body: body === undefined ? undefined : type ? body : JSON.stringify(body) }); } catch { throw fail('offline', 'The server cannot be reached'); }
    const j = await r.json().catch(() => null); if (!r.ok) throw fail((j && j.error && j.error.code) || 'http_' + r.status, (j && j.error && j.error.message) || 'The server did not accept that'); if (!j) throw fail('no_server', 'That was not the blog server'); return j;
  }, one = (id) => '/posts/' + encodeURIComponent(id);
  return {
    kind: 'remote', status: () => call('GET', '/status'), list: async () => (await call('GET', '/posts')).posts, get: async (id) => (await call('GET', one(id))).post, save: (p) => call('PUT', one(p.id), p), remove: (id) => call('DELETE', one(id)),
    publish: (id, share, o) => call('POST', one(id) + '/publish', { share, ...o }), unpublish: (id) => call('POST', one(id) + '/unpublish', {}), cover: async (q) => (await call('POST', '/cover', q)).scene,
    addFile: (id, name, blob) => call('POST', `${one(id)}/files/${encodeURIComponent(name)}`, blob, blob.type), file: async (id, name) => `${at}${one(id)}/files/${encodeURIComponent(name)}`,
  };
};
// the server when it answers, this browser when there is none
export async function connect(at) {
  const far = remote(at); try { const s = await far.status(); return { api: far, can: s }; } catch (e) { if (e.code === 'not_signed_in' || e.code === 'not_an_editor') throw e; const near = local(); return { api: near, can: await near.status() }; }
}
