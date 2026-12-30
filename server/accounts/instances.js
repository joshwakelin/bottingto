// Our Vast.ai servers, as the admin panel shows them (admin/FRONTEND.md "Instance"). The panel never calls Vast: it
// reads this table and writes the admin's INTENT (start one, stop one, how many workers). The farm's reconciler does
// the real Vast work and syncs back what it sees (accounts/tool.js: /tool/instances/*). ssh and raw Vast state never
// reach the panel. Every route here is admin-only.
import { Refused, oneOf, whole } from './http.js';
import { pick } from './secrets.js';
import { iso } from './shared.js';

const PLATFORMS = ['roblox', 'discord', 'instagram'];
const NAMES = ['falcon', 'otter', 'marten', 'ibis', 'lynx', 'heron', 'vole', 'tern', 'shrew', 'egret', 'sable', 'crane'];

export function instancesRoutes(app) {
  const { on, db, audit, requireAdmin, ID } = app;

  // Exactly what the panel may see -- never ssh, never desired, never the raw Vast id.
  const view = (r) => ({
    id: r.id, label: r.label, platform: r.platform || null,
    gpu: r.gpu || null, gpus: r.gpus ?? null, gpu_use: r.gpu_use ?? null, place: r.place || null,
    workers: r.workers ?? null, workers_wanted: r.workers_wanted ?? null,
    status: r.status, started_at: iso(r.started_at), stopped_at: iso(r.stopped_at),
    hour_cents: r.hour_cents ?? null, cost_cents: r.cost_cents ?? null,
    last_mint: r.last_mint || null, file: r.file_name ? { name: r.file_name } : null,
  });
  const load = async (id) => { const r = await db.q.one('SELECT * FROM instances WHERE id = $1', [id]); return r ? view(r) : null; };
  const badId = (id) => typeof id !== 'string' || !/^inst_[A-Za-z0-9]{6,24}$/.test(id);
  const seen = async (id) => (await db.q.one('SELECT 1 AS yes FROM instances WHERE id = $1', [id])) ? true : false;

  // ---- the panel's list: the live ones, and the stopped ones that still have a file, newest first ----
  on('GET /admin/instances', {}, async (c) => {
    requireAdmin(c);
    const rows = await db.q("SELECT * FROM instances WHERE status <> 'stopped' OR file_name IS NOT NULL ORDER BY created_at DESC LIMIT 200");
    return { instances: rows.map(view) };
  });

  // ---- start one: the reconciler picks + rents the server; here we only record the intent, and answer at once ----
  on('POST /admin/instances', { body: { 'platform?': oneOf(...PLATFORMS), 'type?': (v, n) => { if (typeof v !== 'string' || v.length > 40) throw new Refused(400, 'bad_type', `"${n}" is a short string.`); return v; } } }, async (c) => {
    requireAdmin(c);
    const id = 'inst_' + pick(ID, 14), label = NAMES[Math.floor(Math.random() * NAMES.length)] + '-' + pick(ID, 4).toLowerCase();
    await db.q("INSERT INTO instances (id, label, platform, type, status, desired, created_at) VALUES ($1, $2, $3, $4, 'starting', 'start', $5)",
      [id, label, c.body.platform || null, c.body.type || null, c.now]);
    await audit(db.q, c, 'instance_start', { user: c.user.id, session: c.session.id, instance: id, platform: c.body.platform || null });
    return c.made(await load(id));
  });

  // ---- set the platform, once, for a server started without one ----
  on('POST /admin/instances/:id/platform', { body: { platform: oneOf(...PLATFORMS) } }, async (c) => {
    requireAdmin(c);
    if (badId(c.params.id)) throw new Refused(404, 'not_found', 'No such server.');
    const r = await db.q.one("UPDATE instances SET platform = $2, updated_at = now() WHERE id = $1 AND platform IS NULL AND status <> 'stopped' RETURNING id", [c.params.id, c.body.platform]);
    if (!r) { if (!(await seen(c.params.id))) throw new Refused(404, 'not_found', 'No such server.'); throw new Refused(409, 'has_platform', 'That server already has a platform.'); }
    return load(c.params.id);
  });

  // ---- how many workers (emulators) it should run, in all: "5", not "one more" ----
  on('POST /admin/instances/:id/workers', { body: { workers: whole(0, 999) } }, async (c) => {
    requireAdmin(c);
    if (badId(c.params.id)) throw new Refused(404, 'not_found', 'No such server.');
    const r = await db.q.one("UPDATE instances SET workers_wanted = $2, updated_at = now() WHERE id = $1 AND status IN ('starting', 'running') RETURNING id", [c.params.id, c.body.workers]);
    if (!r) { if (!(await seen(c.params.id))) throw new Refused(404, 'not_found', 'No such server.'); throw new Refused(409, 'not_running', "That server isn't running, so its workers can't be set."); }
    return load(c.params.id);
  });

  // ---- stop it (keeps whatever it made). Stopping twice does no harm. ----
  on('POST /admin/instances/:id/stop', {}, async (c) => {
    requireAdmin(c);
    if (badId(c.params.id)) throw new Refused(404, 'not_found', 'No such server.');
    const r = await db.q.one("UPDATE instances SET desired = 'stop', status = CASE WHEN status = 'stopped' THEN 'stopped' ELSE 'stopping' END, updated_at = now() WHERE id = $1 RETURNING id", [c.params.id]);
    if (!r) throw new Refused(404, 'not_found', 'No such server.');
    await audit(db.q, c, 'instance_stop', { user: c.user.id, session: c.session.id, instance: c.params.id });
    return load(c.params.id);
  });

  // ---- what it has written (the reconciler syncs a recent tail), newest last ----
  on('GET /admin/instances/:id/logs', {}, async (c) => {
    requireAdmin(c);
    const r = await db.q.one('SELECT log_tail FROM instances WHERE id = $1', [c.params.id]);
    if (!r) throw new Refused(404, 'not_found', 'No such server.');
    return { lines: Array.isArray(r.log_tail) ? r.log_tail.slice(-1000) : [] };
  });

  // ---- the JSON file it made, once it has stopped (upload wired in a later pass) ----
  on('GET /admin/instances/:id/file', {}, async (c) => {
    requireAdmin(c);
    const r = await db.q.one('SELECT file_name FROM instances WHERE id = $1', [c.params.id]);
    if (!r) throw new Refused(404, 'not_found', 'No such server.');
    throw new Refused(404, 'no_file', 'That server has no file yet.');
  });
}
