// A stand-in for a payment company, for this computer only: nothing is paid and no coin is sent. A payment made with it
// is seen after 15 seconds and confirmed after 25, so the whole of Add funds can be tried. accounts() never uses it on a
// real site.
import { TAKEN, coinName } from './coins.js';
const S = 1000, MIN = 60 * S, WORTH = { BTC: 100_000, LTC: 100, XMR: 200 }; // in dollars, near enough
export const practice = () => ({
  id: 'practice',
  methods: async () => [{ id: 'crypto', kind: 'crypto', name: 'Crypto', note: null, icon: 'crypto', coins: TAKEN.map((c) => ({ id: c.toLowerCase(), name: coinName(c), network: null })) }],
  start: async ({ id, cents, coin, now }) => {
    const code = TAKEN.find((c) => c.toLowerCase() === coin) || TAKEN[0], name = coinName(code), amount = (cents / 100 / WORTH[code]).toFixed(8).replace(/0+$/, '');
    return { ref: 'practice_' + id, method: { id: 'crypto', name, last4: null, icon: 'crypto' }, expires_at: new Date(+now + 30 * MIN), watch_until: new Date(+now + 60 * MIN), crypto: { coin: code, network: name, amount, due: amount, address: 'practice-only-do-not-send-anything-here', uri: null } };
  },
  read: async (ref, p, now) => { const t = +now - +p.created_at; return t < 15 * S ? { status: 'waiting', received: '0' } : t < 25 * S ? { status: 'confirming', received: p.crypto.amount } : { status: 'paid', received: p.crypto.amount, cents: Number(p.asked_cents) }; },
  hook: () => null,
});
