// The small pieces on their own: no database, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import zlib from 'node:zlib'; import fs from 'node:fs/promises'; import os from 'node:os'; import path from 'node:path';
import { readConfig, ConfigError, wanted } from '../accounts/config.js';
import { keyring, token, digits, same } from '../accounts/secrets.js';
import { passwords, hibp, leakedFile, SETTINGS } from '../accounts/passwords.js';
import { codeAt, stepAt, stepFor, base32, otpauth, newRecoveryCodes, tidyRecovery, isAppCode } from '../accounts/twostep.js';
import { zip } from '../accounts/zip.js';
import { headers, cookie, readCookies, readRaw, readBody as parseBody, fields, text, email, emailKey, maskEmail, safeNext, withQuery, addressKey, clientIp, agent, Refused } from '../accounts/http.js';
import { letters } from '../accounts/mail.js';
import { key, unbase32, unzip } from './kit.js';

const refused = (fn, code) => assert.throws(fn, (e) => e instanceof Refused && (!code || e.code === code));
const good = () => ({ DATABASE_URL: 'postgres://a:b@localhost/c', PASSWORD_PEPPER: key(), SECRETS_KEY: key(), TOKEN_KEY: key() });

test('config: starts with good values, and says everything that is wrong at once', () => {
  const c = readConfig(good());
  assert.equal(c.origin, 'http://localhost:4321'); assert.equal(c.secure, false); assert.equal(c.pepper.key.length, 32); assert.match(c.pepper.name, /^[0-9a-f]{8}$/);
  assert.throws(() => readConfig({}), (e) => e instanceof ConfigError && /DATABASE_URL is missing/.test(e.message) && /PASSWORD_PEPPER is missing/.test(e.message) && /SECRETS_KEY is missing/.test(e.message) && /TOKEN_KEY is missing/.test(e.message));
});
test('config: refuses a secret that is short, not random, or used twice', () => {
  assert.throws(() => readConfig({ ...good(), TOKEN_KEY: randomBytes(16).toString('base64') }), /TOKEN_KEY is too short/);
  assert.throws(() => readConfig({ ...good(), SECRETS_KEY: Buffer.alloc(32, 7).toString('base64') }), /SECRETS_KEY is not random/);
  assert.throws(() => readConfig({ ...good(), PASSWORD_PEPPER: 'change-me-please-change-me-please!!' }), /PASSWORD_PEPPER/);
  const one = key(); assert.throws(() => readConfig({ ...good(), SECRETS_KEY: one, TOKEN_KEY: one }), /three different values/);
});
test('config: a real site must be https, and cannot turn the leak check off', () => {
  assert.throws(() => readConfig({ ...good(), ORIGIN: 'http://alts.sc' }), /must be https/);
  assert.throws(() => readConfig({ ...good(), ORIGIN: 'https://alts.sc/app' }), /only a scheme and a host/);
  assert.throws(() => readConfig({ ...good(), ORIGIN: 'https://alts.sc', LEAKED_PASSWORDS: 'off' }), /refused on a real site/);
  assert.equal(readConfig({ ...good(), ORIGIN: 'https://alts.sc' }).secure, true);
  assert.equal(readConfig({ ...good(), ORIGIN: 'http://127.0.0.1:9000' }).secure, false);
});
test('config: Discord and Google keys come in pairs, and proxies are counted', () => {
  assert.throws(() => readConfig({ ...good(), DISCORD_CLIENT_ID: 'x' }), /go together/);
  assert.deepEqual(readConfig({ ...good(), GOOGLE_CLIENT_ID: 'i', GOOGLE_CLIENT_SECRET: 's' }).google, { id: 'i', secret: 's' });
  assert.throws(() => readConfig({ ...good(), TRUST_PROXY: 'yes' }), /TRUST_PROXY/);
  assert.equal(readConfig({ ...good(), TRUST_PROXY: '2' }).trustProxy, 2);
  assert.equal(wanted({}), false); assert.equal(wanted({ DATABASE_URL: 'x' }), true);
});
test('config: an old pepper keeps its name', () => {
  const old = key(), a = readConfig({ ...good(), PASSWORD_PEPPER: old }), b = readConfig({ ...good(), PASSWORD_PEPPER_OLD: old });
  assert.equal(b.oldPeppers[0].name, a.pepper.name); assert.notEqual(b.pepper.name, a.pepper.name);
});

test('secrets: tokens are long and never repeat, codes are six digits', () => {
  const seen = new Set(Array.from({ length: 500 }, () => token())); assert.equal(seen.size, 500);
  for (const t of seen) assert.match(t, /^[\w-]{43}$/);
  for (let i = 0; i < 200; i++) assert.match(digits(6), /^\d{6}$/);
  assert.equal(same(Buffer.from('a'), Buffer.from('a')), true); assert.equal(same(Buffer.from('a'), Buffer.from('b')), false); assert.equal(same(Buffer.from('a'), Buffer.from('ab')), false); assert.equal(same('a', 'a'), false);
});
test('secrets: a hash belongs to its job and its parts, and needs the key', () => {
  const k = randomBytes(32), a = keyring(k, randomBytes(32)), b = keyring(randomBytes(32), randomBytes(32));
  assert.deepEqual(a.hash('session', 'x'), a.hash('session', 'x'));
  assert.notDeepEqual(a.hash('session', 'x'), a.hash('device', 'x'));
  assert.notDeepEqual(a.hash('code', 'ab', 'c'), a.hash('code', 'a', 'bc'));
  assert.notDeepEqual(a.hash('session', 'x'), b.hash('session', 'x'));
  assert.notDeepEqual(a.hash('session', 'x'), createHash('sha256').update('x').digest());
});
test('secrets: a locked two-step secret opens only for its owner, and not once changed', () => {
  const ring = keyring(randomBytes(32), randomBytes(32)), secret = randomBytes(20), sealed = ring.seal(secret, 'usr_one');
  assert.deepEqual(ring.open(sealed, 'usr_one'), secret);
  assert.notEqual(ring.seal(secret, 'usr_one'), sealed, 'the same secret locks differently each time');
  assert.ok(!sealed.includes(base32(secret)) && !sealed.includes(secret.toString('base64url')));
  assert.throws(() => ring.open(sealed, 'usr_two'), 'moved to another account');
  assert.throws(() => keyring(randomBytes(32), randomBytes(32)).open(sealed, 'usr_one'), 'another key');
  const [v, iv, body, tag] = sealed.split('.'), flip = Buffer.from(body, 'base64url'); flip[0] ^= 1;
  assert.throws(() => ring.open([v, iv, flip.toString('base64url'), tag].join('.'), 'usr_one'), 'changed');
  assert.throws(() => ring.open([v, iv, body, Buffer.from(tag, 'base64url').subarray(0, 4).toString('base64url')].join('.'), 'usr_one'), 'a shortened tag');
  assert.throws(() => ring.open('v2.a.b.c', 'usr_one'));
});

test('two-step: the codes are the ones RFC 6238 gives', () => {
  const secret = Buffer.from('12345678901234567890'); // the RFC's SHA-1 test key; its 8-digit answers end in these 6
  for (const [seconds, code] of [[59, '287082'], [1111111109, '081804'], [1111111111, '050471'], [1234567890, '005924'], [2000000000, '279037'], [20000000000, '353130']]) assert.equal(codeAt(secret, stepAt(seconds * 1000)), code);
});
test('two-step: a code works in its own 30 seconds and the 30 after, and no others', () => {
  const secret = randomBytes(20), at = Date.parse('2026-12-23T10:00:10Z'), step = stepAt(at);
  assert.equal(stepFor(secret, codeAt(secret, step), at), step);
  assert.equal(stepFor(secret, codeAt(secret, step - 1), at), step - 1);
  assert.equal(stepFor(secret, codeAt(secret, step - 2), at), codeAt(secret, step - 2) === codeAt(secret, step) ? step : codeAt(secret, step - 2) === codeAt(secret, step - 1) ? step - 1 : null);
  assert.equal(stepFor(secret, codeAt(secret, step + 1), at) === step + 1, false, 'a code from the future is never accepted as the future step');
  assert.equal(stepFor(secret, '12345', at), null); assert.equal(isAppCode('123456'), true); assert.equal(isAppCode('12345a'), false); assert.equal(isAppCode('1234567'), false);
});
test('two-step: the key and its address are what an authenticator app reads', () => {
  assert.equal(base32(Buffer.from('foobar')), 'MZXW6YTBOI'); // RFC 4648
  const secret = randomBytes(20); assert.deepEqual(unbase32(base32(secret)), secret); assert.equal(base32(secret).length, 32);
  const u = new URL(otpauth(secret, 'nova_ray')); assert.equal(u.protocol, 'otpauth:'); assert.equal(u.host, 'totp'); assert.equal(decodeURIComponent(u.pathname), '/alts.sc:nova_ray');
  assert.equal(u.searchParams.get('secret'), base32(secret)); assert.equal(u.searchParams.get('issuer'), 'alts.sc'); assert.equal(u.searchParams.get('digits'), '6'); assert.equal(u.searchParams.get('period'), '30');
});
test('recovery codes: eight, none alike, with no 0, o, 1, l or i', () => {
  const codes = newRecoveryCodes(8); assert.equal(codes.length, 8); assert.equal(new Set(codes).size, 8);
  for (let i = 0; i < 50; i++) for (const c of newRecoveryCodes()) { assert.match(c, /^[a-z2-9]{5}-[a-z2-9]{5}$/); assert.doesNotMatch(c, /[0o1li]/); assert.equal(tidyRecovery(c), c.replace('-', '')); }
  assert.equal(tidyRecovery(' ABCDE-fghjk '), 'abcdefghjk'); assert.equal(tidyRecovery('abcde fghjk'), 'abcdefghjk');
  assert.equal(tidyRecovery('abcde-fghj'), null); assert.equal(tidyRecovery('abcde-fghj1'), null); assert.equal(tidyRecovery('123456'), null);
});

const pepper = () => ({ name: randomBytes(4).toString('hex'), key: randomBytes(32) });
test('passwords: argon2id at the settings OWASP gives, with a pepper that is not in the hash', async () => {
  assert.deepEqual({ m: SETTINGS.memoryCost, t: SETTINGS.timeCost, p: SETTINGS.parallelism }, { m: 19456, t: 2, p: 1 });
  const p = pepper(), pw = passwords({ pepper: p }), made = await pw.hash('plum-harbor-quiet-83');
  assert.match(made.hash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/); assert.equal(made.pepper, p.name);
  assert.ok(!made.hash.includes(p.key.toString('base64').slice(0, 10)));
  assert.deepEqual(await pw.check('plum-harbor-quiet-83', made), { ok: true, stale: false });
  assert.deepEqual(await pw.check('plum-harbor-quiet-84', made), { ok: false, stale: false });
  assert.notEqual((await pw.hash('plum-harbor-quiet-83')).hash, made.hash, 'a new salt every time');
  // the same hash without the pepper, or with another, does not check out: a copy of the database is not enough
  assert.equal((await passwords({ pepper: pepper() }).check('plum-harbor-quiet-83', made)).ok, false);
  const argon2 = (await import('argon2')).default; assert.equal(await argon2.verify(made.hash, 'plum-harbor-quiet-83'), false);
});
test('passwords: no account, or an account without a password, is checked all the same and is always wrong', async () => {
  const pw = passwords({ pepper: pepper() });
  for (const stored of [null, undefined, { hash: null, pepper: null }]) assert.deepEqual(await pw.check('anything at all', stored), { ok: false, stale: false });
});
test('passwords: one made with an old pepper or old settings still works, and is marked to be made again', async () => {
  const old = pepper(), now = pepper(), before = await passwords({ pepper: old }).hash('plum-harbor-quiet-83');
  assert.deepEqual(await passwords({ pepper: now, oldPeppers: [old] }).check('plum-harbor-quiet-83', before), { ok: true, stale: true });
  assert.equal((await passwords({ pepper: now, oldPeppers: [old] }).check('wrong-wrong-wrong', before)).ok, false);
  assert.equal((await passwords({ pepper: now }).check('plum-harbor-quiet-83', before)).ok, false, 'a pepper that was dropped no longer opens anything');
  const weak = await passwords({ pepper: now, settings: { ...SETTINGS, memoryCost: 8192 } }).hash('plum-harbor-quiet-83');
  assert.deepEqual(await passwords({ pepper: now }).check('plum-harbor-quiet-83', weak), { ok: true, stale: true });
});
test('passwords: typed two ways, the same letters are the same password', async () => {
  const pw = passwords({ pepper: pepper() }), made = await pw.hash('caf\u00e9-au-lait-2026');
  assert.equal((await pw.check('cafe\u0301-au-lait-2026', made)).ok, true);
  assert.equal((await pw.check(' caf\u00e9-au-lait-2026', made)).ok, false, 'spaces are part of it');
});
test('passwords: which ones are refused', async () => {
  const pw = passwords({ pepper: pepper(), leaked: async (p) => p === 'correct horse battery staple' });
  const about = { username: 'nova_ray', email: 'nova.ray@example.com' };
  assert.match(await pw.refuse('short-one', about), /at least 10/);
  assert.match(await pw.refuse('x'.repeat(129), about), /128 characters or fewer/);
  assert.equal(await pw.refuse('plum harbor quiet lantern '.repeat(6).slice(0, 128), about), null, '128 is fine');
  assert.match(await pw.refuse('Nova_Raynova_ray', about), /too close/);
  assert.match(await pw.refuse('nova.ray@example.com', about), /too close/);
  assert.match(await pw.refuse('aaaaaaaaaaaa', about), /too easy/);
  assert.match(await pw.refuse('1234567890', about), /too easy/);
  assert.match(await pw.refuse('abcdefghijkl', about), /too easy/);
  assert.match(await pw.refuse('correct horse battery staple', about), /data leak/);
  assert.equal(await pw.refuse('plum harbor quiet', about), null, 'no symbols, capitals or numbers are asked for');
  assert.equal(await pw.refuse('\u{1F600}\u{1F601}\u{1F602}\u{1F603}\u{1F604}\u{1F605}\u{1F606}\u{1F607}\u{1F608}\u{1F609}', about), null, 'any characters, counted as people count them');
});
test('passwords: the leak check sends five characters of a hash and nothing else', async () => {
  const password = 'correct horse battery staple', sha = createHash('sha1').update(password).digest('hex').toUpperCase(), calls = [];
  const fetch = async (url, init) => { calls.push({ url, init }); return new Response(`0018A45C4D1DEF81644B54AB7F969B88D65:3\r\n${sha.slice(5)}:12\r\n00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0\r\n`); };
  const leaked = hibp({ fetch });
  assert.equal(await leaked(password), true);
  assert.equal(calls[0].url, 'https://api.pwnedpasswords.com/range/' + sha.slice(0, 5));
  assert.equal(calls[0].init.headers['add-padding'], 'true'); assert.equal(calls[0].init.body, undefined);
  assert.ok(!JSON.stringify(calls).includes(password) && !JSON.stringify(calls).includes(sha.slice(5)));
  assert.equal(await leaked('plum-harbor-quiet-83'), false);
  // a padded line (count 0) for the very hash asked about is not a leak
  assert.equal(await hibp({ fetch: async () => new Response(`${createHash('sha1').update('zzz').digest('hex').toUpperCase().slice(5)}:0\n`) })('zzz'), false);
});
test('passwords: when the leak service is down, sign-up still works and a line is logged without the password', async () => {
  const lines = [], leaked = hibp({ fetch: async () => { throw new TypeError('fetch failed'); }, log: (m) => lines.push(m) });
  assert.equal(await leaked('correct horse battery staple'), false); assert.equal(lines.length, 1); assert.ok(!lines[0].includes('correct'));
  assert.equal(await hibp({ fetch: async () => new Response('no', { status: 503 }), log: () => {} })('x'), false);
});
test('passwords: the leak list can be a file on this machine', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bots-leaked-')), file = path.join(dir, 'list.txt');
  try {
    const sha = (p) => createHash('sha1').update(p).digest('hex').toUpperCase(), inList = Array.from({ length: 400 }, (_, i) => 'leaked-password-' + i);
    await fs.writeFile(file, inList.map((p) => `${sha(p)}:${1 + (p.length % 7)}`).sort().join('\r\n') + '\r\n');
    const leaked = leakedFile(file);
    for (const p of inList) assert.equal(await leaked(p), true, p);
    for (let i = 0; i < 200; i++) assert.equal(await leaked('fine-password-' + i), false);
    await fs.writeFile(file, `${sha('only-one')}:4\n`); assert.equal(await leakedFile(file)('only-one'), true); assert.equal(await leakedFile(file)('another'), false);
  } finally { await fs.rm(dir, { recursive: true }); }
});

test('zip: the files come back out as they went in', () => {
  const files = [{ name: 'README.txt', data: 'hello\n' }, { name: 'account.json', data: JSON.stringify({ a: 1, text: 'x'.repeat(2000) }) }, { name: 'empty.json', data: '' }];
  const z = Buffer.from(zip(files, new Date('2026-12-23T10:00:00Z'))), out = unzip(z);
  assert.deepEqual(out, files.map((f) => ({ name: f.name, data: f.data })));
});
test('http: every answer says do not keep, do not frame, do not guess', () => {
  const h = headers(false); assert.equal(h['cache-control'], 'no-store'); assert.equal(h['x-content-type-options'], 'nosniff'); assert.match(h['content-security-policy'], /default-src 'none'/); assert.match(h['content-security-policy'], /frame-ancestors 'none'/); assert.equal(h['referrer-policy'], 'no-referrer');
  assert.equal(h['strict-transport-security'], undefined); assert.match(headers(true)['strict-transport-security'], /max-age=63072000/);
});
test('http: cookies are HttpOnly, Lax, and on a real site Secure with the __Host- name', () => {
  assert.equal(cookie(true, 'session', 'abc', 60.9), '__Host-bots_session=abc; Path=/; Max-Age=60; HttpOnly; SameSite=Lax; Secure');
  assert.equal(cookie(false, 'session', 'abc', 60), 'bots_session=abc; Path=/; Max-Age=60; HttpOnly; SameSite=Lax');
  assert.doesNotMatch(cookie(true, 'session', 'abc', 60), /Domain=/i);
  const c = readCookies('a=1; bots_session=xyz; a=2;  b = 3 ; broken'); assert.equal(c.get('a'), '1', 'the first of a name wins'); assert.equal(c.get('bots_session'), 'xyz'); assert.equal(c.get('b'), '3'); assert.equal(c.size, 3);
});
const post = (body, type = 'application/json', extra = {}) => new Request('http://localhost/x', { method: 'POST', headers: { ...(type ? { 'content-type': type } : {}), ...extra }, body });
const readBody = async (req) => parseBody(req, await readRaw(req));
test('http: a body that does not arrive in time is refused, not waited for', async () => {
  let push; const slow = new ReadableStream({ start(c) { push = c; c.enqueue(new TextEncoder().encode('{"a":')); } });
  const started = Date.now();
  await assert.rejects(readRaw(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: slow, duplex: 'half' }), 150), (e) => e.status === 408 && e.code === 'too_slow');
  assert.ok(Date.now() - started < 2000, 'it gave up at its deadline');
  try { push.close(); } catch { /* it was cancelled, as it should be */ }
  // one that arrives in pieces, in time, is read whole
  const pieces = new ReadableStream({ async start(c) { c.enqueue(new TextEncoder().encode('{"a":')); await new Promise((r) => setTimeout(r, 30)); c.enqueue(new TextEncoder().encode('1}')); c.close(); } });
  assert.deepEqual(await readBody(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: pieces, duplex: 'half' })), { a: 1 });
});
test('http: only JSON gets in, and only so much of it', async () => {
  assert.deepEqual(await readBody(post('{"a":1}')), { a: 1 });
  assert.deepEqual(await readBody(post('{"a":1}', 'application/json; charset=utf-8')), { a: 1 });
  assert.deepEqual(await readBody(new Request('http://localhost/x', { method: 'POST' })), {}, 'no body at all is fine');
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x', 'application/json; charset=utf-7', 'text/plain;application/json']) await assert.rejects(readBody(post('{"a":1}', type)), (e) => e.status === 415, type);
  await assert.rejects(readBody(post('a=1', null)), (e) => e.status === 415, 'a body with no type');
  for (const bad of ['{', '[1]', '"text"', '1', 'null', '{"a":1}{']) await assert.rejects(readBody(post(bad)), (e) => e.status === 400 && e.code === 'bad_json', bad);
  await assert.rejects(readBody(post(Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x31, 0x7d]))), (e) => e.code === 'bad_json', 'bytes that are not UTF-8');
  await assert.rejects(readBody(post(JSON.stringify({ a: 'x'.repeat(9000) }))), (e) => e.status === 413);
  // a body that lies about its length is still cut off
  const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"a":"' + 'x'.repeat(5000))); c.enqueue(new TextEncoder().encode('x'.repeat(5000) + '"}')); c.close(); } });
  await assert.rejects(readBody(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: stream, duplex: 'half' })), (e) => e.status === 413);
});
test('http: a field we do not know is refused, and so is one that is missing or the wrong kind', () => {
  const spec = { name: text(20), 'note?': text(5) };
  assert.deepEqual(fields({ name: ' nova ' }, spec), { name: 'nova' });
  refused(() => fields({ name: 'nova', admin: true }, spec)); refused(() => fields({}, spec)); refused(() => fields({ name: 5 }, spec)); refused(() => fields({ name: ['a'] }, spec)); refused(() => fields({ name: { $ne: '' } }, spec));
  refused(() => fields({ name: 'nova', note: 'too long' }, spec)); refused(() => fields({ name: 'a\u0000b' }, spec)); refused(() => fields({ name: 'a\nb' }, spec)); refused(() => fields({ name: '   ' }, spec));
  refused(() => fields(JSON.parse('{"name":"nova","__proto__":{"x":1}}'), spec));
});
test('http: email addresses', () => {
  for (const ok of ['a@b.co', 'Nova.Ray+tag@mail.example.com', 'x@xn--bcher-kva.example']) assert.equal(email(ok), ok);
  assert.equal(email('  a@b.co\n'), 'a@b.co');
  for (const bad of ['a@b', 'a b@c.de', '\uff41@b.co', 'a@b\u0131.co', 'a@-b.com', 'a@b..com', '"a b"@c.de', 'a@b.c', 'a@@b.co', '@b.co', 'a@', 'a@b.co,c@d.co', 'a@b.co\r\nBcc: x@y.z', 5, null, 'x'.repeat(250) + '@b.co']) refused(() => email(bad), typeof bad === 'string' ? 'bad_email' : undefined);
  assert.equal(emailKey('Nova.Ray@Example.COM'), 'nova.ray@example.com');
  assert.equal(maskEmail('nova.ray@example.com'), 'n***@example.com'); assert.equal(maskEmail(''), '***');
});
test('http: next only ever leads to a path on this site', () => {
  const o = 'https://alts.sc';
  for (const ok of ['/panel/', '/settings/#security', '/panel/?a=1#order/ord_1', '/blog/a-post/']) assert.equal(safeNext(ok, o), ok);
  for (const bad of ['https://evil.example/', '//evil.example/', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', 'panel/', '', null, undefined, 5, '/panel/\r\nSet-Cookie: a=b', '/a\\b', ' /panel/', 'https:evil.example', '/\t/evil.example', '/' + 'a'.repeat(600)]) assert.equal(safeNext(bad, o), '/panel/', String(bad));
  assert.equal(safeNext('//evil.example', o, '/settings/#security'), '/settings/#security');
  assert.equal(withQuery('/settings/#security', { error: 'already_linked' }), '/settings/?error=already_linked#security');
  assert.equal(withQuery('/login/', { step: 'two-step', next: '/panel/#orders', skip: null }), '/login/?step=two-step&next=%2Fpanel%2F%23orders');
});
test('http: whose address a request comes from', () => {
  const h = (v) => new Headers(v ? { 'x-forwarded-for': v } : {});
  assert.equal(clientIp(h('6.6.6.6'), '10.0.0.1', 0), '10.0.0.1', 'with no proxy of ours, the header is whatever the visitor wrote');
  assert.equal(clientIp(h('6.6.6.6, 203.0.113.9'), '10.0.0.1', 1), '203.0.113.9', 'one proxy: the last entry is the one it wrote');
  assert.equal(clientIp(h('6.6.6.6, 203.0.113.9, 10.0.0.2'), '10.0.0.1', 2), '203.0.113.9');
  assert.equal(clientIp(h(''), '10.0.0.1', 1), '10.0.0.1'); assert.equal(clientIp(h('203.0.113.9'), '10.0.0.1', 2), '10.0.0.1');
  assert.equal(addressKey('203.0.113.9'), '203.0.113.9'); assert.equal(addressKey('::ffff:203.0.113.9'), '203.0.113.9');
  assert.equal(addressKey('2001:db8:1:2:aaaa:bbbb:cccc:dddd'), addressKey('2001:db8:1:2::1'), 'one /64 is one visitor');
  assert.notEqual(addressKey('2001:db8:1:2::1'), addressKey('2001:db8:1:3::1')); assert.equal(addressKey('nonsense'), 'unknown'); assert.equal(addressKey(null), 'unknown');
});
test('http: what a browser says it is', () => {
  assert.deepEqual(agent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'), { kind: 'computer', browser: 'Chrome', os: 'Windows' });
  assert.deepEqual(agent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), { kind: 'phone', browser: 'Safari', os: 'iOS' });
  assert.deepEqual(agent('Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), { kind: 'tablet', browser: 'Safari', os: 'iOS' });
  assert.deepEqual(agent('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'), { kind: 'phone', browser: 'Chrome', os: 'Android' });
  assert.deepEqual(agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0'), { kind: 'computer', browser: 'Firefox', os: 'macOS' });
  assert.deepEqual(agent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0'), { kind: 'computer', browser: 'Edge', os: 'Windows' });
  assert.deepEqual(agent(''), { kind: 'computer', browser: 'Unknown browser', os: 'an unknown device' }); assert.deepEqual(agent(undefined).kind, 'computer');
});
test('mail: links lead to our own pages, and every email is plain text', () => {
  const l = letters('https://alts.sc');
  assert.match(l.signup({ code: '123456', token: 'tok' }).text, /https:\/\/alts\.sc\/signup\/\?token=tok/);
  assert.match(l.reset({ code: '123456', token: 'tok' }).text, /https:\/\/alts\.sc\/login\/\?token=tok/);
  assert.match(l.login({ code: '123456', token: 'tok' }).text, /already have an alts\.sc account/);
  assert.doesNotMatch(l.nobody().text, /\d{6}/);
  for (const m of [l.newDevice({ browser: 'Chrome', os: 'Windows', when: 'now' }), l.emailChangedOld({ to: 'a@b.co' }), l.emailChangedNew(), l.passwordChanged(), l.passwordAdded(), l.connected({ name: 'Discord' }), l.disconnected({ name: 'Google' }), l.twoStepOn(), l.twoStepOff(), l.recoveryCodes(), l.recoveryUsed({ left: 7 }), l.twoStepMissed(), l.deletion({ on: new Date('2027-01-06T10:00:00Z') }), l.deletionCancelled(), l.emailTaken(), l.confirm({ code: '123456' }), l.newEmail({ code: '123456' })]) { assert.equal(typeof m.subject, 'string'); assert.ok(m.subject.length > 5 && !m.subject.includes('\n')); assert.ok(m.text.length > 20); }
  assert.match(l.deletion({ on: new Date('2027-01-06T10:00:00Z') }).text, /6 January 2027/);
});
