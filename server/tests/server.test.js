// The whole thing as `npm start` runs it: index.js on a real port, with the pages, the blog and the accounts API
// together, and `npm run migrate` setting up its database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net'; import http from 'node:http'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { scratch, key, PASSWORD } from './kit.js';

const HERE = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
// Only what is given: nothing from this machine's own environment or .env reaches the server under test.
const clean = (env) => ({ PATH: process.env.PATH, HOME: process.env.HOME, LEAKED_PASSWORDS: 'off', ...env });
function run(file, env) {
  const child = spawn(process.execPath, [file], { cwd: HERE, env: clean(env) }); let out = '';
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  const done = new Promise((ok) => child.on('exit', (code) => ok(code)));
  return { child, done, text: () => out, until: async (re, ms = 15_000) => { const end = Date.now() + ms; while (!re.test(out)) { if (Date.now() > end) throw new Error('waited too long for ' + re + ' in:\n' + out); await new Promise((r) => setTimeout(r, 25)); } return re.exec(out); } };
}

let base, env, port, server, at;
before(async () => {
  base = await scratch(); port = await freePort(); at = `http://localhost:${port}`;
  env = { PORT: String(port), DATABASE_URL: base.appUrl, MIGRATE_DATABASE_URL: base.ownerUrl, PASSWORD_PEPPER: key(), SECRETS_KEY: key(), TOKEN_KEY: key(), RESEND_API_KEY: 'key-for-tests', NODE_OPTIONS: '--import ./tests/outbox.mjs' }; // real email, caught on its way out
});
after(async () => { if (server) { server.child.kill(); await server.done; } await base.drop(); });

test('npm start says what to do when the database has not been set up', async () => {
  const s = run('index.js', env); assert.equal(await s.done, 1);
  assert.match(s.text(), /The accounts API will not start: The database has not been set up\. Run: npm run migrate/);
});

test('npm run migrate sets the database up, and does nothing the second time', async () => {
  const first = run('migrate.js', env); assert.equal(await first.done, 0, first.text()); assert.match(first.text(), /ran 001_accounts\.sql\n(ran \d+_\w+\.sql\n)*The database is up to date\./);
  const again = run('migrate.js', env); assert.equal(await again.done, 0); assert.match(again.text(), /Nothing to do/);
  const lost = run('migrate.js', { ...env, MIGRATE_DATABASE_URL: '' }); assert.equal(await lost.done, 1); assert.match(lost.text(), /Set MIGRATE_DATABASE_URL/);
  const same = run('migrate.js', { ...env, MIGRATE_DATABASE_URL: base.appUrl }); assert.equal(await same.done, 1); assert.match(same.text(), /That did not work/); assert.ok(!same.text().includes(new URL(base.appUrl).password), 'and never prints a password');
});

test('npm start refuses to run with a secret that is missing or weak, and does not print the others', async () => {
  const s = run('index.js', { ...env, TOKEN_KEY: 'hunter2', SECRETS_KEY: '' }); assert.equal(await s.done, 1);
  assert.match(s.text(), /The accounts API will not start:\n {2}- SECRETS_KEY is missing\n {2}- TOKEN_KEY is too short/);
  for (const v of [env.PASSWORD_PEPPER, new URL(env.DATABASE_URL).password, 'hunter2']) assert.ok(!s.text().includes(v));
});

test('npm start: the pages, the blog and the accounts API on one address', async () => {
  server = run('index.js', env); await server.until(/Accounts {4}on/);
  // the pages
  for (const page of ['/', '/login/', '/signup/', '/settings/', '/panel/']) { const r = await fetch(at + page); assert.equal(r.status, 200, page); assert.match(r.headers.get('content-type'), /text\/html/); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); }
  for (const hidden of ['/server/.env', '/server/accounts.js', '/server/migrations/001_accounts.sql', '/.git/config', '/.env', '/Server/accounts.js', '/SERVER/.env', '/panel/../server/accounts.js', '/panel/%2e%2e/server/accounts.js']) assert.equal((await fetch(at + hidden)).status, 404, hidden);
  // a folder asked for without its last slash is sent to itself, never to "//somewhere"
  for (const odd of ['/.//panel', '//panel', '/panel']) { const r = await fetch(at + odd, { redirect: 'manual' }); assert.equal(r.status, 302, odd); assert.equal(r.headers.get('location'), '/panel/', odd); }
  // an address that cannot be read is an answer, not a crash
  const raw = (path) => new Promise((ok, no) => http.get({ host: 'localhost', port, path }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
  assert.ok((await raw('/%E0%A4%A')) < 500); assert.ok((await raw('/panel/%00')) < 500); assert.equal((await fetch(at + '/login/')).status, 200);
  // the blog still answers its own addresses
  const blog = await fetch(at + '/api/v1/blog/status'); assert.equal(blog.status, 200); assert.equal((await blog.json()).publish, true);
  // and accounts answers the rest
  const me = await fetch(at + '/api/v1/me'); assert.equal(me.status, 401); assert.deepEqual(await me.json(), { error: { code: 'signed_out', message: 'Log in to go on.' } }); assert.equal(me.headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(at + '/api/v1/nothing/here')).status, 404, 'what neither has is not found');
  const asOther = await new Promise((ok, no) => http.get({ host: '127.0.0.1', port, path: '/api/v1/me', headers: { host: 'alts.sc' } }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no));
  assert.equal(asOther, 403, 'it answers to localhost and to no other name');
});

test('npm start: signing up over real HTTP, with the code from the email it sends', async () => {
  const jar = new Map(), call = async (method, p, body) => {
    const r = await fetch(at + '/api/v1' + p, { method, redirect: 'manual', headers: { ...(method === 'GET' ? {} : { origin: at }), ...(body ? { 'content-type': 'application/json' } : {}), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: body && JSON.stringify(body) });
    const set = r.headers.getSetCookie(); for (const line of set) { const [pair] = line.split('; '), i = pair.indexOf('='); if (pair.slice(i + 1) && !/Max-Age=0/.test(line)) jar.set(pair.slice(0, i), pair.slice(i + 1)); else jar.delete(pair.slice(0, i)); }
    return { status: r.status, set, body: r.headers.get('content-type')?.includes('json') ? await r.json() : null };
  };
  assert.equal((await call('POST', '/auth/code', { email: 'console-reader@example.com', intent: 'signup' })).status, 200);
  const [, code] = await server.until(/--- email to console-reader@example\.com\n\s+(\d{6}) is your alts\.sc code/);
  assert.equal((await call('POST', '/auth/verify', { email: 'console-reader@example.com', code, intent: 'signup' })).status, 200);
  const made = await call('POST', '/auth/signup', { username: 'console_reader', password: PASSWORD }); assert.equal(made.status, 200);
  // each cookie arrives on a line of its own, intact
  const names = made.set.map((l) => l.split('=')[0]); assert.ok(names.includes('bots_session') && names.includes('bots_device'), names.join());
  for (const line of made.set) { assert.match(line, /; HttpOnly; SameSite=Lax$/); assert.ok(!line.includes(', bots_'), 'two cookies were not run together'); }
  const me = await call('GET', '/me'); assert.equal(me.status, 200); assert.equal(me.body.username, 'console_reader'); assert.equal(me.body.balance_cents, 0);
  // a request from another site, over real HTTP
  const forged = await fetch(at + '/api/v1/auth/logout', { method: 'POST', headers: { origin: 'https://evil.example', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } }); assert.equal(forged.status, 403);
  assert.equal((await call('GET', '/me')).status, 200);
  assert.equal((await call('POST', '/auth/logout')).status, 204); assert.equal((await call('GET', '/me')).status, 401);
  assert.ok(!server.text().includes(PASSWORD), 'the password is never printed');
});

test('npm start: the admin panel and its files go to admins only', async () => {
  const jar = new Map(), ask = (p) => fetch(at + p, { redirect: 'manual', headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
  const FILES = ['/admin/', '/admin/index.html', '/admin/admin.js', '/admin/data.js', '/admin/home.js', '/admin/admin.css', '/admin/FRONTEND.md', '/Admin/admin.js', '/%61dmin/admin.js', '/admin//admin.js', '/panel/../admin/admin.js'];
  // logged out: the page leads to the login, and there is nothing else
  for (const p of FILES) { const r = await ask(p), page = /\/(index\.html)?$/.test(p); assert.equal(r.status, page ? 302 : 404, p); if (page) assert.equal(r.headers.get('location'), '/login/?next=%2Fadmin%2F'); assert.doesNotMatch(await r.text(), /Upload|Vast|AdminData/, p); }
  jar.set('bots_session', 'made-up'); assert.equal((await ask('/admin/admin.js')).status, 404); jar.clear();
  // logged in, but not an admin
  const post = async (p, body) => { const r = await fetch(at + '/api/v1' + p, { method: 'POST', headers: { origin: at, 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }, body: JSON.stringify(body) }); for (const l of r.headers.getSetCookie()) { const [k, v] = l.split('; ')[0].split('='); if (v) jar.set(k, v); else jar.delete(k); } return r.status; };
  assert.equal(await post('/auth/code', { email: 'panel-keeper@example.com', intent: 'signup' }), 200);
  const [, code] = await server.until(/--- email to panel-keeper@example\.com\n\s+(\d{6}) is your/);
  assert.equal(await post('/auth/verify', { email: 'panel-keeper@example.com', code, intent: 'signup' }), 200); assert.equal(await post('/auth/signup', { username: 'panel_keeper', password: PASSWORD }), 200);
  for (const p of FILES) { const r = await ask(p); assert.equal(r.status, 404, p); assert.equal(await r.text(), 'There is nothing here.'); }
  // an admin, until they aren't one
  const set = async (...more) => { const s = spawn(process.execPath, ['make-admin.js', 'panel_keeper', ...more], { cwd: HERE, env: clean(env) }); return new Promise((ok) => s.on('exit', ok)); };
  assert.equal(await set(), 0); for (const p of ['/admin/', '/admin/admin.js']) { const r = await ask(p); assert.equal(r.status, 200, p); assert.equal(r.headers.get('cache-control'), 'no-store'); }
  assert.equal(await set('--off'), 0); assert.equal((await ask('/admin/')).status, 404);
});

test('npm start with nothing set up for accounts still serves the pages and the blog', async () => {
  const p = await freePort(), s = run('index.js', { PORT: String(p) });
  try {
    await s.until(/Accounts {4}off/);
    assert.equal((await fetch(`http://localhost:${p}/login/`)).status, 200);
    assert.equal((await fetch(`http://localhost:${p}/api/v1/blog/status`)).status, 200);
    assert.equal((await fetch(`http://localhost:${p}/api/v1/me`)).status, 404);
    for (const f of ['/admin/', '/admin/admin.js']) assert.equal((await fetch(`http://localhost:${p}${f}`, { redirect: 'manual' })).status, 404, f);
  } finally { s.child.kill(); await s.done; }
});
