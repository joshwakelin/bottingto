// Crypto, through a BTCPay Server of our own: free software that watches for payments to a wallet of ours. Nobody holds
// the money in between, and the wallet's keys are never on this server or on that one.
// API: https://docs.btcpayserver.org/API/Greenfield/v1/
//
// It is one of the ways to pay that payments.js can use; the top of that file says what each has to do.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Refused } from './http.js';
import { TAKEN, coin, plain, worth, coinName, netName, wallet } from './coins.js';

const MIN = 60_000, PAY_WITHIN = 30, WATCH = 24 * 60; // minutes: to pay at the rate that was shown, and after that, for money that arrives late

export function btcpay({ url, store, key, secret, fetch = globalThis.fetch }) {
  const ask = async (method, path, body) => {
    const r = await fetch(`${url}/api/v1${path}`, { method, headers: { authorization: `token ${key}`, accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'error', signal: AbortSignal.timeout(8000) });
    if (!r.ok) { await r.arrayBuffer().catch(() => {}); throw Object.assign(new Error(`BTCPay answered ${r.status} to ${method} ${path.replace(/[A-Za-z0-9]{12,}/g, '…')}`), { status: r.status }); }
    return r.json();
  };
  // Newer versions find the store from the invoice; older ones want it said.
  let under = '/invoices/';
  const invoice = async (id, more = '') => {
    try { return await ask('GET', under + encodeURIComponent(id) + more); }
    catch (e) { const other = under === '/invoices/' ? `/stores/${store}/invoices/` : '/invoices/'; if (e.status !== 404) throw e; const r = await ask('GET', other + encodeURIComponent(id) + more); under = other; return r; }
  };

  // The coins the store takes: "BTC-CHAIN", "BTC-LN", "LTC-CHAIN". Turn one on or off in BTCPay and it follows here, as long as it is one
  // of ours (TAKEN in coins.js)
  const parts = (id) => { const i = id.lastIndexOf('-'), code = i < 0 ? id : id.slice(0, i), kind = i < 0 ? 'CHAIN' : id.slice(i + 1); return { code: code.toUpperCase(), kind: kind === 'LightningNetwork' ? 'LN' : kind.toUpperCase() }; };
  let known = null, at = 0;
  const coins = async (now) => {
    if (known && +now - at < 5 * MIN) return known;
    try {
      const l = (await ask('GET', `/stores/${store}/payment-methods?onlyEnabled=true`)).filter((m) => m && m.enabled !== false && typeof m.paymentMethodId === 'string' && /^[A-Za-z0-9_-]{2,40}$/.test(m.paymentMethodId)).map((m) => ({ ref: m.paymentMethodId, ...parts(m.paymentMethodId) })).filter((m) => TAKEN.includes(m.code) && m.kind !== 'LNURL' && m.kind !== 'LNURLPAY').sort((a, b) => TAKEN.indexOf(a.code) - TAKEN.indexOf(b.code));
      known = l.map((m) => ({ id: m.ref.toLowerCase(), ref: m.ref, code: m.code, name: coinName(m.code), network: netName(m.kind) })); at = +now;
    } catch (e) { if (!known) throw e; at = +now - 4 * MIN; } // what it took a moment ago, until it can be asked again
    return known;
  };

  return {
    id: 'btcpay',
    methods: async (now) => { const l = await coins(now); return l.length ? [{ id: 'crypto', kind: 'crypto', name: 'Crypto', note: null, icon: 'crypto', coins: l.map(({ id, name, network }) => ({ id, name, network })) }] : []; },

    async start({ id, cents, coin: want, back, now }) {
      const l = await coins(now), c = l.find((x) => x.id === want) || (want === null ? l[0] : null); if (!c) throw new Refused(400, 'bad_coin', "We don't take that coin. Pick another one.");
      // nothing about the customer goes along: only our own number for the payment
      const inv = await ask('POST', `/stores/${store}/invoices`, { amount: (cents / 100).toFixed(2), currency: 'USD', metadata: { orderId: id, itemDesc: 'Balance on alts.sc' }, checkout: { paymentMethods: [c.ref], defaultPaymentMethod: c.ref, lazyPaymentMethods: false, expirationMinutes: PAY_WITHIN, monitoringMinutes: WATCH, redirectURL: back } });
      if (typeof inv.id !== 'string' || !/^[A-Za-z0-9_-]{6,80}$/.test(inv.id)) throw new Error('BTCPay gave no invoice');
      const m = (await invoice(inv.id, '/payment-methods')).find((x) => x.paymentMethodId === c.ref); if (!m || typeof m.destination !== 'string' || !m.destination || m.destination.length > 1500) throw new Error('BTCPay gave no address');
      const due = coin(m.due ?? m.amount); if (due <= 0n) throw new Error('BTCPay gave no amount');
      const ends = new Date(Number(inv.expirationTime) * 1000); if (Number.isNaN(+ends)) throw new Error('BTCPay gave no end');
      return {
        ref: inv.id, method: { id: 'crypto', name: c.name, last4: null, icon: 'crypto' }, expires_at: ends, watch_until: new Date(+ends + WATCH * MIN),
        crypto: { coin: c.code, network: c.network || c.name, amount: plain(due), due: plain(due), address: m.destination, uri: wallet(m.paymentLink) },
      };
    },

    // What has arrived. Money that isn't confirmed yet counts for "on its way", and only confirmed money for the balance.
    async read(ref) {
      const [inv, all] = await Promise.all([invoice(ref), invoice(ref, '/payment-methods')]), ends = Number(inv.expirationTime) * 1000, asked = worth(coin(inv.amount), coin('1'));
      let seen = 0n, sure = 0n, cents = 0; const now = new Map();
      for (const m of all) for (const p of m.payments || []) {
        if (p.status === 'Invalid') continue;
        const v = coin(p.value); seen += v; if (p.status !== 'Settled') continue; sure += v;
        // Paid after the time was up, it is worth what it was worth then or what it is worth now, whichever is less:
        // the rate is only promised for as long as the page says.
        let rate = coin(m.rate);
        if (Number(p.receivedDate) * 1000 > ends + 10 * MIN) { if (!now.has(m.currency)) { const r = await ask('GET', `/stores/${store}/rates?currencyPair=${encodeURIComponent(m.currency)}_USD`); now.set(m.currency, coin((r[0] || {}).rate)); } const n = now.get(m.currency); if (n < rate) rate = n; }
        cents += worth(v, rate);
      }
      const received = plain(seen), all_in = seen > 0n && seen === sure;
      // said to be paid: by the network, or by hand in BTCPay. A cent lost to rounding is not the customer's problem
      if (inv.status === 'Settled') return { status: 'paid', received, cents: !seen ? asked : cents >= asked - 1 && cents <= asked + 1 ? asked : cents || asked };
      if (inv.status === 'Processing') return { status: 'confirming', received };
      // what is still to come, and a link and code for exactly that: nobody should send the whole amount a second time
      if (inv.status === 'New') { const m = all[0] || {}, due = m.due === undefined ? null : coin(m.due); return { status: 'waiting', received, ...(due > 0n ? { due: plain(due), uri: wallet(m.paymentLink) } : {}) }; }
      if (inv.status === 'Invalid') return { status: 'failed', received, message: "The network didn't confirm your transfer in time, so nothing was added. If it goes through later, it will be." };
      // The time is up. What did arrive, too little or too late, is theirs all the same
      return !seen ? { status: 'expired', received } : all_in && cents > 0 ? { status: 'paid', received, cents } : { status: 'confirming', received };
    },

    // BTCPay calls when something happens. Only whose payment it is about is taken from that: what happened is then asked for.
    hook(headers, raw) {
      const given = Buffer.from(String(headers.get('btcpay-sig') || '')), right = Buffer.from('sha256=' + createHmac('sha256', secret).update(raw).digest('hex'));
      if (given.length !== right.length || !timingSafeEqual(given, right)) return null;
      let e; try { e = JSON.parse(raw.toString('utf8')); } catch { return null; }
      return { ref: e && e.storeId === store && typeof e.invoiceId === 'string' ? e.invoiceId : '' };
    },
  };
}
