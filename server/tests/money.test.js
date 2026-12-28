// Money in, on the admin panel's first page: what customers paid, by the day it was paid, and never anything else.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { start, must } from './kit.js';

const NOW = '2026-12-23T10:00:00Z'; let t, admin, buyer, n = 0;
const paid = (at, cents, { status = 'paid', name = 'Bitcoin', provider = 'btcpay', fee = 0 } = {}) => t.sql(`INSERT INTO payments (id, user_id, provider, ref, method, asked_cents, amount_cents, fee_cents, status, open, watch_until, next_at, created_at, paid_at)
  VALUES ($1, $2, $3, $1, $4, $5, $5, $6, $7, $8, $9, $9, $9, $10)`, ['pay_test' + String(++n).padStart(4, '0'), buyer.id, provider, JSON.stringify({ id: 'crypto', name }), cents, fee, status, status === 'waiting', at, ['paid', 'refunded'].includes(status) ? at : null]);
const ask = async (q, who = admin) => must(await who.get('/admin/money?' + q), 200).body, bar = (r, at) => r.bars.find((b) => b.at === at);

before(async () => {
  t = await start({ time: Date.parse(NOW) }); admin = await t.signup(); buyer = await t.signup(); await t.sql('UPDATE users SET is_admin = true WHERE id = $1', [admin.id]); t.time = Date.parse(NOW);
  await paid('2026-12-23T09:30:00Z', 1000); await paid('2026-12-23T03:00:00Z', 2500, { name: 'Litecoin', fee: 50 }); await paid('2026-12-20T12:00:00Z', 4000, { name: 'Monero' });
  await paid('2026-12-15T12:00:00Z', 700); await paid('2026-12-22T09:00:00Z', 300); // the time before that
  await paid('2026-12-23T08:00:00Z', 99999, { status: 'refunded' }); await paid('2026-12-23T08:00:00Z', 99999, { status: 'waiting' }); await paid('2026-12-23T08:00:00Z', 99999, { status: 'expired' });
});
after(async () => { await t.close(); });

test('the last seven days: every day is there, the fee counts, and only what went through', async () => {
  const r = await ask('days=7&tz=UTC'); assert.equal(r.by, 'day'); assert.equal(r.bars.length, 7); assert.equal(r.bars[0].at, '2026-12-17'); assert.equal(r.bars[6].at, '2026-12-23');
  assert.deepEqual(bar(r, '2026-12-23'), { at: '2026-12-23', cents: 3550, payments: 2 }); assert.deepEqual(bar(r, '2026-12-21'), { at: '2026-12-21', cents: 0, payments: 0 });
  assert.deepEqual([r.total_cents, r.payments, r.before_cents], [7850, 4, 700]);
  assert.deepEqual(r.providers, [{ id: 'btcpay', name: 'BTCPay Server', cents: 7850, payments: 4, methods: [{ name: 'Monero', cents: 4000 }, { name: 'Litecoin', cents: 2550 }, { name: 'Bitcoin', cents: 1300 }] }]);
});

test('a day starts at midnight where the admin is', async () => {
  const r = await ask('days=7&tz=America/New_York'); assert.equal(bar(r, '2026-12-22').cents, 2850, '3 in the morning in UTC is still the day before'); assert.equal(bar(r, '2026-12-23').cents, 1000);
});

test('the last day is by the hour', async () => {
  const r = await ask('days=1&tz=UTC'); assert.equal(r.by, 'hour'); assert.equal(r.bars.length, 24); assert.equal(r.bars[23].at, '2026-12-23T10:00:00Z'); assert.equal(bar(r, '2026-12-23T09:00:00Z').cents, 1000); assert.equal(r.total_cents, 3550); assert.equal(r.before_cents, 300);
});

test('from one date to another, by the week or month when it is long', async () => {
  let r = await ask('from=2026-12-15&to=2026-12-20&tz=UTC'); assert.deepEqual([r.by, r.bars.length, r.total_cents], ['day', 6, 4700]);
  r = await ask('from=2026-07-01&to=2026-12-23&tz=UTC'); assert.deepEqual([r.by, r.total_cents], ['week', 8550]); r = await ask('from=2024-01-01&to=2026-12-23&tz=UTC'); assert.deepEqual([r.by, r.bars.length, r.total_cents, r.bars.at(-1).at], ['month', 36, 8550, '2026-12-01']);
  r = await ask('from=2020-01-01&to=2020-01-02&tz=UTC'); assert.deepEqual([r.total_cents, r.payments, r.providers], [0, 0, []]);
});

test('what makes no sense is refused, and only an admin gets an answer', async () => {
  for (const q of ['', 'days=3', 'days=x', 'days=7&tz=Mars/Base', 'from=2026-12-02&to=2026-12-01', 'from=2026-02-31&to=2026-03-01', 'from=2026-12-01', 'from=1900-01-01&to=2026-01-01', "days=7&tz='"]) assert.equal((await admin.get('/admin/money?' + q)).status, 400, q);
  assert.equal((await buyer.get('/admin/money?days=7')).status, 403); assert.equal((await t.browser().get('/admin/money?days=7')).status, 401);
});
