// The dashboard's other reads. Orders, stock and prices are the next piece of the API. Until they exist, a logged-in
// person has no orders and no accounts, nothing is in stock and nothing has a price: these answer exactly that, so
// the dashboard opens and shows itself empty. Everything else under /orders and /roblox says it isn't there yet.
import { Refused } from './http.js';

export function notBuiltRoutes(app) {
  const { on } = app;
  const n = (c, name, least, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(least, v)) : or; };
  on('GET /orders', {}, async () => ({ total: 0, orders: [] }));
  on('GET /roblox/accounts', {}, async (c) => ({ total: 0, page: n(c, 'page', 1, 1_000_000, 1), per_page: n(c, 'per_page', 1, 100, 8), accounts: [] }));
  // A null price shows as a dash, and no location means nothing to pick.
  on('GET /roblox/catalog', {}, async () => ({
    pricing: { account_cents_per_100: null, country_cents_per_100: null, city_cents_per_100: null, followers_cents_per_100: null, friend_requests_cents_per_100: null, game_likes_cents_per_100: null, customize_cents_per_account: { avatar: null, display_name: null, bio: null, rotate: null } },
    limits: {}, locations: [],
  }));
  for (const top of ['orders', 'roblox']) {
    on(`GET /${top}/*`, {}, async () => { throw new Refused(404, 'not_found', "That wasn't found."); });
    on(`POST /${top}/*`, { body: 'any' }, async () => { throw new Refused(501, 'not_built', "Orders aren't open yet."); });
  }
}
