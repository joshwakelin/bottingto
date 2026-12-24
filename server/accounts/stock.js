// The accounts for sale: the admin's upload and stock, and the public counts the homepage and the Buy page show.
//
// Reads never scan the big table — every count comes from stock_counts (migration 003), which a trigger keeps in
// step. So /stock and the catalog are the same quick read whether a thousand accounts are in stock or a hundred
// million. Accounts are anonymous here: these routes send counts, places and prices, and never a username or cookie.
import { Refused, oneOf } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';

const PLATFORMS = ['roblox', 'discord', 'instagram'];
const MOST_PER_UPLOAD = 2000;

// Plain prices, in whole cents. A null shows as a dash on the page. Admin price-setting can come later.
const PRICING = {
  account_cents_per_100: 40, country_cents_per_100: 10, city_cents_per_100: 20,
  followers_cents_per_100: null, friend_requests_cents_per_100: null, game_likes_cents_per_100: null,
  customize_cents_per_account: { avatar: 1, display_name: 1, bio: 1, rotate: 1 },
};
const LIMITS = { accounts: [10, 10000], followers: [100, 100000], friend_requests: [10, 10000], game_likes: [100, 100000] };

// country code <-> name (lowercase alpha-2). The page has flags for a handful; the rest get a plain marker.
const CC2NAME = { us: 'United States', gb: 'United Kingdom', ca: 'Canada', au: 'Australia', de: 'Germany', fr: 'France', es: 'Spain', it: 'Italy', nl: 'Netherlands', pl: 'Poland', br: 'Brazil', mx: 'Mexico', ar: 'Argentina', in: 'India', jp: 'Japan', kr: 'South Korea', cn: 'China', ru: 'Russia', tr: 'Turkey', id: 'Indonesia', ph: 'Philippines', th: 'Thailand', vn: 'Vietnam', my: 'Malaysia', sg: 'Singapore', se: 'Sweden', no: 'Norway', fi: 'Finland', dk: 'Denmark', ie: 'Ireland', pt: 'Portugal', be: 'Belgium', at: 'Austria', ch: 'Switzerland', cz: 'Czechia', gr: 'Greece', ro: 'Romania', hu: 'Hungary', ua: 'Ukraine', za: 'South Africa', ng: 'Nigeria', eg: 'Egypt', sa: 'Saudi Arabia', ae: 'United Arab Emirates', il: 'Israel', nz: 'New Zealand', cl: 'Chile', co: 'Colombia', pe: 'Peru' };
const NAME2CC = Object.fromEntries(Object.entries(CC2NAME).map(([c, n]) => [n.toLowerCase(), c]));
const nameOf = (cc) => CC2NAME[cc] || cc.toUpperCase();
const normCC = (country) => { if (!country) return null; const s = String(country).trim(); if (/^[A-Za-z]{2}$/.test(s)) return s.toLowerCase(); return NAME2CC[s.toLowerCase()] || null; };

export function stockRoutes(app) {
  const { on, db, audit, seal, hash, ID, requireAdmin } = app;

  // One read of the summary, shaped per platform: total, how many have no country, and every country with its cities.
  const summary = async () => {
    const rows = await db.q("SELECT platform, cc, city, n FROM stock_counts WHERE n > 0");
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
    const rows = await db.q('SELECT platform, sum(n)::int AS n FROM stock_counts GROUP BY platform');
    const out = {}; for (const p of PLATFORMS) out[p] = 0;
    for (const r of rows) if (r.platform in out) out[r.platform] = r.n;
    return out;
  });

  // The Buy page: prices, amount limits, and how many are ready in each place. Still no account.
  on('GET /roblox/catalog', {}, async () => {
    const s = shape((await summary()).roblox);
    return { pricing: PRICING, limits: LIMITS, locations: s.countries.map((c) => ({ code: c.code, name: c.name, cities: c.cities })) };
  });

  // ---- admin: the whole stock by platform ----
  on('GET /admin/stock', {}, async (c) => { requireAdmin(c); const all = await summary(); return Object.fromEntries(PLATFORMS.map((p) => [p, shape(all[p])])); });

  // ---- admin: bring accounts in from a JSON file (sent in batches by the page) ----
  // Roblox and Instagram carry a { cookie }, Discord a { token }; the rest of the Roblox record is kept for the
  // buyer. A line already in stock, or a Roblox line that wasn't a success, is left out and counted as "already".
  //
  // Two kinds come through here. By default an upload is for sale (whole accounts, sold as cookies, counted as
  // stock). Send "purpose": "action" on the upload — or on a single line — to bring them in as action accounts: kept
  // for our own likes/follows/favourites, never sold, never counted. The page sets this; a line's own `purpose` wins.
  on('POST /admin/upload', { body: 'any', big: { bytes: 8_388_608, ms: 60_000 } }, async (c) => {
    requireAdmin(c);
    const b = c.body && typeof c.body === 'object' ? c.body : {};
    if (!PLATFORMS.includes(b.platform)) throw new Refused(400, 'bad_platform', 'Say which platform the accounts are for.');
    const platform = b.platform, list = Array.isArray(b.accounts) ? b.accounts : [];
    if (list.length > MOST_PER_UPLOAD) throw new Refused(413, 'too_many', `Send up to ${MOST_PER_UPLOAD} accounts at a time.`);
    if (b.purpose !== undefined && b.purpose !== 'sale' && b.purpose !== 'action') throw new Refused(400, 'bad_purpose', 'A purpose is either "sale" or "action".');
    const forBatch = b.purpose === 'action' ? 'action' : 'sale';
    const purposeOf = (raw) => (raw.purpose === 'action' ? 'action' : raw.purpose === 'sale' ? 'sale' : forBatch);
    let added = 0, already = 0, asAction = 0;
    await db.tx(async (q) => {
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') { already++; continue; }
        if (platform === 'roblox' && raw.outcome && raw.outcome !== 'success') { already++; continue; }
        const secret = platform === 'discord' ? raw.token : raw.cookie;
        if (!secret && !raw.uuid) { already++; continue; }
        const key = secret ? hash('stock', secret).toString('hex') : 'uuid:' + raw.uuid;
        const id = 'acc_' + pick(ID, 12);
        const purpose = purposeOf(raw);
        const row = await q.one(
          `INSERT INTO accounts (id, platform, status, purpose, dedupe_key, country_code, city, region, roblox_id, birth_year, tz, device, cookie_sealed, password_sealed, proxy_session, made_at, created_at)
           VALUES ($1, $2, 'available', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
           ON CONFLICT (platform, dedupe_key) DO NOTHING RETURNING id`,
          [id, platform, purpose, key, normCC(raw.country), (raw.city && String(raw.city).trim()) || null, raw.region || null,
           raw.roblox_id || null, raw.birth_year || null, raw.tz || null,
           raw.device ? JSON.stringify(raw.device) : null,
           secret ? seal(String(secret), id) : null,
           raw.password ? seal(String(raw.password), id) : null,
           raw.proxy_session || null, raw.utc_created || null, c.now]);
        if (row) { added++; if (purpose === 'action') asAction++; } else already++;
      }
      await audit(q, c, 'stock_uploaded', { user: c.user.id, session: c.session.id, platform, added, already, action: asAction });
    });
    return { added, already, action: asAction };
  });

  // ---- admin: browse every uploaded account (both kinds), and change the pools ----
  // This is the one place the big table is read row by row, so it is admin-only, paged, and never sends a cookie or a
  // password — only whether each is held. Filter by platform, purpose (sale/action) and status (available/sold).
  const PER = 50;
  // Everything the panel may show about an account, and nothing it may not: the sealed cookie and password never leave.
  const COLS = `id, platform, purpose, status, owner_id, country_code, city, region, roblox_id, birth_year, tz, device,
                proxy_session, (cookie_sealed IS NOT NULL) AS has_cookie, (password_sealed IS NOT NULL) AS has_password,
                made_at, created_at, delivered_at`;
  const accountView = (r) => ({
    id: r.id, platform: r.platform, purpose: r.purpose,
    status: r.status === 'delivered' ? 'sold' : 'available', sold_to: r.owner_id || null,
    country: r.country_code || null, city: r.city || null, region: r.region || null,
    roblox_id: r.roblox_id ? Number(r.roblox_id) : null, birth_year: r.birth_year || null, tz: r.tz || null,
    device: r.device || null, proxy_session: r.proxy_session || null,
    has_cookie: r.has_cookie, has_password: r.has_password,
    made_at: iso(r.made_at), added_at: iso(r.created_at), sold_at: iso(r.delivered_at),
  });
  const badAcc = (id) => typeof id !== 'string' || !/^acc_[A-Za-z0-9]{6,16}$/.test(id);
  const loadAccount = async (id) => { const r = await db.q.one(`SELECT ${COLS} FROM accounts WHERE id = $1`, [id]); return r ? accountView(r) : null; };
  // An account only in the pool (not sold) can be moved or removed; a sold one belongs to its buyer and is left alone.
  const availFor = async (id, verb) => {
    if (badAcc(id)) throw new Refused(404, 'not_found', "That account can't be found.");
    const r = await db.q.one('SELECT id, status FROM accounts WHERE id = $1', [id]);
    if (!r) throw new Refused(404, 'not_found', "That account can't be found.");
    if (r.status !== 'available') throw new Refused(409, 'sold', `That account is sold, so it can't be ${verb}.`);
    return r;
  };

  on('GET /admin/accounts', {}, async (c) => {
    requireAdmin(c);
    const sp = c.url.searchParams;
    const where = [], args = [];
    const add = (sql, val) => { args.push(val); where.push(sql.replace('?', '$' + args.length)); };
    if (PLATFORMS.includes(sp.get('platform'))) add('platform = ?', sp.get('platform'));
    if (['sale', 'action'].includes(sp.get('purpose'))) add('purpose = ?', sp.get('purpose'));
    if (sp.get('status') === 'available' || sp.get('status') === 'sold') add('status = ?', sp.get('status') === 'sold' ? 'delivered' : 'available');
    const sql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const p = Math.max(1, Math.min(100000, parseInt(sp.get('page'), 10) || 1));
    const total = (await db.q.one(`SELECT count(*)::int AS n FROM accounts ${sql}`, args)).n;
    const rows = await db.q(`SELECT ${COLS} FROM accounts ${sql} ORDER BY created_at DESC, id DESC LIMIT ${PER} OFFSET ${(p - 1) * PER}`, args);
    return { page: p, per_page: PER, total, accounts: rows.map(accountView) };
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
    const r = await availFor(c.params.id, 'removed');
    await db.q('DELETE FROM accounts WHERE id = $1 AND status = $2', [r.id, 'available']);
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
        : await q('DELETE FROM accounts WHERE id = ANY($1) AND status = $2 RETURNING id', [ids, 'available']);
      changed = done.length;
      await audit(q, c, 'accounts_bulk', { user: c.user.id, session: c.session.id, op: b.op, purpose: b.purpose || null, asked: ids.length, changed });
    });
    return { changed, skipped: ids.length - changed };
  });

  // How many of each kind, for sale or already sold, per platform. One grouped read — admin-only and occasional.
  on('GET /admin/accounts/summary', {}, async (c) => {
    requireAdmin(c);
    const rows = await db.q('SELECT platform, purpose, status, count(*)::int AS n FROM accounts GROUP BY platform, purpose, status');
    const out = {};
    for (const p of PLATFORMS) out[p] = { sale: { available: 0, sold: 0 }, action: { available: 0, sold: 0 } };
    for (const r of rows) { const k = out[r.platform]; if (!k || !k[r.purpose]) continue; k[r.purpose][r.status === 'delivered' ? 'sold' : 'available'] = r.n; }
    return out;
  });
}
