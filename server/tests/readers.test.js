// New blog posts by email: saying yes, being told of a post once, and getting out again.
import { test, before, after } from 'node:test'; import assert from 'node:assert/strict'; import { start, must } from './kit.js';
let t; before(async () => { t = await start(); }); after(async () => { await t.close(); });
const DAY = 86_400_000, link = (to, what) => new RegExp(`#${what}=([\\w.-]+)`).exec(t.letter(to).text)[1], rows = () => t.sql('SELECT * FROM blog_readers ORDER BY asked_at'), POST = { id: 'abcdef12', slug: 'hello-there', title: 'Hello\nthere', description: 'A first  post' };
const joined = async (email) => { const b = t.browser(); must(await b.post('/readers', { email }), 200); must(await b.post('/readers/confirm', { token: link(email, 'confirm') }), 200); return b; };

test('nobody is written to before they say yes from the inbox itself', async () => {
  const b = t.browser(); assert.deepEqual(must(await b.post('/readers', { email: ' Ann@Example.com ' }), 200).body, { sent: true }); assert.match(t.letter('ann@example.com').text, /\/blog\/mail\/#confirm=/); assert.equal(t.letter('ann@example.com').headers, undefined); assert.equal(await t.handle.readers(), 0);
  assert.equal(await t.handle.announce({ ...POST, id: 'early123' }), 0); const token = link('ann@example.com', 'confirm'); for (const bad of [token.slice(0, -1) + (token.endsWith('A') ? 'E' : 'A'), 'x', token.replace(/^\w{16}/, 'A'.repeat(16)), token + 'a']) assert.equal((await b.post('/readers/confirm', { token: bad })).error, bad === 'x' ? 'old_link' : 'old_link');
  assert.deepEqual(must(await b.post('/readers/confirm', { token }), 200).body, { email: 'Ann@Example.com' }); must(await b.post('/readers/confirm', { token }), 200); assert.equal(await t.handle.readers(), 1);
  // the confirming link is no way out, and the way out confirms nothing
  await b.post('/readers', { email: 'ann@example.com' }); const l = t.letter('ann@example.com'); assert.match(l.subject, /already/); assert.equal((await b.post('/readers/confirm', { token: link('ann@example.com', 'stop') })).error, 'old_link'); must(await b.post('/readers/stop', { token }), 200); assert.equal(await t.handle.readers(), 1);
  const seen = JSON.stringify(await t.events()); assert.doesNotMatch(seen, /ann@example/i); assert.doesNotMatch(seen, new RegExp(token.slice(17, 40)));
});

test('the answer is the same for a new address, a waiting one and one that is in, and one address is not flooded', async () => {
  const answers = []; await joined('ben@example.com'); for (const email of ['new@example.com', 'new@example.com', 'ben@example.com']) { const r = must(await t.browser().post('/readers', { email }), 200); answers.push(JSON.stringify(r.body)); } assert.equal(new Set(answers).size, 1);
  for (let i = 0; i < 6; i++) must(await t.browser().post('/readers', { email: 'New@example.com' }), 200); assert.equal(t.inbox('new@example.com').length, 3); assert.equal((await t.browser().post('/readers', { email: 'not an address' })).status, 400);
  const b = t.browser(); let last; for (let i = 0; i < 12; i++) last = await b.post('/readers', { email: `many${i}@example.com` }); assert.equal(last.status, 429);
});

test('a post is announced once, to everybody, and says how to stop', async () => {
  await joined('cat@example.com'); const n = await t.handle.readers(), before = t.mail.length; assert.equal(await t.handle.announce(POST), n); assert.equal(await t.handle.announce(POST), 0); assert.equal(t.mail.length, before);
  assert.equal(await t.handle.letters(), n); assert.equal(await t.handle.letters(), 0); const l = t.letter('cat@example.com'); assert.equal(l.subject, 'Hello there'); assert.match(l.text, /A first post\n\nRead it:\nhttp:\/\/localhost:4321\/blog\/hello-there\//); assert.match(l.headers['List-Unsubscribe'], /^<http:\/\/localhost:4321\/api\/v1\/readers\/stop\/[\w.-]+>$/); assert.equal(l.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  // someone who joins afterwards is not sent what is over
  await joined('dan@example.com'); assert.equal(await t.handle.letters(), 0);
});

test('a letter that could not be sent is tried again, three times in all, and never twice at once', async () => {
  const n = await t.handle.readers(); await t.handle.announce({ ...POST, id: 'second12', title: 'Second' }); t.mailFails = true; assert.equal(await t.handle.letters(), 0); assert.equal(await t.handle.letters(), 0); t.mailFails = false; t.tick(11 * 60_000);
  const [a, b] = await Promise.all([t.handle.letters(), t.handle.letters()]); assert.equal(a + b, n); assert.equal(t.inbox('cat@example.com').filter((m) => m.subject === 'Second').length, 2); // the one that failed, and the one that went
  await t.handle.announce({ ...POST, id: 'third123' }); t.mailFails = true; for (let i = 0; i < 5; i++) { await t.handle.letters(); t.tick(11 * 60_000); } t.mailFails = false; assert.equal(await t.handle.letters(), 0); assert.deepEqual([...new Set((await t.sql("SELECT tries FROM blog_letters WHERE post_id = 'third123'")).map((r) => r.tries))], [3]);
});

test('getting out takes one press, from the page or from a mail program, and leaves nothing behind', async () => {
  const stop = link('cat@example.com', 'stop'), b = t.browser(); must(await b.post('/readers/stop', { token: stop }), 200); must(await b.post('/readers/stop', { token: stop }), 200); assert.ok(!(await rows()).some((r) => r.email_key === 'cat@example.com')); assert.equal((await t.sql('SELECT count(*)::int AS n FROM blog_letters l LEFT JOIN blog_readers r ON r.id = l.reader_id WHERE r.id IS NULL'))[0].n, 0);
  // the button in a mail program: no Origin, no session, not JSON
  await t.handle.announce({ ...POST, id: 'fourth12' }); await t.handle.letters(); const at = /stop\/([\w.-]+)>/.exec(t.letter('dan@example.com').headers['List-Unsubscribe'])[1], mail = t.browser({ origin: null }); must(await mail.send('POST', '/readers/stop/' + at, 'List-Unsubscribe=One-Click', { headers: { 'content-type': 'application/x-www-form-urlencoded' } }), 200); assert.ok(!(await rows()).some((r) => r.email_key === 'dan@example.com'));
  must(await mail.send('POST', '/readers/stop/' + 'A'.repeat(16) + '.' + 'b'.repeat(43), ''), 200); assert.equal((await mail.post('/readers', { email: 'eve@example.com' })).status, 403);
});

test('an address nobody confirms is gone after three days', async () => {
  const b = t.browser(); must(await b.post('/readers', { email: 'late@example.com' }), 200); const token = link('late@example.com', 'confirm'); t.tick(3 * DAY + 1000); assert.equal((await b.post('/readers/confirm', { token })).error, 'old_link'); const n = await t.handle.readers(); await t.handle.sweep(); assert.ok(!(await rows()).some((r) => r.email_key === 'late@example.com')); assert.equal(await t.handle.readers(), n);
  t.tick(31 * DAY); await t.handle.sweep(); assert.equal((await t.sql('SELECT count(*)::int AS n FROM blog_letters'))[0].n, 0); assert.equal(await t.handle.announce(POST), 0); assert.deepEqual(t.errors.filter((e) => !/could not send/.test(e)), []);
});
