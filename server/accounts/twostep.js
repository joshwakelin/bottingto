// Two-step login: the codes an authenticator app shows (TOTP, RFC 6238), and recovery codes.
import { createHmac, randomBytes } from 'node:crypto';
import { pick, same } from './secrets.js';

const STEP = 30_000, B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
// Recovery codes: 10 letters and numbers, without 0, o, 1, l and i, which are easy to misread. Shown as xxxxx-xxxxx.
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export const newSecret = () => randomBytes(20); // 160 bits, the length RFC 4226 recommends
export function base32(buf) { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; }
// What the QR code holds. Apps ignore everything but SHA1, 6 digits and 30 seconds, so that is what we use.
export const otpauth = (secret, username, issuer = 'bots.sc') => `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username)}?secret=${base32(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

export const stepAt = (ms) => Math.floor(ms / STEP);
export function codeAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', secret).update(msg).digest(), at = h[19] & 15;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
// Which time step a code belongs to: this one or the one before (a code typed just as it changed), else null.
// The caller then makes sure that step has not been used: a code works once.
export function stepFor(secret, code, ms) {
  const now = stepAt(ms), typed = Buffer.from(String(code)); let found = null;
  for (const s of [now, now - 1]) if (same(Buffer.from(codeAt(secret, s)), typed) && found === null) found = s;
  return found;
}
export const isAppCode = (v) => /^\d{6}$/.test(v);

export const newRecoveryCodes = (n = 8) => Array.from({ length: n }, () => { const c = pick(LETTERS, 10); return c.slice(0, 5) + '-' + c.slice(5); });
// A recovery code as it was made, however it was typed: capitals, spaces and the dash do not matter.
export const tidyRecovery = (v) => { const s = String(v).toLowerCase().replace(/[\s-]/g, ''); return /^[a-hj-km-np-z2-9]{10}$/.test(s) ? s : null; };
