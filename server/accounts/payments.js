// Adding funds: the Add funds page's part of the API. It takes no money itself. That is done by whoever is in `ways`,
// today only crypto through BTCPay (btcpay.js); a payment company for cards would be a second file like it. Each has:
//
//   id                     its own name, which is also its address for being called: /billing/hooks/<id>
//   methods(now)           the ways to pay it adds to the page, as `methods` in panel/API.md
//   start({ id, cents, method, coin, back, now })   makes a payment: { ref, method, expires_at, watch_until, and url or crypto }
//   read(ref, row, now)    what has become of it: { status, received, message }, for 'paid' the cents that arrived, and for a
//                          coin that has come in part, what is still `due` and the `uri` for that
//   hook(headers, raw)     is this call really from them? null if not; if so, { ref } of the payment it is about
//
// What a call says is never believed. It only makes us ask (`read`), and the answer is what counts, so a repeated, late
// or out of order call does no harm, and neither does one that never comes: payments are also asked about on a timer and
// while their page is open. The balance goes up in the transaction that marks the payment paid, and the database lets
// that happen once for each payment.
import { Refused, wrong, text } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';
import { FUNDS, dollars } from './prices.js';
import { pdf } from './pdf.js';

const S = 1000, MIN = 60 * S, DAY = 1440 * MIN, MOST_LISTED = 50_000;
const amount = (v) => { if (!Number.isSafeInteger(v)) throw wrong('Enter an amount.', 'bad_amount'); if (v < FUNDS.min_cents) throw wrong(`The least you can add is ${dollars(FUNDS.min_cents)}.`, 'bad_amount'); if (v > FUNDS.max_cents) throw wrong(`The most you can add at once is ${dollars(FUNDS.max_cents)}.`, 'bad_amount'); return v; };
const maybe = (check) => (v, name) => (v === null ? null : check(v, name));

export function paymentRoutes(app, ways) {
  const { on, db, take, audit, send, letter, write, hold, cfg, log, ID } = app;
  const by = new Map(ways.map((w) => [w.id, w]));
  const down = () => new Refused(503, 'payments_down', "Adding funds isn't working right now. Nothing was charged. Try again in a few minutes.");
  const said = (e) => log.error('payments:', e && (e.code || e.name), e && String(e.message).slice(0, 160));

  // Every way to pay there is now, each with whose it is. One that can't be reached is left out while another can.
  const methods = async (now) => {
    const all = (await Promise.all(ways.map((w) => w.methods(now).then((l) => l.map((m) => ({ w, m: { fee_percent: 0, fee_cents: 0, ...m } })), (e) => { said(e); return null; }))));
    if (ways.length && all.every((l) => l === null)) throw down();
    return all.flatMap((l) => l || []);
  };
  const bonus = (c) => FUNDS.presets.reduce((b, p) => (c >= p.amount_cents ? p.bonus_cents : b), 0);
  const fee = (m, c) => Math.round((c * m.fee_percent) / 100) + m.fee_cents;

  const view = (r) => ({
    id: r.id, amount_cents: Number(r.amount_cents), fee_cents: Number(r.fee_cents), bonus_cents: Number(r.bonus_cents), method: r.method, status: r.status, message: r.message, url: r.status === 'waiting' ? r.url : null,
    crypto: r.crypto ? { ...r.crypto, received: r.received, expires_at: iso(r.expires_at) } : null, balance_after_cents: r.balance_after_cents === null ? null : Number(r.balance_after_cents), created_at: iso(r.created_at),
  });
  const mine = async (c) => { const r = /^pay_[A-Za-z0-9]{6,16}$/.test(c.params.id) && (await db.q.one('SELECT * FROM payments WHERE id = $1 AND user_id = $2', [c.params.id, c.user.id])); if (!r) throw new Refused(404, 'not_found', "That payment can't be found."); return r; };
  app.paymentsAll = async (userId) => (await db.q(`SELECT * FROM payments WHERE user_id = $1 ORDER BY num DESC LIMIT ${MOST_LISTED}`, [userId])).map(view);

  // ---- finding out what became of one
  // Asks, unless someone just has. A payment that can't be asked about now is asked about again in a while.
  const look = async (r, now, gap = 10 * S) => {
    const w = by.get(r.provider); if (!r.open || !w) return r;
    if (!(await db.q.one('UPDATE payments SET checked_at = $2, next_at = $3 WHERE id = $1 AND open AND (checked_at IS NULL OR checked_at <= $4) RETURNING id', [r.id, now, new Date(+now + 2 * MIN), new Date(+now - gap)]))) return r;
    try { return await settle(r.id, await w.read(r.ref, r, now), now); } catch (e) { said(e); return r; }
  };
  // Writes down the answer, and adds the money when it is there
  const settle = async (id, is, now) => {
    const after = [], c = { now, ip: null };
    const done = await db.tx(async (q) => {
      const who = await q.one('SELECT user_id FROM payments WHERE id = $1', [id]), u = who && (await hold(q, who.user_id)); if (!u) return null;
      const r = await q.one('SELECT * FROM payments WHERE id = $1 FOR UPDATE', [id]); if (!r.open) return r;
      if (is.status === 'paid' && Number.isSafeInteger(is.cents) && is.cents > 0) {
        const asked = Number(r.asked_cents), got = Math.max(0, is.cents - Number(r.fee_cents)) || is.cents, more = got >= asked ? Number(r.bonus_cents) : 0, all = got + more;
        const { balance_cents } = await q.one('UPDATE users SET balance_cents = balance_cents + $2 WHERE id = $1 RETURNING balance_cents', [u.id, all]);
        await q('INSERT INTO balance_changes (id, user_id, cents, title, note, payment_id, created_at) VALUES ($1, $2, $3, $4, $5, $5, $6)', ['bch_' + pick(ID, 12), u.id, all, `Added with ${r.method.name}`, r.id, now]);
        const p = await q.one("UPDATE payments SET status = 'paid', open = false, paid_at = $2, amount_cents = $3, bonus_cents = $4, received = $5, balance_after_cents = $6, message = NULL, next_at = $2 WHERE id = $1 RETURNING *", [r.id, now, got, more, is.received || r.received, balance_cents]);
        await audit(q, c, 'payment_paid', { user: u.id, payment: r.id, asked, cents: all });
        after.push(() => send(u.email, letter.receipt({ id: r.id, added: dollars(all), way: r.method.name, balance: dollars(Number(balance_cents)) })), () => app.fill(now).catch(said)); // an order may have been waiting for it
        return p;
      }
      // still going: look again soon, less often once its time is up, and not at all in the end
      const status = is.status === 'paid' ? r.status : is.status, over = +now >= +r.watch_until + (status === 'confirming' ? 14 * DAY : 0), wait = status === 'waiting' || status === 'confirming' ? MIN : 10 * MIN;
      return q.one('UPDATE payments SET status = $2, received = $3, message = $4, open = $5, next_at = $6, crypto = $7 WHERE id = $1 RETURNING *', [r.id, status, is.received || r.received, is.message || null, !over, new Date(+now + wait), r.crypto && JSON.stringify(is.due ? { ...r.crypto, due: is.due, uri: is.uri } : r.crypto)]);
    });
    for (const f of after) f();
    return done;
  };
  // The ones it is time to ask about. Run it every minute (index.js).
  let busy = null;
  app.collect = (now) => (busy = busy || (async () => {
    const due = await db.q('SELECT * FROM payments WHERE open AND next_at <= $1 ORDER BY next_at LIMIT 500', [now]); let paid = 0;
    await Promise.all(Array.from({ length: 5 }, async () => { for (let r; (r = due.shift());) { const p = await look(r, now); if (p && p.status === 'paid') paid++; } }));
    return paid;
  })().finally(() => { busy = null; }));

  if (!ways.length) { for (const m of ['GET', 'POST']) on(`${m} /billing/*`, { body: 'any' }, async () => { throw new Refused(501, 'not_built', 'Adding funds is not set up on this server.'); }); return; }

  on('GET /billing/options', {}, async (c) => ({ ...FUNDS, methods: (await methods(c.now)).map((x) => x.m) }));
  on('POST /billing/payments', { body: { amount_cents: amount, method: text(60), 'coin?': maybe(text(60)) } }, async (c) => {
    await take(c, 'payment', c.user.id);
    const b = c.body, x = (await methods(c.now)).find((y) => y.m.id === b.method); if (!x) throw new Refused(400, 'bad_method', "That way to pay isn't there any more. Pick another one.");
    const id = 'pay_' + pick(ID, 12), fees = fee(x.m, b.amount_cents);
    let p; try { p = await x.w.start({ id, cents: b.amount_cents + fees, method: b.method, coin: b.coin ?? null, back: `${cfg.origin}/add-funds/#payment/${id}`, now: c.now }); } catch (e) { if (e instanceof Refused) throw e; said(e); throw down(); }
    const r = await write(c, async (q) => {
      await audit(q, c, 'payment_started', { user: c.user.id, session: c.session.id, payment: id, way: x.w.id, cents: b.amount_cents });
      return q.one(`INSERT INTO payments (id, user_id, provider, ref, method, asked_cents, amount_cents, fee_cents, bonus_cents, url, crypto, expires_at, watch_until, next_at, created_at)
        VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *`, [id, c.user.id, x.w.id, p.ref, JSON.stringify(p.method), b.amount_cents, fees, bonus(b.amount_cents), p.url || null, p.crypto ? JSON.stringify(p.crypto) : null, p.expires_at, p.watch_until, new Date(+c.now + MIN), c.now]);
    });
    return c.made(view(r));
  });
  on('GET /billing/payments', {}, async (c) => {
    const int = (name, most, or) => { const v = parseInt(c.url.searchParams.get(name), 10); return Number.isInteger(v) ? Math.min(most, Math.max(1, v)) : or; }, page = int('page', 100_000, 1), per = int('per_page', 100, 10);
    const { n } = await db.q.one('SELECT count(*)::int AS n FROM payments WHERE user_id = $1', [c.user.id]);
    return { total: n, payments: n ? (await db.q(`SELECT * FROM payments WHERE user_id = $1 ORDER BY num DESC LIMIT ${per} OFFSET ${(page - 1) * per}`, [c.user.id])).map(view) : [] };
  });
  on('GET /billing/payments/:id', {}, async (c) => view((await look(await mine(c), c.now)) || (await mine(c))));
  on('GET /billing/payments/:id/receipt', {}, async (c) => {
    const p = await mine(c); if (p.status !== 'paid' && p.status !== 'refunded') throw new Refused(409, 'not_paid', 'There is a receipt once the payment is paid.');
    const day = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC', v = view(p), total = v.amount_cents + v.fee_cents;
    const rows = [['Receipt number', p.id], ['Paid', day(p.paid_at)], ['Account', c.user.username], ...(c.user.email ? [['Email', c.user.email]] : []), ['Paid with', p.method.name + (p.method.last4 ? ' ending in ' + p.method.last4 : '')], ...(p.crypto ? [['Received', `${p.received} ${p.crypto.coin}`], ['To', p.crypto.address.length > 64 ? p.crypto.address.slice(0, 61) + '...' : p.crypto.address]] : [])];
    const sums = [['Balance on bots.sc', dollars(v.amount_cents)], ...(v.fee_cents ? [['Fee', dollars(v.fee_cents)]] : []), ...(v.bonus_cents ? [['Extra balance, free', dollars(v.bonus_cents)]] : []), [p.status === 'refunded' ? 'Refunded' : 'Total paid', dollars(total)]];
    const lines = [{ x: 64, y: 92, text: 'bots.sc', size: 24, bold: true }, { x: 64, y: 132, text: 'Receipt', size: 15 }]; let y = 176; const rules = [];
    for (const [k, t] of rows) { lines.push({ x: 64, y, text: k, grey: true }, { x: 200, y, text: t }); y += 24; }
    y += 6; rules.push(y); y += 28; sums.forEach(([k, t], i) => { const last = i === sums.length - 1; if (last) { rules.push(y - 8); y += 18; } lines.push({ x: 64, y, text: k, bold: last }, { x: 531 - t.length * 6.2, y, text: t, bold: last }); y += 24; });
    return c.file(pdf(lines, rules, `Receipt ${p.id}`), 'application/pdf', `bots-sc-${p.id}.pdf`);
  });

  // They call us. Not a browser, so there is no session and no Origin: the signature is what says who it is.
  on('POST /billing/hooks/:way', { auth: 'none', body: 'any', hook: true }, async (c) => {
    const w = by.get(c.params.way), is = w && w.hook(c.req.headers, c.raw);
    if (!is) { await take(c, 'address', c.who); throw new Refused(401, 'bad_signature', 'That is not signed by us or by them.'); }
    const r = is.ref && (await db.q.one('SELECT * FROM payments WHERE provider = $1 AND ref = $2', [w.id, is.ref])); if (!r || !r.open) return null;
    // asked now, whoever asked last. If that fails they are told so, and call again
    let seen; try { seen = await w.read(r.ref, r, c.now); } catch (e) { said(e); throw down(); }
    await settle(r.id, seen, c.now); return null;
  });
}
