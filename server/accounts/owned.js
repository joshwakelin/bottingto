// A customer's own accounts: the ones they bought, and nobody else's. An account is in one pool at a time (migration
// 006), so once it is theirs it is no longer for sale; and what they do with it here is added to its history.
import { Refused } from './http.js';
import { iso } from './shared.js';
import { deviceName, placeOf, words } from './activity.js';
import { PLATFORMS } from './prices.js';
import { CODES, byPlace, placeIn, pointsOf, tree } from './places.js';

const LISTED = 'a.id, a.username, a.display_name, a.country_code AS country, a.region, a.city, a.made_at, a.delivered_at, v.device, v.tz, v.bio';
// What somebody signs in to one with. Discord's are a username and password, the others a cookie
const WITH = { roblox: 'cookie', discord: 'password', instagram: 'cookie' }, SEALED = 'a.platform, v.cookie_sealed, v.password_sealed';
const MOST_FILE = 50_000; // accounts in one file

export function ownedRoutes(app) {
  const { on, db, open, take, audit } = app;
  const FROM = 'FROM accounts a JOIN account_vault v USING (num)', mine = (platform) => `a.owner_id = $1 AND a.platform = '${platform}'`; // one of PLATFORMS, never what somebody sent

  // Takes accounts out of the pool for sale and gives them to the person who bought them: the oldest `quantity` in a
  // city, a country, or anywhere. Two people buying at once never get the same one and never wait for each other: an
  // account someone else is taking is passed over. Too few left is refused, and the transaction leaves all of them where
  // they were. Buying calls this in the transaction that takes the money. Gives the ids.
  //
  // When several people go for the last ones at once, each can find the others holding some, and all come away short
  // though there were enough. `wait` is for the second try after that: it takes its turn, in one order for everybody.
  app.handOver = async (q, userId, { platform, country = null, city = null, quantity, order = null, wait = false }, now) => {
    if (wait) await q("SELECT set_config('lock_timeout', '3s', true)");
    const got = await q(`WITH next AS MATERIALIZED (SELECT num FROM accounts WHERE platform = $1 AND status = 'available' AND purpose = 'sale' ${country ? 'AND country_code = $6' : ''} ${country && city ? 'AND city = $7' : ''} ORDER BY num LIMIT $2 FOR UPDATE ${wait ? '' : 'SKIP LOCKED'})
      UPDATE accounts a SET status = 'delivered', owner_id = $3, delivered_at = $4, order_id = $5 FROM next WHERE a.num = next.num RETURNING a.id`, [platform, quantity, userId, now, order, ...(country ? [country] : []), ...(country && city ? [city] : [])]);
    if (got.length < quantity) throw new Refused(409, 'out_of_stock', 'There are fewer accounts left there than that now.');
    const ids = got.map((r) => r.id); await app.did(q, ids, 'delivered', now);
    return ids;
  };

  // One of theirs, or not found: whether somebody else's exists is not said.
  app.owned = async (c, platform, cols) => {
    const a = /^acc_[A-Za-z0-9]{6,16}$/.test(c.params.id) && await db.q.one(`SELECT ${cols} ${FROM} WHERE a.id = $2 AND ${mine(platform)}`, [c.user.id, c.params.id]);
    if (!a) throw new Refused(404, 'not_found', "That account can't be found.");
    return a;
  };
  // How many somebody has on each platform
  app.owns = async (userId) => Object.fromEntries((await db.q('SELECT platform, n::int AS n FROM owned_counts WHERE owner_id = $1', [userId])).map((r) => [r.platform, r.n]));

  // What is known of the phone it was made on, in words. Its own numbers (android_id and the like) stay here.
  const size = (d) => { const m = /(\d{3,5})\s*x\s*(\d{3,5})/i.exec(d.screen || ''); return m ? `${m[1]} \u00d7 ${m[2]}` : null; };
  const device = (d) => (deviceName(d) ? { name: deviceName(d), android: words(d.android_release, 20), screen: size(d), graphics: words(d.gl_renderer), fingerprint: words(d.fp, 64) } : null);
  app.ownedView = (r) => ({
    id: r.id, username: r.username || r.id, display_name: r.display_name || r.username || r.id, avatar_url: null, bio: r.bio || '',
    location: (({ country_code, country, city }) => ({ country_code, country, city }))(placeOf(r) || { country_code: null, country: null, city: null }),
    device: device(r.device), tz: r.tz || null, created_at: iso(r.made_at), delivered_at: iso(r.delivered_at),
  });

  // All of theirs, for the copy of everything they can ask for. No cookies in it: those have files of their own
  // The ones that came in one order, a page at a time
  app.ownedIn = async (userId, order, per, skip) => {
    const { n } = await db.q.one('SELECT count(*)::int AS n FROM accounts WHERE order_id = $1 AND owner_id = $2', [order, userId]);
    const rows = n ? await db.q(`SELECT ${LISTED} ${FROM} WHERE a.order_id = $1 AND a.owner_id = $2 ORDER BY a.num LIMIT ${per} OFFSET ${skip}`, [order, userId]) : [];
    return { total: n, accounts: rows.map(app.ownedView) };
  };
  // A few of them, by id
  app.ownedSome = async (userId, ids) => (ids.length ? (await db.q(`SELECT ${LISTED} ${FROM} WHERE a.id = ANY($1) AND a.owner_id = $2`, [ids, userId])).map(app.ownedView) : []);
  // The ones an order changed
  app.changedIn = async (userId, order, per, skip) => {
    const { n } = await db.q.one('SELECT count(*)::int AS n FROM jobs j JOIN accounts a ON a.num = j.account WHERE j.order_id = $1 AND a.owner_id = $2', [order, userId]);
    const rows = n ? await db.q(`SELECT ${LISTED} ${FROM} JOIN jobs j ON j.account = a.num WHERE j.order_id = $1 AND a.owner_id = $2 ORDER BY a.num LIMIT ${per} OFFSET ${skip}`, [order, userId]) : [];
    return { total: n, accounts: rows.map(app.ownedView) };
  };
  app.ownedAll = async (userId) => (await db.q(`SELECT ${LISTED} ${FROM} WHERE a.owner_id = $1 ORDER BY a.delivered_at DESC, a.num DESC LIMIT ${MOST_FILE}`, [userId])).map(app.ownedView);

  // What the list, its search and its files are about: all of theirs, some by id, the ones in a place, or the ones a search
  // finds. And in what order: `order` is made after everything else, since it adds to the arguments
  const which = (c, platform, { place = true } = {}) => {
    const sp = c.url.searchParams, args = [c.user.id], where = [mine(platform)], find = (sp.get('q') || '').trim().replace(/^@/, '').slice(0, 60), ids = (sp.get('ids') || '').split(',').filter(Boolean).slice(0, 5000);
    if (find) { args.push('%' + find.replace(/[\\%_]/g, '\\$&') + '%'); where.push(`(a.username ILIKE $${args.length} OR a.display_name ILIKE $${args.length})`); }
    if (ids.length) { args.push(ids); where.push(`a.id = ANY($${args.length})`); }
    if (sp.get('order')) { args.push(sp.get('order')); where.push(`a.order_id = $${args.length}`); }
    const { cc, city } = place ? placeIn(sp) : {}; if (cc) { args.push(cc); where.push(`a.country_code = $${args.length}`); if (city) { args.push(city); where.push(`a.city = $${args.length}`); } }
    const sort = sp.get('sort'), n = args.length, way = sort === 'oldest' ? 'ASC' : 'DESC';
    // the owner and platform are the same in all of them: naming them lets the index give the order
    const order = sort === 'place' ? byPlace(n + 1) : sort === 'name' ? 'lower(coalesce(a.display_name, a.username, a.id)), a.num' : `a.owner_id ${way}, a.platform ${way}, a.delivered_at ${way}, a.num ${way}`;
    return { args, all: n === 1, sql: 'WHERE ' + where.join(' AND '), order: 'ORDER BY ' + order, ordered: sort === 'place' ? [...args, CODES] : args };
  };
  const int = (c, name, least, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(least, v)) : or; };
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts`, {}, async (c) => {
    const { args, all, sql, order, ordered } = which(c, platform), page = int(c, 'page', 1, 1_000_000, 1), per = int(c, 'per_page', 1, 100, 8);
    const total = all ? (await app.owns(c.user.id))[platform] || 0 : (await db.q.one(`SELECT count(*)::int AS n FROM accounts a ${sql}`, args)).n;
    const rows = total ? await db.q(`SELECT ${LISTED} FROM (SELECT * FROM accounts a ${sql} ${order} LIMIT ${per} OFFSET ${(page - 1) * per}) a JOIN account_vault v USING (num) ${order}`, ordered) : [];
    return { total, page, per_page: per, accounts: rows.map(app.ownedView) };
  });

  // Where they are, for the choice of places over the list: of all of theirs, or of what a search finds
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts/places`, {}, async (c) => { const { args, sql } = which(c, platform, { place: false }), rows = await db.q(`SELECT a.country_code AS cc, a.city, count(*)::int AS n FROM accounts a ${sql} GROUP BY 1, 2`, args); return { total: rows.reduce((n, r) => n + r.n, 0), places: tree(rows, await pointsOf(db.q, rows)) }; });

  // ---- the logins. Each time one is copied or downloaded, it is in the account's history
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }; // and never a formula, in a spreadsheet
  app.csv = (rows) => rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
  const secret = (r) => { const v = r[WITH[r.platform] + '_sealed']; return v ? open(v, r.id).toString('utf8') : ''; }, did = (r, how) => (WITH[r.platform] === 'cookie' ? 'cookie_' : 'login_') + how;
  const fileOf = (c, rows, format, name) => {
    const kind = rows.length ? WITH[rows[0].platform] : 'cookie', all = rows.map((r) => [r.display_name || r.username || r.id, r.username || r.id, r.city || '', r.country ? placeOf(r).country : '', secret(r)]);
    const text = format === 'txt' ? kind === 'password' ? all.map(([, un, , , pw]) => un + ':' + pw).join('\n') + '\n' : all.map(([dn, un, city, , cookie]) => [un, dn, city, cookie].join(' | ')).join('\n') + '\n' : app.csv([['display_name', 'username', 'city', 'country', kind], ...all]);
    return c.file(Buffer.from(text, 'utf8'), format === 'txt' ? 'text/plain; charset=utf-8' : 'text/csv; charset=utf-8', `${name}.${format}`);
  };
  const formatOf = (c) => { const f = c.url.searchParams.get('format'); if (f !== null && f !== 'csv' && f !== 'txt') throw new Refused(400, 'bad_format', 'A file is either CSV or TXT.'); return f; };
  // A file of many logins, and a line in the history of each account in it
  const loginsFile = async (c, name, sql, args) => {
    const format = formatOf(c) || 'csv'; await take(c, 'ownedFile', c.user.id);
    const rows = await db.q(`SELECT ${LISTED}, ${SEALED} ${FROM} ${sql} LIMIT ${MOST_FILE}`, args);
    await db.tx(async (q) => { await app.did(q, rows.map((r) => r.id), rows.length ? did(rows[0], 'downloaded') : 'cookie_downloaded', c.now, { format }); await audit(q, c, 'cookies_downloaded', { user: c.user.id, session: c.session.id, count: rows.length }); });
    return fileOf(c, rows, format, name);
  };
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts/export`, {}, async (c) => { const { sql, order, ordered } = which(c, platform); return loginsFile(c, platform + '-accounts', `${sql} ${order}`, ordered); });
  app.cookiesOf = (c, order) => loginsFile(c, order, 'WHERE a.owner_id = $1 AND a.order_id = $2 ORDER BY a.num', [c.user.id, order]);
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts/:id/cookie`, {}, async (c) => {
    const format = formatOf(c), r = await app.owned(c, platform, LISTED + ', ' + SEALED); await take(c, 'ownedCookie', c.user.id);
    await app.did(db.q, [r.id], did(r, format ? 'downloaded' : 'copied'), c.now, format ? { format } : {});
    return format ? fileOf(c, [r], format, r.username || r.id) : WITH[platform] === 'cookie' ? { cookie: secret(r) } : { login: `${r.username || r.id}:${secret(r)}` };
  });
  for (const platform of PLATFORMS) on(`GET /${platform}/accounts/:id`, {}, async (c) => app.ownedView(await app.owned(c, platform, LISTED)));
}
