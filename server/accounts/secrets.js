// Random values, the hashes they are stored as, and the lock on two-step secrets. Everything here is node:crypto.
import { randomBytes, randomInt, createHmac, createCipheriv, createDecipheriv, hkdfSync, timingSafeEqual } from 'node:crypto';

// 32 random bytes: a session, a link, a pending sign-up. Far too many to guess.
export const token = (bytes = 32) => randomBytes(bytes).toString('base64url');
// A code of n digits, every one of them equally likely.
export const digits = (n = 6) => String(randomInt(0, 10 ** n)).padStart(n, '0');
// n letters from an alphabet, each equally likely.
export const pick = (alphabet, n) => Array.from({ length: n }, () => alphabet[randomInt(alphabet.length)]).join('');
// Compares two hashes without the time taken saying where they differ.
export const same = (a, b) => Buffer.isBuffer(a) && Buffer.isBuffer(b) && a.length === b.length && timingSafeEqual(a, b);

// One key from the environment becomes a separate key for each job, so a hash made for one job means nothing in another.
export function keyring(tokenKey, secretsKey) {
  const made = new Map();
  // the name in here is what the site was first called. Everything that is sealed already was sealed with it, so it stays
  const key = (root, job) => { const id = (root === tokenKey ? 't:' : 's:') + job; if (!made.has(id)) made.set(id, Buffer.from(hkdfSync('sha256', root, Buffer.alloc(0), 'bots.sc ' + job, 32))); return made.get(id); };
  // What is kept in the database in place of a token or a code. Each part is measured first, so no two sets of parts
  // can run together into the same bytes.
  const hash = (job, ...parts) => { const h = createHmac('sha256', key(tokenKey, job)); for (const p of parts) { const b = Buffer.from(String(p), 'utf8'); h.update(String(b.length) + ':'); h.update(b); } return h.digest(); };

  // Two-step secrets are locked with AES-256-GCM. `owner` is the account they belong to: a secret moved to another
  // row will not open.
  const seal = (text, owner) => {
    const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key(secretsKey, 'two-step v1'), iv, { authTagLength: 16 }); c.setAAD(Buffer.from(owner, 'utf8'));
    const body = Buffer.concat([c.update(text), c.final()]);
    return 'v1.' + [iv, body, c.getAuthTag()].map((b) => b.toString('base64url')).join('.');
  };
  const open = (sealed, owner) => {
    const [v, iv, body, tag] = String(sealed).split('.'); if (v !== 'v1' || !tag) throw new Error('That secret is not one of ours');
    const d = createDecipheriv('aes-256-gcm', key(secretsKey, 'two-step v1'), Buffer.from(iv, 'base64url'), { authTagLength: 16 }); d.setAAD(Buffer.from(owner, 'utf8')); d.setAuthTag(Buffer.from(tag, 'base64url')); // authTagLength: a shortened tag is refused
    return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]);
  };
  return { hash, seal, open };
}
