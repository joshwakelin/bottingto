// The farm's own door. The controller and the Vast boxes reach us here with a per-key bearer token (migration 017),
// never a session and never the database. Each key is scoped to exactly what it may do. This is the only way the farm
// puts accounts in (ingest) or, later, claims and reports jobs and syncs instances — everything else stays behind a login.
//
// A /tool endpoint is a `hook`: no session, no Origin, server-to-server. It proves itself here, by its key, and reads
// its body from c.raw (JSON). The admin mints keys at POST /tool/keys (the plaintext is shown once) and revokes them
// at POST /tool/keys/:id/revoke. Minting and revoking need an admin session; the key endpoints themselves need a key.
import { Refused, oneOf, text } from './http.js';
import { pick } from './secrets.js';
import { uuidOf } from './stock.js';

export const SCOPES = ['ingest', 'jobs_claim', 'jobs_report', 'instances_sync', 'instances_desired', 'accounts_asset', 'accounts_retire'];

export function toolRoutes(app) {
  const { on, db, hash, audit, requireAdmin, ID } = app;

  // Every /tool handler calls this first: read the bearer key, find the one live row by its keyed hash, check the
  // scope. Sets c.tool = { id, box_id, scopes }. A missing or revoked key is 401; a key without the scope is 403.
  app.requireTool = async (c, scope) => {
    const m = (c.req.headers.get('authorization') || '').match(/^Bearer\s+(.+)$/i);
    if (!m) throw new Refused(401, 'no_key', 'This endpoint needs a tool key.');
    const row = await db.q.one('SELECT id, kind, box_id, scopes FROM tool_keys WHERE key_hash = $1 AND revoked_at IS NULL', [hash('tool-key', m[1])]);
    if (!row) throw new Refused(401, 'bad_key', 'That tool key is not valid.');
    if (!row.scopes.includes(scope)) throw new Refused(403, 'out_of_scope', `This key may not ${scope}.`);
    c.tool = { id: Number(row.id), box_id: row.box_id, scopes: row.scopes };
    return c.tool;
  };

  const jsonBody = (c) => { try { const b = JSON.parse(c.raw && c.raw.length ? c.raw.toString('utf8') : '{}'); if (!b || typeof b !== 'object') throw 0; return b; } catch { throw new Refused(400, 'bad_json', 'The body must be a JSON object.'); } };

  // ---- the farm puts accounts in. Exactly the seal/dedupe/upsert core the admin upload uses (stock.js app.ingest). ----
  on('POST /tool/ingest', { auth: 'none', hook: true, big: { bytes: 8_388_608, ms: 60_000 } }, async (c) => {
    await app.requireTool(c, 'ingest');
    return app.ingest(c, jsonBody(c), { tool_key: c.tool.id });
  });

  // ---- the farm takes a locked/dead account off sale (the lock-check calls this). It drops from stock_counts. ----
  // Only ours and not yet sold can be retired; a sold account belongs to its buyer and is left alone. Matched by the
  // uuid it was ingested under (normalised the same way), so an old file can't resurrect it by cookie.
  on('POST /tool/accounts/retire', { auth: 'none', hook: true, big: { bytes: 1_048_576, ms: 20_000 } }, async (c) => {
    await app.requireTool(c, 'accounts_retire');
    const b = jsonBody(c), platform = typeof b.platform === 'string' ? b.platform : 'roblox';
    const uuids = [...new Set((Array.isArray(b.uuids) ? b.uuids : []).map(uuidOf).filter(Boolean))].slice(0, 5000);
    const why = (typeof b.why === 'string' ? b.why.slice(0, 160) : '') || 'locked';
    if (!uuids.length) return { retired: 0 };
    let n = 0;
    await db.tx(async (q) => {
      const rows = await q(`UPDATE accounts SET status = 'retired', order_id = NULL, retired_at = $3, retired_why = $4
        WHERE platform = $1 AND uuid = ANY($2::uuid[]) AND status IN ('available', 'kept') RETURNING id`, [platform, uuids, c.now, why]);
      n = rows.length;
      if (n) await app.did(q, rows.map((r) => r.id), 'retired', c.now);
    });
    return { retired: n };
  });

  // ---- the farm's asset worker reports the cached avatar + display name (public, anonymous data; no secret). ----
  // Matched by Roblox ID. A value only overwrites when given, so a partial report never clears what we already hold.
  on('POST /tool/accounts/asset', { auth: 'none', hook: true, big: { bytes: 4_194_304, ms: 30_000 } }, async (c) => {
    await app.requireTool(c, 'accounts_asset');
    const b = jsonBody(c), platform = typeof b.platform === 'string' ? b.platform : 'roblox';
    const rows = (Array.isArray(b.assets) ? b.assets : [])
      .filter((a) => a && typeof a === 'object' && Number.isFinite(Number(a.roblox_id)))
      .slice(0, 2000)
      .map((a) => ({ roblox_id: Math.trunc(Number(a.roblox_id)), thumbnail_url: typeof a.thumbnail_url === 'string' ? a.thumbnail_url.slice(0, 500) : null, display_name: typeof a.display_name === 'string' ? a.display_name.slice(0, 120) : null }));
    if (!rows.length) return { updated: 0 };
    const r = await db.q(`UPDATE accounts a SET thumbnail_url = coalesce(x.thumbnail_url, a.thumbnail_url),
        display_name = coalesce(x.display_name, a.display_name), avatar_fetched_at = $2
      FROM jsonb_to_recordset($1::jsonb) AS x(roblox_id bigint, thumbnail_url text, display_name text)
      WHERE a.platform = $3 AND a.roblox_id = x.roblox_id RETURNING a.id`, [JSON.stringify(rows), c.now, platform]);
    return { updated: r.length };
  });

  // ---- the reconciler reads the admin's intent: which servers to start/stop, and how many workers each should run ----
  on('GET /tool/instances/desired', { auth: 'none', hook: true }, async (c) => {
    await app.requireTool(c, 'instances_desired');
    const rows = await db.q(`SELECT id, vast_id, platform, type, label, desired, workers_wanted, workers, status
      FROM instances WHERE status <> 'stopped' OR desired IS NOT NULL ORDER BY created_at`);
    return { instances: rows };
  });

  // ---- the reconciler writes what it OBSERVES (real Vast id, status, gpu, workers, cost, last mint, ssh). By id. ----
  // Only columns the body carries are written, so a partial sync never clears what it didn't mention.
  const SYNC_COLS = ['vast_id', 'label', 'platform', 'gpu', 'gpus', 'gpu_use', 'place', 'workers', 'workers_wanted', 'status', 'desired', 'started_at', 'stopped_at', 'hour_cents', 'cost_cents', 'file_name', 'last_mint', 'log_tail', 'ssh_host', 'ssh_port'];
  const JSON_COLS = new Set(['last_mint', 'log_tail']);
  on('POST /tool/instances/sync', { auth: 'none', hook: true, big: { bytes: 2_097_152, ms: 30_000 } }, async (c) => {
    await app.requireTool(c, 'instances_sync');
    const b = jsonBody(c), list = Array.isArray(b.instances) ? b.instances : [];
    if (!list.length) return { synced: 0 };
    let n = 0;
    await db.tx(async (q) => {
      for (const it of list) {
        if (!it || typeof it !== 'object' || typeof it.id !== 'string') continue;
        const set = [], vals = [it.id]; let i = 2;
        for (const k of SYNC_COLS) if (Object.hasOwn(it, k)) { set.push(`${k} = $${i++}`); vals.push(JSON_COLS.has(k) ? JSON.stringify(it[k]) : it[k]); }
        if (!set.length) continue;
        set.push('updated_at = now()');
        if (await q.one(`UPDATE instances SET ${set.join(', ')} WHERE id = $1 RETURNING id`, vals)) n++;
      }
    });
    return { synced: n };
  });

  // ---- the farm claims jobs for its platform, does them, reports back. Wraps jobsOut/jobsIn (counted once, 1h re-hand). ----
  on('GET /tool/jobs', { auth: 'none', hook: true }, async (c) => {
    await app.requireTool(c, 'jobs_claim');
    const platform = c.url.searchParams.get('platform') || null;
    const n = Math.min(Math.max(parseInt(c.url.searchParams.get('limit') || '50', 10) || 50, 1), 5000);
    return { jobs: await app.jobsOut(c.now, n, platform) };
  });

  on('POST /tool/jobs', { auth: 'none', hook: true, big: { bytes: 4_194_304, ms: 30_000 } }, async (c) => {
    await app.requireTool(c, 'jobs_report');
    const b = jsonBody(c), list = Array.isArray(b) ? b : (Array.isArray(b.results) ? b.results : []);
    return app.jobsIn(list, c.now);
  });

  // ---- admin: mint a key. Its plaintext is returned once, here, and never again. ----
  on('POST /tool/keys', {
    body: {
      kind: oneOf('box', 'service'),
      'box_id?': text(64),
      scopes: (v, name) => { if (!Array.isArray(v) || !v.length || !v.every((s) => SCOPES.includes(s))) throw new Refused(400, 'bad_scopes', `"${name}" must be a non-empty list of: ${SCOPES.join(', ')}.`); return v; },
      'label?': text(80),
    },
  }, async (c) => {
    requireAdmin(c);
    const keyPlain = 'tk_' + pick(ID, 44);
    const r = await db.q.one('INSERT INTO tool_keys (key_hash, kind, box_id, scopes, label) VALUES ($1, $2, $3, $4, $5) RETURNING id', [hash('tool-key', keyPlain), c.body.kind, c.body.box_id || null, c.body.scopes, c.body.label || null]);
    await audit(db.q, c, 'tool_key_made', { user: c.user.id, session: c.session.id, tool_key: Number(r.id), kind: c.body.kind, scopes: c.body.scopes });
    return c.made({ id: Number(r.id), key: keyPlain, scopes: c.body.scopes });
  });

  // ---- admin: revoke a key (a torn-down box, or a leak). Revoked, not deleted, so it stays auditable. ----
  on('POST /tool/keys/:id/revoke', {}, async (c) => {
    requireAdmin(c);
    const id = Number(c.params.id); if (!Number.isInteger(id) || id < 1) throw new Refused(404, 'not_found', 'No such key.');
    const r = await db.q.one('UPDATE tool_keys SET revoked_at = $2 WHERE id = $1 AND revoked_at IS NULL RETURNING id', [id, c.now]);
    if (!r) throw new Refused(404, 'not_found', 'No such live key.');
    await audit(db.q, c, 'tool_key_revoked', { user: c.user.id, session: c.session.id, tool_key: id });
    return { revoked: id };
  });
}
