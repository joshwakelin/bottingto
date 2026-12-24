// The plumbing every request goes through: what may come in, and how every answer goes out.
import net from 'node:net';

// A request we turn down on purpose. Anything else that is thrown is our fault and answers 500, with nothing of it shown.
export class Refused extends Error {
  constructor(status, code, message, more) { super(message); this.status = status; this.code = code; this.more = more || null; }
}
export const wrong = (message, code = 'bad_request') => new Refused(400, code, message);

// Headers on every answer. Nothing here is ever a page, so it may load nothing, sit in no frame and be kept by no cache.
export function headers(secure) {
  const h = {
    'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'", 'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer', 'cross-origin-resource-policy': 'same-origin', 'permissions-policy': 'interest-cohort=()',
  };
  if (secure) h['strict-transport-security'] = 'max-age=63072000; includeSubDomains';
  return h;
}

// ---- cookies
export function readCookies(header) {
  const out = new Map();
  for (const part of String(header || '').split(';')) { const i = part.indexOf('='); if (i < 1) continue; const k = part.slice(0, i).trim(); if (!out.has(k)) out.set(k, part.slice(i + 1).trim()); }
  return out;
}
// HttpOnly keeps scripts away from it, Secure keeps it off plain http, SameSite=Lax keeps other sites' requests from
// carrying it, and the __Host- name means only this exact host can have set it. On localhost there is no https, so
// Secure and the name prefix are left off there and nowhere else.
export const cookieName = (secure, name) => (secure ? '__Host-bots_' : 'bots_') + name;
export const cookie = (secure, name, value, seconds) => `${cookieName(secure, name)}=${value}; Path=/; Max-Age=${Math.max(0, Math.floor(seconds))}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`;

// ---- what comes in
const MOST = 8_192; // bytes. Nothing we accept is longer than a password and a username
// The bytes of a body, all of them, within `ms`. A request that sends its headers and then holds its body back is
// refused when the time is up, so nothing a request was judged by can go stale while the server waits for the rest.
// `most` is only ever raised for an admin (`big` in accounts.js).
export async function readRaw(req, ms = 10_000, most = MOST) {
  if (+(req.headers.get('content-length') || 0) > most) throw new Refused(413, 'too_big', 'That is too large.');
  const reader = req.body && req.body.getReader(), parts = []; let n = 0;
  if (!reader) return Buffer.alloc(0);
  let timer; const late = new Promise((_, no) => { timer = setTimeout(() => no(new Refused(408, 'too_slow', 'That took too long to arrive. Try again.')), ms); });
  try {
    for (;;) { const { done, value } = await Promise.race([reader.read(), late]); if (done) break; n += value.length; if (n > most) throw new Refused(413, 'too_big', 'That is too large.'); parts.push(value); }
  } catch (e) { reader.cancel().catch(() => {}); throw e; } finally { clearTimeout(timer); }
  return Buffer.concat(parts);
}
// The body as an object. Only JSON is accepted, which a form on another site cannot send.
export function readBody(req, raw) {
  const type = req.headers.get('content-type');
  if (type !== null && !/^application\/json\s*(;\s*charset=utf-8\s*)?$/i.test(type)) throw new Refused(415, 'not_json', 'Send JSON.');
  if (!raw.length) return {};
  if (type === null) throw new Refused(415, 'not_json', 'Send JSON.');
  let v; try { v = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { throw wrong('That was not JSON.', 'bad_json'); }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw wrong('That was not JSON.', 'bad_json');
  return v;
}

// Checks a body against the fields an endpoint takes. A field it does not know is refused, never ignored.
// spec: { name: check } where check(value) gives the clean value or throws; a name ending in ? may be left out.
export function fields(body, spec) {
  const out = {}, known = new Set();
  for (const k in spec) {
    const name = k.replace(/\?$/, ''); known.add(name);
    if (!Object.hasOwn(body, name) || body[name] === undefined) { if (!k.endsWith('?')) throw wrong(`"${name}" is missing.`); continue; }
    out[name] = spec[k](body[name], name);
  }
  for (const k of Object.keys(body)) if (!known.has(k)) throw wrong('That request has a field we do not know.');
  return out;
}
// Text of a sensible length with no control characters in it (PostgreSQL cannot store a zero byte, and a log line must not be forged).
export const text = (most, { trim = true, least = 1 } = {}) => (v, name) => {
  if (typeof v !== 'string') throw wrong(`"${name}" must be text.`);
  const s = trim ? v.trim() : v;
  if ([...s].length < least || [...s].length > most || /[\u0000-\u001f\u007f]/.test(s)) throw wrong(`"${name}" is not valid.`);
  return s;
};
export const oneOf = (...list) => (v, name) => { if (typeof v !== 'string' || !list.includes(v)) throw wrong(`"${name}" is not valid.`); return v; };
export const bool = (v, name) => { if (typeof v !== 'boolean') throw wrong(`"${name}" must be true or false.`); return v; };
export const whole = (low, high) => (v, name) => { if (!Number.isInteger(v) || v < low || v > high) throw wrong(`"${name}" is not valid.`); return v; };

// An email address: one @, a dot after it, plain ASCII. Letters that only look alike are how one address gets
// passed off as another, so they are refused; a domain in another script can be written in its xn-- form.
export const email = (v, name = 'email') => {
  if (typeof v !== 'string') throw wrong(`"${name}" must be text.`);
  const s = v.trim();
  if (s.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z][A-Za-z0-9-]{0,61}[A-Za-z0-9]$/.test(s)) throw wrong("That doesn't look like an email address.", 'bad_email');
  return s;
};
export const emailKey = (address) => address.toLowerCase();
// For logs and the audit record, which never hold a whole address.
export const maskEmail = (address) => { const [a, d] = String(address || '').split('@'); return d ? `${a.slice(0, 1)}***@${d}` : '***'; };

// Where to go afterwards. Only ever a path on this site: anything else becomes the fallback. The answer is what
// the address parser makes of it, and that is checked too: "/.//evil.example" is a path as written, and
// "//evil.example", another site, once the parser has taken the dot away.
const onSite = (p) => /^\/(?![/\\])/.test(p) && !/[\u0000-\u001f\u007f\\]/.test(p);
export function safeNext(next, origin, fallback = '/panel/') {
  if (typeof next !== 'string' || next.length > 512 || !onSite(next)) return fallback;
  try {
    const u = new URL(next, origin), to = u.pathname + u.search + u.hash;
    return u.origin === origin && onSite(to) && new URL(to, origin).origin === origin ? to : fallback;
  } catch { return fallback; }
}
export const withQuery = (pathAndHash, params) => { const u = new URL(pathAndHash, 'http://x'); for (const k in params) if (params[k] != null) u.searchParams.set(k, params[k]); return u.pathname + u.search + u.hash; };

// ---- who is asking
// The address limits are counted against. IPv6 hands out addresses by the /64, so that is what counts as one.
export function addressKey(ip) {
  const a = bare(ip);
  if (net.isIPv4(a)) return a;
  if (!net.isIPv6(a)) return 'unknown';
  const [head, tail = ''] = a.split('%')[0].split('::'), h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  const full = a.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return full.slice(0, 4).map((x) => parseInt(x, 16).toString(16)).join(':') + '::/64';
}
// An address as a proxy might write it: with a port ("203.0.113.7:51234", "[2001:db8::1]:443"), a zone, or as IPv4 inside IPv6.
const bare = (ip) => {
  let a = String(ip || '').trim(); const v6 = /^\[([0-9a-fA-F:.%\w]+)\](?::\d{1,5})?$/.exec(a), v4 = /^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/.exec(a);
  a = (v6 ? v6[1] : v4 ? v4[1] : a).split('%')[0]; if (a.toLowerCase().startsWith('::ffff:') && net.isIPv4(a.slice(7))) a = a.slice(7);
  return a;
};
export const cleanIp = (ip) => { const a = bare(ip); return net.isIP(a) ? a : null; };
// Behind proxies, the visitor's address is in X-Forwarded-For. Only the last `hops` entries were written by proxies
// we run; anything before them was written by the visitor and could say anything.
export function clientIp(headersIn, socketIp, hops = 0) {
  if (!hops) return socketIp;
  const list = String(headersIn.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
  return list.length >= hops ? list[list.length - hops] : socketIp;
}

// What kind of device a browser says it is, for the list of sessions. A guess for the person to recognise it by, not a check.
export function agent(ua) {
  const s = String(ua || '').slice(0, 400);
  const os = /Windows/.test(s) ? 'Windows' : /iPhone|iPad|iPod/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /CrOS/.test(s) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux|X11/.test(s) ? 'Linux' : 'an unknown device';
  const browser = /Edg(e|A|iOS)?\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /SamsungBrowser/.test(s) ? 'Samsung Internet' : /Firefox\/|FxiOS/.test(s) ? 'Firefox' : /Chrome\/|CriOS/.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Unknown browser';
  const kind = /iPad|Tablet/.test(s) || (/Android/.test(s) && !/Mobile/.test(s)) ? 'tablet' : /Mobi|iPhone|iPod|Android/.test(s) ? 'phone' : 'computer';
  return { kind, browser, os };
}
