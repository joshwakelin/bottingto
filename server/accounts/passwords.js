// Passwords: how they are stored, how one is checked, and which ones are refused.
//
// Stored with argon2id at OWASP's current settings (19 MiB, 2 passes, 1 lane), with a pepper: a key that lives in the
// environment and never in the database, mixed in as argon2's own secret input. A copy of the database alone is not
// enough to start guessing. SECURITY.md has the sources.
import { createHash, randomBytes } from 'node:crypto'; import fs from 'node:fs/promises';
import argon2 from 'argon2';

export const SETTINGS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1, hashLength: 32 };
export const MIN = 10, MAX = 128;
// The same letters however they were typed (NIST SP 800-63B-4 sec. 3.1.1.2). Nothing is cut off and no case is changed.
const norm = (p) => String(p).normalize('NFC');
export const length = (p) => [...norm(p)].length;

export function passwords({ pepper, oldPeppers = [], leaked = async () => false, settings = SETTINGS }) {
  const keys = new Map([[pepper.name, pepper.key], ...oldPeppers.map((p) => [p.name, p.key])]);
  const hash = async (password) => ({ hash: await argon2.hash(norm(password), { ...settings, secret: pepper.key }), pepper: pepper.name });
  // What a wrong login is checked against when there is no such account, or it has no password: the same work either way.
  const nobody = hash(randomBytes(24).toString('base64'));
  nobody.catch(() => {});

  // { ok, stale }. stale: right, but made with old settings or an old pepper, so it should be hashed again now.
  async function check(password, stored) {
    const real = !!(stored && stored.hash), s = real ? stored : await nobody, key = keys.get(s.pepper);
    let ok = false;
    try { ok = await argon2.verify(s.hash, norm(password), { secret: key || pepper.key }); } catch { ok = false; }
    ok = ok && real && !!key;
    return { ok, stale: ok && (s.pepper !== pepper.name || argon2.needsRehash(s.hash, settings)) };
  }

  // Why a password cannot be used, in words for the person, or null when it can. `about` is what we know of them:
  // a password that is their own username or email is the first thing anyone would try.
  async function refuse(password, about = {}) {
    const p = norm(password), n = [...p].length, low = p.toLowerCase();
    if (n < MIN) return `Use at least ${MIN} characters.`;
    if (n > MAX) return `Use ${MAX} characters or fewer.`;
    const own = [about.username, about.email, about.email && about.email.split('@')[0], 'alts.sc', 'altssc', 'botssc'].filter(Boolean).map((s) => String(s).toLowerCase());
    if (own.some((s) => low === s || low === s + s || low.replace(/[^a-z0-9]/g, '') === s.replace(/[^a-z0-9]/g, ''))) return "That password is too close to your username or email. Choose something else.";
    if (new Set(low).size < 4 || isRun(low)) return 'That password is too easy to guess. Choose something else.';
    if (await leaked(p)) return 'That password has shown up in a data leak, so it is not safe to use anywhere. Choose another.';
    return null;
  }

  // Recovery codes are short, so they get the same slow hash as a password. One salt for a person's whole set means
  // one hash checks a typed code against all of them.
  const short = async (code, salt) => argon2.hash(code, { ...settings, secret: pepper.key, salt, raw: true });

  return { hash, check, refuse, short, ready: nobody.then(() => {}) };
}
// 1234567890, abcdefghij, and the same going down
function isRun(s) { let up = true, down = true; for (let i = 1; i < s.length; i++) { const d = s.charCodeAt(i) - s.charCodeAt(i - 1); if (d !== 1 && !(s[i - 1] === '9' && s[i] === '0')) up = false; if (d !== -1 && !(s[i - 1] === '0' && s[i] === '9')) down = false; } return up || down; }

// ---- has this password been in a leak?
// Either way the password itself never leaves this process.

// Asks Have I Been Pwned by k-anonymity: only the first 5 of the 40 characters of the password's SHA-1 are sent, the
// service answers with every leaked hash that starts that way (several hundred, padded so the size says nothing),
// and the comparison happens here. If the service cannot be reached the password is let through and a line is logged.
export function hibp({ fetch = globalThis.fetch, wait = 2500, log = console.warn } = {}) {
  let told = 0;
  return async function leaked(password) {
    const h = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase(), tail = h.slice(5);
    try {
      const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'add-padding': 'true', 'user-agent': 'alts.sc' }, signal: AbortSignal.timeout(wait), redirect: 'error' });
      if (!r.ok) throw new Error('status ' + r.status);
      for (const line of (await r.text()).split('\n')) { const [suffix, count] = line.trim().split(':'); if (suffix === tail && +count > 0) return true; }
      return false;
    } catch (e) { if (Date.now() - told > 60_000) { told = Date.now(); log(`passwords: the leak check could not be reached (${e.name}), so passwords are not being checked against leaks right now`); } return false; }
  };
}

// The same answer from a file on this machine, with no network at all: the Pwned Passwords download in one file,
// one "SHA1:count" line each, in order. Finds the line by halving, so it reads a few hundred bytes of a 40 GB file.
export function leakedFile(file) {
  return async function leaked(password) {
    const want = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase(), f = await fs.open(file, 'r');
    try {
      const { size } = await f.stat(), buf = Buffer.alloc(512), read = async (at, n) => buf.toString('latin1', 0, (await f.read(buf, 0, n, at)).bytesRead);
      // the line we want, if it is there, starts somewhere from `low` up to `high`
      let low = 0, high = size;
      while (high - low > 256) {
        const mid = (low + high) >> 1, s = await read(mid, 128), i = s.indexOf('\n'), start = mid + i + 1, hash = s.slice(i + 1, i + 41).toUpperCase();
        if (i < 0 || start >= high || hash.length < 40 || hash > want) high = mid; else low = start;
        if (hash === want) break;
      }
      return (await read(low, 512)).toUpperCase().split('\n').some((l) => l.startsWith(want + ':') && parseInt(l.slice(41), 10) > 0);
    } finally { await f.close(); }
  };
}
