// Orders are the next piece of the API. Until they exist, a logged-in person has none: this answers exactly that, so
// the dashboard opens and shows itself empty. Everything else under /orders and /roblox says it isn't there yet.
// Stock, prices and places are in stock.js, and the accounts somebody owns in owned.js.
import { Refused } from './http.js';

export function notBuiltRoutes(app) {
  const { on } = app;
  on('GET /orders', {}, async () => ({ total: 0, orders: [] }));
  for (const top of ['orders', 'roblox']) {
    on(`GET /${top}/*`, {}, async () => { throw new Refused(404, 'not_found', "That wasn't found."); });
    on(`POST /${top}/*`, { body: 'any' }, async () => { throw new Refused(501, 'not_built', "Orders aren't open yet."); });
  }
}
