// What things cost, in whole cents, and how many can be ordered at once. The Buy page shows these and works out the same
// total (`quote` in panel/core.js); the total that counts is the one worked out here.
//
// A null price is something that isn't sold yet: the page shows no price for it, and an order with it in is refused.
export const LIMITS = { accounts: [10, 10000], followers: [100, 100000], friend_requests: [10, 10000], game_likes: [100, 100000] };

// Changes made to an account itself: a new avatar, a name. The tool that looks after the accounts makes them, and there
// is no way to hand it work from here yet (NOTES.md, "Work out"), so nobody can be charged for one. When there is, put
// back the prices: one cent each was the first idea.
export const EXTRAS = ['avatar', 'display_name', 'bio', 'rotate'];
export const PRICING = {
  account_cents_per_100: 40, country_cents_per_100: 10, city_cents_per_100: 20,
  followers_cents_per_100: null, friend_requests_cents_per_100: null, game_likes_cents_per_100: null,
  customize_cents_per_account: { avatar: null, display_name: null, bio: null, rotate: null },
};

const per100 = (rate, n) => Math.round((rate * n) / 100);
// What `quantity` accounts come to: the accounts, where they are, and what goes on each. Null when part of it isn't sold.
export const quote = ({ quantity, country, city, extras = [] }) => {
  const each = extras.map((k) => PRICING.customize_cents_per_account[k]); if (each.some((c) => c === null)) return null;
  return per100(PRICING.account_cents_per_100, quantity) + (country ? per100(city ? PRICING.city_cents_per_100 : PRICING.country_cents_per_100, quantity) : 0) + each.reduce((a, c) => a + c, 0) * quantity;
};
export const dollars = (cents) => '$' + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
