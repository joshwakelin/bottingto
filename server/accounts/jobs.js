// The work that is done to an account: a new avatar, a display name, a bio. The site takes the order and the money; the
// tool that looks after the accounts does it, somewhere else. This is what passes between them: jobs going out, and what
// came of each coming back (`npm run jobs`, NOTES.md). A job is only ever counted once, however often its result is sent.
import { Refused } from './http.js';
import { pick } from './secrets.js';
import { entries, json, words, ADDRESS } from './activity.js';
import { MONTHLY, SENDS, forAll } from './prices.js';

const HOUR = 3_600_000, DAY = 24 * HOUR, WEEKS = 21 * DAY; // "every few weeks"
const DONE = { avatar: ['set_avatar'], display_name: ['set_display', 'new_name'], bio: ['set_bio'] }; // what each is called in the history

export function jobWork(app) {
  const { db, ID } = app;

  // Puts money back for what couldn't be done
  const payBack = async (q, u, o, back, now) => {
    if (!back) return;
    await q('UPDATE users SET balance_cents = balance_cents + $2 WHERE id = $1', [u.id, back]);
    await q('INSERT INTO balance_changes (id, user_id, cents, title, note, order_id, created_at) VALUES ($1, $2, $3, $4, $5, $5, $6)', ['bch_' + pick(ID, 12), u.id, back, 'Refund', o.id, now]);
  };
  // How far an order that is sent over days has got, or that it is over. What wasn't sent is paid back
  const sent = async (q, u, o, r, num, now, out) => {
    if (!(await q.one("SELECT 1 AS yes FROM jobs WHERE num = $1 AND state IN ('waiting', 'out') FOR UPDATE", [num]))) { out.already++; return; }
    if (o.type === 'presence') await app.swaps(q, o, r.swaps, now); else await app.didBy(q, o, r.by, now); // which accounts did it, for the newest actions
    const n = Math.min(o.qty, Math.max(o.done, Number.isSafeInteger(r.sent) ? r.sent : r.ok ? o.qty : 0)), over = typeof r.ok === 'boolean' || n === o.qty;
    if (!over) { out.going++; await q("UPDATE jobs SET state = 'out', out_at = $2 WHERE num = $1", [num, now]); await q("UPDATE orders SET done = $2, status = 'sending' WHERE id = $1", [o.id, n]); return; }
    const left = o.qty - n, back = Math.round((Number(o.total_cents) * left) / o.qty), why = (words(r.why, 160) || '').replace(ADDRESS, 'an IP').replace(/[.\s]+$/, '');
    out[n ? 'done' : 'failed']++; await payBack(q, u, o, back, now);
    await q('UPDATE jobs SET state = $2, done_at = $3, why = $4 WHERE num = $1', [num, n ? 'done' : 'failed', now, why || null]);
    const change = o.type === 'presence'; if (n && change) await app.presenceDone(q, o, now);
    // members that are kept signed in are paid for from when they are all in: that is when their first month starts
    if (n && !change && o.presence && MONTHLY[o.platform].includes(o.type)) await q("UPDATE orders SET month_to = $2::timestamptz + interval '1 month', month_cents = $3 WHERE id = $1", [o.id, now, Number(o.total_cents) - back]);
    await q('UPDATE orders SET done = $2, failed = $3, refunded_cents = $4, status = $5, finished_at = $6, message = $7 WHERE id = $1', [o.id, n, left, back || null, n ? (change ? 'done' : 'sent') : 'failed', now,
      !left ? null : `${why ? why + '. ' : ''}${n ? `${n.toLocaleString('en-US')} of ${o.qty.toLocaleString('en-US')} were ${change ? 'changed' : 'sent'}. What you paid for the rest is back on your balance.` : 'What you paid is back on your balance.'}`]);
    await app.audit(q, { now, ip: null }, 'work_reported', { user: u.id, order: o.id, done: n, failed: left, back });
  };
  // Work nobody has finished a week after it should have been is over, and paid back. Nobody's money waits for ever.
  app.jobsLate = async (now) => {
    const late = await db.q("SELECT j.num::float8 AS job FROM jobs j LEFT JOIN orders o ON o.id = j.order_id WHERE j.state IN ('waiting', 'out') AND j.created_at <= $1::timestamptz - interval '7 days' AND j.created_at + make_interval(days => coalesce(o.days, 0) + 7) <= $1 ORDER BY j.created_at LIMIT 20000", [now]);
    return late.length ? app.jobsIn(late.map((j) => ({ job: j.job, ok: false, why: "It couldn't be done in time" })), now) : null;
  };

  // Writes a job for every account `from` finds: SQL for after FROM, with the accounts as `a`, and its values. `todo` is
  // what to change; `number` is a name to give them all, with a number after it. Turning rotation on is ours to do, so with
  // nothing else there is no work, and `list` still writes down which accounts it was for.
  // `rotate` is what a month of it costs for each account, or null to leave it as it is: one that is on already is paid for a month longer.
  app.giveWork = async (q, { order, todo, number = null, rotate = null, list = false, cents, now, from, args }) => {
    const p = (i) => '$' + (args.length + i);
    if (rotate !== null) await q(`UPDATE accounts SET rotate_at = coalesce(rotate_at, ${p(1)}), rotate_cents = ${p(2)}, rotate_ends = false, rotate_asked_at = NULL,
      rotate_paid_to = CASE WHEN rotate_at IS NOT NULL AND rotate_paid_to IS NULL THEN NULL ELSE greatest(rotate_paid_to, ${p(3)}::timestamptz) + interval '1 month' END WHERE num IN (SELECT a.num FROM ${from})`, [...args, new Date(+now + WEEKS), rotate, now]);
    const work = Object.keys(todo).length > 0;
    if (work || list) await q(`INSERT INTO jobs (order_id, account, todo, cents, created_at, state, done_at)
      SELECT ${p(1)}, a.num, ${p(2)}::jsonb || CASE WHEN ${p(3)}::text IS NULL THEN '{}' ELSE jsonb_build_object('display_name', ${p(3)}::text || ' ' || row_number() OVER (ORDER BY a.num)) END, ${p(4)}, ${p(5)}, ${p(6)}, ${p(7)} FROM ${from}`, [...args, order, json(todo), number, cents, now, work ? 'waiting' : 'done', work ? null : now]);
  };

  // The next jobs, oldest first. One about an account is the caller's for an hour, and one that is sent over days for a day
  // after each word about it; then they are given out again. `sent` is how far such a one had got, and `platform` where it is.
  // `platform` (optional) limits the claim to jobs of that platform, so a box only takes work it can do; null = any.
  // `account_city` is the city the account is pinned to, so the tool can act from its matched residential exit.
  app.jobsOut = async (now, most = 5000, platform = null) => db.tx(async (q) => {
    const nums = (await q(`WITH next AS MATERIALIZED (SELECT j.num FROM jobs j LEFT JOIN accounts a ON a.num = j.account LEFT JOIN orders o ON o.id = j.order_id WHERE (j.account IS NULL OR a.status = 'delivered')
          AND ($5::text IS NULL OR coalesce(a.platform, o.platform) = $5::text)
          AND (j.state = 'waiting' OR (j.state = 'out' AND j.out_at <= CASE WHEN j.account IS NULL THEN $3::timestamptz ELSE $2::timestamptz END)) ORDER BY j.num LIMIT $4 FOR UPDATE OF j SKIP LOCKED)
      UPDATE jobs j SET state = 'out', out_at = $1 FROM next WHERE j.num = next.num RETURNING j.num::text AS num`, [now, new Date(+now - HOUR), new Date(+now - DAY), most, platform])).map((r) => r.num);
    const rows = await q(`SELECT j.num::float8 AS job, coalesce(a.platform, o.platform) AS platform, j.order_id, j.account, a.uuid, a.roblox_id::float8 AS roblox_id, a.username, a.city AS account_city, j.todo, o.done AS sent FROM jobs j LEFT JOIN accounts a ON a.num = j.account LEFT JOIN orders o ON o.id = j.order_id WHERE j.num = ANY($1::bigint[]) ORDER BY j.num`, [nums]);
    const orders = [...new Set(rows.map((r) => r.order_id).filter(Boolean))].sort();
    if (orders.length) await q("UPDATE orders SET status = 'sending' WHERE id = ANY($1) AND status = 'queued'", [orders]);
    // members that are somebody else's too, and show something else there (members.js)
    for (const r of rows) if (r.todo.presence) { const l = await app.clashes(q, await q.one('SELECT * FROM orders WHERE id = $1', [r.order_id])); if (l.length) r.todo.presence.clashes = l; }
    return rows.map((r) => (r.account ? { job: r.job, platform: r.platform, uuid: r.uuid, roblox_id: r.roblox_id, username: r.username, account_city: r.account_city, todo: r.todo } : { job: r.job, platform: r.platform, todo: r.todo, sent: r.sent }));
  });

  // What came of them. About an account: [{ job, ok, display_name, bio, why, activity }]. `activity` is what the tool wrote
  // down while doing it, in the form of an uploaded file, so its place and time are right and a later file doesn't add it
  // twice. Without it, the change is put in the account's history as done now. About followers and the like:
  // [{ job, sent }] as it goes, with `sent` counted from the start, then { job, ok, sent, why } when it is over. Both can say
  // which accounts did it since the last word: by: [{ uuid | roblox_id | username, utc }].
  app.jobsIn = async (list, now) => {
    const said = new Map(); for (const r of Array.isArray(list) ? list : []) if (r && Number.isSafeInteger(r.job) && (typeof r.ok === 'boolean' || (r.ok === undefined && Number.isSafeInteger(r.sent)))) said.set(r.job, r);
    const out = { done: 0, failed: 0, going: 0, already: 0, unknown: (Array.isArray(list) ? list.length : 0) - said.size };
    const found = await db.q('SELECT num::float8 AS num, order_id, state, account IS NULL AS sends FROM jobs WHERE num = ANY($1::bigint[]) ORDER BY num', [[...said.keys()]]); out.unknown += said.size - found.length;
    const groups = new Map(); for (const j of found) { if (j.state === 'done' || j.state === 'failed') { out.already++; continue; } if (!j.sends && said.get(j.num).ok === undefined) { out.unknown++; continue; } const k = j.order_id || ''; groups.set(k, [...(groups.get(k) || []), j.num]); }
    for (const [order, nums] of groups) await db.tx(async (q) => {
      // the person first, then the order, then the jobs: the order everything here is held in
      const who = order && (await q.one('SELECT user_id FROM orders WHERE id = $1', [order])), u = who && (await app.hold(q, who.user_id)), o = who && (await q.one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [order]));
      if (o && (SENDS.includes(o.type) || o.type === 'presence')) return sent(q, u, o, said.get(nums[0]), nums[0], now, out);
      const rows = await q(`SELECT j.num::float8 AS num, j.todo, j.cents::float8 AS cents, j.account, a.id FROM jobs j JOIN accounts a ON a.num = j.account WHERE j.num = ANY($1::bigint[]) AND j.state IN ('waiting', 'out') ORDER BY j.num FOR UPDATE OF j`, [nums]);
      const good = rows.filter((j) => said.get(j.num).ok), bad = rows.filter((j) => !said.get(j.num).ok);
      if (good.length) {
        const is = good.map((j) => { const r = said.get(j.num), has = (k) => Object.hasOwn(j.todo, k); return { num: j.account, display_name: has('display_name') ? words(r.display_name, 40) || j.todo.display_name : null, bio: has('bio') ? words(r.bio, 1000) || j.todo.bio : null }; });
        await q('UPDATE accounts a SET display_name = coalesce(x.display_name, a.display_name) FROM jsonb_to_recordset($1::jsonb) AS x(num bigint, display_name text) WHERE a.num = x.num', [json(is)]);
        await q('UPDATE account_vault v SET bio = x.bio FROM jsonb_to_recordset($1::jsonb) AS x(num bigint, bio text) WHERE v.num = x.num AND x.bio IS NOT NULL', [json(is)]);
        const acts = []; good.forEach((j, i) => {
          const own = entries(said.get(j.num).activity), when = new Date(now).toISOString();
          if (own.length) return acts.push(...own.map((e) => ({ ...e, account: j.account })));
          for (const k of Object.keys(DONE)) if (Object.hasOwn(j.todo, k)) { const [action, field] = DONE[k]; acts.push({ ...entries([{ at: when, action, ...(field && is[i][k] ? { [field]: is[i][k] } : {}) }])[0], account: j.account }); }
        });
        await app.remember(q, acts, true);
        await q("UPDATE jobs SET state = 'done', done_at = $2 WHERE num = ANY($1::bigint[])", [good.map((j) => j.num), now]);
      }
      if (bad.length) await q("UPDATE jobs j SET state = 'failed', done_at = $2, why = x.why FROM jsonb_to_recordset($1::jsonb) AS x(num bigint, why text) WHERE j.num = x.num", [json(bad.map((j) => ({ num: j.num, why: words(said.get(j.num).why, 200) }))), now]);
      out.done += good.length; out.failed += bad.length;
      if (!o || !rows.length) return;
      // what couldn't be done isn't paid for
      // Each account of an order cost the same, with parts of a cent in it, so it is the whole of what failed that is made round
      const each = bad.length ? bad[0].cents : 0, done = o.done + good.length, failed = o.failed + bad.length, back = forAll(each, failed) - forAll(each, o.failed), over = o.type === 'customize' && done + failed >= o.qty;
      await payBack(q, u, o, back, now);
      await q(`UPDATE orders SET done = $2, failed = $3, refunded_cents = nullif(coalesce(refunded_cents, 0) + $4, 0), status = CASE WHEN $5 THEN $6 ELSE status END, finished_at = CASE WHEN $5 THEN $7 ELSE finished_at END, message = CASE WHEN $5 THEN $8 ELSE message END WHERE id = $1`,
        [o.id, done, failed, back, over, done ? 'done' : 'failed', now, !failed ? null : done ? `${failed === 1 ? "1 account couldn't" : failed.toLocaleString('en-US') + " accounts couldn't"} be changed. What you paid for ${failed === 1 ? 'it' : 'them'} is back on your balance.` : "None of these could be changed. What you paid is back on your balance."]);
      await app.audit(q, { now, ip: null }, 'work_reported', { user: u.id, order: o.id, done: good.length, failed: bad.length, back });
    });
    return out;
  };

  // Accounts whose avatar and name change by themselves: a job for each that is due, which is part of the month that was paid for.
  // While a month isn't paid they wait, and are due at once when it is.
  app.rotations = async (now, most = 5000) => (await db.q.one(`WITH due AS MATERIALIZED (SELECT a.num FROM accounts a JOIN users u ON u.id = a.owner_id WHERE a.rotate_at <= $1 AND (a.rotate_paid_to IS NULL OR a.rotate_paid_to > $1) AND a.status = 'delivered' AND u.suspended_at IS NULL AND u.deletes_at IS NULL ORDER BY a.rotate_at LIMIT $3 FOR UPDATE OF a SKIP LOCKED),
      moved AS (UPDATE accounts a SET rotate_at = $2 FROM due WHERE a.num = due.num RETURNING a.num), made AS (INSERT INTO jobs (account, todo, created_at) SELECT num, '{"avatar": null, "display_name": null}', $1 FROM moved RETURNING 1) SELECT count(*)::int AS n FROM made`, [now, new Date(+now + WEEKS), most])).n;
}
