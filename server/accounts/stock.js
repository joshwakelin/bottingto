// The accounts for sale: the admin's upload and stock, and the public counts the homepage and the Buy page show.
//
// Reads never scan the big table — every count comes from stock_counts (migration 003), which a trigger keeps in
// step. So /stock and the catalog are the same quick read whether a thousand accounts are in stock or a hundred
// million. Accounts are anonymous here: these routes send counts, places and prices, and never a username or cookie.
import { Refused, oneOf } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';
import { nameOf, normCC } from './countries.js';
import { ADDRESS, entries, json, when, whole, words } from './activity.js';
import { LIMITS, PLATFORMS, SENT } from './prices.js';
import { CODES, byPlace, placeIn, pointsIn, pointsOf, pools, tree } from './places.js';
import { isDeepStrictEqual as alike } from 'node:util';
import { createHash } from 'node:crypto';

const MOST_PER_UPLOAD = 2000;
const UUID = /^[0-9a-f]{8}(-?[0-9a-f]{4}){3}-?[0-9a-f]{12}$/i;
// The id an account was made under. One that isn't written as a uuid still always gives the same one.
export const uuidOf = (v) => { const s = words(v, 200); if (!s) return null; const h = UUID.test(s) ? s.toLowerCase().replaceAll('-', '') : createHash('sha256').update(s).digest('hex').slice(0, 32); return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };

export function stockRoutes(app) {
  const { on, db, audit, seal, open, hash, ID, requireAdmin } = app;
  const keyOf = (secret) => hash('stock', secret).subarray(0, 16).toString('hex'); // how a login is told from another, without keeping it readable

  // One read of the summary, shaped per platform: total, how many have no country, and every country with its cities.
  // `empty` keeps the places that have run out.
  const summary = async (empty = false) => {
    const rows = await db.q(`SELECT platform, cc, city, n FROM stock_counts WHERE n ${empty ? '>=' : '>'} 0`);
    const out = {}; for (const p of PLATFORMS) out[p] = { total: 0, ungrouped: 0, countries: new Map() };
    for (const r of rows) {
      const s = out[r.platform]; if (!s) continue;
      s.total += r.n;
      if (r.cc === '') { s.ungrouped += r.n; continue; }
      let c = s.countries.get(r.cc); if (!c) { c = { stock: 0, cities: new Map() }; s.countries.set(r.cc, c); }
      c.stock += r.n;
      if (r.city !== '') c.cities.set(r.city, (c.cities.get(r.city) || 0) + r.n);
    }
    return out;
  };
  const shape = (s) => ({
    total: s.total, ungrouped: s.ungrouped,
    countries: [...s.countries.entries()].map(([code, c]) => ({
      code, name: nameOf(code), stock: c.stock,
      cities: [...c.cities.entries()].map(([name, n]) => ({ name, stock: n })).sort((a, b) => b.stock - a.stock),
    })).sort((a, b) => b.stock - a.stock),
  });

  // ---- public: the platform cards on the homepage (counts only, no session, no account) ----
  on('GET /stock', { auth: 'none' }, async () => {
    const rows = await db.q("SELECT platform, n::int AS n FROM pool_counts WHERE purpose = 'sale' AND status = 'available'");
    const out = {}; for (const p of PLATFORMS) out[p] = 0;
    for (const r of rows) if (r.platform in out) out[r.platform] = r.n;
    return out;
  });

  // The Buy page: prices, amount limits, and how many are ready in each place, with the ones that have run out, which
  // have a waitlist. Still no account.
  for (const p of PLATFORMS) on(`GET /${p}/catalog`, {}, async () => {
    const s = shape((await summary(true))[p]);
    return { pricing: await app.pricing(p), limits: Object.fromEntries(['accounts', ...SENT[p]].map((k) => [k, LIMITS[k]])), locations: s.countries.map((c) => ({ code: c.code, name: c.name, cities: c.cities })) };
  });

  // ---- admin: the whole stock by platform ----
  on('GET /admin/stock', {}, async (c) => { requireAdmin(c); const all = await summary(); return Object.fromEntries(PLATFORMS.map((p) => [p, shape(all[p])])); });

  // ---- admin: bring accounts in from a JSON file (sent in batches by the page) ----
  // Roblox and Instagram carry a { cookie }, Discord a { token }; the rest of the Roblox record is kept for the
  // buyer, with everything in its `activity`. A Roblox line that wasn't a success is left out.
  //
  // Each line finds its own account: by Roblox ID, then by uuid, then by its cookie. One we don't have is added. One
  // we have gets the entries it is missing, and when the line is not older than what we hold, its newer cookie and
  // details too. A sold one only gets entries: the login its buyer was given is theirs and is never written over.
  // A line can also come without a cookie, only to add entries to an account we have.
  //
  // Two kinds come through here. By default an upload is for sale (whole accounts, sold as cookies, counted as
  // stock). Send "purpose": "action" on the upload — or on a single line — to bring them in as action accounts: kept
  // for our own likes/follows/favourites, never sold, never counted. The page sets this; a line's own `purpose` wins.
  // An account we have stays in the pool it is in.
  //
  // A line with "status": "retired" takes an account of ours off sale, for good or until a newer line says "live".
  // The seal/dedupe/upsert core, shared by the admin upload and POST /tool/ingest. `who` is the audit actor:
  // { user, session } for an admin at the panel, { tool_key } for the farm's own key. The caller checks who may call it.
  app.ingest = async (c, b0, who) => {
    const b = b0 && typeof b0 === 'object' ? b0 : {};
    if (!PLATFORMS.includes(b.platform)) throw new Refused(400, 'bad_platform', 'Say which platform the accounts are for.');
    const platform = b.platform, list = Array.isArray(b.accounts) ? b.accounts : [];
    if (await db.q.one('SELECT 1 AS off FROM platforms WHERE name = $1 AND NOT enabled', [platform])) throw new Refused(409, 'platform_off', `The ${platform} platform is turned off.`);
    if (list.length > MOST_PER_UPLOAD) throw new Refused(413, 'too_many', `Send up to ${MOST_PER_UPLOAD} accounts at a time.`);
    if (b.purpose !== undefined && b.purpose !== 'sale' && b.purpose !== 'action') throw new Refused(400, 'bad_purpose', 'A purpose is either "sale" or "action".');
    const forBatch = b.purpose === 'action' ? 'action' : 'sale';

    const lines = list.filter((raw) => raw && typeof raw === 'object' && !(platform === 'roblox' && raw.outcome && raw.outcome !== 'success')).map((raw) => {
      const secret = platform === 'discord' ? raw.token : raw.cookie, acts = entries(raw.activity), has = (v) => v !== undefined && v !== null && v !== '';
      const extra = Object.fromEntries(['ip', 'lat', 'lon', 'user_agent', 'warmed_at'].filter((k) => ['string', 'number'].includes(typeof raw[k])).map((k) => [k, typeof raw[k] === 'string' ? words(raw[k], 400) : raw[k]]));
      return {
        secret: secret ? String(secret) : null, key: secret ? keyOf(secret) : null, password: has(raw.password) ? String(raw.password) : null,
        dead: raw.retired === true || /^(retired|dead)$/i.test(raw.status) ? { why: (words(raw.reason, 160) || words(raw.note, 160) || '').replace(ADDRESS, 'an IP') || null } : null, live: raw.status === 'live',
        purpose: raw.purpose === 'action' || raw.purpose === 'sale' ? raw.purpose : forBatch, acts,
        last: [when(raw.utc_last_activity), ...acts.map((e) => e.at)].filter(Boolean).sort().at(-1) || null,
        uuid: uuidOf(raw.uuid), roblox_id: platform === 'roblox' ? whole(raw.roblox_id) : null, made_at: when(raw.utc_created),
        // what a newer line may change
        is: {
          username: words(raw.username), display_name: words(raw.display_name), country_code: normCC(raw.country), city: words(raw.city), region: words(raw.region), birth_year: whole(raw.birth_year, 1900), tz: words(raw.tz),
          device: raw.device && typeof raw.device === 'object' ? JSON.parse(json(raw.device)) : null, proxy_session: words(raw.proxy_session, 400), extra: Object.keys(extra).length ? extra : null,
        },
      };
    }).filter((l) => l.key || l.uuid || l.roblox_id);

    let added = 0, asAction = 0, missing = 0, updated = 0, events = 0, retired = 0;
    await db.tx(async (q) => {
      // One upload at a time: two that hold the same account would otherwise each think it is new.
      await q("SELECT set_config('lock_timeout', '40s', true), set_config('statement_timeout', '40s', true)");
      await q("SELECT pg_advisory_xact_lock(hashtext('stock upload'))");

      // The accounts we have, all found at once
      const by = { key: new Map(), uuid: new Map(), roblox_id: new Map() }, all = (k) => lines.map((l) => l[k]).filter(Boolean);
      const file = (r) => { by.key.set(r.login_key, r); if (r.uuid) by.uuid.set(r.uuid, r); if (r.roblox_id) by.roblox_id.set(r.roblox_id, r); return r; };
      for (const r of await q(`SELECT a.num, a.id, a.status, encode(a.login_key, 'hex') AS login_key, a.uuid, a.roblox_id::float8 AS roblox_id, a.last_activity_at, a.made_at, a.username, a.display_name, a.country_code, a.city, a.region,
            v.cookie_sealed, v.password_sealed, v.birth_year, v.tz, v.device, v.proxy_session, v.extra FROM accounts a JOIN account_vault v USING (num)
          WHERE a.num IN (SELECT num FROM accounts WHERE platform = $1 AND login_key = ANY(SELECT decode(k, 'hex') FROM unnest($2::text[]) k)
            UNION SELECT num FROM accounts WHERE platform = $1 AND uuid = ANY($3::uuid[]) UNION SELECT num FROM accounts WHERE platform = $1 AND roblox_id = ANY($4::bigint[]))
          ORDER BY a.num FOR UPDATE OF a`, [platform, all('key'), all('uuid'), all('roblox_id')])) file(r);

      // Each line, in turn, against them. `made` are new, `changed` have something newer; both are written after
      const made = [], changed = new Set(), acts = [], off = new Map(), on = [];
      for (const l of lines) {
        const u = by.uuid.get(l.uuid); let r = by.roblox_id.get(l.roblox_id) || (u && !(l.roblox_id && u.roblox_id) ? u : null) || by.key.get(l.key);
        // Discord's are sold as a username and password, so one without them is nothing to sell
        if (!r && platform === 'discord' && l.purpose === 'sale' && !(l.password && l.is.username)) { missing++; continue; }
        if (!r && (!l.key || l.dead)) { missing++; continue; } // entries for an account that isn't here, or one that is no use any more
        if (!r) {
          const id = 'acc_' + pick(ID, 12);
          r = file({ id, status: 'available', purpose: l.purpose, login_key: l.key, uuid: u ? null : l.uuid, roblox_id: l.roblox_id, last_activity_at: l.last && new Date(l.last), made_at: l.made_at, ...l.is, cookie_sealed: seal(l.secret, id), password_sealed: l.password && seal(l.password, id) });
          made.push(r);
        } else if ((r.status === 'available' || r.status === 'kept') && !(r.last_activity_at && !(l.last && new Date(l.last) >= r.last_activity_at))) {
          // not older than what we hold. A place comes whole: a new city is never left under the old country
          const x = { ...l.is }, set = {}, moved = x.country_code || x.city;
          for (const [k, v] of Object.entries(x)) if (['country_code', 'city', 'region'].includes(k) ? moved : v !== null) set[k] = k === 'extra' ? { ...r.extra, ...v } : v;
          if (l.roblox_id && !r.roblox_id) set.roblox_id = l.roblox_id;
          if (l.uuid && !r.uuid && !u) set.uuid = l.uuid;
          if (l.made_at && !r.made_at) set.made_at = l.made_at;
          if (l.key && l.key !== r.login_key && !by.key.has(l.key)) { set.login_key = l.key; set.cookie_sealed = seal(l.secret, r.id); }
          if (l.password && !(r.password_sealed && open(r.password_sealed, r.id).toString('utf8') === l.password)) set.password_sealed = seal(l.password, r.id);
          for (const k of Object.keys(set)) if (alike(set[k], r[k])) delete set[k];
          if (Object.keys(set).length) { if (r.num) changed.add(r); if (set.login_key) by.key.delete(r.login_key); }
          if (l.last && !(r.last_activity_at && new Date(l.last) <= r.last_activity_at)) { set.last_activity_at = new Date(l.last); if (r.num) r.touched = true; }
          file(Object.assign(r, set));
        }
        const older = r.last_activity_at && l.last && new Date(l.last) < r.last_activity_at;
        if (l.dead && !older && r.num && (r.status === 'available' || r.status === 'kept')) { r.status = 'retired'; off.set(r, l.dead.why); }
        // working again only on news from after it stopped: an old file still says it was live
        else if (l.live && r.status === 'retired' && !off.has(r) && l.last && !(r.last_activity_at && new Date(l.last) <= r.last_activity_at)) { r.status = 'available'; on.push(r); r.last_activity_at = new Date(l.last); r.touched = true; }
        acts.push([r, l.acts]);
      }

      // Written in a few statements, however many accounts there are
      const row = (r) => ({ ...r, extra: r.extra || null }), ACC = 'uuid uuid, roblox_id bigint, username text, display_name text, country_code text, city text, region text, last_activity_at timestamptz, made_at timestamptz, login_key text', VAULT = 'cookie_sealed text, password_sealed text, proxy_session text, birth_year integer, tz text, device jsonb, extra jsonb';
      const names = (t) => t.split(', ').map((x) => x.split(' ')[0]), A = names(ACC), V = names(VAULT), from = (k) => (k === 'login_key' ? "decode(x.login_key, 'hex')" : 'x.' + k);
      if (made.length) {
        const list = json(made.map(row)), nums = new Map((await q(`INSERT INTO accounts (id, platform, status, purpose, created_at, ${A.join(', ')})
          SELECT x.id, $2, 'available', x.purpose, $3, ${A.map(from).join(', ')} FROM ROWS FROM (jsonb_to_recordset($1::jsonb) AS (id text, purpose text, ${ACC})) WITH ORDINALITY AS x(id, purpose, ${A.join(', ')}, i) ORDER BY i
          ON CONFLICT DO NOTHING RETURNING num, id`, [list, platform, c.now])).map((r) => [r.id, r.num]));
        for (const r of made) { r.num = nums.get(r.id); if (r.num) { added++; if (r.purpose === 'action') asAction++; } }
        await q(`INSERT INTO account_vault (num, ${V.join(', ')}) SELECT a.num, ${V.map(from).join(', ')} FROM jsonb_to_recordset($1::jsonb) AS x(id text, ${VAULT}) JOIN accounts a ON a.id = x.id`, [list]);
      }
      const old = [...new Set(by.key.values())].filter((r) => changed.has(r) || r.touched);
      if (old.length) {
        const list = json(old.map(row));
        await q(`UPDATE accounts a SET ${A.map((k) => `${k} = ${from(k)}`).join(', ')} FROM jsonb_to_recordset($1::jsonb) AS x(num bigint, ${ACC}) WHERE a.num = x.num`, [list]);
        if (changed.size) await q(`UPDATE account_vault v SET ${V.map((k) => `${k} = ${from(k)}`).join(', ')} FROM jsonb_to_recordset($1::jsonb) AS x(num bigint, ${VAULT}) WHERE v.num = x.num`, [json([...changed].map(row))]);
      }
      // where its cities are, the ones we didn't know yet
      const spots = pointsIn(lines); if (spots.length) await q('INSERT INTO city_points (country_code, city, lat, lon) SELECT * FROM unnest($1::text[], $2::text[], $3::float8[], $4::float8[]) ON CONFLICT DO NOTHING', ['cc', 'city', 'lat', 'lon'].map((k) => spots.map((x) => x[k])));
      if (off.size) {
        await q("UPDATE accounts a SET status = 'retired', order_id = NULL, retired_at = $1, retired_why = x.why FROM jsonb_to_recordset($2::jsonb) AS x(num bigint, why text) WHERE a.num = x.num", [c.now, json([...off].map(([r, why]) => ({ num: r.num, why })))]);
        await app.did(q, [...off.keys()].map((r) => r.id), 'retired', c.now); retired = off.size; for (const r of off.keys()) changed.add(r);
      }
      if (on.length) { await q("UPDATE accounts SET status = 'available', retired_at = NULL, retired_why = NULL WHERE num = ANY($1::bigint[])", [on.map((r) => r.num)]); await app.did(q, on.map((r) => r.id), 'working_again', c.now); for (const r of on) changed.add(r); }
      const got = await app.remember(q, acts.flatMap(([r, l]) => (r.num ? l.map((e) => ({ ...e, account: r.num })) : []))); events = got.length;
      const mine = new Set(made.map((r) => r.num)), better = new Set([...changed].map((r) => r.num)); for (const num of got) if (!mine.has(num)) better.add(num);
      updated = better.size;
      if (platform === 'roblox') c.later.push(() => app.fill(c.now).catch((e) => app.log.error('waitlist:', e.code || e.message))); // what is new goes to whoever is waiting
      await audit(q, c, 'stock_uploaded', { ...who, platform, added, updated, action: asAction, events, retired });
    });
    // added: new accounts. updated: ones we had that got something new. already: nothing new in the line, or it can't be used.
    // missing: only entries, for an account we don't have. events: entries added to histories, over all of them.
    return { added, updated, already: list.length - added - updated - missing, missing, action: asAction, events, retired };
  };

  // The admin uploads a JSON file (the page batches it). Same core as POST /tool/ingest.
  on('POST /admin/upload', { body: 'any', big: { bytes: 8_388_608, ms: 60_000 } }, async (c) => {
    requireAdmin(c);
    return app.ingest(c, c.body, { user: c.user.id, session: c.session.id });
  });

  // ---- admin: browse every uploaded account (both kinds), and change the pools ----
  // This is the one place the big table is read row by row, so it is admin-only, paged, and never sends a cookie or a
  // password — only whether each is held. Filter by platform, purpose (sale/action) and status (available/sold/held:
  // held is one whose customer deleted their alts.sc account).
  const PER = 50, STATUS = { available: ['available', 'kept'], sold: ['delivered'], held: ['held'], retired: ['retired'] }, SHOWN = { available: 'available', kept: 'available', delivered: 'sold', held: 'held', retired: 'retired' }; // kept: set aside for an order on the waitlist, and still ours
  // Everything the panel may show about an account, and nothing it may not: the sealed cookie and password never leave.
  const COLS = `a.id, a.platform, a.purpose, a.status, a.owner_id, a.country_code, a.city, a.region, a.roblox_id, a.username, a.made_at, a.created_at, a.delivered_at, a.held_at, a.retired_at, a.retired_why,
                v.birth_year, v.tz, v.device, v.proxy_session, (v.cookie_sealed IS NOT NULL) AS has_cookie, (v.password_sealed IS NOT NULL) AS has_password`;
  const accountView = (r) => ({
    id: r.id, platform: r.platform, purpose: r.purpose,
    status: SHOWN[r.status], sold_to: r.owner_id || null, username: r.username || null,
    country: r.country_code || null, city: r.city || null, region: r.region || null,
    roblox_id: r.roblox_id ? Number(r.roblox_id) : null, birth_year: r.birth_year || null, tz: r.tz || null,
    device: r.device || null, proxy_session: r.proxy_session || null,
    has_cookie: r.has_cookie, has_password: r.has_password,
    made_at: iso(r.made_at), added_at: iso(r.created_at), sold_at: iso(r.delivered_at), held_at: iso(r.held_at), retired_at: iso(r.retired_at), retired_why: r.retired_why || null,
  });
  const badAcc = (id) => typeof id !== 'string' || !/^acc_[A-Za-z0-9]{6,16}$/.test(id);
  const loadAccount = async (id) => { const r = await db.q.one(`SELECT ${COLS} FROM accounts a JOIN account_vault v USING (num) WHERE a.id = $1`, [id]); return r ? accountView(r) : null; };
  // An account only in the pool (not sold) can be moved or removed; a sold one belongs to its buyer and is left alone.
  const availFor = async (id, verb, dead = false) => { // dead: one that stopped working will do
    if (badAcc(id)) throw new Refused(404, 'not_found', "That account can't be found.");
    const r = await db.q.one('SELECT id, status FROM accounts WHERE id = $1', [id]);
    if (!r) throw new Refused(404, 'not_found', "That account can't be found.");
    if (r.status === 'kept') throw new Refused(409, 'kept', `That account is set aside for an order on the waitlist, so it can't be ${verb}.`);
    if (r.status === 'retired' && !dead) throw new Refused(409, 'retired', `That account stopped working, so it can't be ${verb}.`);
    if (r.status !== 'available' && r.status !== 'retired') throw new Refused(409, 'sold', `That account is sold, so it can't be ${verb}.`);
    return r;
  };

  // The newest first, the oldest, or along the places by name; all of a pool, the ones in a country or city, or the ones a
  // search finds: the start of a username, a Roblox ID or an account's own id. `after` is the last id of the page before: the
  // list then goes on from there, so the thousandth page takes as long as the first. Without it, `page` is counted to. The
  // total is read from the pool's own count. `places=1` adds where they are, and a search how many it finds in each pool.
  const pool = pools(db);
  on('GET /admin/accounts', {}, async (c) => {
    requireAdmin(c);
    const sp = c.url.searchParams, platform = PLATFORMS.includes(sp.get('platform')) ? sp.get('platform') : null, purpose = ['sale', 'action'].includes(sp.get('purpose')) ? sp.get('purpose') : null;
    const states = Object.hasOwn(STATUS, sp.get('status') || '') ? STATUS[sp.get('status')] : null, sort = ['oldest', 'place'].includes(sp.get('sort')) ? sp.get('sort') : 'newest', { cc, city } = placeIn(sp), up = sort === 'oldest';
    const find = (sp.get('q') || '').trim().replace(/^@/, '').slice(0, 60), p = Math.max(1, Math.min(2000, parseInt(sp.get('page'), 10) || 1));
    const last = !badAcc(sp.get('after')) && sort !== 'place' ? await db.q.one('SELECT num::text AS num FROM accounts WHERE id = $1', [sp.get('after')]) : null, after = last && last.num, skip = after ? 0 : (p - 1) * PER;
    const show = async (nums) => (await db.q(`SELECT ${COLS} FROM accounts a JOIN account_vault v USING (num) JOIN unnest($1::bigint[]) WITH ORDINALITY AS x(num, i) USING (num) ORDER BY x.i`, [nums])).map(accountView);
    const answer = async (total, nums, rows, more = {}) => ({ page: p, per_page: PER, total, accounts: await show(nums), ...(sp.get('places') === '1' && rows ? { places: tree(rows, await pointsOf(db.q, rows)) } : {}), ...more });
    const here = (r) => (!cc || r.cc === cc) && (!city || r.city === city), sum = (l) => l.reduce((n, r) => n + r.n, 0);

    if (find) {
      const args = [find.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%'], where = ['lower(a.username) LIKE $1']; if (/^\d{1,18}$/.test(find)) where.push(`a.roblox_id = $${args.push(find)}`); if (!badAcc(find)) where.push(`a.id = $${args.push(find)}`);
      let sql = `FROM accounts a WHERE a.platform = ANY($${args.push(platform ? [platform] : PLATFORMS)}) AND (${where.join(' OR ')})`;
      const rows = await db.q(`SELECT a.status, a.purpose, a.country_code AS cc, a.city, count(*)::int AS n ${sql} GROUP BY 1, 2, 3, 4`, args), counts = none(); for (const r of rows) counts[r.purpose][SHOWN[r.status]] += r.n;
      const mine = rows.filter((r) => (!states || states.includes(r.status)) && (!purpose || r.purpose === purpose));
      if (states) sql += ` AND a.status = ANY($${args.push(states)})`; if (purpose) sql += ` AND a.purpose = $${args.push(purpose)}`; if (cc) sql += ` AND a.country_code = $${args.push(cc)}`; if (cc && city) sql += ` AND a.city = $${args.push(city)}`;
      if (after) sql += ` AND a.num ${up ? '>' : '<'} $${args.push(after)}`; const order = sort === 'place' ? byPlace(args.push(CODES)) : `a.num ${up ? 'ASC' : 'DESC'}`;
      return answer(sum(mine.filter(here)), (await db.q(`SELECT a.num::text AS num ${sql} ORDER BY ${order} LIMIT ${PER} OFFSET ${skip}`, args)).map((r) => r.num), mine, { counts });
    }

    // by place: from how many there are in each
    const wants = platform && states && (cc || sort === 'place' || sp.get('places') === '1'), rows = wants ? await pool.counts(platform, states, purpose ? [purpose] : ['sale', 'action']) : null;
    if (wants && (cc || sort === 'place')) {
      const l = rows.filter(here), total = sum(l), parts = sort === 'place' ? pool.covering(l, skip, PER) : l;
      return answer(total, parts.length ? await pool.page(platform, parts, { sort, skip, take: PER, after }) : [], rows);
    }

    const args = [], where = [], add = (k, v) => where.push(`${k} = $${args.push(v)}`); if (platform) add('platform', platform); if (purpose) add('purpose', purpose);
    const all = states || Object.keys(SHOWN), total = Number((await db.q.one(`SELECT coalesce(sum(n), 0) AS n FROM pool_counts WHERE status = ANY($${args.length + 1})${where.map((w) => ' AND ' + w).join('')}`, [...args, all])).n);
    if (after) where.push(`num ${up ? '>' : '<'} $${args.push(after)}`);
    // the state is one of our own words, written into the query so PostgreSQL can see which pool's index answers it. The
    // ones set aside for the waitlist are still ours: they are a list of their own, and the newest of the two are shown
    const some = (state) => `(SELECT num FROM accounts WHERE ${[state ? `status = '${state}'` : 'true', ...where].join(' AND ')} ORDER BY num ${up ? 'ASC' : 'DESC'} LIMIT ${skip + PER})`;
    return answer(total, (await db.q(`SELECT x.num::text AS num FROM (${(states || [null]).map(some).join(' UNION ALL ')}) x ORDER BY x.num ${up ? 'ASC' : 'DESC'} LIMIT ${PER} OFFSET ${skip}`, args)).map((r) => r.num), rows);
  });

  // Move one account between the pools (sale <-> action). The count fixes itself through the trigger.
  on('POST /admin/accounts/:id/purpose', { body: { purpose: oneOf('sale', 'action') } }, async (c) => {
    requireAdmin(c);
    const r = await availFor(c.params.id, 'moved between pools');
    await db.q('UPDATE accounts SET purpose = $2 WHERE id = $1 AND status = $3', [r.id, c.body.purpose, 'available']);
    await audit(db.q, c, 'account_purpose', { user: c.user.id, session: c.session.id, account: r.id, purpose: c.body.purpose });
    return loadAccount(r.id);
  });

  // Take one account out of the pool for good.
  on('POST /admin/accounts/:id/remove', {}, async (c) => {
    requireAdmin(c);
    const r = await availFor(c.params.id, 'removed', true);
    await db.q('DELETE FROM accounts WHERE id = $1 AND status = $2', [r.id, r.status]);
    await audit(db.q, c, 'account_removed', { user: c.user.id, session: c.session.id, account: r.id });
    return { removed: true, id: r.id };
  });

  // The same, to many at once: op 'purpose' (with a purpose) or 'remove'. Sold or missing ids are skipped, not an error.
  on('POST /admin/accounts/bulk', { body: 'any', big: { bytes: 262_144, ms: 10_000 } }, async (c) => {
    requireAdmin(c);
    const b = c.body && typeof c.body === 'object' ? c.body : {};
    const ids = [...new Set(Array.isArray(b.ids) ? b.ids.filter((x) => !badAcc(x)) : [])];
    if (!ids.length) throw new Refused(400, 'no_ids', 'Choose some accounts first.');
    if (ids.length > 5000) throw new Refused(413, 'too_many', 'Up to 5000 accounts at a time.');
    if (b.op !== 'purpose' && b.op !== 'remove') throw new Refused(400, 'bad_op', 'That is not something that can be done to the pool.');
    if (b.op === 'purpose' && b.purpose !== 'sale' && b.purpose !== 'action') throw new Refused(400, 'bad_purpose', 'A purpose is either "sale" or "action".');
    let changed = 0;
    await db.tx(async (q) => {
      const done = b.op === 'purpose'
        ? await q('UPDATE accounts SET purpose = $2 WHERE id = ANY($1) AND status = $3 RETURNING id', [ids, b.purpose, 'available'])
        : await q("DELETE FROM accounts WHERE id = ANY($1) AND status IN ('available', 'retired') RETURNING id", [ids]);
      changed = done.length;
      await audit(q, c, 'accounts_bulk', { user: c.user.id, session: c.session.id, op: b.op, purpose: b.purpose || null, asked: ids.length, changed });
    });
    return { changed, skipped: ids.length - changed };
  });

  // How many of each kind in each pool, per platform. Read from the pools' own counts.
  const none = () => ({ sale: { available: 0, sold: 0, held: 0, retired: 0 }, action: { available: 0, sold: 0, held: 0, retired: 0 } });
  on('GET /admin/accounts/summary', {}, async (c) => {
    requireAdmin(c);
    const out = {};
    for (const p of PLATFORMS) out[p] = none();
    for (const r of await db.q('SELECT platform, purpose, status, n FROM pool_counts')) out[r.platform][r.purpose][SHOWN[r.status]] += Number(r.n);
    return out;
  });
}
