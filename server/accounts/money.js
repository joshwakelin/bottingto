// What customers paid us, for the first page of the admin panel: by the hour, day, week or month it was paid, and who took it.
// Only payments that went through, at what they were worth in dollars with the fee. A balance an admin gives isn't money in.
import { Refused, wrong } from './http.js';
import { iso } from './shared.js';

const DAYS = [1, 7, 14, 30, 90], DATE = /^\d{4}-\d{2}-\d{2}$/, DAY = 86_400_000, MOST = 3660;
const TAKEN_BY = { btcpay: 'BTCPay Server', practice: 'Test payments' };
const PAID = "p.status = 'paid'", CENTS = 'coalesce(sum(p.amount_cents + p.fee_cents), 0)::float8 AS cents, count(p.num)::int AS payments';
const zone = (v) => { const tz = v || 'UTC'; try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { throw wrong('That time zone is not known.', 'bad_time_zone'); } };
const date = (v) => { const t = DATE.test(v || '') ? Date.parse(v + 'T00:00:00Z') : NaN; if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== v) throw wrong('Dates are written like 2026-12-01.', 'bad_dates'); return t; };
const later = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

export function moneyRoutes(app) {
  const { on, db, requireAdmin } = app;

  on('GET /admin/money', {}, async (c) => {
    requireAdmin(c);
    const sp = c.url.searchParams, tz = zone(sp.get('tz')), days = Number(sp.get('days')), own = !sp.has('days');
    if (!own && !DAYS.includes(days)) throw wrong(`Ask for ${DAYS.join(', ')} days, or from one date to another.`, 'bad_dates');

    // From when to when, and the same length of time before it. A day starts at midnight where the admin is
    let by = 'day', from, to, was, till, first, last;
    if (!own && days === 1) {
      // the last 24 hours, each from the hour
      by = 'hour'; const h = new Date(Math.floor(+c.now / 3_600_000) * 3_600_000); from = new Date(+h - 23 * 3_600_000); to = c.now; was = new Date(+from - DAY); till = new Date(+to - DAY);
    } else {
      if (own) { const a = date(sp.get('from')), b = date(sp.get('to')); if (b < a) throw wrong('The first date comes after the last one.', 'bad_dates'); if ((b - a) / DAY >= MOST) throw new Refused(400, 'bad_dates', 'That is too long ago. Ask for up to ten years.'); first = sp.get('from'); last = sp.get('to'); }
      else { last = (await db.q.one("SELECT to_char($1::timestamptz AT TIME ZONE $2, 'YYYY-MM-DD') AS day", [c.now, tz])).day; first = later(last, 1 - days); }
      const n = (Date.parse(last) - Date.parse(first)) / DAY + 1; by = n <= 92 ? 'day' : n <= 644 ? 'week' : 'month';
      const r = await db.q.one('SELECT $1::timestamp AT TIME ZONE $5 AS a, $2::timestamp AT TIME ZONE $5 AS b, $3::timestamp AT TIME ZONE $5 AS c, ($4::timestamptz AT TIME ZONE $5 - make_interval(days => $6)) AT TIME ZONE $5 AS d', [first, later(last, 1), later(first, -n), c.now, tz, n]);
      from = r.a; to = r.b; was = r.c; till = own ? r.a : r.d; // up to now is set against up to this time of day
    }

    const [bars, before, ways] = await Promise.all([
      by === 'hour'
        ? db.q(`SELECT t.at, ${CENTS} FROM generate_series($1::timestamptz, $2::timestamptz, interval '1 hour') t(at)
            LEFT JOIN payments p ON ${PAID} AND p.paid_at >= t.at AND p.paid_at < t.at + interval '1 hour' AND p.paid_at <= $2 GROUP BY t.at ORDER BY t.at`, [from, to])
        : db.q(`SELECT to_char(t.at, 'YYYY-MM-DD') AS at, ${CENTS} FROM generate_series(date_trunc($3, $4::timestamp), $5::timestamp, ('1 ' || $3)::interval) t(at)
            LEFT JOIN payments p ON ${PAID} AND p.paid_at >= $1 AND p.paid_at < $2 AND date_trunc($3, p.paid_at AT TIME ZONE $6) = t.at GROUP BY t.at ORDER BY t.at`, [from, to, by, first, last, tz]),
      db.q.one(`SELECT ${CENTS} FROM payments p WHERE ${PAID} AND p.paid_at >= $1 AND p.paid_at < $2`, [was, till]),
      db.q(`SELECT p.provider, p.method->>'name' AS name, ${CENTS} FROM payments p WHERE ${PAID} AND p.paid_at >= $1 AND p.paid_at < $2 GROUP BY 1, 2 ORDER BY cents DESC, 2`, [from, to]),
    ]);
    const providers = new Map();
    for (const w of ways) { const p = providers.get(w.provider) || { id: w.provider, name: TAKEN_BY[w.provider] || w.provider, cents: 0, payments: 0, methods: [] }; p.cents += w.cents; p.payments += w.payments; p.methods.push({ name: w.name, cents: w.cents }); providers.set(w.provider, p); }
    const sum = (k) => bars.reduce((n, b) => n + b[k], 0);
    return { by, total_cents: sum('cents'), payments: sum('payments'), before_cents: before.cents, bars: bars.map((b) => ({ at: by === 'hour' ? iso(b.at) : b.at, cents: b.cents, payments: b.payments })), providers: [...providers.values()].sort((a, b) => b.cents - a.cents) };
  });
}
