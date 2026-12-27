// What the accounts API needs before it starts, read from the environment (the names are in ../.env.example).
// A secret that is missing or weak stops the server here, at the start, with a list of what to fix.
import { createHash } from 'node:crypto';

export class ConfigError extends Error {}
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);
const NAMES = ['DATABASE_URL', 'PASSWORD_PEPPER', 'SECRETS_KEY', 'TOKEN_KEY'];

// Is anything about accounts set at all? With nothing set, `npm start` still serves the pages and the blog.
export const wanted = (env = process.env) => NAMES.some((n) => env[n]);

// A secret is 32 or more random bytes, written in base64.
function secret(env, name, bad) {
  const v = (env[name] || '').trim();
  if (!v) { bad.push(`${name} is missing`); return null; }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(v)) { bad.push(`${name} must be base64`); return null; }
  const b = Buffer.from(v, 'base64');
  if (b.length < 32) { bad.push(`${name} is too short: it needs at least 32 random bytes`); return null; }
  // Not a test of randomness, which nothing can be: it catches a phrase someone typed and a value someone counted out.
  const steps = new Set(Array.from(b.subarray(1), (x, i) => (x - b[i]) & 255));
  if (new Set(b).size < 16 || steps.size < 8 || !/[a-z]/.test(v) || !/[A-Z]/.test(v)) { bad.push(`${name} is not random: make one with the command in server/README.md`); return null; }
  // Words run together have no digits. About one random value in 1,500 has none either, and is asked for again.
  if (!/[0-9]/.test(v)) { bad.push(`${name} has no digit in it, which a random value nearly always has: make a new one with the command in server/README.md`); return null; }
  return b;
}
// What a pepper is called in the database: a few letters worked out from it that give nothing of it away.
const nameOf = (key) => createHash('sha256').update('bots.sc pepper name').update(key).digest('hex').slice(0, 8);

export function readConfig(env = process.env, { port = 4321 } = {}) {
  const bad = [];
  let origin;
  try { origin = new URL(env.ORIGIN || `http://localhost:${port}`); } catch { bad.push('ORIGIN is not an address'); }
  if (origin) {
    if (origin.pathname !== '/' || origin.search || origin.hash || origin.username) bad.push('ORIGIN must be only a scheme and a host, like https://bots.sc');
    else if (origin.protocol === 'http:' && !LOCAL.has(origin.hostname)) bad.push('ORIGIN must be https, except on localhost');
    else if (origin.protocol !== 'http:' && origin.protocol !== 'https:') bad.push('ORIGIN must be https');
  }
  const secure = !!origin && origin.protocol === 'https:';

  if (!env.DATABASE_URL) bad.push('DATABASE_URL is missing');
  const pepper = secret(env, 'PASSWORD_PEPPER', bad), secretsKey = secret(env, 'SECRETS_KEY', bad), tokenKey = secret(env, 'TOKEN_KEY', bad);
  const seen = [pepper, secretsKey, tokenKey].filter(Boolean).map((b) => b.toString('hex'));
  if (new Set(seen).size !== seen.length) bad.push('PASSWORD_PEPPER, SECRETS_KEY and TOKEN_KEY must be three different values');
  // peppers that were used before, so passwords made with them still work and are moved to the new one at login
  const old = (env.PASSWORD_PEPPER_OLD || '').split(',').map((s) => s.trim()).filter(Boolean).map((v, i) => secret({ v }, 'v', []) || (bad.push(`PASSWORD_PEPPER_OLD: value ${i + 1} is not a usable secret`), null)).filter(Boolean);

  const pair = (name) => {
    const id = env[`${name}_CLIENT_ID`], key = env[`${name}_CLIENT_SECRET`];
    if (!id && !key) return null;
    if (!id || !key) { bad.push(`${name}_CLIENT_ID and ${name}_CLIENT_SECRET go together`); return null; }
    return { id, secret: key };
  };
  const discord = pair('DISCORD'), google = pair('GOOGLE');

  // Emails are printed to the console unless accounts({ mail }) is given a sender. accounts() refuses that on a real site.
  const mail = env.MAIL || 'console';
  if (mail !== 'console') bad.push('MAIL: only "console" is built in. Give accounts({ mail }) your own sender instead');

  // Crypto payments. All four or none: with none, a real site takes no payments, and this computer practises (practice.js).
  const pay = ['BTCPAY_URL', 'BTCPAY_STORE', 'BTCPAY_KEY', 'BTCPAY_WEBHOOK_SECRET'].map((n) => (env[n] || '').trim()); let btcpay = null;
  if (pay.some(Boolean)) {
    let at = null; try { at = new URL(pay[0]); } catch { /* said below */ }
    if (!pay.every(Boolean)) bad.push('BTCPAY_URL, BTCPAY_STORE, BTCPAY_KEY and BTCPAY_WEBHOOK_SECRET go together');
    else if (!at || at.search || at.hash || at.username || (at.protocol !== 'https:' && !(at.protocol === 'http:' && LOCAL.has(at.hostname)))) bad.push('BTCPAY_URL must be the https address of your BTCPay Server');
    else if (!/^[A-Za-z0-9]{8,80}$/.test(pay[1])) bad.push('BTCPAY_STORE must be the store ID from the store\'s settings in BTCPay');
    else if (pay[3].length < 16) bad.push('BTCPAY_WEBHOOK_SECRET is too short: use the one BTCPay makes');
    else btcpay = { url: (at.origin + at.pathname).replace(/\/+$/, ''), store: pay[1], key: pay[2], secret: pay[3] };
  }

  const leaked = env.LEAKED_PASSWORDS || 'hibp';
  if (leaked !== 'hibp' && leaked !== 'off' && !leaked.startsWith('file:')) bad.push('LEAKED_PASSWORDS must be hibp, off, or file:/path/to/pwned-passwords.txt');
  if (leaked === 'off' && secure) bad.push('LEAKED_PASSWORDS=off is refused on a real site');

  // Where the street map is that cities are drawn from: OpenStreetMap's data, as one file on the open data site Source Cooperative
  let cityMaps = (env.CITY_MAPS || '').trim() || 'https://data.source.coop/protomaps/openstreetmap/v4.pmtiles';
  if (cityMaps === 'off') cityMaps = null; else if (!/^https:\/\/[^\s?#@]+\.pmtiles$/.test(cityMaps)) bad.push('CITY_MAPS must be off, or the https address of a .pmtiles file');

  const hops = env.TRUST_PROXY === undefined || env.TRUST_PROXY === '' ? 0 : Number(env.TRUST_PROXY);
  if (!Number.isInteger(hops) || hops < 0 || hops > 5) bad.push('TRUST_PROXY must be how many proxies sit in front: 0 to 5');

  if (bad.length) throw new ConfigError('The accounts API will not start:\n' + bad.map((b) => '  - ' + b).join('\n') + '\nSee server/README.md.');
  return {
    origin: origin.origin, secure, databaseUrl: env.DATABASE_URL,
    pepper: { name: nameOf(pepper), key: pepper }, oldPeppers: old.map((key) => ({ name: nameOf(key), key })),
    secretsKey, tokenKey, discord, google, mail, btcpay, leaked, cityMaps, trustProxy: hops,
  };
}
