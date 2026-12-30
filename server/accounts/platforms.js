// The platforms we sell, as a registry (migration 020). Admin lists them and turns them on/off or configures them;
// adding a new one is an upsert here plus a folder + golden on the farm. `enabled` gates uploads + the catalogue.
import { Refused, text } from './http.js';

const NAME = /^[a-z][a-z0-9_]{1,30}$/;
const boolField = (v, n) => { if (typeof v !== 'boolean') throw new Refused(400, 'bad_field', `"${n}" is true or false.`); return v; };
const strList = (v, n) => { if (!Array.isArray(v) || !v.every((s) => typeof s === 'string' && s.length <= 40) || v.length > 40) throw new Refused(400, 'bad_field', `"${n}" is a list of short strings.`); return v; };
const obj = (v, n) => { if (v === null || typeof v !== 'object' || Array.isArray(v)) throw new Refused(400, 'bad_field', `"${n}" is an object.`); return v; };

export function platformRoutes(app) {
  const { on, db, audit, requireAdmin } = app;
  const view = (r) => ({ name: r.name, enabled: r.enabled, label: r.label || null, golden_id: r.golden_id || null, apk_package: r.apk_package || null, actions: r.actions || [], price_defaults: r.price_defaults || null });

  on('GET /admin/platforms', {}, async (c) => {
    requireAdmin(c);
    return { platforms: (await db.q('SELECT * FROM platforms ORDER BY name')).map(view) };
  });

  // Add a platform, or change one. Only the fields given are changed.
  on('POST /admin/platforms/:name', { body: { 'enabled?': boolField, 'label?': text(60), 'golden_id?': text(80), 'apk_package?': text(120), 'actions?': strList, 'price_defaults?': obj } }, async (c) => {
    requireAdmin(c);
    const name = c.params.name;
    if (!NAME.test(name)) throw new Refused(400, 'bad_name', 'A platform name is lowercase letters, digits and underscores.');
    const b = c.body, cols = ['enabled', 'label', 'golden_id', 'apk_package', 'actions', 'price_defaults'];
    const given = cols.filter((k) => Object.hasOwn(b, k));
    const set = given.map((k, i) => `${k} = $${i + 2}`), vals = given.map((k) => (k === 'price_defaults' ? JSON.stringify(b[k]) : b[k]));
    // upsert: insert the row if new (enabled defaults false), else apply the given fields
    const r = await db.q.one(
      `INSERT INTO platforms (name${given.length ? ', ' + given.join(', ') : ''}) VALUES ($1${given.map((_, i) => `, $${i + 2}`).join('')})
       ON CONFLICT (name) DO UPDATE SET ${(set.length ? set.join(', ') + ', ' : '')}updated_at = now() RETURNING *`,
      [name, ...vals]);
    await audit(db.q, c, 'platform_set', { user: c.user.id, session: c.session.id, platform: name, fields: given });
    return view(r);
  });
}
