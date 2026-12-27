// The newest of what was done for a customer, on their Overview: accounts that followed, liked, joined or viewed, and the
// ones they bought. Who it was is only sent when the platform shows it to anyone who looks (SEEN in prices.js), or when
// the account is theirs. For the rest there is no name, picture or id in the answer, only that it happened: what the page
// draws in their place is made up there.
import { iso } from './shared.js';
import { PLATFORMS, SEEN, SENT } from './prices.js';
import { uuidOf } from './stock.js';

const ORDERS = 30, OF_ONE = 3; // how many orders back it looks, and how many accounts of one purchase it shows

export function actionRoutes(app) {
  const { on, db, hash } = app;

  // What the tool says about who did it: [{ uuid | roblox_id | username, utc }]. Accounts of ours only, on that platform,
  // and never one that is a customer's
  app.didBy = async (q, o, by, now) => {
    const at = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isNaN(t) ? null : new Date(t).toISOString(); };
    const l = (Array.isArray(by) ? by : []).filter((x) => x && typeof x === 'object').slice(0, 100_000).map((x) => ({ uuid: uuidOf(x.uuid), rid: Number.isSafeInteger(Number(x.roblox_id)) && x.roblox_id ? Number(x.roblox_id) : null, name: typeof x.username === 'string' ? x.username.trim().replace(/^@/, '').toLowerCase().slice(0, 60) || null : null, at: at(x.utc) }));
    if (!l.length) return 0;
    return (await q(`WITH x AS (SELECT * FROM jsonb_to_recordset($2::jsonb) AS x(uuid uuid, rid bigint, name text, at timestamptz)), who AS (
        SELECT a.num, x.at FROM x JOIN accounts a ON a.uuid = x.uuid WHERE a.platform = $3 AND a.owner_id IS NULL
        UNION ALL SELECT a.num, x.at FROM x JOIN accounts a ON a.roblox_id = x.rid WHERE x.uuid IS NULL AND a.platform = $3 AND a.owner_id IS NULL
        UNION ALL SELECT a.num, x.at FROM x JOIN accounts a ON a.platform = $3 AND lower(a.username) = x.name WHERE x.uuid IS NULL AND x.rid IS NULL AND a.owner_id IS NULL)
      INSERT INTO sent_by (order_id, account, at) SELECT DISTINCT ON (num) $1, num, greatest($4::timestamptz, least(coalesce(at, $5::timestamptz), $5::timestamptz)) FROM who ORDER BY num, at
      ON CONFLICT DO NOTHING RETURNING 1`, [o.id, JSON.stringify(l), o.platform, o.created_at, now])).length;
  };

  for (const platform of PLATFORMS) on(`GET /${platform}/actions`, {}, async (c) => {
    const per = Math.min(50, Math.max(1, parseInt(c.url.searchParams.get('per_page'), 10) || 6)), me = c.user.id;
    const [did, got] = await Promise.all([
      db.q(`SELECT s.num::text AS num, s.at, o.id AS order_id, o.type, o.target, a.username, a.display_name, a.owner_id IS NOT NULL AND a.owner_id <> $1 AS theirs
        FROM (SELECT id, type, target FROM orders WHERE user_id = $1 AND platform = $2 AND type = ANY($3) AND done > 0 ORDER BY num DESC LIMIT ${ORDERS}) o
          CROSS JOIN LATERAL (SELECT num, account, at FROM sent_by WHERE order_id = o.id ORDER BY at DESC, num DESC LIMIT $4) s JOIN accounts a ON a.num = s.account
        ORDER BY s.at DESC, s.num DESC LIMIT $4`, [me, platform, SENT[platform], per]),
      db.q(`SELECT a.id, a.order_id FROM (SELECT id FROM orders WHERE user_id = $1 AND platform = $2 AND type = 'accounts' AND status = 'delivered' ORDER BY num DESC LIMIT ${ORDERS}) o
          CROSS JOIN LATERAL (SELECT id, order_id, delivered_at, num FROM accounts WHERE order_id = o.id AND owner_id = $1 ORDER BY num DESC LIMIT ${OF_ONE}) a
        ORDER BY a.delivered_at DESC, a.num DESC LIMIT $3`, [me, platform, per]),
    ]);
    const own = new Map((await app.ownedSome(me, got.map((r) => r.id))).map((a) => [a.id, a]));
    const list = [
      ...did.map((r) => {
        const seen = SEEN[platform].includes(r.type) && !r.theirs, at = new Date(r.at); if (!seen) at.setUTCSeconds(0, 0); // to the minute, so it matches nothing else
        // its own name for the row, made from nothing about the account
        return { id: 'act_' + hash('action', r.num).toString('base64url').slice(0, 12), type: r.type, at: iso(at), order: r.order_id, target: r.target, account: seen ? { username: r.username, display_name: r.display_name || r.username, avatar_url: null } : null };
      }),
      ...got.filter((r) => own.has(r.id)).map((r) => ({ id: 'act_' + r.id.slice(4), type: 'accounts', at: own.get(r.id).delivered_at, order: r.order_id, target: null, account: own.get(r.id) })),
    ];
    return { actions: list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, per) };
  });
}
