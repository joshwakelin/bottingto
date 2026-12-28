// Adding funds: a payment moves by itself from "waiting" to "paid", the balance goes up once however often anyone says so,
// and what arrives is what is added. BTCPay is played here by a stand-in with the answers its documentation gives.
// Every value here is made up.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { start, must, unzip, key as secretKey } from './kit.js';
import { accounts, readConfig, ConfigError } from '../accounts.js';
import { btcpay } from '../accounts/btcpay.js';
import { coin, plain, worth, wallet } from '../accounts/coins.js';

const STORE = 'StoreMadeUp1234567890', KEY = 'made-up-api-key', SECRET = 'made-up-webhook-secret', URL_ = 'https://pay.test', MIN = 60_000, HOUR = 60 * MIN;
// A BTCPay Server of our own making. `pay(id, value, status)` sends coins; `now` is its clock
function fakeBtcpay({ old = false } = {}) {
  const b = { invoices: new Map(), asked: [], rate: { BTC: '100000.00', LTC: '100.00' }, methods: ['XMR-CHAIN', 'BTC-CHAIN', 'BTC-LN', 'BTC-LNURL', 'USDT-TRON', 'DOGE-CHAIN', 'LTC-CHAIN'], now: 0, down: false, n: 0, link: null };
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } }), code = (m) => m.split('-')[0];
  const sum = (i, ok = () => true) => i.payments.filter(ok).reduce((a, p) => a + coin(p.value), 0n);
  b.fetch = async (url, o = {}) => {
    const u = new URL(url), path = u.pathname.replace('/api/v1', ''), body = o.body ? JSON.parse(o.body) : null; b.asked.push({ method: o.method, path, body, headers: o.headers });
    if (b.down) throw new TypeError('fetch failed'); assert.equal(o.headers.authorization, 'token ' + KEY); assert.equal(o.redirect, 'error'); assert.ok(o.signal);
    if (path === `/stores/${STORE}/payment-methods`) return json(b.methods.map((paymentMethodId) => ({ enabled: true, paymentMethodId })));
    if (path === `/stores/${STORE}/rates`) return json([{ currencyPair: u.searchParams.get('currencyPair'), errors: null, rate: b.rate[u.searchParams.get('currencyPair').split('_')[0]] }]);
    if (path === `/stores/${STORE}/invoices` && o.method === 'POST') {
      const m = body.checkout.paymentMethods[0], id = `Inv${String(++b.n).padStart(18, '0')}`, cur = code(m), rate = b.rate[cur], amount = plain((coin(body.amount) * coin('1')) / coin(rate));
      const i = { id, body, m, cur, rate, amount, made: b.now, ends: b.now + body.checkout.expirationMinutes * MIN, status: 'New', extra: 'None', payments: [] }; b.invoices.set(id, i); return json(view(i));
    }
    const at = new RegExp(`^${old ? `/stores/${STORE}` : ''}/invoices/([^/]+)(/payment-methods)?$`).exec(path), i = at && b.invoices.get(at[1]); if (!i) return json({ code: 'invoice-not-found', message: 'The invoice was not found' }, 404);
    return at[2] ? json([{ paymentMethodId: i.m, currency: i.cur, destination: 'bc1qmadeup' + i.id.toLowerCase(), paymentLink: b.link || `bitcoin:bc1qmadeup${i.id.toLowerCase()}?amount=${plain(coin(i.amount) - sum(i))}`, rate: i.rate, paymentMethodPaid: plain(sum(i)), totalPaid: plain(sum(i)), due: plain(coin(i.amount) - sum(i)), amount: i.amount, paymentMethodFee: '0', payments: i.payments, activated: true, additionalData: {} }]) : json(view(i));
  };
  const view = (i) => ({ id: i.id, storeId: STORE, amount: i.body.amount, paidAmount: '0', currency: 'USD', type: 'Standard', checkoutLink: `${URL_}/i/${i.id}`, createdTime: i.made / 1000, expirationTime: i.ends / 1000, monitoringExpiration: i.ends / 1000 + 86400, status: i.status, additionalStatus: i.extra, metadata: i.body.metadata, checkout: i.body.checkout });
  b.pay = (id, value, status = 'Processing') => { const i = b.invoices.get(id); i.payments.push({ id: `tx${i.payments.length}`, receivedDate: b.now / 1000, value, fee: '0', status, destination: 'x' }); b.move(id); };
  b.confirm = (id) => { const i = b.invoices.get(id); i.payments.forEach((p) => { p.status = 'Settled'; }); b.move(id); };
  // the state an invoice is in, as BTCPay works it out: what comes after the end never settles it
  b.move = (id) => { const i = b.invoices.get(id), full = (l) => l >= coin(i.amount); if (i.status === 'Expired') i.extra = full(sum(i)) ? 'PaidLate' : 'PaidPartial'; else if (full(sum(i, (p) => p.status === 'Settled'))) i.status = 'Settled'; else if (full(sum(i))) i.status = 'Processing'; else if (b.now >= i.ends) { i.status = 'Expired'; i.extra = i.payments.length ? 'PaidPartial' : 'None'; } };
  return b;
}
let t, pay, admin; const boot = async (o = {}) => { const b = fakeBtcpay(o), s = await start({ payments: [btcpay({ url: URL_, store: STORE, key: KEY, secret: SECRET, fetch: b.fetch })], ...o }); b.now = s.time; return [s, b]; };
// The sums in these tests are at $0.004 an account, which has nothing to do with what one costs on the site
before(async () => { [t, pay] = await boot(); admin = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); await t.sql("UPDATE prices SET cents = 0.4 WHERE id = 'roblox.accounts'"); });
after(async () => { await t.close(); });

const tick = (ms) => { t.tick(ms); pay.now = t.time; for (const id of pay.invoices.keys()) if (pay.invoices.get(id).status === 'New') pay.move(id); };
const begin = async (b, cents = 2500, coinId = 'btc-chain') => { const r = must(await b.post('/billing/payments', { amount_cents: cents, method: 'crypto', coin: coinId }), 201).body; return { ...r, ref: [...pay.invoices.keys()].at(-1) }; };
const call = (ref, o = {}) => { const raw = o.raw ?? JSON.stringify({ deliveryId: 'd1', webhookId: 'w1', originalDeliveryId: 'd1', isRedelivery: false, type: 'InvoiceSettled', timestamp: 1, storeId: STORE, invoiceId: ref, metadata: {}, ...o.body }); return t.browser({ ip: '198.51.100.20' }).send('POST', '/billing/hooks/btcpay', raw, { headers: { origin: null, 'user-agent': 'BTCPay', 'btcpay-sig': o.sig === undefined ? 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex') : o.sig, ...o.headers } }); };
const balance = async (b) => (await b.get('/me')).body.balance_cents, see = async (b, p) => must(await b.get('/billing/payments/' + p.id), 200).body;
const sound = async () => { assert.deepEqual(await t.sql('SELECT u.id FROM users u WHERE balance_cents <> (SELECT coalesce(sum(cents), 0) FROM balance_changes b WHERE b.user_id = u.id)'), []); assert.deepEqual(await t.sql("SELECT p.id FROM payments p WHERE CASE WHEN status = 'paid' THEN amount_cents + bonus_cents ELSE 0 END <> coalesce((SELECT sum(cents) FROM balance_changes b WHERE b.payment_id = p.id), 0)"), []); };

test('coins are counted exactly', () => {
  assert.equal(plain(coin('0.1') + coin('0.2')), '0.3'); assert.equal(plain(coin('21000000.123456789012345678')), '21000000.123456789012345678'); assert.equal(plain(coin('1200')), '1200'); assert.equal(worth(coin('0.00025'), coin('100000')), 2500); assert.equal(worth(coin('0.00024999'), coin('100000')), 2499);
  for (const bad of ['', 'NaN', '1e5', '0x1', null, undefined, '1,5']) assert.throws(() => coin(bad)); assert.equal(wallet('litecoin:ltc1q?amount=2'), 'litecoin:ltc1q?amount=2');
  for (const bad of ['javascript:alert(1)', 'JavaScript:x', 'data:text/html,x', 'https://evil.example', ' javascript:x', 'java\nscript:x', 'x', null, 'bitcoin:' + 'a'.repeat(3000)]) assert.equal(wallet(bad), null, String(bad).slice(0, 20));
});

test('the page gets the amounts and the coins the store takes, without asking BTCPay each time', async () => {
  const b = await t.signup(), o = must(await b.get('/billing/options'), 200).body; assert.equal(o.min_cents, 500); assert.equal(o.max_cents, 200_000); assert.equal(o.default_cents, 2500); assert.deepEqual(o.presets.map((p) => p.amount_cents), [1000, 2500, 10000, 50000]);
  assert.deepEqual(o.methods, [{ fee_percent: 0, fee_cents: 0, id: 'crypto', kind: 'crypto', name: 'Crypto', note: null, icon: 'crypto', coins: [{ id: 'btc-chain', name: 'Bitcoin', network: null }, { id: 'btc-ln', name: 'Bitcoin', network: 'Lightning' }, { id: 'ltc-chain', name: 'Litecoin', network: null }, { id: 'xmr-chain', name: 'Monero', network: null }] }]);
  // Dogecoin and USDT are on in the store too, but aren't coins we take: not shown, and refused when asked for anyway
  for (const coin of ['doge-chain', 'usdt-tron']) assert.equal(must(await b.post('/billing/payments', { amount_cents: 1000, method: 'crypto', coin }), 400).error, 'bad_coin');
  const n = pay.asked.length; await b.get('/billing/options'); assert.equal(pay.asked.length, n); assert.equal((await t.browser().get('/billing/options')).status, 401);
});

test('a payment from start to finish', async () => {
  const b = await t.signup(), p = await begin(b), asked = pay.asked.find((x) => x.method === 'POST').body;
  assert.deepEqual(asked, { amount: '25.00', currency: 'USD', metadata: { orderId: p.id, itemDesc: 'Balance on bots.sc' }, checkout: { paymentMethods: ['BTC-CHAIN'], defaultPaymentMethod: 'BTC-CHAIN', lazyPaymentMethods: false, expirationMinutes: 30, monitoringMinutes: 1440, redirectURL: `${t.origin}/add-funds/#payment/${p.id}` } }, 'nothing in it says who the customer is');
  const { ref, ...shown } = p; assert.deepEqual(shown, { id: p.id, amount_cents: 2500, fee_cents: 0, bonus_cents: 0, method: { id: 'crypto', name: 'Bitcoin', last4: null, icon: 'crypto' }, status: 'waiting', message: null, url: null, balance_after_cents: null, created_at: new Date(t.time).toISOString().replace('.000', ''),
    crypto: { coin: 'BTC', network: 'Bitcoin', amount: '0.00025', due: '0.00025', address: p.crypto.address, uri: `bitcoin:${p.crypto.address}?amount=0.00025`, received: '0', expires_at: new Date(t.time + 30 * MIN).toISOString().replace('.000', '') } }); assert.match(p.id, /^pay_/);
  // part of it, then the rest, then the network confirms it
  tick(20_000); pay.pay(ref, '0.0001'); let s = await see(b, p); assert.equal(s.status, 'waiting'); assert.equal(s.crypto.received, '0.0001'); assert.equal(s.crypto.amount, '0.00025'); assert.equal(s.crypto.due, '0.00015', 'only the rest is asked for'); assert.match(s.crypto.uri, /amount=0\.00015$/); assert.equal(await balance(b), 0);
  tick(20_000); pay.pay(ref, '0.00015'); s = await see(b, p); assert.equal(s.status, 'confirming'); assert.equal(await balance(b), 0);
  pay.confirm(ref); must(await call(ref), 204); s = await see(b, p); assert.equal(s.status, 'paid'); assert.equal(s.amount_cents, 2500); assert.equal(s.balance_after_cents, 2500); assert.equal(await balance(b), 2500);
  const m = t.letter(b.email); assert.equal(m.subject, '$25.00 added to your bots.sc balance'); assert.match(m.text, new RegExp(p.id)); assert.deepEqual((await admin.get(`/admin/users/${b.id}/changes`)).body.changes.map((x) => [x.title, x.note, x.cents]), [['Added with Bitcoin', p.id, 2500]]); await sound();
});

test('said over and over, by everyone at once, it is added once', async () => {
  const b = await t.signup(), p = await begin(b, 1000, 'ltc-chain'); assert.equal(p.crypto.amount, '0.1'); assert.equal(p.crypto.coin, 'LTC'); pay.pay(p.ref, '0.1', 'Settled'); tick(2 * MIN);
  const all = await Promise.all([...Array.from({ length: 8 }, () => call(p.ref)), ...Array.from({ length: 4 }, () => b.get('/billing/payments/' + p.id)), t.handle.collect(), t.handle.collect()]); assert.ok(all.slice(0, 8).every((r) => r.status === 204), all.slice(0, 8).map((r) => r.status).join());
  assert.equal(await balance(b), 1000); must(await call(p.ref), 204); await t.handle.collect(); assert.equal(await balance(b), 1000); assert.equal(t.inbox(b.email).filter((m) => /added to your/.test(m.subject)).length, 1); await sound();
  // and the database would not have it twice either
  await assert.rejects(t.appSql("INSERT INTO balance_changes (id, user_id, cents, title, payment_id, created_at) VALUES ('bch_onceagain', $1, 1000, 'again', $2, now())", [b.id, p.id]), (e) => e.code === '23505'); await assert.rejects(t.appSql('DELETE FROM payments WHERE id = $1', [p.id]), (e) => e.code === '42501');
});

test('a call that is not signed, or that says what is not so, adds nothing', async () => {
  const b = await t.signup(), p = await begin(b), raw = JSON.stringify({ type: 'InvoiceSettled', storeId: STORE, invoiceId: p.ref });
  for (const sig of [null, '', 'sha256=', 'sha256=' + '0'.repeat(64), createHmac('sha256', SECRET).update(raw).digest('hex'), 'sha256=' + createHmac('sha256', 'another-secret').update(raw).digest('hex'), 'sha256=' + createHmac('sha256', SECRET).update(raw + ' ').digest('hex')]) { const r = await call(p.ref, { raw, sig }); assert.equal(r.status, 401, String(sig)); assert.equal(r.error, 'bad_signature'); }
  // signed, and wrong: BTCPay itself says nothing has arrived
  must(await call(p.ref), 204); assert.equal((await see(b, p)).status, 'waiting'); for (const body of [{ storeId: 'AnotherStore123' }, { invoiceId: 'InvNobodyKnows00000' }, { invoiceId: null }, { invoiceId: ['x'] }]) must(await call(p.ref, { body }), 204); assert.equal((await call('', { raw: 'not json' })).status, 401);
  assert.equal((await t.browser().send('POST', '/billing/hooks/nobody', raw)).status, 401); assert.equal((await call(p.ref, { raw: 'x'.repeat(70_000) })).status, 413); assert.equal(await balance(b), 0);
  // the page of another site can't start a payment
  assert.equal((await b.post('/billing/payments', { amount_cents: 2500, method: 'crypto', coin: null }, { headers: { origin: 'https://evil.example' } })).error, 'other_site');
});

test('too little, too much or too late: what arrived is what is added', async () => {
  const b = await t.signup(), less = await begin(b), more = await begin(b), late = await begin(b), fell = await begin(b), hand = await begin(b), none = await begin(b), slow = await begin(b); let has = 0; const now = async (p, cents, status = 'paid') => { const s = await see(b, p); assert.equal(s.status, status); if (status === 'paid') { assert.equal(s.amount_cents, cents); has += cents; } assert.equal(await balance(b), has); };
  pay.pay(less.ref, '0.0001', 'Settled'); pay.pay(more.ref, '0.0003', 'Settled'); pay.invoices.get(more.ref).extra = 'PaidOver'; Object.assign(pay.invoices.get(hand.ref), { status: 'Settled', extra: 'Marked' }); pay.pay(slow.ref, '0.0001');
  tick(MIN); await now(less, 0, 'waiting'); await now(more, 3000); await now(hand, 2500);
  tick(30 * MIN); pay.move(less.ref); await now(less, 1000); await now(none, 0, 'expired'); await now(slow, 0, 'confirming'); pay.confirm(slow.ref); tick(MIN); await now(slow, 1000);
  // an hour late: at the lower of the two rates, so waiting for the price to fall buys nothing
  tick(HOUR); await now(late, 0, 'expired'); pay.pay(late.ref, '0.00025', 'Settled'); pay.rate.BTC = '120000.00'; tick(11 * MIN); await now(late, 2500); pay.pay(fell.ref, '0.00025', 'Settled'); pay.rate.BTC = '80000.00'; tick(11 * MIN); await now(fell, 2000); pay.rate.BTC = '100000.00'; await sound();
  // one the network never confirmed says so
  const bad = await begin(b); pay.pay(bad.ref, '0.00025'); pay.invoices.get(bad.ref).status = 'Invalid'; tick(MIN); const s = await see(b, bad); assert.equal(s.status, 'failed'); assert.match(s.message, /didn't confirm your transfer in time/); assert.equal(await balance(b), has);
});

test('nobody has to call us: payments are asked about by themselves, and not for ever', async () => {
  const b = await t.signup(), p = await begin(b); pay.pay(p.ref, '0.00025', 'Settled'); assert.equal(await t.handle.collect(), 0, 'it is not time yet'); tick(MIN); assert.equal(await t.handle.collect(), 1); assert.equal(await balance(b), 2500);
  const q = await begin(b), asked = () => pay.asked.filter((x) => x.path.includes(q.ref)).length; tick(31 * MIN); await t.handle.collect(); const n = asked(); tick(5 * MIN); await t.handle.collect(); assert.equal(asked(), n, 'less often once its time is up'); tick(5 * MIN); await t.handle.collect(); assert.ok(asked() > n);
  tick(25 * HOUR); await t.handle.collect(); const m = asked(); tick(25 * HOUR); await t.handle.collect(); assert.equal(asked(), m, 'and then no more'); assert.equal((await see(b, q)).status, 'expired');
  const r = await begin(b), k = pay.asked.length; await Promise.all(Array.from({ length: 6 }, () => b.get('/billing/payments/' + r.id))); assert.equal(pay.asked.length, k + 2, 'a page that keeps looking asks BTCPay once');
});

test('when BTCPay can\'t be reached, nothing is started, nothing is lost and nobody is told a lie', async () => {
  const [u, p2] = await boot(); try {
    const b = await u.signup(); p2.down = true; let r = await b.get('/billing/options'); assert.equal(r.status, 503); assert.equal(r.error, 'payments_down'); assert.match(r.body.error.message, /Nothing was charged/); p2.down = false; must(await b.get('/billing/options'), 200);
    p2.down = true; r = await b.post('/billing/payments', { amount_cents: 2500, method: 'crypto', coin: 'btc-chain' }); assert.equal(r.status, 503); assert.equal((await b.get('/billing/payments')).body.total, 0); p2.down = false;
    const x = must(await b.post('/billing/payments', { amount_cents: 2500, method: 'crypto', coin: null }), 201).body, ref = [...p2.invoices.keys()].at(-1); p2.pay(ref, '0.00025', 'Settled'); p2.down = true; u.tick(MIN);
    const raw = JSON.stringify({ storeId: STORE, invoiceId: ref }); r = await u.browser().send('POST', '/billing/hooks/btcpay', raw, { headers: { origin: null, 'btcpay-sig': 'sha256=' + createHmac('sha256', SECRET).update(raw).digest('hex') } }); assert.equal(r.status, 503, 'so BTCPay calls again'); assert.equal((await b.get('/billing/payments/' + x.id)).body.status, 'waiting'); p2.down = false; u.tick(3 * MIN); assert.equal(await u.handle.collect(), 1);
    assert.ok(u.errors.length); assert.ok(!u.errors.join().includes(KEY) && !u.errors.join().includes(b.email));
  } finally { await u.close(); }
});

test('an older BTCPay, a strange link, and settings that do not fit', async () => {
  const [u, p2] = await boot({ old: true }); try { p2.link = 'javascript:alert(1)'; const b = await u.signup(), x = must(await b.post('/billing/payments', { amount_cents: 500, method: 'crypto', coin: 'btc-chain' }), 201).body; assert.equal(x.crypto.uri, null); assert.ok(x.crypto.address); } finally { await u.close(); }
  const env = { ORIGIN: 'https://bots.test', DATABASE_URL: t.base.appUrl, PASSWORD_PEPPER: secretKey(), SECRETS_KEY: secretKey(), TOKEN_KEY: secretKey() }, all = { BTCPAY_URL: 'https://pay.test/', BTCPAY_STORE: STORE, BTCPAY_KEY: KEY, BTCPAY_WEBHOOK_SECRET: SECRET };
  assert.deepEqual(readConfig({ ...env, ...all }).btcpay, { url: 'https://pay.test', store: STORE, key: KEY, secret: SECRET }); assert.equal(readConfig(env).btcpay, null);
  for (const [o, say] of [[{ BTCPAY_KEY: '' }, /go together/], [{ BTCPAY_URL: 'http://pay.test' }, /https address/], [{ BTCPAY_URL: 'pay.test' }, /https address/], [{ BTCPAY_STORE: '../x' }, /store ID/], [{ BTCPAY_WEBHOOK_SECRET: 'short' }, /too short/]]) assert.throws(() => readConfig({ ...env, ...all, ...o }), (e) => e instanceof ConfigError && say.test(e.message));
  // a real site with no way to pay says so, and never practises
  const live = await start({ database: t.base, env: { ...t.env }, origin: 'https://bots.test' }); try { const b = await live.signup(); assert.equal((await b.get('/billing/options')).error, 'not_built'); assert.equal((await b.post('/billing/payments', { amount_cents: 500, method: 'crypto', coin: null })).status, 501); } finally { await live.close(); }
});

test('what is asked for has to make sense, and one person\'s payments are nobody else\'s', async () => {
  const b = await t.signup(), other = await t.signup(), n = pay.invoices.size;
  for (const [body, code] of [[{ amount_cents: 499 }, 'bad_amount'], [{ amount_cents: 200_001 }, 'bad_amount'], [{ amount_cents: 1000.5 }, 'bad_amount'], [{ amount_cents: '2500' }, 'bad_amount'], [{ amount_cents: -2500 }, 'bad_amount'], [{ method: 'card' }, 'bad_method'], [{ coin: 'doge' }, 'bad_coin'], [{ coin: 7 }, 'bad_request'], [{ status: 'paid' }, 'bad_request']]) { const r = await b.post('/billing/payments', { amount_cents: 2500, method: 'crypto', coin: 'btc-chain', ...body }); assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.error, code, JSON.stringify(body)); } assert.equal(pay.invoices.size, n);
  const p = await begin(b), q = await begin(b, 1000); for (const path of [p.id, p.id + '/receipt', 'pay_nope', "pay_' OR 1=1"]) assert.equal((await other.get('/billing/payments/' + encodeURIComponent(path).replace('%2F', '/'))).status, 404, path);
  assert.deepEqual((await b.get('/billing/payments?page=1&per_page=1')).body.payments.map((x) => x.id), [q.id]); assert.equal((await b.get('/billing/payments')).body.total, 2); assert.equal((await other.get('/billing/payments')).body.total, 0);
  assert.equal((await b.get(`/billing/payments/${p.id}/receipt`)).error, 'not_paid'); pay.pay(p.ref, '0.00025', 'Settled'); must(await call(p.ref), 204); const r = must(await b.get(`/billing/payments/${p.id}/receipt`), 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); assert.match(r.headers.get('content-disposition'), new RegExp(`${p.id}\\.pdf`)); const f = r.raw.toString('latin1'); assert.ok(f.startsWith('%PDF-1.4') && f.includes('$25.00') && f.includes(p.id) && f.endsWith('%%EOF\n'));
  const files = Object.fromEntries(unzip(must(await b.get('/me/export'), 200).raw).map((x) => [x.name, x.data])); assert.equal(JSON.parse(files['payments.json']).length, 2);
});

test('money that arrives goes to the order that was waiting for it', async () => {
  const b = await t.signup(), up = async (n, from) => must(await admin.post('/admin/upload', { platform: 'roblox', accounts: Array.from({ length: n }, (_, i) => ({ cookie: `made-up-${from + i}`, roblox_id: 8900100000 + from + i, country: 'Japan', city: 'Naha', outcome: 'success' })) }), 200);
  await up(10, 0); const taken = await t.signup(); must(await admin.post(`/admin/users/${taken.id}/balance`, { cents: 100 }), 200); must(await taken.post('/roblox/orders/accounts', { quantity: 10, location: { country_code: 'jp', city: 'Naha' } }), 201);
  const o = must(await b.post('/roblox/orders/accounts', { quantity: 10, location: { country_code: 'jp', city: 'Naha' }, waitlist: true }), 201).body; await up(10, 10); await t.handle.app.idle(); assert.match((await b.get('/orders/' + o.id)).body.message, /Add \$0\.06/);
  const p = await begin(b, 500); pay.pay(p.ref, '0.00005', 'Settled'); must(await call(p.ref), 204); await t.handle.app.idle(); assert.equal((await b.get('/orders/' + o.id)).body.status, 'delivered'); assert.equal(await balance(b), 494);
});

test('on this computer it can be tried with no BTCPay at all', async () => {
  const u = await start(); try { const b = await u.signup(), o = (await b.get('/billing/options')).body; assert.deepEqual(o.methods[0].coins.map((c) => c.name), ['Bitcoin', 'Litecoin', 'Monero']); const p = must(await b.post('/billing/payments', { amount_cents: 2500, method: 'crypto', coin: 'btc' }), 201).body, st = async () => (await b.get('/billing/payments/' + p.id)).body.status; assert.equal(await st(), 'waiting'); u.tick(16_000); assert.equal(await st(), 'confirming'); u.tick(11_000); assert.equal(await st(), 'paid'); assert.equal((await b.get('/me')).body.balance_cents, 2500); } finally { await u.close(); }
  await assert.rejects(accounts({ config: { ...t.config, secure: true }, mail: null }), ConfigError);
});
