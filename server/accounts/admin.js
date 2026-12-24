// The admin panel's own calls: who the admin is, and who else is an admin.
//
// Everything here needs an account with is_admin on (migration 002), and turns anyone else away with the 403 the
// panel shows as "This page is for admins". More than one account may be an admin, so the set can grow; an admin is
// added by promoting an account that already exists, and the first one is made with `node server/make-admin.js`.
import { Refused, text } from './http.js';
import { iso } from './shared.js';

export function adminRoutes(app) {
  const { on, db, audit } = app;

  // The guard every admin route leans on. Shared on `app` so the stock routes use the very same check.
  const guard = (c) => { if (!c.user.is_admin) throw new Refused(403, 'not_admin', 'This page is for admins.'); };
  app.requireAdmin = guard;

  const lastActive = 'SELECT max(last_active_at) FROM sessions WHERE user_id = u.id';
  const view = (u) => ({ id: u.id, username: u.username, email: u.email || null, picture: u.picture, two_step: !!u.two_step_secret, last_active_at: iso(u.last_active_at) });

  // Who is looking. The panel reads { id, username, picture }; a 403 here is what makes it say the page is for admins.
  on('GET /admin/me', {}, async (c) => { guard(c); return { id: c.user.id, username: c.user.username, picture: c.user.picture }; });

  // Everyone who can get in.
  on('GET /admin/admins', {}, async (c) => {
    guard(c);
    const rows = await db.q(`SELECT u.id, u.username, u.email, u.picture, u.two_step_secret, (${lastActive}) AS last_active_at
                             FROM users u WHERE u.is_admin = true ORDER BY u.username_key`);
    return rows.map(view);
  });

  // Make an existing account an admin, by username. (A new admin signs up the ordinary way first.)
  on('POST /admin/admins', { body: { username: text(40) } }, async (c) => {
    guard(c);
    const u = await db.q.one('SELECT id, is_admin FROM users WHERE username_key = $1', [c.body.username.toLowerCase()]);
    if (!u) throw new Refused(404, 'no_account', `There is no account called ${c.body.username}.`);
    if (!u.is_admin) await db.tx(async (q) => {
      await q('UPDATE users SET is_admin = true WHERE id = $1', [u.id]);
      await audit(q, c, 'admin_added', { user: c.user.id, session: c.session.id, made: u.id });
    });
    const row = await db.q.one(`SELECT u.id, u.username, u.email, u.picture, u.two_step_secret, (${lastActive}) AS last_active_at FROM users u WHERE u.id = $1`, [u.id]);
    return view(row);
  });

  // Take it back. An admin can't remove themselves (so the last one can't lock everyone out by accident).
  on('POST /admin/admins/:id/remove', {}, async (c) => {
    guard(c);
    const id = c.params.id;
    if (id === c.user.id) throw new Refused(409, 'self', "You can't remove yourself as an admin.");
    const u = await db.q.one('SELECT id, is_admin FROM users WHERE id = $1', [id]);
    if (!u || !u.is_admin) throw new Refused(404, 'not_admin', 'That account is not an admin.');
    await db.tx(async (q) => {
      await q('UPDATE users SET is_admin = false WHERE id = $1', [id]);
      await audit(q, c, 'admin_removed', { user: c.user.id, session: c.session.id, removed: id });
    });
    return null;
  });
}
