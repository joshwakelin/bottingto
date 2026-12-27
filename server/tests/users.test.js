// The admin's Users page: everyone, only the admins, or only who is suspended, and what an admin can do to each.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

let t, admin, l;
before(async () => { t = await start(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); l = []; for (let i = 0; i < 4; i++) { t.tick(60_000); l.push(await t.signup()); } });
after(async () => { await t.close(); });
const list = async (q = '', who = admin) => must(await who.get('/admin/users?' + q), 200).body, ids = (r) => r.users.map((u) => u.id), newest = () => [...l].reverse().map((b) => b.id).concat(admin.id);

test('everyone, newest first, with how many there are of each', async () => {
  const r = await list(); assert.deepEqual(ids(r), newest()); assert.deepEqual(r.counts, { all: 5, admins: 1, suspended: 0 }); assert.equal(r.total, 5);
  const me = r.users.at(-1); assert.deepEqual([me.admin, me.two_step, me.suspended], [true, false, false]); assert.equal(r.users[0].admin, false);
  for (const k of ['two_step_secret', 'password_hash', 'is_admin']) assert.ok(!(k in me), k);
});

test('make someone an admin, see only the admins, and take it back', async () => {
  must(await admin.post('/admin/admins', { username: l[1].username }), 200); let r = await list('show=admins'); assert.deepEqual(ids(r), [l[1].id, admin.id]); assert.equal(r.total, 2); assert.deepEqual(r.counts, { all: 5, admins: 2, suspended: 0 });
  assert.deepEqual(ids(await list('show=admins', l[1])), ids(r), 'who was let in sees the same');
  r = await list('show=admins&q=' + l[0].username); assert.deepEqual([r.total, r.users.length, r.counts.all, r.counts.admins], [0, 0, 1, 0], 'found, but not an admin');
  assert.equal((await admin.post(`/admin/admins/${admin.id}/remove`, {})).error, 'self'); assert.equal((await admin.post(`/admin/users/${l[1].id}/suspend`, {})).error, 'is_admin');
  assert.ok((await admin.post(`/admin/admins/${l[1].id}/remove`, {})).status < 300); assert.equal((await l[1].get('/admin/users')).status, 403); assert.deepEqual(ids(await list('show=admins')), [admin.id]);
});

test('only who is suspended', async () => {
  must(await admin.post(`/admin/users/${l[2].id}/suspend`, { note: 'Chargeback' }), 200); let r = await list('show=suspended'); assert.deepEqual(ids(r), [l[2].id]); assert.equal(r.users[0].suspended, true); assert.equal(r.counts.suspended, 1);
  must(await admin.post(`/admin/users/${l[2].id}/restore`, {}), 200); r = await list('show=suspended'); assert.deepEqual([r.total, r.users], [0, []]);
});

test('sorted by each thing the list shows', async () => {
  for (const [i, cents] of [[0, 300], [3, 900], [1, 500]]) must(await admin.post(`/admin/users/${l[i].id}/balance`, { cents }), 200);
  const by = async (q) => ids(await list(q)); assert.deepEqual((await by('sort=balance')).slice(0, 3), [l[3].id, l[1].id, l[0].id]);
  await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: 40 }, (_, i) => ({ cookie: 'made-up-users-' + i, roblox_id: 8500000000 + i, country: 'US', city: 'Reno', outcome: 'success' })) });
  for (const [i, n] of [[0, 10], [0, 10], [1, 20]]) must(await l[i].post('/roblox/orders/accounts', { quantity: n, location: { country_code: 'us', city: 'Reno' }, profile: i ? { avatar: true } : {} }), 201);
  assert.deepEqual((await by('sort=orders')).slice(0, 2), [l[0].id, l[1].id]); assert.deepEqual((await by('sort=spent')).slice(0, 2), [l[1].id, l[0].id]); assert.equal((await by('sort=active')).length, 5);
});

test('anything else in the address is everyone, newest first, and never SQL', async () => {
  for (const q of ['show=constructor&sort=__proto__', "show=admins'--&sort=balance;DROP TABLE users", 'show=&sort=', 'show=all']) assert.deepEqual(ids(await list(q)), newest(), q);
  assert.equal((await list('q=%25')).total, 0, 'a % is only a %');
});
