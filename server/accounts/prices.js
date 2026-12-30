// What is sold, what it costs, and the total of an order. The prices themselves are in the database, where the admin
// panel's Prices page changes them. The Buy page works out the same total (`quote` in panel/core.js) from what the
// catalog gives it; the one that counts is worked out here.
import { Refused, wrong, text, bool } from './http.js';
import { iso } from './shared.js';

export const PLATFORMS = ['roblox', 'discord', 'instagram'];
export const LIMITS = { accounts: [10, 10000], followers: [100, 100000], friend_requests: [10, 10000], game_likes: [100, 100000], online_members: [10, 10000], offline_members: [10, 10000], dynamic_members: [10, 10000], likes: [100, 100000], comments: [10, 10000], views: [100, 1000000] };
// Adding funds: the least, the most and the amounts to pick from. `bonus_cents` is what is given on top from that amount up.
export const FUNDS = { min_cents: 500, max_cents: 200_000, default_cents: 2500, presets: [1000, 2500, 10_000, 50_000].map((amount_cents) => ({ amount_cents, bonus_cents: 0 })) };

// Changes made to an account itself, each for one account. The tool that looks after the accounts makes them (jobs.js)
export const EXTRAS = ['avatar', 'display_name', 'bio', 'rotate'];
// The ones that go on by themselves, and are paid for again each month until they are stopped (`renewals` in orders.js)
// Members of a Discord server that are kept signed in are too (members.js)
export const MONTHLY = { roblox: ['rotate'], discord: ['rotate', 'online_members', 'dynamic_members'], instagram: ['rotate'] };
// Each platform's own actions: sent to a profile, a game, a server or a post over some days. SENDS is all of them
export const SENT = { roblox: ['followers', 'friend_requests', 'game_likes'], discord: ['online_members', 'offline_members', 'dynamic_members'], instagram: ['likes', 'followers', 'comments', 'views'] };
export const SENDS = [...new Set(Object.values(SENT).flat())];
// The ones where the platform itself shows who did it: a profile's followers and requests, a server's members, who liked or
// commented on a post. Nobody can look up who liked a game or viewed a post, so of those we never say which account it was
export const SEEN = { roblox: ['followers', 'friend_requests'], discord: ['online_members', 'offline_members', 'dynamic_members'], instagram: ['likes', 'followers', 'comments'] };
// About an account itself, on every platform: priced for each account. A platform's own actions are priced for a hundred
const EACH = ['accounts', 'country', 'city', 'presence', 'presence_text', 'presence_hours', ...EXTRAS];
const NAMES = { accounts: 'Accounts', country: 'Country targeting', city: 'City targeting', avatar: 'Random avatars', display_name: 'Display names', bio: 'Bios', rotate: 'Rotating profiles', followers: 'Followers', friend_requests: 'Friend requests', game_likes: 'Game likes', online_members: 'Online members', dynamic_members: 'Dynamic members', presence: 'Presence changes', presence_text: 'Status texts', presence_hours: 'Set hours', offline_members: 'Offline members', likes: 'Likes', comments: 'Comments', views: 'Views' };
// `per` is how many the price is for. One that is added to another's price may be nothing; the rest can't be
const PER = (id) => (EACH.includes(id.split('.')[1]) ? 1 : 100), FREE = (id) => ['country', 'city', 'presence', 'presence_text', 'presence_hours', ...EXTRAS].includes(id.split('.')[1]);

export const per100 = (rate, n) => Math.round((rate * n) / 100);
// A price for one can have parts of a cent, down to a hundredth. What so many come to is in whole cents (`forAll` in panel/core.js)
export const forAll = (rate, n) => Math.round((Math.round(rate * 100) * n) / 100);
export const dollars = (cents) => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const closed = (what) => new Refused(409, 'not_for_sale', `${NAMES[what]} ${what === 'country' || what === 'city' ? "isn't" : "aren't"} for sale right now.`);

export function priceRoutes(app) {
  const { on, db, audit, requireAdmin } = app;

  // The prices as they are this moment. at('followers') is what it costs, or null when it isn't for sale. A city is a
  // place in a country, so it can't be picked when countries can't.
  app.prices = async (q, platform) => {
    const all = new Map((await q('SELECT id, cents::float8 AS cents, selling FROM prices WHERE starts_with(id, $1) ORDER BY id', [platform + '.'])).map((r) => [r.id.slice(platform.length + 1), r.selling ? r.cents : null]));
    const at = (what) => (what === 'city' && all.get('country') === null ? null : all.get(what) ?? null), need = (what) => { const c = at(what); if (c === null) throw closed(what); return c; };
    return {
      at, on: [...all.keys()].filter((k) => at(k) !== null),
      // what a set of changes comes to for one account, with parts of a cent in it
      each: (extras) => Math.round(extras.reduce((n, k) => n + need(k) * 100, 0)) / 100,
      // what so many accounts come to: the accounts, where they are, and what goes on each
      accounts: ({ quantity, country, city, extras = [] }) => { const base = need('accounts'), place = !country ? 0 : need(city ? 'city' : 'country'); return forAll(base, quantity) + forAll(place, quantity) + forAll(extras.reduce((n, k) => n + need(k) * 100, 0) / 100, quantity); },
      sent: (what, quantity) => Math.max(1, per100(need(what), quantity)),
    };
  };
  app.pricing = async (platform) => { const { at } = await app.prices(db.q, platform); return {
    account_cents: at('accounts'), country_cents: at('country'), city_cents: at('city'),
    ...Object.fromEntries(SENT[platform].map((k) => [k + '_cents_per_100', at(k)])), customize_cents_per_account: Object.fromEntries(EXTRAS.map((k) => [k, at(k)])), monthly: MONTHLY[platform], ...(platform === 'discord' ? { presence_cents_per_member: { change: at('presence'), text: at('presence_text'), hours: at('presence_hours') } } : {}),
  }; };

  // What is for sale on each platform. One that has anything is open in the dashboard, and one that has nothing isn't in it
  app.selling = async () => Object.fromEntries(await Promise.all(PLATFORMS.map(async (p) => [p, (await app.prices(db.q, p)).on])));

  // For the homepage: what is for sale and its price, and nothing else. No session, as with /stock
  on('GET /prices', { auth: 'none' }, async () => Object.fromEntries((await db.q('SELECT id, cents::float8 AS cents FROM prices WHERE selling ORDER BY id')).map((r) => [r.id, r.cents])));

  // ---- the admin's Prices page
  const view = (r) => ({ id: r.id, platform: r.id.split('.')[0], per: PER(r.id), may_be_free: FREE(r.id), cents: r.cents === null ? null : Number(r.cents), selling: r.selling, changed_at: iso(r.changed_at), changed_by: r.changed_by });
  on('GET /admin/prices', {}, async (c) => { requireAdmin(c); return { prices: (await db.q('SELECT * FROM prices ORDER BY id')).map(view) }; });
  // One at a time: a new price, or whether it is for sale. What someone was already charged, or is waiting for at the price
  // they were shown, stays as it was.
  const cents = (v) => { if (typeof v !== 'number' || !(v >= 0 && v <= 1_000_000) || Math.round(v * 100) / 100 !== v) throw wrong('A price is at most $10,000, to a hundredth of a cent.', 'bad_price'); return v; };
  on('POST /admin/prices', { body: { id: text(60), 'cents?': cents, 'selling?': bool } }, async (c) => {
    requireAdmin(c);
    const b = c.body, r = await db.tx(async (q) => {
      const was = await q.one('SELECT * FROM prices WHERE id = $1 FOR UPDATE', [b.id]); if (!was) throw new Refused(404, 'not_found', "That isn't something we sell.");
      was.cents = was.cents === null ? null : Number(was.cents); const now = { cents: b.cents ?? was.cents, selling: b.selling ?? was.selling };
      if (now.cents === 0 && !FREE(b.id)) throw wrong('This one needs a price.', 'bad_price');
      if (PER(b.id) !== 1 && !Number.isInteger(now.cents ?? 0)) throw wrong('A price for 100 is in whole cents.', 'bad_price');
      if (now.selling && now.cents === null) throw new Refused(409, 'no_price', 'Set a price first.');
      if (now.cents === was.cents && now.selling === was.selling) return was;
      await audit(q, c, 'price_changed', { user: c.user.id, session: c.session.id, what: b.id, from: was.cents, to: now.cents, selling: now.selling });
      return q.one('UPDATE prices SET cents = $2, selling = $3, changed_at = $4, changed_by = $5 WHERE id = $1 RETURNING *', [b.id, now.cents, now.selling, c.now, c.user.username]);
    });
    if (b.id.endsWith('.accounts') && r.selling) app.fill(c.now).catch((e) => app.log.error('waitlist:', e.code || e.message)); // whoever waited while it was off
    return view(r);
  });
}
