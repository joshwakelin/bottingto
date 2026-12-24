// Everything the admin panel asks for, in one place. Each function says what it is given and what the page expects
// back. All of it goes to the API at /api/v1 (server/accounts/admin.js, users.js and stock.js): who the admin is,
// the stock, the upload, the list of admins, and the customer management — every user, one in full, their orders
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

  return {
    // -> { id, username, picture }   the admin who is looking (403 if not an admin)
    me: () => call('GET', '/admin/me'),

    // ---- upload
    // -> { roblox: Stock, discord: Stock, instagram: Stock }
    //    Stock: { total, ungrouped, countries: [{ code, name, stock, cities: [{ name, stock }] }] }
    stock: () => call('GET', '/admin/stock'),
    // (platform, accounts, { purpose, onProgress }) -> { added, already, action }   sent in batches so a big file
    //   isn't one request. purpose is 'sale' (whole accounts to sell, the default) or 'action' (our own
    //   like/follow/favourite cookies — never sold, never counted as stock). The Upload screen must ask which.
    upload: async (platform, accounts, opts = {}) => {
      const all = Array.isArray(accounts) ? accounts : [];
      const purpose = opts.purpose === 'action' ? 'action' : 'sale';
      const onProgress = typeof opts === 'function' ? opts : opts.onProgress; // tolerate an old (…, progress) call
      const SIZE = 500;
      let added = 0, already = 0, action = 0;
      if (onProgress) onProgress(0);
      for (let i = 0; i < all.length; i += SIZE) {
        const batch = all.slice(i, i + SIZE);
        const r = await call('POST', '/admin/upload', { platform, purpose, accounts: batch });
        added += r.added || 0; already += r.already || 0; action += r.action || 0;
        if (onProgress) onProgress(Math.min(1, (i + batch.length) / (all.length || 1)));
      }
      if (onProgress) onProgress(1);
      return { added, already, action };
    },

    // ---- the account pool (both kinds), and changing it
    // ({ platform, purpose, status, page }) -> { accounts: [Account], total, page, per_page }
    //    filters are optional. status is 'available' or 'sold'. Account carries no cookie/password, only has_cookie
    //    / has_password. See admin/FRONTEND.md for the full Account shape.
    accounts: (opts) => call('GET', '/admin/accounts' + (q(opts) ? '?' + q(opts) : '')),
    // -> { roblox: { sale: { available, sold }, action: { available, sold } }, discord: …, instagram: … }
    accountsSummary: () => call('GET', '/admin/accounts/summary'),
    // (id, 'sale'|'action') -> the Account   move one between pools (only while it is still in the pool)
    accountPurpose: (id, purpose) => call('POST', '/admin/accounts/' + encodeURIComponent(id) + '/purpose', { purpose }),
    // (id) -> { removed, id }   take one out of the pool for good
    accountRemove: (id) => call('POST', '/admin/accounts/' + encodeURIComponent(id) + '/remove'),
    // (ids[], 'purpose'|'remove', purpose?) -> { changed, skipped }   the same to many; sold/missing are skipped
    accountsBulk: (ids, op, purpose) => call('POST', '/admin/accounts/bulk', { ids, op, purpose }),

    // ---- users
    // ({ q, sort, page }) -> { users: [{ id, username, email, picture, balance_cents, spent_cents, orders, suspended, last_active_at }], total, page, per_page }
    //    sort is 'newest', 'active' or 'spent'.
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
    // -> [{ id, username, email, picture, two_step, last_active_at }]
    admins: () => call('GET', '/admin/admins'),
    // (username) -> the new admin, as above
    add: (username) => call('POST', '/admin/admins', { username }),
    // (id)
    remove: (id) => call('POST', '/admin/admins/' + encodeURIComponent(id) + '/remove'),
  };
})();
