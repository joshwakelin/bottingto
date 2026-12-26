// What has no price yet: followers, friend requests and game likes (accounts/prices.js). Ordering one says so.
import { Refused } from './http.js';

export function notBuiltRoutes(app) {
  const { on } = app;
  for (const top of ['orders', 'roblox']) {
    on(`GET /${top}/*`, {}, async () => { throw new Refused(404, 'not_found', "That wasn't found."); });
    on(`POST /${top}/*`, { body: 'any' }, async () => { throw new Refused(501, 'not_built', "That has no price yet, so it can't be ordered."); });
  }
}
