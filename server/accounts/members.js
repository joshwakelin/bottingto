// Server members: accounts of ours that joined a customer's Discord server. They stay ours, so there is no login to give, but what they
// show can be changed: a status, or several it moves between, the hours it is on, and the words next to it. Members that are kept signed in
// are paid for each month; ones that are offline are paid for once. The tool makes the change (jobs.js), and this keeps the rest.
//
// One account can be in the servers of several customers. What it shows is kept with each order and not with the account, so everybody
// sees and changes only what they asked for themselves, and is never told that it is anywhere else. Discord has one status for an account,
// the same in every server, so two customers can't have different ones from the same account: `clashes` names those to the tool, which
// puts another account in that customer's server instead and says so (`swaps`).
import { Refused, wrong } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';
import { dollars, forAll, per100 } from './prices.js';

const DAY = 86_400_000, GRACE = 7 * DAY, MOST = 500;
export const MEMBERS = ['online_members', 'offline_members', 'dynamic_members'];
// Nobody's status changes more than once an hour: not at random, and not by the hours that are set
const HOUR = 60;
const FIXED = ['online', 'idle', 'dnd', 'offline'], NAME = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], WEEK = 7 * 1440;
// What an order's members show from the start
export const STARTS = { online_members: { show: 'online' }, offline_members: { show: 'offline' }, dynamic_members: { show: 'dynamic', between: ['online', 'idle', 'dnd'], every: [60, 240], hours: null, text: null } };
// What a month of it is priced as: none for offline, which nobody has to be signed in for
const pricedAs = (p) => (p.show === 'offline' ? null : p.show === 'dynamic' ? 'dynamic_members' : 'online_members');

// ---- what a change of presence may say
const only = (v, keys) => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !keys.includes(k))) throw wrong('That presence is not valid.', 'bad_presence'); return v; };
const bad = (t) => { throw wrong(t, 'bad_presence'); };
const minute = (t) => { const m = typeof t === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.exec(t); if (!m) bad('A time is written like 09:30.'); return m[1] * 60 + +m[2]; };
const zoneOf = (z) => { if (z === 'own') return z; try { if (typeof z !== 'string' || z.length > 60) throw 0; new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { return bad("That isn't a time zone."); } };
export const presenceOf = (v) => {
  only(v, ['show', 'between', 'every', 'hours', 'text']); if (![...FIXED, 'dynamic'].includes(v.show)) bad('Choose a status.');
  if (v.show === 'offline') return { show: 'offline' };
  const p = { show: v.show };
  if (v.show === 'dynamic') {
    if (!Array.isArray(v.between) || v.between.some((k) => !FIXED.includes(k))) bad('Choose the statuses it moves between.'); p.between = FIXED.filter((k) => v.between.includes(k)); if (p.between.length < 2) bad('Choose at least two statuses.');
    const e = v.every; if (!Array.isArray(e) || e.length !== 2 || e.some((n) => !Number.isInteger(n) || n < HOUR || n > 10080 || n % HOUR) || e[0] > e[1]) bad('A status changes every 1 hour to 7 days, in whole hours.'); p.every = e;
  }
  p.hours = null; p.text = null;
  if (v.hours !== null && v.hours !== undefined) {
    const h = only(v.hours, ['zone', 'slots']); if (!Array.isArray(h.slots) || !h.slots.length || h.slots.length > 20) bad('Set between 1 and 20 times.');
    const used = [], slots = h.slots.map((s) => {
      only(s, ['days', 'from', 'to']); if (!Array.isArray(s.days) || !s.days.length || s.days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) bad('Pick at least one day for each time.');
      const days = [...new Set(s.days)].sort(), a = minute(s.from), b = minute(s.to), len = (b - a + 1440) % 1440 || 1440; if (len < HOUR) bad('A time is at least an hour long.');
      for (const d of days) { const from = (d - 1) * 1440 + a; for (const [x, y] of from + len > WEEK ? [[from, WEEK], [0, from + len - WEEK]] : [[from, from + len]]) { const hit = used.find((u) => x < u[1] && u[0] < y); if (hit) bad(`${NAME[Math.floor(Math.max(x, hit[0]) / 1440)]} has two times at once.`); used.push([x, y]); } }
      return { days, from: s.from, to: s.to };
    });
    // going offline and coming back is a change as well
    used.sort((x, y) => x[0] - y[0]); used.forEach(([, end], i) => { const next = i + 1 < used.length ? used[i + 1][0] : used[0][0] + WEEK; if (next > end && next - end < HOUR) bad(`Leave at least an hour between times on ${NAME[Math.floor((end % WEEK) / 1440)]}.`); });
    p.hours = { zone: zoneOf(h.zone), slots };
  }
  if (v.text !== null && v.text !== undefined) {
    const t = only(v.text, ['mode', 'lines']); if (t.mode === 'ours') p.text = { mode: 'ours' };
    else { if (t.mode !== 'own' || !Array.isArray(t.lines) || !t.lines.length || t.lines.length > 50 || t.lines.some((x) => typeof x !== 'string' || !x.trim() || [...x].length > 128 || !x.isWellFormed() || /[\u0000-\u001f\u007f]/.test(x))) bad('Status text is 1 to 50 lines of up to 128 characters.'); p.text = { mode: 'own', lines: t.lines.map((x) => x.trim()) }; }
  }
  return p;
};
const which = (v, name) => { if (!Array.isArray(v) || !v.length || v.length > MOST || v.some((x) => typeof x !== 'string' || !/^ord_[A-Za-z0-9]{6,16}$/.test(x))) throw wrong(`"${name}" is not valid.`); return [...new Set(v)]; };
const cents = (v, name) => { if (!Number.isSafeInteger(v) || v < 0) throw wrong(`"${name}" is not valid.`); return v; };
const keyed = (v, name) => { if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) throw wrong(`"${name}" is not valid.`); return v; };

export function memberRoutes(app) {
  const { on, db, take, audit, send, letter, write, hold, hash, ID } = app, platform = 'discord';
  const many = (n) => `${n.toLocaleString('en-US')} server member${n === 1 ? '' : 's'}`, ACTIVE = "status IN ('queued', 'sending')";
  // Is somebody's order being changed right now?
  const changing = (q, user, ids) => q(`SELECT id, about, done, qty FROM orders WHERE user_id = $1 AND type = 'presence' AND ${ACTIVE} AND about && $2::text[]`, [user, ids]);
  // How an order's members are paid for: `on` until the next month, `unpaid`, or `stopped`, when they go offline. None when nothing is
  app.monthOf = (o, now) => (!o.month_to ? null : { state: o.month_ends ? 'stopped' : o.month_to <= now ? 'unpaid' : 'on', accounts: o.done, cents: o.month_ends ? 0 : Number(o.month_cents), at: iso(o.month_to) });

  // ---- who joined, and from which order. Only what the server itself shows to anyone in it: no id of ours, and nobody who has become a customer's
  const int = (c, name, least, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(least, v)) : or; };
  on(`GET /${platform}/members`, {}, async (c) => {
    const sp = c.url.searchParams, args = [c.user.id, platform, MEMBERS], w = ['o.user_id = $1', 'o.platform = $2', 'o.type = ANY($3)', 'a.owner_id IS NULL'], find = (sp.get('q') || '').trim().replace(/^@/, '').slice(0, 60), page = int(c, 'page', 1, 100_000, 1), per = int(c, 'per_page', 1, 100, 8);
    if (sp.get('order')) { args.push(sp.get('order')); w.push(`o.id = $${args.length}`); }
    if (find) { args.push('%' + find.replace(/[\\%_]/g, '\\$&') + '%'); w.push(`(a.username ILIKE $${args.length} OR a.display_name ILIKE $${args.length} OR o.target ILIKE $${args.length})`); }
    const from = `FROM orders o JOIN sent_by s ON s.order_id = o.id JOIN accounts a ON a.num = s.account WHERE ${w.join(' AND ')}`, { n } = await db.q.one(`SELECT count(*)::int AS n ${from}`, args);
    const rows = n ? await db.q(`SELECT s.num::text AS num, s.at, o.id AS order_id, o.target, o.presence, a.username, a.display_name ${from} ORDER BY s.at DESC, s.num DESC LIMIT ${per} OFFSET ${(page - 1) * per}`, args) : [];
    return { total: n, page, per_page: per, members: rows.map((r) => ({ id: 'mem_' + hash('member', r.num).toString('base64url').slice(0, 12), username: r.username, display_name: r.display_name || r.username, avatar_url: null, server: r.target, order: r.order_id, show: r.presence ? r.presence.show : null, joined_at: iso(r.at) })) };
  });
  // Their orders of members, newest first: what each shows now, and whether that is being changed
  on(`GET /${platform}/members/orders`, {}, async (c) => {
    const rows = await db.q(`SELECT * FROM orders WHERE user_id = $1 AND platform = $2 AND type = ANY($3) AND done > 0 ORDER BY num DESC LIMIT ${MOST}`, [c.user.id, platform, MEMBERS]), now = rows.length ? await changing(db.q, c.user.id, rows.map((r) => r.id)) : [];
    return { orders: rows.map((r) => { const x = now.find((p) => p.about.includes(r.id)); return { order: r.id, server: r.target, members: r.done, joining: r.status === 'queued' || r.status === 'sending', presence: r.presence, month: app.monthOf(r, c.now), changing: !!x, created_at: iso(r.created_at) }; }) };
  });

  // ---- changing what they show. It costs so much for each member, once; ones that were offline and now have to be signed in pay their first month with it
  const make = (q, u, o) => q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, target, presence, about, month_rate, created_at, paid_at, finished_at, told_at, done, key, renewal)
    VALUES ($1, $2, $3, 'presence', $4, $5, $6, $7, $8, $9, $10, $11, $12, $12, $13, $13, $14, $15, $16) RETURNING *`, ['ord_' + pick(ID, 12), u, platform, o.title, o.qty, o.total, o.status, o.target, JSON.stringify(o.presence), o.about, o.rate ?? null, o.now, o.finished || null, o.finished ? o.qty : 0, o.key || null, !!o.renewal]);
  const hand = (q, r, orders, now) => q('INSERT INTO jobs (order_id, todo, cents, created_at) VALUES ($1, $2, $3, $4)', [r.id, JSON.stringify({ presence: { orders: orders.map((x) => ({ order: x.id, target: x.target, members: x.done })), ...r.presence } }), Number(r.total_cents), now]);
  on(`POST /${platform}/orders/presence`, { body: { orders: which, presence: presenceOf, 'total_cents?': cents, 'key?': keyed } }, async (c) => {
    await take(c, 'order', c.user.id);
    const b = c.body, o = await write(c, async (q) => {
      const had = b.key && (await q.one('SELECT * FROM orders WHERE user_id = $1 AND key = $2', [c.user.id, b.key]));
      if (had) { if (had.type !== 'presence' || [...had.about].sort().join() !== [...b.orders].sort().join()) throw new Refused(409, 'key_used', 'That order was already sent, with something else in it. Reload the page and try again.'); return had; }
      const l = await q('SELECT * FROM orders WHERE user_id = $1 AND platform = $2 AND type = ANY($3) AND done > 0 AND id = ANY($4) ORDER BY num FOR UPDATE', [c.user.id, platform, MEMBERS, b.orders]);
      if (l.length < b.orders.length) throw new Refused(404, 'not_found', "One of those orders can't be found.");
      if (l.some((x) => x.status === 'queued' || x.status === 'sending')) throw new Refused(409, 'still_joining', 'Some of those members are still joining. You can change them once they are all in.');
      if ((await changing(q, c.user.id, b.orders)).length) throw new Refused(409, 'still_changing', 'Some of those are being changed already. Try again when that is done.');
      const P = await app.prices(q, platform), as = pricedAs(b.presence), n = l.reduce((s, x) => s + x.done, 0), fresh = as ? l.filter((x) => x.presence.show === 'offline') : [];
      const parts = ['presence', b.presence.text && 'presence_text', b.presence.hours && 'presence_hours'].filter(Boolean), total = forAll(P.each(parts), n) + fresh.reduce((s, x) => s + P.sent(as, x.done), 0), rate = as && (fresh.length || P.at(as) !== null) ? P.at(as) : null;
      if (b.total_cents !== undefined && b.total_cents !== total) throw new Refused(409, 'price_changed', `The price has changed. This order is ${dollars(total)} now.`);
      if (Number(c.user.balance_cents) < total) throw new Refused(402, 'insufficient_balance', 'Your balance is too low for this order.');
      const r = await make(q, c.user.id, { title: `New presence for ${many(n)}`, qty: n, total, status: 'queued', target: l.length === 1 ? l[0].target : null, presence: b.presence, about: l.map((x) => x.id), rate, now: c.now, key: b.key });
      await hand(q, r, l, c.now); c.later.push(...(await app.pay(q, c.user, r, c.now)));
      await audit(q, c, 'order_placed', { user: c.user.id, session: c.session.id, order: r.id, type: 'presence', quantity: n, cents: total, status: r.status });
      return r;
    });
    return c.made(app.orderView(o, Number(c.user.balance_cents), c.now));
  });
  // It is done, or as much of it as could be: what they show now, and from when it is paid for
  app.presenceDone = async (q, o, now) => {
    const as = pricedAs(o.presence), rate = o.month_rate === null ? null : Number(o.month_rate);
    for (const x of await q('SELECT * FROM orders WHERE id = ANY($1) ORDER BY num FOR UPDATE', [o.about])) {
      const off = x.presence.show === 'offline', month = rate === null ? null : Math.max(1, per100(rate, x.done));
      if (!as) await q('UPDATE orders SET presence = $2, month_to = NULL, month_cents = NULL, month_ends = false, month_asked_at = NULL WHERE id = $1', [x.id, JSON.stringify(o.presence)]);
      else if (off) await q("UPDATE orders SET presence = $2, month_to = $3::timestamptz + interval '1 month', month_cents = $4, month_ends = false, month_asked_at = NULL WHERE id = $1", [x.id, JSON.stringify(o.presence), now, month ?? 0]);
      else await q('UPDATE orders SET presence = $2, month_cents = CASE WHEN month_to IS NULL THEN NULL ELSE coalesce($3, month_cents) END WHERE id = $1', [x.id, JSON.stringify(o.presence), month]);
    }
  };

  // The accounts in the orders of a change that are in some other customer's too, where they show something else than this
  app.clashes = (q, o) => q(`SELECT DISTINCT s.order_id AS "order", a.uuid, a.username FROM sent_by s JOIN sent_by x ON x.account = s.account AND x.order_id <> s.order_id JOIN orders other ON other.id = x.order_id JOIN accounts a ON a.num = s.account
    WHERE s.order_id = ANY($1) AND other.type = ANY($2) AND other.user_id <> $3 AND other.presence IS DISTINCT FROM $4::jsonb ORDER BY 1, 3`, [o.about, MEMBERS, o.user_id, JSON.stringify(o.presence)]);
  // What the tool did about them: [{ order, out, in }], each account as { uuid | username }. Only in the orders this change is for
  app.swaps = async (q, o, list, now) => {
    let n = 0;
    for (const s of (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object' && x.out && x.in && o.about.includes(x.order)).slice(0, 10_000)) {
      const m = await q.one('SELECT * FROM orders WHERE id = $1', [s.order]); if (!(await app.didBy(q, m, [{ ...s.in, utc: new Date(now).toISOString() }], now))) continue; // one we don't have, or that is there already
      const name = typeof s.out.username === 'string' ? s.out.username.trim().toLowerCase() : null, uuid = /^[0-9a-f-]{36}$/i.test(s.out.uuid) ? s.out.uuid : null;
      n += (await q('DELETE FROM sent_by WHERE order_id = $1 AND account IN (SELECT num FROM accounts WHERE platform = $2 AND (uuid = $3::uuid OR ($3::uuid IS NULL AND lower(username) = $4))) RETURNING 1', [m.id, platform, uuid, name])).length;
    }
    return n;
  };

  // ---- another month
  // They go offline and stay in the server. It costs nothing, and it is an order like the others, so it can be seen
  const goOffline = async (q, o, now) => {
    const p = { show: 'offline' }; await q('UPDATE orders SET presence = $2, month_to = NULL, month_cents = NULL, month_ends = false, month_asked_at = NULL WHERE id = $1', [o.id, JSON.stringify(p)]);
    const r = await make(q, o.user_id, { title: `${many(o.done)} go offline`, qty: o.done, total: 0, status: 'queued', target: o.target, presence: p, about: [o.id], now }); await q('UPDATE orders SET told_at = $2 WHERE id = $1', [r.id, now]); await hand(q, r, [o], now);
  };
  app.memberRenew = async (q, o, go, now) => { if (go) await q('UPDATE orders SET month_ends = false WHERE id = $1', [o.id]); else if (o.month_to <= now) await goOffline(q, o, now); else await q('UPDATE orders SET month_ends = true WHERE id = $1', [o.id]); return q.one('SELECT * FROM orders WHERE id = $1', [o.id]); };
  // Takes the next month of each order whose is up. Run every hour (`sweep`, accounts.js)
  app.memberMonths = async (at) => {
    const did = { renewed: 0, waiting: 0, off: 0 }, c = { now: at, ip: null }, late = (t) => t && +at - +t >= GRACE;
    for (const { id, user_id } of await db.q('SELECT id, user_id FROM orders WHERE month_to <= $1 ORDER BY num', [at])) {
      const mail = await db.tx(async (q) => {
        const u = await hold(q, user_id), o = u && (await q.one('SELECT * FROM orders WHERE id = $1 AND month_to <= $2 FOR UPDATE', [id, at])); if (!o || (await changing(q, user_id, [id])).length) return [];
        const away = !!(u.suspended_at || u.deletes_at), letters = u.mail_orders && !away, who = `${many(o.done)} in ${o.target}`, total = Number(o.month_cents), has = Number(u.balance_cents), poor = has < total;
        if (o.month_ends || (away ? late(o.month_to) : poor && late(o.month_asked_at))) { await goOffline(q, o, at); did.off++; return letters && !o.month_ends ? [() => send(u.email, letter.membersOver({ who }))] : []; }
        if (away) return [];
        if (poor) { did.waiting++; if (o.month_asked_at) return []; await q('UPDATE orders SET month_asked_at = $2 WHERE id = $1', [id, at]); return letters ? [() => send(u.email, letter.membersWait({ who, total: dollars(total), has: dollars(has), by: new Date(+at + GRACE) }))] : []; }
        const r = await make(q, u.id, { title: `Another month for ${many(o.done)}`, qty: o.done, total, status: 'done', target: o.target, presence: o.presence, about: [id], now: at, finished: at, renewal: true });
        const { next } = await q.one("UPDATE orders SET month_to = CASE WHEN month_to > $2::timestamptz - interval '1 day' THEN month_to ELSE $2::timestamptz END + interval '1 month', month_asked_at = NULL WHERE id = $1 RETURNING month_to AS next", [id, at]);
        const mails = await app.pay(q, u, r, at); did.renewed++; await audit(q, c, 'members_renewed', { user: u.id, order: r.id, quantity: o.done, cents: total });
        return [...mails, ...(letters ? [() => send(u.email, letter.membersRenewed({ id, who, total: dollars(total), next }))] : [])];
      });
      for (const f of mail) f();
    }
    return did;
  };
}
