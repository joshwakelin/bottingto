// The pool of accounts: an admin's upload, sent the way the admin page sends it, and changing many at once.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, other;
before(async () => { t = await start(); admin = await t.signup(); other = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); });
after(async () => { await t.close(); });

// as long as a real one, so 500 of them are far past what any other endpoint takes
const cookie = (i) => '_|WARNING:-DO-NOT-SHARE-THIS.|_' + String(i).padStart(8, '0').repeat(120);
const roblox = (from, n) => Array.from({ length: n }, (_, i) => ({ username: 'made_up', cookie: cookie(from + i), country: 'US', city: 'Seattle', roblox_id: 8800000000 + from + i, outcome: 'success' }));

test('an upload is read, kept and counted, and a second copy of it is left out', async () => {
  const accounts = roblox(0, 500); assert.ok(JSON.stringify(accounts).length > 400_000);
  assert.deepEqual(must(await admin.post('/admin/upload', { platform: 'roblox', purpose: 'sale', accounts }), 200).body, { added: 500, updated: 0, already: 0, missing: 0, action: 0, events: 0, retired: 0 });
  assert.deepEqual(must(await admin.post('/admin/upload', { platform: 'roblox', purpose: 'action', accounts }), 200).body, { added: 0, updated: 0, already: 500, missing: 0, action: 0, events: 0, retired: 0 });
  assert.equal(must(await admin.get('/admin/stock'), 200).body.roblox.total, 500);
  // what is kept to tell two apart is a hash, and the cookie itself is only there sealed
  const [row] = await t.sql('SELECT * FROM accounts JOIN account_vault USING (num) LIMIT 1'); assert.equal(row.login_key.length, 16); assert.match(row.cookie_sealed, /^v1\./); assert.ok(!JSON.stringify(row).includes('WARNING'));
  assert.deepEqual(t.errors, []);
});

test('Discord tokens and Instagram cookies go in the same way, and accounts for actions are never counted as stock', async () => {
  assert.deepEqual(must(await admin.post('/admin/upload', { platform: 'discord', accounts: [{ token: 'a.b.c', username: 'one', password: 'made-up' }, { token: 'a.b.d', username: 'two', password: 'made-up' }, { token: 'a.b.e', username: 'no_password' }, {}] }), 200).body, { added: 2, updated: 0, already: 1, missing: 1, action: 0, events: 0, retired: 0 });
  assert.deepEqual(must(await admin.post('/admin/upload', { platform: 'instagram', purpose: 'action', accounts: [{ cookie: 'sessionid=1' }] }), 200).body, { added: 1, updated: 0, already: 0, missing: 0, action: 1, events: 0, retired: 0 });
  const s = must(await admin.get('/admin/stock'), 200).body; assert.equal(s.discord.total, 2); assert.equal(s.instagram.total, 0);
});

test('many accounts are moved and removed at once', async () => {
  must(await admin.post('/admin/upload', { platform: 'roblox', accounts: roblox(9000, 3) }), 200);
  const ids = must(await admin.get('/admin/accounts?platform=roblox&purpose=sale'), 200).body.accounts.map((a) => a.id), n = ids.length;
  assert.deepEqual(must(await admin.post('/admin/accounts/bulk', { ids, op: 'purpose', purpose: 'action' }), 200).body, { changed: n, skipped: 0 });
  assert.deepEqual(must(await admin.post('/admin/accounts/bulk', { ids: [...ids, 'acc_nobodyhere'], op: 'remove' }), 200).body, { changed: n, skipped: 1 });
});

test('only an admin may send a big body, and even theirs has a limit', async () => {
  const accounts = roblox(20000, 50), big = { platform: 'roblox', accounts };
  let r = await other.post('/admin/upload', big); assert.equal(r.status, 403); assert.equal(r.body.error.code, 'not_admin');
  r = await t.browser().post('/admin/upload', big); assert.equal(r.status, 401);
  // nobody else's is even waited for: a body that never comes would otherwise hold the request open for a minute
  const slow = (who) => t.handle(new Request(t.origin + '/api/v1/admin/upload', { method: 'POST', duplex: 'half', headers: { origin: t.origin, 'content-type': 'application/json', ...(who ? { cookie: 'bots_session=' + who } : {}) }, body: new ReadableStream({}) }), { ip: '203.0.113.9' });
  assert.equal((await Promise.race([slow(), new Promise((ok) => setTimeout(ok, 3000, { status: 'still waiting' }))])).status, 401);
  r = await admin.post('/admin/upload', { platform: 'roblox', accounts: [{ cookie: 'x'.repeat(8_400_000) }] }); assert.equal(r.status, 413); assert.equal(r.body.error.code, 'too_big');
  r = await admin.post('/admin/accounts/bulk', { ids: ['x'.repeat(300_000)], op: 'remove' }); assert.equal(r.status, 413);
});
