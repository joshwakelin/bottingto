// The farm's own door. The controller and the Vast boxes reach us here with a per-key bearer token (migration 017),
// never a session and never the database. Each key is scoped to exactly what it may do. This is the only way the farm
// puts accounts in (ingest) or, later, claims and reports jobs and syncs instances — everything else stays behind a login.
//
// A /tool endpoint is a `hook`: no session, no Origin, server-to-server. It proves itself here, by its key, and reads
// its body from c.raw (JSON). The admin mints keys at POST /tool/keys (the plaintext is shown once) and revokes them
// at POST /tool/keys/:id/revoke. Minting and revoking need an admin session; the key endpoints themselves need a key.
import { Refused, oneOf, text } from './http.js';
import { pick } from './secrets.js';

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
  on('POST /tool/ingest', { hook: true, big: { bytes: 8_388_608, ms: 60_000 } }, async (c) => {
    await app.requireTool(c, 'ingest');
    return app.ingest(c, jsonBody(c), { tool_key: c.tool.id });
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
