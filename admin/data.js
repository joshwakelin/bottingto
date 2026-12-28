// Everything the admin panel asks for, in one place. Each function says what it is given and what the page expects
// back. All of it goes to the API at /api/v1 (server/accounts/admin.js, users.js, stock.js and prices.js): who the admin
// is, the stock, the upload, the prices, the list of admins, and the customer management — every user, one in full, their orders
// and balance changes, and crediting, suspending and restoring them.
//
// On trouble a call rejects with { status, code, message }. A 401 sends the page to sign in; a 403 from me() shows
// "This page is for admins". The message is written for a person and shown as it is.
//
// A platform is 'roblox', 'discord' or 'instagram'. Money is in whole cents, times are ISO.
const AdminData = (() => {
  const BASE = (typeof CONFIG !== 'undefined' && CONFIG.api) || (window.BOTS_CONFIG && window.BOTS_CONFIG.api) || '/api/v1';
  const q = (o) => Object.entries(o || {}).filter(([, v]) => v !== '' && v != null).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  const u = (id) => '/admin/users/' + encodeURIComponent(id);

  async function call(method, path, body) {
    const init = { method, credentials: 'include', headers: { Accept: 'application/json' } };
    if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    let res;
    try { res = await fetch(BASE + path, init); }
    catch { throw { status: 0, code: 'offline', message: "Couldn't reach the server." }; }
    let data = null; try { data = await res.json(); } catch { /* no body, e.g. 204 */ }
    if (!res.ok) { const e = (data && data.error) || {}; throw { status: res.status, code: e.code, message: e.message || 'Something went wrong.' }; }
    return data;
  }

  // a file, as a Blob
  async function file(path) {
    let res; try { res = await fetch(BASE + path, { credentials: 'include' }); } catch { throw { status: 0, code: 'offline', message: "Couldn't reach the server." }; }
    if (!res.ok) { const e = ((await res.json().catch(() => null)) || {}).error || {}; throw { status: res.status, code: e.code, message: e.message || 'Something went wrong.' }; }
    return res.blob();
  }
  const pod = (id) => '/admin/instances/' + encodeURIComponent(id);

  return {
    // -> { id, username, picture }   the admin who is looking (403 if not an admin)
    me: () => call('GET', '/admin/me'),

    // ---- the overview. What each answer holds is in admin/FRONTEND.md. A card is hidden while the API has no answer for it
    // -> { services: [{ id, name, about, balance_cents, day_cents, low, url }] }   what is left with everything we pay for
    services: () => call('GET', '/admin/services'),
    // -> { instances: [Instance] }   our servers on Vast.ai, the newest first
    instances: () => call('GET', '/admin/instances'),
    // ({ platform, type }) -> the Instance, starting
    // how many of our instances should run on that server. The answer is the server
    instanceWorkers: (id, workers) => call('POST', pod(id) + '/workers', { workers }),
    instanceStart: (what) => call('POST', '/admin/instances', what),
    // (id, platform) -> the Instance   which platform it is for, once: 409 if it already has one
    instancePlatform: (id, platform) => call('POST', pod(id) + '/platform', { platform }),
    // (id) -> the Instance   stopping, or stopped
    instanceStop: (id) => call('POST', pod(id) + '/stop'),
    // (id) -> { lines: [{ at, text }] }   what it has written, the newest last
    instanceLogs: (id) => call('GET', pod(id) + '/logs'),
    // (id) -> a Blob   the JSON file it made, once it has stopped
    instanceFile: (id) => file(pod(id) + '/file'),
    // ({ days, tz } or { from, to, tz }) -> { by, total_cents, payments, before_cents, bars, providers }   what customers paid us
    moneyIn: (opts) => call('GET', '/admin/money?' + q(opts)),

    // ---- upload
    // -> { roblox: Stock, discord: Stock, instagram: Stock }
    //    Stock: { total, ungrouped, countries: [{ code, name, stock, cities: [{ name, stock }] }] }
    stock: () => call('GET', '/admin/stock'),
    // (platform, accounts, { purpose, onProgress }) -> { added, updated, already, missing, action, events, retired }
    //   sent in batches so a big file isn't one request: up to 500 accounts and about 4 MB in each. purpose is 'sale'
    //   (whole accounts to sell, the default) or 'action' (our own like/follow/favourite cookies — never sold, never
    //   counted as stock). The Upload screen must ask which. What each number means is in admin/FRONTEND.md.
    upload: async (platform, accounts, opts = {}) => {
      const all = Array.isArray(accounts) ? accounts : [];
      const purpose = opts.purpose === 'action' ? 'action' : 'sale';
      const onProgress = typeof opts === 'function' ? opts : opts.onProgress; // tolerate an old (…, progress) call
      const sum = { added: 0, updated: 0, already: 0, missing: 0, action: 0, events: 0, retired: 0 };
      if (onProgress) onProgress(0);
      for (let i = 0; i < all.length;) {
        const batch = AdminData.part(all, i);
        const r = await call('POST', '/admin/upload', { platform, purpose, accounts: batch });
        for (const k in sum) sum[k] += r[k] || 0;
        i += batch.length;
        if (onProgress) onProgress(i / all.length);
      }
      if (onProgress) onProgress(1);
      return sum;
    },

    // (accounts, i) -> what goes in one request, from the i-th on: accounts with a long history are bigger, so fewer fit
    part: (all, i) => { let n = 0, size = 0; while (i + n < all.length && n < 500 && (!n || size < 4e6)) { size += JSON.stringify(all[i + n]).length; n++; } return all.slice(i, i + n); },

    // ---- the account pool (both kinds), and changing it
    // ({ platform, purpose, status, q, country, city, sort, page, after, places }) -> { accounts: [Account], total, page, per_page }
    //    filters are optional. status is 'available', 'sold', 'held' (its customer deleted their bots.sc account) or
    //    'retired' (it stopped working). q is the start of a username, a Roblox ID or an account's id; the answer then has
    //    counts, how many it finds in each pool, like the summary. sort is 'newest', 'oldest' or 'place', along the countries
    //    by name. With places: 1 the answer has places: [{ code, name, n, cities: [{ name, n }] }], where that list's are.
    //    after is the last id of the page before: with it the thousandth page is as quick as the first. Account carries
    //    no cookie/password, only has_cookie / has_password. See admin/FRONTEND.md for the full Account shape.
    accounts: (opts) => call('GET', '/admin/accounts' + (q(opts) ? '?' + q(opts) : '')),
    // (id) -> { logs: [Log] }   everything that happened to one account, newest first, each with its IP.
    //    Not built yet: until it is, the call is refused and the page leaves the logs out (admin/FRONTEND.md).
    accountLogs: (id) => call('GET', '/admin/accounts/' + encodeURIComponent(id) + '/logs'),
    // -> { roblox: { sale: { available, sold, held, retired }, action: { … } }, discord: …, instagram: … }
    accountsSummary: () => call('GET', '/admin/accounts/summary'),
    // (id, 'sale'|'action') -> the Account   move one between pools (only while it is still in the pool)
    accountPurpose: (id, purpose) => call('POST', '/admin/accounts/' + encodeURIComponent(id) + '/purpose', { purpose }),
    // (id) -> { removed, id }   take one out of the pool for good
    accountRemove: (id) => call('POST', '/admin/accounts/' + encodeURIComponent(id) + '/remove'),
    // (ids[], 'purpose'|'remove', purpose?) -> { changed, skipped }   the same to many; sold/missing are skipped
    accountsBulk: (ids, op, purpose) => call('POST', '/admin/accounts/bulk', { ids, op, purpose }),

    // ---- prices
    // -> { prices: [{ id, platform, per, may_be_free, cents, selling, changed_at, changed_by }] }
    //    id is what is sold, such as 'roblox.accounts'; per is how many the price is for, 100 or 1. cents is null until decided.
    prices: () => call('GET', '/admin/prices'),
    // ('roblox.accounts', { cents, selling }) -> that price, as above   a new price, or on or off sale. Send one or both.
    price: (id, change) => call('POST', '/admin/prices', Object.assign({ id }, change)),

    // ---- users
    // ({ q, show, sort, page }) -> { users: [{ id, username, email, picture, balance_cents, spent_cents, orders, admin, two_step, suspended, last_active_at }],
    //    counts: { all, admins, suspended }, total, page, per_page }   show is 'admins', 'suspended' or left out for everyone;
    //    counts is how many of each the search finds. sort is 'newest', 'active', 'spent', 'orders' or 'balance'.
    users: (opts) => call('GET', '/admin/users' + (q(opts) ? '?' + q(opts) : '')),
    // (id) -> { id, username, email, picture, balance_cents, spent_cents, orders, created_at, last_active_at, logins, two_step, admin, suspended }
    //    suspended is null, or { at, by, note }.
    user: (id) => call('GET', u(id)),
    // (id, page) -> { orders: [{ platform, title, total_cents, status, location, created_at }], total, page, per_page }
    orders: (id, page) => call('GET', u(id) + '/orders?' + q({ page })),
    // (id, page) -> { changes: [{ title, note, cents, created_at }], total, page, per_page }   cents is signed.
    changes: (id, page) => call('GET', u(id) + '/changes?' + q({ page })),
    // (id, cents, note) -> the user, as user() returns.   cents is signed: negative takes money off.
    balance: (id, cents, note) => call('POST', u(id) + '/balance', { cents, note }),
    // (id, note) -> the user   (logs them out and keeps them out until restored)
    suspend: (id, note) => call('POST', u(id) + '/suspend', { note }),
    // (id) -> the user
    restore: (id) => call('POST', u(id) + '/restore'),

    // ---- admins
    // (username) -> { id, username, email, picture, two_step, last_active_at }   makes an existing account an admin
    add: (username) => call('POST', '/admin/admins', { username }),
    // (id)
    remove: (id) => call('POST', '/admin/admins/' + encodeURIComponent(id) + '/remove'),
  };
})();
