// Orders: buying accounts, waiting for ones that have run out, changing ones they have, and the files of what was bought.
//
// Buying is one transaction. It holds the person's row, so two orders of theirs are taken one after the other; then it
// writes the order, takes the accounts out of the pool, and takes the money. Anything that goes wrong on the way leaves
// all of it as it was: there is no order without its accounts, and no payment without its order.
//
// The page sends a `key` with each order, made once and sent again if the answer never came. A key we have seen gives
// back the order it made, so a dropped connection can't buy something twice (the database keeps the keys apart too).
import { Refused, wrong, bool, text } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';
import { nameOf } from './countries.js';
import { EXTRAS, LIMITS, MONTHLY, PLATFORMS, SENDS, SENT, dollars, forAll } from './prices.js';
import { MEMBERS, STARTS } from './members.js';

const HOUR = 3_600_000, WAIT = 48 * HOUR;
const TYPES = ['accounts', ...SENDS, 'customize', 'presence'], DAY = 24 * HOUR, UNIT = { followers: 'followers', friend_requests: 'friend requests', game_likes: 'game likes', online_members: 'online members', offline_members: 'offline members', dynamic_members: 'dynamic members', likes: 'likes', comments: 'comments', views: 'views' }, ON = { game_likes: 'on place ', likes: 'on ', comments: 'on ', views: 'on ' }, SPREAD = { '1d': 1, '3d': 3, '7d': 7, '30d': 30 };
const STATES = ['queued', 'sending', 'delivered', 'sent', 'done', 'failed', 'waitlist', 'cancelled'], ACTIVE = ['queued', 'sending', 'waitlist'];
const MOST_LISTED = 50_000, MOST_CHANGED = 50_000; // accounts customized in one order

// ---- what an order may say
const only = (v, name, keys) => { if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).some((k) => !keys.includes(k))) throw wrong(`"${name}" is not valid.`); return v; };
const howMany = (what, unit) => (v) => { const [low, high] = LIMITS[what]; if (!Number.isInteger(v) || v < low || v > high) throw wrong(`Order between ${low} and ${high.toLocaleString('en-US')} ${unit} at a time.`, 'bad_quantity'); return v; };
const where = (v, name) => {
  if (v === null) return null; only(v, name, ['country_code', 'city']);
  if (typeof v.country_code !== 'string' || !/^[a-z]{2}$/.test(v.country_code)) throw wrong(`"${name}" is not valid.`);
  if (v.city !== null && v.city !== undefined && (typeof v.city !== 'string' || !v.city || v.city.length > 80 || /[\u0000-\u001f\u007f]/.test(v.city) || !v.city.isWellFormed())) throw wrong(`"${name}" is not valid.`);
  return { country_code: v.country_code, country: nameOf(v.country_code), city: v.city || null };
};
const extrasOf = (v, name) => { only(v, name, EXTRAS); for (const k in v) bool(v[k], name); return EXTRAS.filter((k) => v[k]); };
const accIds = (v, name) => { if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !/^acc_[A-Za-z0-9]{6,16}$/.test(x))) throw wrong(`"${name}" is not valid.`); return [...new Set(v)]; };
const orderId = (v, name) => { if (typeof v !== 'string' || !/^ord_[A-Za-z0-9]{6,16}$/.test(v)) throw wrong(`"${name}" is not valid.`); return v; };
const avatarOf = (v, name) => { if (v !== 'keep' && v !== 'randomize') throw wrong(`"${name}" is not valid.`); return v; };
const nameOfAll = (v, name) => { only(v, name, ['mode', 'value']); if (!['keep', 'randomize', 'set'].includes(v.mode)) throw wrong(`"${name}" is not valid.`); return { mode: v.mode, value: v.mode === 'set' ? text(20, { least: 3 })(v.value, name) : null }; };
const bioOf = (v) => { if (v === null) return null; if (typeof v !== 'string' || !v.trim() || [...v].length > 1000 || !v.isWellFormed() || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(v)) throw wrong('A bio is up to 1,000 characters.', 'bad_bio'); return v.trim(); };
// Who or what something is sent to, as short as it can be written: a username, a place ID, or what is in a link. The platform is
// never asked whether it exists: the tool that sends it finds out, and what can't be sent is paid back.
const whom = (v) => { const t = typeof v === 'string' ? v.trim().replace(/^@/, '') : '', m = /^(?:https?:\/\/)?(?:www\.|web\.)?roblox\.com\/(?:[a-z]{2}\/)?users\/(\d{1,19})(?:[/?#].*)?$/i.exec(t); if (m) return `roblox.com/users/${m[1]}`; if (!/^[A-Za-z0-9_]{3,20}$/.test(t)) throw wrong("That isn't a Roblox username or a link to a profile.", 'bad_target'); return t; };
const game = (v) => { const t = typeof v === 'string' ? v.trim() : '', m = /^(?:https?:\/\/)?(?:www\.|web\.)?roblox\.com\/(?:[a-z]{2}\/)?games\/(\d{1,19})(?:[/?#].*)?$/i.exec(t) || /^(\d{1,19})$/.exec(t); if (!m) throw wrong("That isn't a Roblox game link or a place ID.", 'bad_target'); return m[1]; };
const invite = (v) => { const m = /^(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|(?:ptb\.|canary\.)?discord(?:app)?\.com\/invite)\/([A-Za-z0-9-]{2,32})(?:[/?#].*)?$/i.exec(typeof v === 'string' ? v.trim() : ''); if (!m) throw wrong("That isn't an invite link to a Discord server.", 'bad_target'); return 'discord.gg/' + m[1]; };
const IG = '^(?:https?:\\/\\/)?(?:www\\.|m\\.)?instagram\\.com\\/';
const insta = (v) => { const t = typeof v === 'string' ? v.trim() : '', m = new RegExp(IG + '([A-Za-z0-9._]{1,30})\\/?(?:[?#].*)?$', 'i').exec(t) || /^@?([A-Za-z0-9._]{1,30})$/.exec(t); if (!m || /^(p|reel|reels|tv|explore|stories|accounts)$/i.test(m[1])) throw wrong("That isn't an Instagram username or a link to a profile.", 'bad_target'); return m[1]; };
const post = (v) => { const m = new RegExp(IG + '(?:[A-Za-z0-9._]{1,30}\\/)?(p|reels?|tv)\\/([A-Za-z0-9_-]{5,40})(?:[/?#].*)?$', 'i').exec(typeof v === 'string' ? v.trim() : ''); if (!m) throw wrong("That isn't a link to an Instagram post or reel.", 'bad_target'); return `instagram.com/${/^reel/i.test(m[1]) ? 'reel' : m[1].toLowerCase()}/${m[2]}`; };
// What each action is sent to
const TO = { roblox: { followers: whom, friend_requests: whom, game_likes: game }, discord: { online_members: invite, offline_members: invite, dynamic_members: invite }, instagram: { likes: post, followers: insta, comments: post, views: post } };
const overDays = (v, name) => { if (typeof v !== 'string' || !Object.hasOwn(SPREAD, v)) throw wrong(`"${name}" is not valid.`); return SPREAD[v]; };
const cents = (v, name) => { if (!Number.isSafeInteger(v) || v < 0) throw wrong(`"${name}" is not valid.`); return v; };
const keyed = (v, name) => { if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{16,64}$/.test(v)) throw wrong(`"${name}" is not valid.`); return v; };

export function orderRoutes(app) {
  const { on, db, take, audit, send, letter, write, hold, ID } = app;
  const poor = () => new Refused(402, 'insufficient_balance', 'Your balance is too low for this order.');
  const out = () => new Refused(409, 'out_of_stock', 'There are fewer accounts left there than that now.');
  const otherOrder = () => new Refused(409, 'key_used', 'That order was already sent, with something else in it. Reload the page and try again.');
  const gone = () => new Refused(404, 'not_found', "That order can't be found.");
  const placeName = (l) => (l ? [l.city, l.country].filter(Boolean).join(', ') : 'any location');

  // ---- an order as its owner sees it. `balance` is theirs now, for one that is waiting for money
  const view = (r, balance = null, now = null) => {
    const total = Number(r.total_cents), waits = r.status === 'waitlist', short = waits && r.asked_at && balance !== null ? total - balance : 0, going = r.status === 'queued' || r.status === 'sending', n = (v) => v.toLocaleString('en-US');
    const ends = r.days && going ? new Date(+r.created_at + r.days * DAY) : null; // when it is running late, nothing is promised
    return {
      id: r.id, platform: r.platform, type: r.type, title: r.title, location: r.location || null, note: r.days && r.status === 'failed' ? r.message : null, status: r.status, progress: going ? { done: r.done + r.failed, total: r.qty } : r.days && r.done && r.failed ? { done: r.done, total: r.qty } : null, // over, and only part of it could be sent
      created_at: iso(r.created_at),
      downloadable: r.type === 'accounts' && r.status === 'delivered', cancellable: r.status === 'waitlist',
      target: r.target, quantity: r.qty, monthly_cents: r.renewal ? total : MEMBERS.includes(r.type) && MONTHLY[r.platform].includes(r.type) ? (r.month_cents === null ? total : Number(r.month_cents)) : r.rotate_each === null ? null : forAll(Number(r.rotate_each), r.qty), renewal: r.renewal, presence: r.presence || null, spread: r.days ? r.days + 'd' : null, finishes_at: ends && !(now && ends < now) ? iso(ends) : null, finished_at: iso(r.finished_at), fill_by: iso(r.fill_by),
      includes: r.includes && r.includes.length ? r.includes : null, total_cents: total, refunded_cents: r.refunded_cents === null ? null : Number(r.refunded_cents),
      message: short > 0 ? `We had these ready, but your balance was too low. Add ${dollars(short)} and we'll try again until the 48 hours are up.` : waits && r.done ? `${n(r.done)} of ${n(r.qty)} are set aside for you. You only pay once we have them all, or you can cancel.` : r.message,
    };
  };
  const balanceOf = (c) => Number(c.user.balance_cents);
  // One of theirs, or not found: whether somebody else's exists is not said.
  const mine = async (c, q = db.q, more = '') => { const r = /^ord_[A-Za-z0-9]{6,16}$/.test(c.params.id) && (await q.one(`SELECT * FROM orders WHERE id = $2 AND user_id = $1 ${more}`, [c.user.id, c.params.id])); if (!r) throw gone(); return r; };
  // For the settings page and the copy of everything
  app.activeOrders = async (userId) => (await db.q.one('SELECT count(*)::int AS n FROM orders WHERE user_id = $1 AND status = ANY($2)', [userId, ACTIVE])).n;
  app.orderedOn = async (userId) => (await db.q('SELECT DISTINCT platform FROM orders WHERE user_id = $1', [userId])).map((r) => r.platform);
  app.ordersAll = async (userId) => (await db.q(`SELECT * FROM orders WHERE user_id = $1 ORDER BY num DESC LIMIT ${MOST_LISTED}`, [userId])).map((r) => view(r));
  app.balanceAll = async (userId) => (await db.q(`SELECT cents, title, note, order_id, created_at FROM balance_changes WHERE user_id = $1 ORDER BY created_at DESC, id LIMIT ${MOST_LISTED}`, [userId])).map((r) => ({ at: iso(r.created_at), cents: Number(r.cents), title: r.title, note: r.note, order: r.order_id }));

  // ---- the two halves of a sale, for buying now and for filling an order that waited. Both hold the person's row
  // Takes the money for an order, once. `u` is the row as it is held. Gives the emails to send when it is all done.
  const pay = async (q, u, o, now) => {
    if (!Number(o.total_cents)) return [];
    const total = Number(o.total_cents), left = await q.one('UPDATE users SET balance_cents = balance_cents - $2 WHERE id = $1 AND balance_cents >= $2 RETURNING balance_cents', [u.id, total]);
    if (!left) throw poor();
    await q('INSERT INTO balance_changes (id, user_id, cents, title, note, order_id, created_at) VALUES ($1, $2, $3, $4, $5, $5, $6)', ['bch_' + pick(ID, 12), u.id, -total, o.title, o.id, now]);
    // once, as it goes below the amount they chose, and not on every order after
    const has = Number(left.balance_cents), low = u.mail_low_balance_cents;
    u.balance_cents = left.balance_cents;
    return u.mail_low_balance && has < low && has + total >= low ? [() => send(u.email, letter.lowBalance({ has: dollars(has), low: dollars(low) }))] : [];
  };
  app.pay = pay; app.orderView = view;
  const theirs = (o) => ({ platform: o.platform, country: o.location ? o.location.country_code : null, city: o.location ? o.location.city : null, quantity: o.qty, order: o.id });
  // What was to go on each account of an order that has just been delivered
  const extrasFor = (q, o, now) => o.includes && o.includes.length ? app.giveWork(q, { order: o.id, todo: Object.fromEntries(o.includes.filter((k) => k !== 'rotate').map((k) => [k, null])), rotate: o.rotate_each, cents: Number(o.each_cents || 0), now, from: 'accounts a WHERE a.order_id = $1', args: [o.id] }) : null;
  // Gives back what was set aside for an order that won't be having it
  const letGo = (q, id) => q("UPDATE accounts SET status = 'available', order_id = NULL WHERE order_id = $1 AND status = 'kept'", [id]);
  const told = (o) => ({ id: o.id, title: o.title, place: placeName(o.location), total: dollars(Number(o.total_cents)) });

  // How many of a platform's are ready in each place, and whether it is a place we have ever had.
  const stock = async (q, platform) => {
    const at = new Map(); let any = 0; const add = (k, n) => at.set(k, (at.get(k) || 0) + n);
    for (const r of await q('SELECT cc, city, n FROM stock_counts WHERE platform = $1', [platform])) { any += r.n; if (r.cc) { add(r.cc, r.n); if (r.city) add(r.cc + ' ' + r.city, r.n); } }
    return (l) => (l ? at.get(l.city ? l.country_code + ' ' + l.city : l.country_code) : any);
  };

  // ---- buying
  for (const platform of PLATFORMS) on(`POST /${platform}/orders/accounts`, { body: { quantity: howMany('accounts', 'accounts'), location: where, 'profile?': extrasOf, 'waitlist?': bool, 'total_cents?': cents, 'key?': keyed } }, async (c) => {
    await take(c, 'order', c.user.id);
    // whoever is waiting has what they are waiting for first
    if (await db.q.one("SELECT 1 AS yes FROM orders WHERE status = 'waitlist' LIMIT 1")) await app.fill(c.now).catch((e) => app.log.error('waitlist:', e.code || e.message));
    const b = c.body, l = b.location, extras = b.profile || [];
    const title = `${b.quantity.toLocaleString('en-US')} accounts`;
    // 'now' takes what nobody else is holding, 'turn' waits for whoever is, and 'later' joins the waitlist
    let crowded = false;
    const place = (how) => write(c, async (q) => {
      const waiting = how === 'later';
      const had = b.key && (await q.one('SELECT * FROM orders WHERE user_id = $1 AND key = $2', [c.user.id, b.key]));
      if (had) {
        if (had.platform !== platform || had.type !== 'accounts' || had.qty !== b.quantity || JSON.stringify(where(had.location && { country_code: had.location.country_code, city: had.location.city }, 'location')) !== JSON.stringify(l) || (had.includes || []).join() !== extras.join()) throw otherOrder();
        return had;
      }
      const P = await app.prices(q, platform), total = P.accounts({ quantity: b.quantity, country: l && l.country_code, city: l && l.city, extras }), work = P.each(extras.filter((k) => k !== 'rotate'));
      if (b.total_cents !== undefined && b.total_cents !== total) throw new Refused(409, 'price_changed', `The price has changed. This order is ${dollars(total)} now.`);
      const ready = (await stock(q, platform))(l);
      if (ready === undefined) throw new Refused(400, 'bad_place', "We don't have accounts there.");
      crowded = !waiting && ready >= b.quantity; if (!waiting && !crowded) throw out();
      if (!waiting && balanceOf(c) < total) throw poor();
      const o = await q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, location, includes, created_at, paid_at, finished_at, fill_by, key, each_cents, rotate_each)
        VALUES ($1, $2, $14, 'accounts', $3, $4, $5, $6, $7, $8, $9, $10, $10, $11, $12, $13, $15) RETURNING *`,
      ['ord_' + pick(ID, 12), c.user.id, title, b.quantity, total, waiting ? 'waitlist' : 'delivered', l && JSON.stringify(l), extras.length ? extras : null, c.now, waiting ? null : c.now, waiting ? new Date(+c.now + WAIT) : null, b.key || null, work, platform, extras.includes('rotate') ? P.at('rotate') : null]);
      await audit(q, c, 'order_placed', { user: c.user.id, session: c.session.id, order: o.id, type: o.type, quantity: o.qty, cents: total, status: o.status });
      if (waiting) return o;
      await app.handOver(q, c.user.id, { ...theirs(o), wait: how === 'turn' }, c.now);
      await extrasFor(q, o, c.now); const mail = await pay(q, c.user, o, c.now), u = c.user;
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

  // ---- changing accounts they have: the money now, the work as jobs, and back what couldn't be done (jobs.js)
  for (const platform of PLATFORMS) on(`POST /${platform}/orders/customize`, { body: { account_ids: accIds, all: bool, 'order?': orderId, 'location?': where, avatar: avatarOf, display_name: nameOfAll, bio: bioOf, rotate: bool, 'total_cents?': cents, 'key?': keyed } }, async (c) => {
    await take(c, 'order', c.user.id);
    const b = c.body, dn = b.display_name, extras = [b.avatar === 'randomize' && 'avatar', dn.mode !== 'keep' && 'display_name', b.bio && 'bio', b.rotate && 'rotate'].filter(Boolean);
    if (!extras.length) throw wrong('Choose something to change.', 'nothing_to_change');
    const o = await write(c, async (q) => {
      const had = b.key && (await q.one('SELECT * FROM orders WHERE user_id = $1 AND key = $2', [c.user.id, b.key]));
      if (had) { if (had.platform !== platform || had.type !== 'customize' || (had.includes || []).join() !== extras.join()) throw otherOrder(); return had; }
      const l = b.all && b.location, args = [c.user.id], and = (sql, v) => { args.push(v); return ` AND ${sql.replace('?', '$' + args.length)}`; };
      const from = `accounts a WHERE a.owner_id = $1 AND a.platform = '${platform}'${b.all ? '' : and('a.id = ANY(?)', b.account_ids)}${b.all && b.order ? and('a.order_id = ?', b.order) : ''}${l ? and('a.country_code = ?', l.country_code) : ''}${l && l.city ? and('a.city = ?', l.city) : ''}`, { n } = await q.one(`SELECT count(*)::int AS n FROM ${from}`, args);
      if (!n || (!b.all && n < b.account_ids.length)) throw new Refused(404, 'not_found', b.all ? `You don't have any accounts ${l ? 'there ' : ''}to change.` : "One of those accounts can't be found.");
      if (n > MOST_CHANGED) throw new Refused(400, 'bad_quantity', `Change up to ${MOST_CHANGED.toLocaleString('en-US')} accounts at a time.`);
      const several = dn.mode === 'set' && n > 1; if (several && [...dn.value].length + 1 + String(n).length > 20) throw wrong('That name is too long with a number after it. Use a shorter one.', 'long_name');
      const P = await app.prices(q, platform), total = forAll(P.each(extras), n); if (b.total_cents !== undefined && b.total_cents !== total) throw new Refused(409, 'price_changed', `The price has changed. This order is ${dollars(total)} now.`);
      const todo = { ...(b.avatar === 'randomize' ? { avatar: null } : {}), ...(dn.mode !== 'keep' ? { display_name: several ? null : dn.value } : {}), ...(b.bio ? { bio: b.bio } : {}) }, work = Object.keys(todo).length > 0;
      const r = await q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, includes, created_at, paid_at, finished_at, told_at, done, key, rotate_each)
        VALUES ($1, $2, $12, 'customize', $3, $4, $5, $6, $7, $8, $8, $9, $9, $10, $11, $13) RETURNING *`, ['ord_' + pick(ID, 12), c.user.id, `Customize ${n.toLocaleString('en-US')} account${n === 1 ? '' : 's'}`, n, total, work ? 'queued' : 'done', extras, c.now, work ? null : c.now, work ? 0 : n, b.key || null, platform, b.rotate ? P.at('rotate') : null]);
      await app.giveWork(q, { order: r.id, todo, number: several ? dn.value : null, rotate: r.rotate_each, list: true, cents: P.each(extras.filter((k) => k !== 'rotate')), now: c.now, from, args });
      if (b.rotate) await app.did(q, (await q(`SELECT a.id FROM ${from}`, args)).map((x) => x.id), 'rotation_on', c.now);
      c.later.push(...(await pay(q, c.user, r, c.now)));
      await audit(q, c, 'order_placed', { user: c.user.id, session: c.session.id, order: r.id, type: r.type, quantity: n, cents: total, status: r.status });
      return r;
    });
    return c.made(view(o, balanceOf(c)));
  });

  // ---- a platform's own actions: one job each, for the tool to send over the days that were picked
  for (const platform of PLATFORMS) for (const type of SENT[platform]) on(`POST /${platform}/orders/${type}`, { body: { [type === 'game_likes' ? 'place' : 'target']: TO[platform][type], quantity: howMany(type, UNIT[type]), spread: overDays, 'total_cents?': cents, 'key?': keyed } }, async (c) => {
    await take(c, 'order', c.user.id);
    const b = c.body, target = b.target || b.place, o = await write(c, async (q) => {
      const had = b.key && (await q.one('SELECT * FROM orders WHERE user_id = $1 AND key = $2', [c.user.id, b.key]));
      if (had) { if (had.platform !== platform || had.type !== type || had.target !== target || had.qty !== b.quantity || had.days !== b.spread) throw otherOrder(); return had; }
      const total = (await app.prices(q, platform)).sent(type, b.quantity); if (b.total_cents !== undefined && b.total_cents !== total) throw new Refused(409, 'price_changed', `The price has changed. This order is ${dollars(total)} now.`);
      if (balanceOf(c) < total) throw poor();
      const r = await q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, target, days, created_at, paid_at, key, presence)
        VALUES ($1, $2, $11, $3, $4, $5, $6, 'queued', $7, $8, $9, $9, $10, $12) RETURNING *`, ['ord_' + pick(ID, 12), c.user.id, type, `${b.quantity.toLocaleString('en-US')} ${UNIT[type]} ${ON[type] || 'to '}${target.includes('/') || type === 'game_likes' ? target : '@' + target}`, b.quantity, total, target, b.spread, c.now, b.key || null, platform, STARTS[type] ? JSON.stringify(STARTS[type]) : null]);
      await q('INSERT INTO jobs (order_id, todo, cents, created_at) VALUES ($1, $2, $3, $4)', [r.id, JSON.stringify({ [type]: { target, quantity: b.quantity, days: b.spread } }), total, c.now]);
      c.later.push(...(await pay(q, c.user, r, c.now)));
      await audit(q, c, 'order_placed', { user: c.user.id, session: c.session.id, order: r.id, type, quantity: b.quantity, cents: total, status: r.status });
      return r;
    });
    return c.made(view(o, balanceOf(c), c.now));
  });

  // Only one that is still waiting can be cancelled. Cancelling it twice is cancelling it once.
  on('POST /orders/:id/cancel', {}, async (c) => {
    const o = await write(c, async (q) => {
      const was = await mine(c, q, 'FOR UPDATE');
      if (was.status === 'cancelled') return was;
      if (was.status !== 'waitlist') throw new Refused(409, 'too_late', 'This order has just been filled, so it can no longer be cancelled.');
      await letGo(q, was.id); await audit(q, c, 'order_cancelled', { user: c.user.id, session: c.session.id, order: was.id });
      return q.one("UPDATE orders SET status = 'cancelled', done = 0, finished_at = $2, message = $3 WHERE id = $1 RETURNING *", [was.id, c.now, "You cancelled this order. You weren't charged."]);
    });
    return view(o);
  });

  // ---- rotating profiles: another month
  // The accounts of an order that changed or delivered them, whichever it was
  const inOrder = (o) => (o.type === 'accounts' ? 'order_id = $1' : 'num IN (SELECT account FROM jobs WHERE order_id = $1)'), many = (n) => `${n.toLocaleString('en-US')} account${n === 1 ? '' : 's'}`;
  const OFF = 'rotate_at = NULL, rotate_paid_to = NULL, rotate_cents = NULL, rotate_ends = false, rotate_asked_at = NULL', GRACE = 7 * DAY;
  // How an order's accounts are doing: `on` until the next payment, `unpaid` while they wait for money, `stopped` until what was paid for
  // is over, then `off`. None for an order that has nothing to do with it.
  const renews = async (o, now) => {
    if (MEMBERS.includes(o.type)) return app.monthOf(o, now);
    if (o.type === 'presence' || (o.rotate_each === null && !o.renewal) || !o.paid_at) return null;
    const r = await db.q.one(`SELECT count(*) FILTER (WHERE NOT rotate_ends)::int AS on, count(*)::int AS n, coalesce(sum(rotate_cents) FILTER (WHERE NOT rotate_ends), 0)::float8 AS cents, min(rotate_paid_to) FILTER (WHERE NOT rotate_ends) AS next, max(rotate_paid_to) AS last FROM accounts WHERE ${inOrder(o)} AND owner_id = $2 AND rotate_paid_to IS NOT NULL`, [o.id, o.user_id]);
    return !r.n ? { state: 'off', accounts: 0, cents: 0, at: null } : r.on ? { state: r.next <= now ? 'unpaid' : 'on', accounts: r.on, cents: Math.round(r.cents), at: iso(r.next) } : { state: 'stopped', accounts: r.n, cents: 0, at: iso(r.last) };
  };
  // Stops paying for it, or goes on after all. What was paid for isn't given back: they rotate until then
  on('POST /orders/:id/renew', { body: { on: bool } }, async (c) => {
    const o = await write(c, async (q) => {
      const r = await mine(c, q, 'FOR UPDATE'); if (r.month_to) return app.memberRenew(q, r, c.body.on, c.now); const is = `${inOrder(r)} AND owner_id = $2 AND rotate_paid_to IS NOT NULL`; if (r.type === 'presence' || (r.rotate_each === null && !r.renewal)) throw new Refused(409, 'not_monthly', 'Nothing in this order is paid for each month.');
      if (c.body.on) await q(`UPDATE accounts SET rotate_ends = false WHERE ${is}`, [r.id, c.user.id]);
      else {
        // one that is waiting for money has nothing left to run
        const off = await q(`UPDATE accounts SET ${OFF} WHERE ${is} AND rotate_paid_to <= $3 RETURNING id`, [r.id, c.user.id, c.now]); if (off.length) await app.did(q, off.map((x) => x.id), 'rotation_off', c.now);
        await q(`UPDATE accounts SET rotate_ends = true WHERE ${is}`, [r.id, c.user.id]);
      }
      await audit(q, c, c.body.on ? 'rotation_goes_on' : 'rotation_stopped', { user: c.user.id, session: c.session.id, order: r.id });
      return r;
    });
    return { ...view(o, balanceOf(c), c.now), renews: await renews(o, c.now) };
  });
  // Takes the next month for whoever's is up, all that is due on a platform at once, as an order of its own: so it is in their list, with
  // what it cost and which accounts. Run every hour, before the ones that are due to change are handed out (`sweep`, accounts.js).
  app.renewals = async (at) => {
    const did = { renewed: 0, waiting: 0, off: 0 }, c = { now: at, ip: null };
    for (const { owner_id, platform } of await db.q("SELECT DISTINCT owner_id, platform FROM accounts WHERE rotate_paid_to <= $1 AND status = 'delivered' ORDER BY 1, 2", [at])) {
      const mail = await db.tx(async (q) => {
        const u = await hold(q, owner_id); if (!u) return [];
        const up = await q('SELECT num::float8 AS num, id, rotate_cents::float8 AS cents, rotate_ends AS ends, rotate_paid_to AS paid_to, rotate_asked_at AS asked FROM accounts WHERE owner_id = $1 AND platform = $2 AND rotate_paid_to <= $3 ORDER BY num FOR UPDATE', [u.id, platform, at]), away = !!(u.suspended_at || u.deletes_at), letters = u.mail_orders && !away;
        const mail = [], nums = (l) => l.map((a) => a.num), cost = (l) => Math.round(l.reduce((s, a) => s + Math.round(a.cents * 100), 0) / 100), late = (since) => since && +at - +since >= GRACE, has = Number(u.balance_cents);
        const off = async (l) => { if (l.length) { await q(`UPDATE accounts SET ${OFF} WHERE num = ANY($1::bigint[])`, [nums(l)]); await app.did(q, l.map((a) => a.id), 'rotation_off', at); did.off += l.length; } };
        // stopped by them; or theirs who can't be charged just now, and hasn't been able to for a week
        await off(up.filter((a) => a.ends || (away && late(a.paid_to)))); let due = up.filter((a) => !a.ends); if (!due.length || away) return mail;
        // a week after they were told there wasn't the money, there still isn't
        if (has < cost(due)) { const over = due.filter((a) => late(a.asked)); await off(over); due = due.filter((a) => !over.includes(a)); if (over.length && letters) mail.push(() => send(u.email, letter.rotationOver({ n: many(over.length) }))); if (!due.length) return mail; }
        const n = due.length, total = cost(due);
        if (has < total) {
          did.waiting += n; const fresh = due.filter((a) => !a.asked); if (!fresh.length) return mail;
          await q('UPDATE accounts SET rotate_asked_at = $2 WHERE num = ANY($1::bigint[])', [nums(fresh), at]);
          if (letters) mail.push(() => send(u.email, letter.rotationWaits({ n: many(n), total: dollars(total), has: dollars(has), by: new Date(+at + GRACE) }))); return mail;
        }
        const o = await q.one(`INSERT INTO orders (id, user_id, platform, type, title, qty, total_cents, status, includes, created_at, paid_at, finished_at, told_at, done, renewal)
          VALUES ($1, $2, $3, 'customize', $4, $5, $6, 'done', '{rotate}', $7, $7, $7, $7, $5, true) RETURNING *`, ['ord_' + pick(ID, 12), u.id, platform, `Rotating profiles for ${many(n)}`, n, total, at]);
        await q("INSERT INTO jobs (order_id, account, todo, created_at, state, done_at) SELECT $1, x, '{}', $3, 'done', $3 FROM unnest($2::bigint[]) AS x", [o.id, nums(due), at]);
        // on time, the months follow on from each other; after a wait, the next one starts now
        const [{ next }] = await q("WITH paid AS (UPDATE accounts SET rotate_paid_to = CASE WHEN rotate_paid_to > $2::timestamptz - interval '1 day' THEN rotate_paid_to ELSE $2::timestamptz END + interval '1 month', rotate_asked_at = NULL WHERE num = ANY($1::bigint[]) RETURNING rotate_paid_to) SELECT min(rotate_paid_to) AS next FROM paid", [nums(due), at]);
        mail.push(...(await pay(q, u, o, at))); if (letters) mail.push(() => send(u.email, letter.renewed({ id: o.id, n: many(n), total: dollars(total), next })));
        await audit(q, c, 'rotation_renewed', { user: u.id, order: o.id, quantity: n, cents: total }); did.renewed += n; return mail;
      });
      for (const f of mail) f();
    }
    return did;
  };

  // ---- the waitlist. What comes in goes to whoever has waited longest, before anyone else can buy it: it is set aside for
  // their order, and the order is delivered, and paid for, once it has all it asked for. That is only done for orders their
  // owner's balance covers, so nobody can hold accounts back from others without the money for them.
  //
  // Run after every upload, before every sale while someone is waiting, and every minute (index.js) for the 48 hours and
  // for balances that have gone up. One run at a time; asking during one gives the next, which sees all there is by then.
  let running = null, next = null;
  app.fill = (at) => {
    if (running) return (next = next || running.catch(() => {}).then(() => { next = null; return app.fill(at); }));
    return (running = fillAll(at).finally(() => { running = null; }));
  };
  app.idle = async () => { while (running || next) await (next || running).catch(() => {}); };
  async function fillAll(at) {
    const did = { filled: 0, kept: 0, asked: 0, cancelled: 0 }, c = { now: at, ip: null };
    // held: the person first, as everywhere, then the order, if it is still waiting
    const each = (r, fn) => db.tx(async (q) => { const u = await hold(q, r.user_id), o = u && (await q.one("SELECT * FROM orders WHERE id = $1 AND status = 'waitlist' FOR UPDATE", [r.id])); return o ? fn(q, u, o) : null; });
    // the ones whose time is up first, so what was set aside for them goes to the next
    for (const r of await db.q("SELECT id, user_id FROM orders WHERE status = 'waitlist' AND fill_by <= $1 ORDER BY num", [at])) {
      const mail = await each(r, async (q, u, o) => {
        const why = o.asked_at ? "We had these ready, but your balance was too low, and the 48 hours are up. You weren't charged." : "These didn't come into stock within 48 hours. You weren't charged.";
        await letGo(q, o.id); await q("UPDATE orders SET status = 'cancelled', done = 0, finished_at = $2, message = $3 WHERE id = $1", [o.id, at, why]);
        await audit(q, c, 'order_ran_out', { user: u.id, order: o.id });
        return [u, o, why];
      });
      if (mail) { const [u, o, why] = mail; did.cancelled++; if (u.mail_waitlist) send(u.email, letter.ranOut({ ...told(o), why })); }
    }
    // while a platform's accounts aren't for sale nobody is sold any: whoever waits, waits
    const open = {}, left = {}; for (const p of PLATFORMS) { open[p] = (await app.prices(db.q, p)).at('accounts') !== null; left[p] = open[p] ? await stock(db.q, p) : () => 0; } const has = new Map(); // what is left of each person's balance, after the orders of theirs before
    for (let from = 0, rows; (rows = await db.q(`SELECT o.num::float8 AS num, o.id, o.platform, o.user_id, o.qty, o.done, o.location, o.total_cents, o.asked_at, u.balance_cents, (u.suspended_at IS NOT NULL OR u.deletes_at IS NOT NULL) AS off
        FROM orders o JOIN users u ON u.id = o.user_id WHERE o.status = 'waitlist' AND o.num > $1 ORDER BY o.num LIMIT 5000`, [from])).length; from = rows.at(-1).num) for (const r of rows) {
      const total = Number(r.total_cents), money = has.get(r.user_id) ?? Number(r.balance_cents), ready = left[r.platform](r.location) || 0; let short = money < total;
      has.set(r.user_id, short || r.off ? money : money - total);
      if (!short && !r.off && ready > 0) {
        try {
          const got = await each(r, async (q, u, o) => {
            const l = theirs(o), has = (await q.one("SELECT count(*)::int AS n FROM accounts WHERE order_id = $1 AND status = 'kept'", [o.id])).n, n = (await q(`WITH next AS MATERIALIZED (SELECT num FROM accounts WHERE platform = '${o.platform}' AND status = 'available' AND purpose = 'sale' ${l.country ? 'AND country_code = $3' : ''} ${l.city ? 'AND city = $4' : ''} ORDER BY num LIMIT $2 FOR UPDATE SKIP LOCKED)
              UPDATE accounts a SET status = 'kept', order_id = $1 FROM next WHERE a.num = next.num RETURNING 1`, [o.id, o.qty - has, ...(l.country ? [l.country] : []), ...(l.city ? [l.city] : [])])).length;
            if (has + n < o.qty) { await q('UPDATE orders SET done = $2 WHERE id = $1', [o.id, has + n]); return { n }; }
            const ids = (await q("UPDATE accounts SET status = 'delivered', owner_id = $2, delivered_at = $3 WHERE order_id = $1 AND status = 'kept' RETURNING id", [o.id, u.id, at])).map((x) => x.id);
            await app.did(q, ids, 'delivered', at); await extrasFor(q, o, at); const m = await pay(q, u, o, at);
            await q("UPDATE orders SET status = 'delivered', done = 0, paid_at = $2, finished_at = $2 WHERE id = $1", [o.id, at]);
            await audit(q, c, 'order_filled', { user: u.id, order: o.id, quantity: o.qty, cents: total });
            return { n, mail: [...m, ...(u.mail_waitlist ? [() => send(u.email, letter.filled(told(o)))] : [])] };
          });
          if (got) { did.kept += got.n; if (got.mail) { did.filled++; for (const f of got.mail) f(); } left[r.platform] = await stock(db.q, r.platform); }
        } catch (e) { if (!(e instanceof Refused) || e.code !== 'insufficient_balance') throw e; short = true; } // they spent it a moment ago
      }
      if ((short || r.off) && r.done) { await each(r, async (q, u, o) => { await letGo(q, o.id); await q('UPDATE orders SET done = 0 WHERE id = $1', [o.id]); }); if (open[r.platform]) left[r.platform] = await stock(db.q, r.platform); }
      if (!short || r.off || r.asked_at || (left[r.platform](r.location) || 0) < r.qty) continue;
      const mail = await each(r, async (q, u, o) => { await q('UPDATE orders SET asked_at = $2 WHERE id = $1', [o.id, at]); return [u, o]; });
      if (mail) { const [u, o] = mail, now = Number(u.balance_cents); did.asked++; if (u.mail_waitlist) send(u.email, letter.waitingForFunds({ ...told(o), has: dollars(now), more: dollars(Math.max(1, total - money)), by: o.fill_by })); }
    }
    // what is done somewhere else finishes there: tell whoever asked for it
    for (const r of await db.q("UPDATE orders o SET told_at = $1 FROM users u WHERE u.id = o.user_id AND o.type <> 'accounts' AND o.finished_at IS NOT NULL AND o.told_at IS NULL RETURNING o.id, o.type, o.title, o.status, o.message, u.email, u.mail_orders", [at])) if (r.mail_orders) send(r.email, letter.finished(r));
    return did;
  }

  // ---- reading them back
  const int = (c, name, least, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(least, v)) : or; };
  on('GET /orders', {}, async (c) => {
    const sp = c.url.searchParams, args = [c.user.id], w = ['user_id = $1'], page = int(c, 'page', 1, 100_000, 1), per = int(c, 'per_page', 1, 100, 50);
    if (PLATFORMS.includes(sp.get('platform'))) { args.push(sp.get('platform')); w.push(`platform = $${args.length}`); }
    if (sp.get('type') === 'members') { args.push(MEMBERS); w.push(`type = ANY($${args.length})`); }
    if (TYPES.includes(sp.get('type'))) { args.push(sp.get('type')); w.push(`type = $${args.length}`); }
    const st = sp.get('status'), of = st === 'active' ? ACTIVE : STATES.includes(st) ? [st] : null; if (of) { args.push(of); w.push(`status = ANY($${args.length})`); }
    const { n } = await db.q.one(`SELECT count(*)::int AS n FROM orders WHERE ${w.join(' AND ')}`, args);
    const rows = n ? await db.q(`SELECT * FROM orders WHERE ${w.join(' AND ')} ORDER BY num DESC LIMIT ${per} OFFSET ${(page - 1) * per}`, args) : [];
    return { total: n, orders: rows.map((r) => view(r, balanceOf(c), c.now)) };
  });
  on('GET /orders/export', {}, async (c) => {
    if (![null, 'csv'].includes(c.url.searchParams.get('format'))) throw new Refused(400, 'bad_format', 'The order list is a CSV.');
    await take(c, 'ownedFile', c.user.id);
    const head = ['order', 'date', 'platform', 'type', 'title', 'status', 'city', 'country', 'quantity', 'total', 'refunded', 'finished'], usd = (v) => (v === null ? '' : (v / 100).toFixed(2));
    const rows = (await app.ordersAll(c.user.id)).map((o) => [o.id, o.created_at, o.platform, o.type, o.title, o.status, o.location && o.location.city, o.location && o.location.country, o.quantity, usd(['waitlist', 'cancelled'].includes(o.status) && o.refunded_cents === null ? null : o.total_cents), usd(o.refunded_cents), o.finished_at]);
    return c.file(Buffer.from(app.csv([head, ...rows]), 'utf8'), 'text/csv; charset=utf-8', 'orders.csv');
  });
  on('GET /orders/:id', {}, async (c) => { const o = await mine(c); return { ...view(o, balanceOf(c), c.now), renews: await renews(o, c.now) }; });
  on('GET /orders/:id/accounts', {}, async (c) => { const o = await mine(c), page = int(c, 'page', 1, 100_000, 1), per = int(c, 'per_page', 1, 100, 8); return { page, per_page: per, ...(await (o.type === 'accounts' ? app.ownedIn : app.changedIn)(c.user.id, o.id, per, (page - 1) * per)) }; });
  on('GET /orders/:id/cookies', {}, async (c) => {
    const o = await mine(c); if (o.type !== 'accounts' || o.status !== 'delivered') throw new Refused(409, 'not_ready', 'This order has no accounts to download.');
    return app.cookiesOf(c, o.id);
  });
}
