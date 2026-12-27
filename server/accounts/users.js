// The admin panel's customer management: the list of everyone, one person in full, their orders and balance
// changes, and the three things an admin can do to them — credit or charge a balance, suspend, and restore.
//
// Every route needs an admin (app.requireAdmin, from admin.js). The person acted on is never the admin making the
// request: `load` reads the target by the id in the path. A balance can't be pushed below zero, and an admin can't
// be suspended. Suspension logs the person out everywhere at once; the gate in accounts.js keeps them out after.
import { Refused, wrong, text } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';

const PER = 25;        // users a page
const HPER = 20;       // history rows a page
const SORTS = { newest: 'u.created_at DESC', active: 'la.t DESC NULLS LAST, u.created_at DESC', spent: 'o.spent DESC NULLS LAST, u.created_at DESC', orders: 'o.cnt DESC NULLS LAST, u.created_at DESC', balance: 'u.balance_cents DESC, u.created_at DESC' };
const SHOW = { admins: 'u.is_admin', suspended: 'u.suspended_at IS NOT NULL' }; // anything else is everyone
// What orders came to: only the ones that were paid for, without what was given back.
const SPENT = 'coalesce(sum(total_cents - coalesce(refunded_cents, 0)) FILTER (WHERE paid_at IS NOT NULL), 0)::bigint';
const MAX_ADJUST = 1_000_000_00;   // a single credit or charge is at most $1,000,000

// A signed amount of cents: a whole number, not zero, within range. Positive credits, negative charges.
const money = (v, name) => {
  if (typeof v !== 'number' || !Number.isInteger(v)) throw wrong(`"${name}" must be a whole number of cents.`);
  if (v === 0) throw wrong('Enter an amount.');
  if (v < -MAX_ADJUST || v > MAX_ADJUST) throw wrong('That amount is too large.');
  return v;
};

export function usersRoutes(app) {
  const { on, db, audit, requireAdmin, ID } = app;

  const badId = (id) => !/^usr_[A-Za-z0-9]{6,12}$/.test(id);
  const load = async (id) => {
    if (badId(id)) throw new Refused(404, 'not_found', "This user can't be found.");
    const u = await db.q.one('SELECT * FROM users WHERE id = $1', [id]);
    if (!u) throw new Refused(404, 'not_found', "This user can't be found.");
    return u;
  };
  const page = (sp) => Math.max(1, Math.min(100000, parseInt(sp.get('page'), 10) || 1));

  // One person in full, as the user page shows them. Spent and the order count are real reads from `orders`
  // (empty until the Buy flow), the balance is the column, and the logins are the ways they can get in.
  const view = async (u) => {
    const agg = await db.q.one(`SELECT ${SPENT} AS spent, count(*)::int AS n FROM orders WHERE user_id = $1`, [u.id]);
    const la = await db.q.one('SELECT max(last_active_at) AS t FROM sessions WHERE user_id = $1', [u.id]);
    const oa = await db.q('SELECT provider FROM logins WHERE user_id = $1 ORDER BY provider', [u.id]);
    const logins = [...(u.password_hash ? ['Password'] : []), ...oa.map((l) => (l.provider === 'google' ? 'Google' : 'Discord'))];
    return {
      id: u.id, username: u.username, email: u.email || null, picture: u.picture,
      balance_cents: Number(u.balance_cents), spent_cents: Number(agg.spent), orders: agg.n,
      created_at: iso(u.created_at), last_active_at: iso(la && la.t),
      logins, two_step: !!u.two_step_secret, admin: !!u.is_admin,
      suspended: u.suspended_at ? { at: iso(u.suspended_at), by: u.suspended_by || null, note: u.suspend_note || null } : null,
    };
  };

  // ---- the list ----
  // Search is over username and email, both kept lowercased. `show` narrows it to admins or suspended people, and `counts`
  // says how many the search finds of each. Paged, so
  // the per-row totals are only ever worked out for the few on the page in view.
  on('GET /admin/users', {}, async (c) => {
    requireAdmin(c);
    const sp = c.url.searchParams;
    const raw = (sp.get('q') || '').trim().slice(0, 100);
    const own = (o, k) => (Object.hasOwn(o, k || '') ? o[k] : ''), order = own(SORTS, sp.get('sort')) || SORTS.newest, only = own(SHOW, sp.get('show'));
    const p = page(sp);
    const where = raw ? 'WHERE (u.username_key LIKE $1 OR u.email_key LIKE $1)' : '';
    const args = raw ? ['%' + raw.toLowerCase().replace(/[%_\\]/g, '\\$&') + '%'] : [];
    const counts = await db.q.one(`SELECT count(*)::int AS all, count(*) FILTER (WHERE ${SHOW.admins})::int AS admins, count(*) FILTER (WHERE ${SHOW.suspended})::int AS suspended FROM users u ${where}`, args);
    const rows = await db.q(
      `SELECT u.id, u.username, u.email, u.picture, u.balance_cents, u.suspended_at, u.is_admin, u.two_step_secret IS NOT NULL AS two_step,
              coalesce(o.spent, 0)::bigint AS spent, coalesce(o.cnt, 0)::int AS orders, la.t AS last_active_at
       FROM users u
       LEFT JOIN (SELECT user_id, ${SPENT} AS spent, count(*) AS cnt FROM orders GROUP BY user_id) o ON o.user_id = u.id
       LEFT JOIN (SELECT user_id, max(last_active_at) AS t FROM sessions GROUP BY user_id) la ON la.user_id = u.id
       ${where}${only && (where ? ' AND ' : 'WHERE ') + only}
       ORDER BY ${order}
       LIMIT ${PER} OFFSET ${(p - 1) * PER}`, args);
    return {
      total: counts[only ? sp.get('show') : 'all'], counts, page: p, per_page: PER,
      users: rows.map((r) => ({
        id: r.id, username: r.username, email: r.email || null, picture: r.picture,
        balance_cents: Number(r.balance_cents), spent_cents: Number(r.spent), orders: r.orders,
        suspended: !!r.suspended_at, admin: r.is_admin, two_step: r.two_step, last_active_at: iso(r.last_active_at),
      })),
    };
  });

  // ---- one person ----
  on('GET /admin/users/:id', {}, async (c) => { requireAdmin(c); return view(await load(c.params.id)); });

  // Their orders, newest first.
  on('GET /admin/users/:id/orders', {}, async (c) => {
    requireAdmin(c); const u = await load(c.params.id); const p = page(c.url.searchParams);
    const total = (await db.q.one('SELECT count(*)::int AS n FROM orders WHERE user_id = $1', [u.id])).n;
    const rows = await db.q(`SELECT platform, title, CASE WHEN paid_at IS NOT NULL THEN total_cents END AS total_cents, status, location, created_at FROM orders WHERE user_id = $1 ORDER BY num DESC LIMIT ${HPER} OFFSET ${(p - 1) * HPER}`, [u.id]);
    return { page: p, per_page: HPER, total, orders: rows.map((r) => ({ platform: r.platform, title: r.title, total_cents: r.total_cents === null ? null : Number(r.total_cents), status: r.status, location: r.location || null, created_at: iso(r.created_at) })) };
  });

  // What has moved their balance, newest first.
  on('GET /admin/users/:id/changes', {}, async (c) => {
    requireAdmin(c); const u = await load(c.params.id); const p = page(c.url.searchParams);
    const total = (await db.q.one('SELECT count(*)::int AS n FROM balance_changes WHERE user_id = $1', [u.id])).n;
    const rows = await db.q(`SELECT cents, title, note, created_at FROM balance_changes WHERE user_id = $1 ORDER BY created_at DESC, id DESC LIMIT ${HPER} OFFSET ${(p - 1) * HPER}`, [u.id]);
    return { page: p, per_page: HPER, total, changes: rows.map((r) => ({ title: r.title, note: r.note || null, cents: Number(r.cents), created_at: iso(r.created_at) })) };
  });

  // ---- credit or charge a balance ----
  // The amount is signed: the page sends a negative to take money off. The charge that would take someone below
  // zero is refused, not clamped, and the whole move — the balance and the record of it — is one step.
  on('POST /admin/users/:id/balance', { body: { cents: money, 'note?': text(200) } }, async (c) => {
    requireAdmin(c);
    const u = await load(c.params.id);
    const delta = c.body.cents, note = (c.body.note || '').trim() || null;
    const updated = await db.tx(async (q) => {
      const row = await q.one('UPDATE users SET balance_cents = balance_cents + $2 WHERE id = $1 AND balance_cents + $2 >= 0 RETURNING *', [u.id, delta]);
      if (!row) throw new Refused(409, 'insufficient', `They only have ${(Number(u.balance_cents) / 100).toFixed(2)} to take off.`);
      await q('INSERT INTO balance_changes (id, user_id, cents, title, note, by_admin, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        ['bch_' + pick(ID, 12), u.id, delta, delta > 0 ? 'Admin credit' : 'Admin charge', note, c.user.username, c.now]);
      await audit(q, c, 'balance_changed', { user: u.id, admin: c.user.id, session: c.session.id, cents: delta });
      return row;
    });
    return view(updated);
  });

  // ---- suspend / restore ----
  // An admin can't be suspended — remove their admin access first. Suspending logs them out everywhere at once; the
  // gate in accounts.js then turns away anything their cookie tries, even if they log back in, until an admin restores.
  on('POST /admin/users/:id/suspend', { body: { 'note?': text(200) } }, async (c) => {
    requireAdmin(c);
    const u = await load(c.params.id);
    if (u.is_admin) throw new Refused(409, 'is_admin', "You can't suspend an admin. Remove their admin access first.");
    const note = (c.body.note || '').trim() || null;
    const updated = await db.tx(async (q) => {
      const row = await q.one('UPDATE users SET suspended_at = $2, suspended_by = $3, suspend_note = $4 WHERE id = $1 RETURNING *', [u.id, c.now, c.user.username, note]);
      await q('DELETE FROM sessions WHERE user_id = $1', [u.id]);
      await q('DELETE FROM pending_logins WHERE user_id = $1', [u.id]);
      await audit(q, c, 'user_suspended', { user: u.id, admin: c.user.id, session: c.session.id });
      return row;
    });
    return view(updated);
  });

  on('POST /admin/users/:id/restore', {}, async (c) => {
    requireAdmin(c);
    const u = await load(c.params.id);
    const row = await db.q.one('UPDATE users SET suspended_at = NULL, suspended_by = NULL, suspend_note = NULL WHERE id = $1 RETURNING *', [u.id]);
    await audit(db.q, c, 'user_restored', { user: u.id, admin: c.user.id, session: c.session.id });
    return view(row);
  });
}
