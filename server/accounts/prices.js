// What things cost, in whole cents, and how many can be ordered at once. The Buy page shows these and works out the same
// total (`quote` in panel/core.js); the total that counts is the one worked out here.
//
// A null price is one that hasn't been decided: the page shows a dash for it, and an order for it is refused.
export const LIMITS = { accounts: [10, 10000], followers: [100, 100000], friend_requests: [10, 10000], game_likes: [100, 100000] };

// Changes made to an account itself, each for one account. The tool that looks after the accounts makes them (jobs.js)
export const EXTRAS = ['avatar', 'display_name', 'bio', 'rotate'];
export const PRICING = {
  account_cents_per_100: 40, country_cents_per_100: 10, city_cents_per_100: 20,
  followers_cents_per_100: null, friend_requests_cents_per_100: null, game_likes_cents_per_100: null,
  customize_cents_per_account: { avatar: 1, display_name: 1, bio: 1, rotate: 1 },
};

// Adding funds: the least, the most and the amounts to pick from. `bonus_cents` is what is given on top from that amount up.
export const FUNDS = { min_cents: 500, max_cents: 200_000, default_cents: 2500, presets: [1000, 2500, 10_000, 50_000].map((amount_cents) => ({ amount_cents, bonus_cents: 0 })) };

const per100 = (rate, n) => Math.round((rate * n) / 100);
// What a set of changes comes to for one account. Null when the price of one of them isn't decided.
export const eachCents = (extras) => { const l = extras.map((k) => PRICING.customize_cents_per_account[k]); return l.some((c) => c === null) ? null : l.reduce((a, c) => a + c, 0); };
// What `quantity` accounts come to: the accounts, where they are, and what goes on each
export const quote = ({ quantity, country, city, extras = [] }) => {
  const each = eachCents(extras); if (each === null) return null;
  return per100(PRICING.account_cents_per_100, quantity) + (country ? per100(city ? PRICING.city_cents_per_100 : PRICING.country_cents_per_100, quantity) : 0) + each * quantity;
};
export const dollars = (cents) => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
