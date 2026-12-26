// The work that is done to an account: a new avatar, a display name, a bio. The site takes the order and the money; the
// tool that looks after the accounts does it, somewhere else. This is what passes between them: jobs going out, and what
// came of each coming back (`npm run jobs`, NOTES.md). A job is only ever counted once, however often its result is sent.
import { Refused } from './http.js';
import { pick } from './secrets.js';
import { entries, json, words } from './activity.js';

const HOUR = 3_600_000, WEEKS = 21 * 24 * HOUR; // "every few weeks"
const DONE = { avatar: ['set_avatar'], display_name: ['set_display', 'new_name'], bio: ['set_bio'] }; // what each is called in the history

export function jobWork(app) {
  const { db, ID } = app;

  // Writes a job for every account `from` finds: SQL for after FROM, with the accounts as `a`, and its values. `todo` is
  // what to change; `number` is a name to give them all, with a number after it. Turning rotation on is ours to do, so with
  // nothing else there is no work, and `list` still writes down which accounts it was for.
  app.giveWork = async (q, { order, todo, number = null, rotate = false, list = false, cents, now, from, args }) => {
    const p = (i) => '$' + (args.length + i);
    if (rotate) await q(`UPDATE accounts SET rotate_at = ${p(1)} WHERE num IN (SELECT a.num FROM ${from})`, [...args, new Date(+now + WEEKS)]);
    const work = Object.keys(todo).length > 0;
    if (work || list) await q(`INSERT INTO jobs (order_id, account, todo, cents, created_at, state, done_at)
      SELECT ${p(1)}, a.num, ${p(2)}::jsonb || CASE WHEN ${p(3)}::text IS NULL THEN '{}' ELSE jsonb_build_object('display_name', ${p(3)}::text || ' ' || row_number() OVER (ORDER BY a.num)) END, ${p(4)}, ${p(5)}, ${p(6)}, ${p(7)} FROM ${from}`, [...args, order, json(todo), number, cents, now, work ? 'waiting' : 'done', work ? null : now]);
  };

  // The next jobs, oldest first. They are the caller's for an hour, and are then given out again.
  app.jobsOut = async (now, most = 5000) => db.tx(async (q) => {
    const rows = await q(`WITH next AS MATERIALIZED (SELECT j.num FROM jobs j JOIN accounts a ON a.num = j.account AND a.status = 'delivered' WHERE j.state = 'waiting' OR (j.state = 'out' AND j.out_at <= $2) ORDER BY j.num LIMIT $3 FOR UPDATE OF j SKIP LOCKED)
      UPDATE jobs j SET state = 'out', out_at = $1 FROM next, accounts a WHERE j.num = next.num AND a.num = j.account RETURNING j.num::float8 AS job, j.order_id, a.uuid, a.roblox_id::float8 AS roblox_id, a.username, j.todo`, [now, new Date(+now - HOUR), most]);
    const orders = [...new Set(rows.map((r) => r.order_id).filter(Boolean))].sort();
    if (orders.length) await q("UPDATE orders SET status = 'sending' WHERE id = ANY($1) AND status = 'queued'", [orders]);
    return rows.sort((x, y) => x.job - y.job).map(({ order_id, ...r }) => r);
  });

  // What came of them: [{ job, ok, display_name, bio, why, activity }]. `activity` is what the tool wrote down while doing
  // it, in the form of an uploaded file, so its place and time are right and a later file doesn't add it twice. Without
  // it, the change is put in the account's history as done now.
  app.jobsIn = async (list, now) => {
    const said = new Map(); for (const r of Array.isArray(list) ? list : []) if (r && Number.isSafeInteger(r.job) && typeof r.ok === 'boolean') said.set(r.job, r);
    const out = { done: 0, failed: 0, already: 0, unknown: (Array.isArray(list) ? list.length : 0) - said.size };
    const found = await db.q('SELECT num::float8 AS num, order_id, state FROM jobs WHERE num = ANY($1::bigint[]) ORDER BY num', [[...said.keys()]]); out.unknown += said.size - found.length;
    const groups = new Map(); for (const j of found) { if (j.state === 'done' || j.state === 'failed') { out.already++; continue; } groups.set(j.order_id, [...(groups.get(j.order_id) || []), j.num]); }
    for (const [order, nums] of groups) await db.tx(async (q) => {
      // the person first, then the order, then the jobs: the order everything here is held in
      const who = order && (await q.one('SELECT user_id FROM orders WHERE id = $1', [order])), u = who && (await app.hold(q, who.user_id)), o = who && (await q.one('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [order]));
      const rows = await q(`SELECT j.num::float8 AS num, j.todo, j.cents, j.account, a.id FROM jobs j JOIN accounts a ON a.num = j.account WHERE j.num = ANY($1::bigint[]) AND j.state IN ('waiting', 'out') ORDER BY j.num FOR UPDATE OF j`, [nums]);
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
      const back = bad.reduce((n, j) => n + j.cents, 0), done = o.done + good.length, failed = o.failed + bad.length, over = o.type === 'customize' && done + failed >= o.qty;
      if (back) {
        await q('UPDATE users SET balance_cents = balance_cents + $2 WHERE id = $1', [u.id, back]);
        await q('INSERT INTO balance_changes (id, user_id, cents, title, note, order_id, created_at) VALUES ($1, $2, $3, $4, $5, $5, $6)', ['bch_' + pick(ID, 12), u.id, back, 'Refund', o.id, now]);
      }
      await q(`UPDATE orders SET done = $2, failed = $3, refunded_cents = nullif(coalesce(refunded_cents, 0) + $4, 0), status = CASE WHEN $5 THEN $6 ELSE status END, finished_at = CASE WHEN $5 THEN $7 ELSE finished_at END, message = CASE WHEN $5 THEN $8 ELSE message END WHERE id = $1`,
        [o.id, done, failed, back, over, done ? 'done' : 'failed', now, !failed ? null : done ? `${failed === 1 ? "1 account couldn't" : failed.toLocaleString('en-US') + " accounts couldn't"} be changed. What you paid for ${failed === 1 ? 'it' : 'them'} is back on your balance.` : "None of these could be changed. What you paid is back on your balance."]);
      await app.audit(q, { now, ip: null }, 'work_reported', { user: u.id, order: o.id, done: good.length, failed: bad.length, back });
    });
    return out;
  };

  // Accounts whose avatar and name change by themselves: a job for each that is due, which costs nothing more.
  app.rotations = async (now, most = 5000) => (await db.q.one(`WITH due AS MATERIALIZED (SELECT a.num FROM accounts a JOIN users u ON u.id = a.owner_id WHERE a.rotate_at <= $1 AND a.status = 'delivered' AND u.suspended_at IS NULL AND u.deletes_at IS NULL ORDER BY a.rotate_at LIMIT $3 FOR UPDATE OF a SKIP LOCKED),
      moved AS (UPDATE accounts a SET rotate_at = $2 FROM due WHERE a.num = due.num RETURNING a.num), made AS (INSERT INTO jobs (account, todo, created_at) SELECT num, '{"avatar": null, "display_name": null}', $1 FROM moved RETURNING 1) SELECT count(*)::int AS n FROM made`, [now, new Date(+now + WEEKS), most])).n;
}
