// What isn't sold yet: followers, friend requests, game likes, and changes to accounts someone has. Each of those is
// done to an account, and there is no way to hand that work out yet (NOTES.md). Until there is, ordering one says so.
// Buying accounts is in orders.js.
import { Refused } from './http.js';

export function notBuiltRoutes(app) {
  const { on } = app;
  for (const top of ['orders', 'roblox']) {
    on(`GET /${top}/*`, {}, async () => { throw new Refused(404, 'not_found', "That wasn't found."); });
    on(`POST /${top}/*`, { body: 'any' }, async () => { throw new Refused(501, 'not_built', "That isn't open yet."); });
  }
}
