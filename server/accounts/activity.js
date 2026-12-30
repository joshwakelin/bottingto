// What has happened to each account: `account_activity` (migration 006). It only grows.
//
// There are two ways in: `app.remember` for the entries that come with an uploaded file, and `app.did` for something
// done here, by a customer or by us. An entry is known by its account, its time and its name, so the database leaves
// out one it already has.
//
// A customer reads the history of an account they bought. They see everything that happened, that the address was a
// new one and where it is, but never the address itself: it is left out here, not hidden by the page.
import net from 'node:net';
import { iso } from './shared.js';
import { nameOf, normCC } from './countries.js';
import { PLATFORMS } from './prices.js';

// ---- reading what a file says, whatever it says
const LOGIN = /_\|WARNING|[A-Za-z0-9_+/=%-]{60,}/;                        // a cookie or a token, wherever it turns up
const KEPT_BACK = /pass|cookie|token|secret|session|auth|proxy|^key$|_key$/i; // fields that hold a login
// Text the database can hold: no control characters, no half of a pair, not endless. Empty is nothing.
export const words = (v, most = 80) => { if (typeof v !== 'string' && typeof v !== 'number') return null; const s = String(v).toWellFormed().replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, most); return s || null; };
export const whole = (v, least = 1) => { const n = typeof v === 'string' && /^\d{1,16}$/.test(v) ? Number(v) : v; return Number.isSafeInteger(n) && n >= least ? n : null; };
// A time, as an ISO string: the same moment always gives the same one. One with no zone is UTC, as its name says.
export const when = (v) => {
  if (typeof v === 'number') v = new Date(v < 1e11 ? v * 1000 : v); else if (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v.trim())) { v = v.trim().replace(' ', 'T'); v = new Date(/T.*(Z|[+-]\d\d:?\d\d)$/i.test(v) ? v : /T/.test(v) ? v + 'Z' : v); } else return null;
  const t = v.getTime(); return t > 0 && t < 4e12 ? v.toISOString() : null;
};
export const json = (v) => JSON.stringify(v, (k, x) => (typeof x === 'string' ? x.toWellFormed().replaceAll('\u0000', '') : x));

const TOP = new Set(['utc', 'at', 'action', 'ip', 'city', 'region', 'country', 'outcome']);
// One entry as it is kept, or null when it doesn't say what happened or when.
const entry = (e) => {
  if (!e || typeof e !== 'object') return null;
  const at = when(e.utc ?? e.at), action = (words(e.action, 60) || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  if (!at || !action) return null;
  const detail = {};
  for (const [k, v] of Object.entries(e)) {
    if (TOP.has(k) || KEPT_BACK.test(k) || k.length > 40 || Object.keys(detail).length >= 20) continue;
    if (typeof v === 'boolean' || Number.isFinite(v)) detail[k] = v;
    else if (typeof v === 'string' && v && !LOGIN.test(v)) detail[k] = words(v, 300);
  }
  const ip = typeof e.ip === 'string' && net.isIP(e.ip.trim()) ? e.ip.trim() : null;
  return { at, action, ip, country: normCC(e.country) || words(e.country), city: words(e.city), region: words(e.region), outcome: words(e.outcome, 40), detail: Object.keys(detail).length ? detail : null };
};
// The entries of one line of a file, numbered where two share a moment and a name.
export const entries = (list) => {
  const seen = new Map();
  return (Array.isArray(list) ? list : []).map(entry).filter(Boolean).map((e) => { const k = e.at + e.action, n = seen.get(k) || 0; seen.set(k, n + 1); return { ...e, n }; }).filter((e) => e.n < 1000);
};

// ---- telling a customer
const DID = {
  mint: 'Account created', keepwarm: 'Kept warm', cookie_recovered: 'Cookie recovered', set_avatar: 'Avatar changed', set_bio: 'Bio changed', rotate: 'Cookie renewed', buy_items: 'Free items added', rotation_on: 'Rotation turned on', rotation_off: 'Rotation turned off', retired: 'Stopped working', working_again: 'Works again',
  set_display: (d) => 'Display name changed' + (d.new_name ? ' to ' + d.new_name : ''),
  // done here
  display_name_changed: (d) => DID.set_display(d), login_copied: 'Login copied', login_downloaded: (d) => 'Login downloaded' + (d.format ? ' as ' + String(d.format).toUpperCase() : ''), cookie_downloaded: (d) => 'Cookie downloaded' + (d.format ? ' as ' + String(d.format).toUpperCase() : ''),
};
// Something we have no words for is said by its own name: set_group is "Set group".
const said = (a) => { const s = DID[a.action] || (/password/.test(a.action) ? 'Password changed' : a.action.charAt(0).toUpperCase() + a.action.slice(1).replaceAll('_', ' ')); return typeof s === 'function' ? s(a.detail || {}) : s; };
export const ADDRESS = /\b\d{1,3}(?:\.\d{1,3}){3}\b(?::\d+)?|(?<![\w:])(?:[0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}(?![\w:])/gi;
export const placeOf = (r) => (r.country || r.city || r.region ? { country_code: /^[a-z]{2}$/.test(r.country || '') ? r.country : null, country: r.country ? (/^[a-z]{2}$/.test(r.country) ? nameOf(r.country) : r.country) : null, region: r.region || null, city: r.city || null } : null);
// A file's `profile` is the phone's name as people know it; its `model` can be a build name.
export const deviceName = (d) => (d && (words(d.name) || words(d.profile) || words(d.model))) || null;
const MOST = 1000; // the newest entries of one account

export function activityRoutes(app) {
  const { on, db, hash } = app;

  // Adds entries to accounts' histories in one go, and gives back the account of each one that was new.
  // rows: [{ account (its num), at, action, n, ip, country, region, city, outcome, detail }]
  const PART = 5000;
  app.remember = async (q, rows, here = false) => {
    const added = [];
    // the places first, in one order for everybody, so two uploads can't wait for each other
    const places = new Map(rows.filter((r) => r.country || r.region || r.city).map((r) => { const p = [r.country, r.region, r.city]; return [JSON.stringify(p), p]; }));
    if (places.size) {
      const l = [...places.keys()].sort().map((k) => places.get(k)), cols = [0, 1, 2].map((i) => l.map((p) => p[i])), find = () => q('SELECT i, p.id FROM unnest($1::text[], $2::text[], $3::text[]) WITH ORDINALITY AS w(country, region, city, i) JOIN places p ON (p.country, p.region, p.city) IS NOT DISTINCT FROM (w.country, w.region, w.city)', cols);
      const know = async () => { for (const r of await find()) places.set(JSON.stringify(l[r.i - 1]), r.id); };
      await know();
      if ([...places.values()].some(Array.isArray)) { await q('INSERT INTO places (country, region, city) SELECT * FROM unnest($1::text[], $2::text[], $3::text[]) ON CONFLICT DO NOTHING', cols); await know(); }
    }
    const at = (r) => places.get(JSON.stringify([r.country, r.region, r.city])) ?? null;
    for (let i = 0; i < rows.length; i += PART) {
      const l = rows.slice(i, i + PART), col = (f) => l.map(f);
      for (const r of await q(`INSERT INTO account_activity (account, at, action, n, here, place, ip, outcome, detail)
          SELECT account, at, action, n, $9, place, ip, outcome, detail
          FROM unnest($1::bigint[], $2::timestamptz[], $3::text[], $4::smallint[], $5::integer[], $6::inet[], $7::text[], $8::jsonb[]) AS x(account, at, action, n, place, ip, outcome, detail)
          ON CONFLICT DO NOTHING RETURNING account`,
        [col((r) => r.account), col((r) => r.at), col((r) => r.action), col((r) => r.n), col(at), col((r) => r.ip), col((r) => r.outcome), col((r) => (r.detail ? json(r.detail) : null)), here])) added.push(r.account);
    }
    return added;
  };

  // Something done here, now, to one account or to many: app.did(q, [id, ...], 'display_name_changed', c.now, { new_name: 'Nova Ray' }).
  // Whatever changes an account, or is done with it, calls this in the same transaction, so there is never one
  // without the other. Two of the same at the same moment are both kept.
  app.did = async (q, ids, action, now, fields = {}) => {
    const [e] = entries([{ ...fields, action, at: +now }]); if (!e) throw new Error('That is not an action: ' + action);
    for (let i = 0; i < ids.length; i += PART) await q(`INSERT INTO account_activity (account, at, action, n, here, detail)
      SELECT a.num, $2::timestamptz, $3::text, (SELECT coalesce(max(x.n) + 1, 0) FROM account_activity x WHERE x.account = a.num AND x.at = $2::timestamptz AND x.action = $3::text), true, $4::jsonb
      FROM accounts a WHERE a.id = ANY($1::text[]) ON CONFLICT DO NOTHING`, [ids.slice(i, i + PART), e.at, e.action, e.detail && json(e.detail)]);
  };

  // ---- the Logs on an account's page, for the person who bought it. Anyone else's account isn't there.
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts/:id/logs`, {}, async (c) => {
    const a = await app.owned(c, platform, `a.num, a.made_at, a.delivered_at, a.country_code AS country, a.city, a.region, v.device`);
    const list = (await db.q(`SELECT x.at, x.action, x.n, host(x.ip) AS ip, x.outcome, x.detail, p.country, p.region, p.city
      FROM (SELECT * FROM account_activity WHERE account = $1 ORDER BY account DESC, at DESC, action DESC, n DESC LIMIT $2) x LEFT JOIN places p ON p.id = x.place ORDER BY x.at, x.action, x.n`, [a.num, MOST]));
    let last = null;
    const out = list.map((r) => {
      const d = r.detail || {}, moved = r.ip ? d.rotated === true || (last ? last !== r.ip : null) : null; if (r.ip) last = r.ip;
      return { at: r.at, action: r.action, n: r.n, message: said(r), place: placeOf(r), new_ip: moved, outcome: r.outcome, note: d.note ? String(d.note).replace(ADDRESS, 'an IP') : null };
    });
    // Three things the account itself says, so they are never missing: made, on which device, and handed over.
    const add = (at, action, message, more) => { if (at) out.push({ at, action, n: 0, message, place: null, new_ip: null, outcome: null, note: null, ...more }); };
    const home = placeOf(a), dev = deviceName(a.device), has = (action) => list.some((r) => r.action === action);
    if (!has('mint')) add(a.made_at, 'mint', 'Account created', { place: home });
    if (dev) add(a.made_at, 'device', `Account attributed to device ${dev}`, { place: home, device: { name: dev, fingerprint: words(a.device.fp, 64) } });
    if (!has('delivered')) add(a.delivered_at, 'delivered', 'Delivered');
    const first = { mint: 0, device: 1 }; // at the same moment, it is made before anything else happens to it
    out.sort((x, y) => y.at - x.at || (first[y.action] ?? 2) - (first[x.action] ?? 2) || y.n - x.n);
    return { logs: out.map(({ n, ...x }) => ({ id: 'log_' + hash('log', a.num, +x.at, x.action, n).toString('base64url').slice(0, 14), ...x, at: iso(x.at) })) };
  });
}
