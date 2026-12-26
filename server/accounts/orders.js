// Orders: buying accounts, waiting for ones that have run out, and the files of what was bought.
//
// Buying is one transaction. It holds the person's row, so two orders of theirs are taken one after the other; then it
// writes the order, takes the accounts out of the pool, and takes the money. Anything that goes wrong on the way leaves
// all of it as it was: there is no order without its accounts, and no payment without its order.
//
// The page sends a `key` with each order, made once and sent again if the answer never came. A key we have seen gives
// back the order it made, so a dropped connection can't buy something twice (the database keeps the keys apart too).
import { Refused, wrong, bool } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';
import { nameOf } from './countries.js';
import { EXTRAS, LIMITS, dollars, quote } from './prices.js';

const HOUR = 3_600_000, WAIT = 48 * HOUR, MOST_WAITING = 20; // orders one person can have on the waitlist
const TYPES = ['accounts', 'followers', 'friend_requests', 'game_likes', 'customize'];
const STATES = ['queued', 'sending', 'delivered', 'sent', 'done', 'failed', 'waitlist', 'cancelled'], ACTIVE = ['queued', 'sending', 'waitlist'];
const MOST_LISTED = 50_000;

// ---- what an order may say
const only = (v, name, keys) => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !keys.includes(k))) throw wrong(`"${name}" is not valid.`); return v; };
const howMany = (v) => { const [low, high] = LIMITS.accounts; if (!Number.isInteger(v) || v < low || v > high) throw wrong(`Order between ${low} and ${high.toLocaleString('en-US')} accounts at a time.`, 'bad_quantity'); return v; };
const where = (v, name) => {
  if (v === null) return null; only(v, name, ['country_code', 'city']);
  if (typeof v.country_code !== 'string' || !/^[a-z]{2}$/.test(v.country_code)) throw wrong(`"${name}" is not valid.`);
  if (v.city !== null && v.city !== undefined && (typeof v.city !== 'string' || !v.city || v.city.length > 80 || /[\u0000-\u001f\u007f]/.test(v.city) || !v.city.isWellFormed())) throw wrong(`"${name}" is not valid.`);
  return { country_code: v.country_code, country: nameOf(v.country_code), city: v.city || null };
};
const extrasOf = (v, name) => { only(v, name, EXTRAS); for (const k in v) bool(v[k], name); return EXTRAS.filter((k) => v[k]); };
const cents = (v, name) => { if (!Number.isSafeInteger(v) || v < 0) throw wrong(`"${name}" is not valid.`); return v; };
const keyed = (v, name) => { if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) throw wrong(`"${name}" is not valid.`); return v; };

export function orderRoutes(app) {
  const { on, db, take, audit, send, letter, write, hold, ID } = app;
  const poor = () => new Refused(402, 'insufficient_balance', 'Your balance is too low for this order.');
  const out = () => new Refused(409, 'out_of_stock', 'There are fewer accounts left there than that now.');
  const gone = () => new Refused(404, 'not_found', "That order can't be found.");
  const placeName = (l) => (l ? [l.city, l.country].filter(Boolean).join(', ') : 'any location');

  // ---- an order as its owner sees it. `balance` is theirs now, for one that is waiting for money
  const view = (r, balance = null) => {
    const total = Number(r.total_cents), short = r.status === 'waitlist' && r.asked_at && balance !== null ? total - balance : 0;
    return {
      id: r.id, type: r.type, title: r.title, location: r.location || null, note: null, status: r.status, progress: null, created_at: iso(r.created_at),
      downloadable: r.type === 'accounts' && r.status === 'delivered', cancellable: r.status === 'waitlist',
      target: null, quantity: r.qty, spread: null, finishes_at: null, finished_at: iso(r.finished_at), fill_by: iso(r.fill_by),
      includes: r.includes && r.includes.length ? r.includes : null, total_cents: total, refunded_cents: r.refunded_cents === null ? null : Number(r.refunded_cents),
      message: short > 0 ? `We had these ready, but your balance was too low. Add ${dollars(short)} and we'll try again until the 48 hours are up.` : r.message,
    };
  };
  const balanceOf = (c) => Number(c.user.balance_cents);
  // One of theirs, or not found: whether somebody else's exists is not said.
  const mine = async (c, q = db.q, more = '') => { const r = /^ord_[A-Za-z0-9]{6,16}$/.test(c.params.id) && (await q.one(`SELECT * FROM orders WHERE id = $2 AND user_id = $1 ${more}`, [c.user.id, c.params.id])); if (!r) throw gone(); return r; };
  // For the settings page and the copy of everything
  app.activeOrders = async (userId) => (await db.q.one('SELECT count(*)::int AS n FROM orders WHERE user_id = $1 AND status = ANY($2)', [userId, ACTIVE])).n;
  app.ordersAll = async (userId) => (await db.q(`SELECT * FROM orders WHERE user_id = $1 ORDER BY num DESC LIMIT ${MOST_LISTED}`, [userId])).map((r) => view(r));
  app.balanceAll = async (userId) => (await db.q(`SELECT cents, title, note, order_id, created_at FROM balance_changes WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT ${MOST_LISTED}`, [userId])).map((r) => ({ at: iso(r.created_at), cents: Number(r.cents), title: r.title, note: r.note, order: r.order_id }));

  // ---- the two halves of a sale, for buying now and for filling an order that waited. Both hold the person's row
  // Takes the money for an order, once. `u` is the row as it is held. Gives the emails to send when it is all done.
  const pay = async (q, u, o, now) => {
    const total = Number(o.total_cents), left = await q.one('UPDATE users SET balance_cents = balance_cents - $2 WHERE id = $1 AND balance_cents >= $2 RETURNING balance_cents', [u.id, total]);
    if (!left) throw poor();
    await q('INSERT INTO balance_changes (id, user_id, cents, title, note, order_id, created_at) VALUES ($1, $2, $3, $4, $5, $5, $6)', ['bch_' + pick(ID, 12), u.id, -total, o.title, o.id, now]);
    // once, as it goes below the amount they chose, and not on every order after
    const has = Number(left.balance_cents), low = u.mail_low_balance_cents;
    u.balance_cents = left.balance_cents;
    return u.mail_low_balance && has < low && has + total >= low ? [() => send(u.email, letter.lowBalance({ has: dollars(has), low: dollars(low) }))] : [];
  };
  const theirs = (o) => ({ country: o.location ? o.location.country_code : null, city: o.location ? o.location.city : null, quantity: o.qty, order: o.id });
  const told = (o) => ({ id: o.id, title: o.title, place: placeName(o.location), total: dollars(Number(o.total_cents)) });

  // How many are ready in each place, and whether it is a place we have ever had.
  const stock = async (q) => {
    const at = new Map(); let any = 0; const add = (k, n) => at.set(k, (at.get(k) || 0) + n);
    for (const r of await q("SELECT cc, city, n FROM stock_counts WHERE platform = 'roblox'")) { any += r.n; if (r.cc) { add(r.cc, r.n); if (r.city) add(r.cc + ' ' + r.city, r.n); } }
    return (l) => (l ? at.get(l.city ? l.country_code + ' ' + l.city : l.country_code) : any);
  };

  // ---- buying
  on('POST /roblox/orders/accounts', { body: { quantity: howMany, location: where, 'profile?': extrasOf, 'waitlist?': bool, 'total_cents?': cents, 'key?': keyed } }, async (c) => {
    await take(c, 'order', c.user.id);
    const b = c.body, l = b.location, extras = b.profile || [], total = quote({ quantity: b.quantity, country: l && l.country_code, city: l && l.city, extras });
    const title = `${b.quantity.toLocaleString('en-US')} accounts`;
    // 'now' takes what nobody else is holding, 'turn' waits for whoever is, and 'later' joins the waitlist
    let crowded = false;
    const place = (how) => write(c, async (q) => {
      const waiting = how === 'later';
      const had = b.key && (await q.one('SELECT * FROM orders WHERE user_id = $1 AND key = $2', [c.user.id, b.key]));
      if (had) {
        if (had.qty !== b.quantity || JSON.stringify(where(had.location && { country_code: had.location.country_code, city: had.location.city }, 'location')) !== JSON.stringify(l) || (had.includes || []).join() !== extras.join()) throw new Refused(409, 'key_used', 'That order was already sent, with something else in it. Reload the page and try again.');
        return had;
      }
      if (total === null) throw new Refused(409, 'not_for_sale', "Changes to an account's profile aren't open yet. Leave them out and buy the accounts as they are.");
      if (b.total_cents !== undefined && b.total_cents !== total) throw new Refused(409, 'price_changed', `The price has changed. This order is ${dollars(total)} now.`);
      const ready = (await stock(q))(l);
      if (ready === undefined) throw new Refused(400, 'bad_place', "We don't have accounts there.");
      crowded = !waiting && ready >= b.quantity; if (!waiting && !crowded) throw out();
      if (!waiting && balanceOf(c) < total) throw poor();
      if (waiting && (await q.one("SELECT count(*)::int AS n FROM orders WHERE user_id = $1 AND status = 'waitlist'", [c.user.id])).n >= MOST_WAITING) throw new Refused(409, 'too_many_waiting', `You have ${MOST_WAITING} orders on the waitlist, which is the most you can have. Cancel one first.`);
      const o = await q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, location, includes, created_at, paid_at, finished_at, fill_by, key)
        VALUES ($1, $2, 'roblox', 'accounts', $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12) RETURNING *`,
      ['ord_' + pick(ID, 12), c.user.id, title, b.quantity, total, waiting ? 'waitlist' : 'delivered', l && JSON.stringify(l), extras.length ? extras : null, c.now, waiting ? null : c.now, waiting ? new Date(+c.now + WAIT) : null, b.key || null]);
      await audit(q, c, 'order_placed', { user: c.user.id, session: c.session.id, order: o.id, type: o.type, quantity: o.qty, cents: total, status: o.status });
      if (waiting) return o;
      await app.handOver(q, c.user.id, { ...theirs(o), wait: how === 'turn' }, c.now);
      const mail = await pay(q, c.user, o, c.now), u = c.user;
      c.later.push(...mail); if (u.mail_orders) c.later.push(() => send(u.email, letter.delivered(told(o))));
      return o;
    });
    const ranOut = (e) => e instanceof Refused && e.code === 'out_of_stock';
    const sold = () => place('now').catch((e) => { if (!ranOut(e) || !crowded) throw e; return place('turn'); });
    const o = await sold().catch((e) => {
      if (e && e.code === '55P03') throw new Refused(409, 'busy', 'A lot of people are buying these right now. Try that once more.'); // the wait was too long
      if (!ranOut(e) || !b.waitlist) throw e; return place('later');
    });
    return c.made(view(o, balanceOf(c)));
  });

  // Only one that is still waiting can be cancelled. Cancelling it twice is cancelling it once.
  on('POST /orders/:id/cancel', {}, async (c) => {
    const o = await write(c, async (q) => {
      const was = await mine(c, q, 'FOR UPDATE');
      if (was.status === 'cancelled') return was;
      if (was.status !== 'waitlist') throw new Refused(409, 'too_late', 'This order has just been filled, so it can no longer be cancelled.');
      await audit(q, c, 'order_cancelled', { user: c.user.id, session: c.session.id, order: was.id });
      return q.one("UPDATE orders SET status = 'cancelled', finished_at = $2, message = $3 WHERE id = $1 RETURNING *", [was.id, c.now, "You cancelled this order. You weren't charged."]);
    });
    return view(o);
  });

  // ---- the waitlist. Whoever has waited longest goes first, and an order is filled whole or not at all: one that can't
  // be filled yet is passed over, and keeps its place. Run this every minute (index.js does): not after each upload,
  // because a big file arrives in pieces, and a large order at the front would lose each piece to the small ones behind it.
  let filling = null;
  app.fill = (at) => (filling = filling || fillAll(at).finally(() => { filling = null; }));
  async function fillAll(at) {
    const done = { filled: 0, asked: 0, cancelled: 0 }, c = { now: at, ip: null };
    // held: the person first, as everywhere, then the order, if it is still waiting
    const each = (r, fn) => db.tx(async (q) => { const u = await hold(q, r.user_id), o = u && (await q.one("SELECT * FROM orders WHERE id = $1 AND status = 'waitlist' FOR UPDATE", [r.id])); return o ? fn(q, u, o) : null; });
    let left = await stock(db.q);
    // someone who is suspended, or whose account is about to be deleted, isn't sold anything
    for (const r of await db.q(`SELECT o.id, o.user_id, o.qty, o.location, o.total_cents, o.asked_at, u.balance_cents FROM orders o JOIN users u ON u.id = o.user_id
        WHERE o.status = 'waitlist' AND o.fill_by > $1 AND u.suspended_at IS NULL AND u.deletes_at IS NULL ORDER BY o.num LIMIT 20000`, [at])) {
      if (!((left(r.location) || 0) >= r.qty)) continue;
      let short = Number(r.balance_cents) < Number(r.total_cents);
      if (!short) {
        try {
          const mail = await each(r, async (q, u, o) => {
            if (u.suspended_at || u.deletes_at) return null;
            await app.handOver(q, u.id, theirs(o), at); const m = await pay(q, u, o, at);
            await q("UPDATE orders SET status = 'delivered', paid_at = $2, finished_at = $2 WHERE id = $1", [o.id, at]);
            await audit(q, c, 'order_filled', { user: u.id, order: o.id, quantity: o.qty, cents: Number(o.total_cents) });
            return [...m, ...(u.mail_waitlist ? [() => send(u.email, letter.filled(told(o)))] : [])];
          });
          if (mail) { done.filled++; for (const f of mail) f(); left = await stock(db.q); }
        } catch (e) { if (!(e instanceof Refused)) throw e; short = e.code === 'insufficient_balance'; } // someone else was quicker, or an order of theirs before this one took the money
      }
      if (!short || r.asked_at) continue;
      const mail = await each(r, async (q, u, o) => { await q('UPDATE orders SET asked_at = $2 WHERE id = $1', [o.id, at]); return [u, o]; });
      if (mail) { const [u, o] = mail, has = Number(u.balance_cents); done.asked++; if (u.mail_waitlist) send(u.email, letter.waitingForFunds({ ...told(o), has: dollars(has), more: dollars(Number(o.total_cents) - has), by: o.fill_by })); }
    }
    for (const r of await db.q("SELECT id, user_id FROM orders WHERE status = 'waitlist' AND fill_by <= $1 ORDER BY num LIMIT 20000", [at])) {
      const mail = await each(r, async (q, u, o) => {
        const why = o.asked_at ? "We had these ready, but your balance was too low, and the 48 hours are up. You weren't charged." : "These didn't come into stock within 48 hours. You weren't charged.";
        await q("UPDATE orders SET status = 'cancelled', finished_at = $2, message = $3 WHERE id = $1", [o.id, at, why]);
        await audit(q, c, 'order_ran_out', { user: u.id, order: o.id });
        return [u, o, why];
      });
      if (mail) { const [u, o, why] = mail; done.cancelled++; if (u.mail_waitlist) send(u.email, letter.ranOut({ ...told(o), why })); }
    }
    return done;
  }

  // ---- reading them back
  const int = (c, name, least, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(least, v)) : or; };
  on('GET /orders', {}, async (c) => {
    const sp = c.url.searchParams, args = [c.user.id], w = ['user_id = $1'], page = int(c, 'page', 1, 100_000, 1), per = int(c, 'per_page', 1, 100, 50);
    if (TYPES.includes(sp.get('type'))) { args.push(sp.get('type')); w.push(`type = $${args.length}`); }
    const st = sp.get('status'), of = st === 'active' ? ACTIVE : STATES.includes(st) ? [st] : null; if (of) { args.push(of); w.push(`status = ANY($${args.length})`); }
    const { n } = await db.q.one(`SELECT count(*)::int AS n FROM orders WHERE ${w.join(' AND ')}`, args);
    const rows = n ? await db.q(`SELECT * FROM orders WHERE ${w.join(' AND ')} ORDER BY num DESC LIMIT ${per} OFFSET ${(page - 1) * per}`, args) : [];
    return { total: n, orders: rows.map((r) => view(r, balanceOf(c))) };
  });
  on('GET /orders/export', {}, async (c) => {
    if (![null, 'csv'].includes(c.url.searchParams.get('format'))) throw new Refused(400, 'bad_format', 'The order list is a CSV.');
    await take(c, 'ownedFile', c.user.id);
    const head = ['order', 'date', 'type', 'title', 'status', 'city', 'country', 'quantity', 'total', 'refunded', 'finished'], usd = (v) => (v === null ? '' : (v / 100).toFixed(2));
    const rows = (await app.ordersAll(c.user.id)).map((o) => [o.id, o.created_at, o.type, o.title, o.status, o.location && o.location.city, o.location && o.location.country, o.quantity, usd(['waitlist', 'cancelled'].includes(o.status) && o.refunded_cents === null ? null : o.total_cents), usd(o.refunded_cents), o.finished_at]);
    return c.file(Buffer.from(app.csv([head, ...rows]), 'utf8'), 'text/csv; charset=utf-8', 'orders.csv');
  });
  on('GET /orders/:id', {}, async (c) => view(await mine(c), balanceOf(c)));
  on('GET /orders/:id/accounts', {}, async (c) => { const o = await mine(c), page = int(c, 'page', 1, 100_000, 1), per = int(c, 'per_page', 1, 100, 8); return { page, per_page: per, ...(await app.ownedIn(c.user.id, o.id, per, (page - 1) * per)) }; });
  on('GET /orders/:id/cookies', {}, async (c) => {
    const o = await mine(c); if (o.type !== 'accounts' || o.status !== 'delivered') throw new Refused(409, 'not_ready', 'This order has no accounts to download.');
    return app.cookiesOf(c, o.id);
  });
}
