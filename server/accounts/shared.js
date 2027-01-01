// The pieces that sign-up, login and settings all use: usernames, emailed codes, the second step, a change of password.
import { Refused } from './http.js';
import { token, digits, same } from './secrets.js';
import { isAppCode, stepFor, tidyRecovery } from './twostep.js';

export const PICTURES = ['tortoise', 'sailboat', 'palm', 'lighthouse', 'balloon', 'tent', 'windmill', 'iceberg'];
const NAME = /^[A-Za-z0-9_]{3,20}$/;
// Names nobody may take, so no account can pass for the site or its staff.
// Words nobody may carry as a part of their name either, because they read as "works here".
const STAFF = new Set(['admin', 'administrator', 'support', 'staff', 'moderator', 'official', 'security', 'billing', 'helpdesk', 'payments', 'refunds', 'altssc', 'botssc']);
const KEPT = new Set(['admin', 'administrator', 'root', 'system', 'staff', 'team', 'support', 'help', 'helpdesk', 'mod', 'moderator', 'official', 'security', 'billing', 'payments', 'refunds', 'abuse', 'legal',
  'alts', 'altssc', 'alts_sc', 'altsdotsc', 'bots', 'botssc', 'bots_sc', 'botsdotsc', 'owner', 'founder', 'api', 'www', 'mail', 'email', 'null', 'undefined', 'anonymous', 'deleted', 'everyone', 'here', 'me', 'you', 'account', 'settings', 'login', 'signup', 'panel', 'blog']);
export const iso = (d) => (d ? new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z') : null);

export function shared(app) {
  const { db, hash, pw, open, TIMES } = app;

  // ---- usernames
  // A name is kept back when it is one of ours, or is one dressed up: admin_, Admin1, bots_support, x_billing_x.
  const dressed = (name) => {
    const low = name.toLowerCase(), plain = low.replace(/[^a-z]/g, ''), parts = low.split('_').map((p) => p.replace(/[^a-z]/g, '')).filter(Boolean);
    return KEPT.has(low) || KEPT.has(plain) || parts.some((p, i) => STAFF.has(p) || (/^(alts|bots)$/.test(p) && /^(sc|dotsc)$/.test(parts[i + 1] || ''))) || (/^(alts|bots)sc/.test(plain) && KEPT.has(plain.slice(6)));
  };
  app.nameProblem = (name) => (!NAME.test(name) ? { code: 'bad_username', status: 400, message: 'Use 3 to 20 letters, numbers or underscores.' } : dressed(name) ? { code: 'username_taken', status: 409, message: "That name isn't available." } : null);
  app.nameTaken = (name) => new Refused(409, 'username_taken', `${name} is taken.`);
  // Free means nobody has it, and nobody else let go of it in the last 30 days.
  app.nameFree = async (q, name, userId, now) => { const r = await q.one('SELECT user_id, held_until FROM usernames WHERE name_key = $1', [name.toLowerCase()]); return !r || (!!userId && r.user_id === userId) || (r.held_until !== null && r.held_until <= now); };
  // Takes a name for a person. There is one row for each name, so of two people asking at once, the database lets one through.
  app.claimName = async (q, userId, name, now) => !!(await q.one(`INSERT INTO usernames (name_key, user_id, held_until) VALUES ($1, $2, NULL)
      ON CONFLICT (name_key) DO UPDATE SET user_id = EXCLUDED.user_id, held_until = NULL
      WHERE usernames.held_until IS NOT NULL AND (usernames.held_until <= $3 OR usernames.user_id = EXCLUDED.user_id)
      RETURNING name_key`, [name.toLowerCase(), userId, now]));

  // ---- codes by email
  // Makes a 6-digit code (and a link, when asked) for one `slot`: one purpose and one address or account. It takes the
  // place of any older one. Only hashes are kept, each tied to the slot. A purpose of 'none' keeps a code nobody was
  // sent, so that asking takes the same work whether or not there is anything to send.
  app.newCode = async (c, { slot, purpose, userId = null, email, emailKey, bound, link = false }) => {
    const code = digits(6), t = link ? token() : null, dud = purpose === 'none';
    const made = await db.q.one(`INSERT INTO email_codes (slot, purpose, user_id, email, email_key, code_hash, bound_hash, token_hash, tries, code_until, token_until, sent_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0, $9, $10, $11)
        ON CONFLICT (slot) DO UPDATE SET purpose = EXCLUDED.purpose, user_id = EXCLUDED.user_id, email = EXCLUDED.email, email_key = EXCLUDED.email_key, code_hash = EXCLUDED.code_hash,
          bound_hash = EXCLUDED.bound_hash, token_hash = EXCLUDED.token_hash, tries = 0, code_until = EXCLUDED.code_until, token_until = EXCLUDED.token_until, sent_at = EXCLUDED.sent_at
        WHERE email_codes.sent_at <= $12 RETURNING slot`,
      [slot, purpose, userId, email, emailKey, hash('code', slot, dud ? token() : code), hash('bound', slot, bound), t ? hash('link', dud ? token() : t) : null, new Date(+c.now + TIMES.code), t ? new Date(+c.now + TIMES.link) : null, c.now, new Date(+c.now - TIMES.resend)]);
    if (!made) throw new Refused(429, 'slow_down', 'Wait a few seconds before asking for another code.', { retry: TIMES.resend / 1000 });
    return { code, token: t };
  };
  // Is this the code for that slot, typed where it was asked for? Every look uses up one of its five tries, and the
  // try is counted before the code is compared, so guesses sent together cannot share a try. Gives the row, or null.
  app.tryCode = async (c, slot, bound, code) => {
    const row = await db.q.one('UPDATE email_codes SET tries = tries + 1 WHERE slot = $1 AND bound_hash = $2 AND code_until > $3 AND tries < $4 RETURNING *', [slot, hash('bound', slot, bound || ''), c.now, TIMES.tries]);
    return row && /^\d{6}$/.test(String(code)) && same(row.code_hash, hash('code', slot, code)) ? row : null;
  };
  // Uses a code up. Of two requests holding the same right code, one gets the row and the other gets null.
  app.takeCode = (q, row) => q.one('DELETE FROM email_codes WHERE slot = $1 AND code_hash = $2 RETURNING *', [row.slot, row.code_hash]);

  // ---- the second step
  // A code from the authenticator app, or a recovery code, in two parts. `stepTyped` works out what was typed,
  // before the account is held: which 30 seconds an app code belongs to, or the slow hash of a recovery code. Null
  // when it is neither. `useStep` uses it up inside the transaction that acts on it, so a login that is refused for
  // another reason has not spent the code. It gives 'app', 'recovery' or null. Either kind works once: an app code
  // only if its 30 seconds are newer than the last one accepted, a recovery code by being deleted.
  app.stepTyped = async (user, typed, now) => {
    const v = String(typed).trim();
    if (isAppCode(v)) { const step = user.two_step_secret ? stepFor(open(user.two_step_secret, user.id), v, +now) : null; return step === null ? null : { step }; }
    const code = tidyRecovery(v); return code && user.recovery_salt ? { hash: await pw.short(code, user.recovery_salt) } : null;
  };
  app.useStep = async (q, user, t) => {
    if (!t) return null;
    if (t.step !== undefined) return (await q.one('UPDATE users SET two_step_last = $2 WHERE id = $1 AND two_step_last < $2 RETURNING id', [user.id, t.step])) ? 'app' : null;
    return (await q.one('DELETE FROM recovery_codes WHERE user_id = $1 AND code_hash = $2 RETURNING user_id', [user.id, t.hash])) ? 'recovery' : null;
  };
  app.recoveryUsed = async (q, c, user) => {
    const { n } = await q.one('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1', [user.id]);
    await app.audit(q, c, 'recovery_code_used', { user: user.id, left: n }); c.later.push(() => app.send(user.email, app.letter.recoveryUsed({ left: n })));
  };

  // ---- logging in
  // Remembers a login that is half done in a short-lived cookie: a new password still to choose, or the second step to pass.
  app.halfLogin = async (q, c, user, stage, via, made = null) => {
    const t = token();
    await q('INSERT INTO pending_logins (token_hash, user_id, stage, via, new_password_hash, new_password_pepper, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7)', [hash('login', t), user.id, stage, via, made && made.hash, made && made.pepper, new Date(+c.now + TIMES.pendingLogin)]);
    c.setCookie('login', t, TIMES.pendingLogin / 1000);
  };
  // Lets in someone who has passed the first step, or asks for the second when the account has it on. Every way in
  // comes through here, which is what keeps any of them from going around two-step login.
  app.enter = async (q, c, user, via) => {
    await app.still(q, user);
    if (user.two_step_secret) { await app.halfLogin(q, c, user, 'two_step', via); return { two_step: true }; }
    await app.logIn(q, c, user, via); return { logged_in: true };
  };
  // Puts a new password on an account and shuts what the old one may have opened: other sessions, logins half
  // done, codes on their way, and browsers that were trusted. `keep` is the session making the change, if any.
  app.setPassword = async (q, c, user, made, keep = null) => {
    // the update takes the lock on the account that every login waits for (see `still`), before anything is ended
    await q('UPDATE users SET password_hash = $2, password_pepper = $3, password_changed_at = $4 WHERE id = $1', [user.id, made.hash, made.pepper, c.now]);
    Object.assign(user, { password_hash: made.hash, password_pepper: made.pepper });
    await app.shutOthers(q, c, user.id, keep);
    await q('DELETE FROM email_codes WHERE user_id = $1', [user.id]);
    await q('DELETE FROM oauth_states WHERE user_id = $1', [user.id]);
  };
  // Ends everything an account has open except the session `keep`: other sessions, logins half done, and the
  // standing of every other browser as one the account has used before.
  app.shutOthers = async (q, c, userId, keep = null) => {
    const gone = await q('DELETE FROM sessions WHERE user_id = $1 AND id IS DISTINCT FROM $2 RETURNING id', [userId, keep]);
    await q('DELETE FROM pending_logins WHERE user_id = $1', [userId]);
    await q('DELETE FROM devices WHERE user_id = $1 AND token_hash IS DISTINCT FROM $2', [userId, app.deviceHash(c)]);
    return gone.length;
  };

  // ---- what the settings page shows
  app.settingsOf = async (q, u, now) => {
    const logins = await q('SELECT provider, name FROM logins WHERE user_id = $1 ORDER BY provider', [u.id]);
    const left = u.two_step_secret ? (await q.one('SELECT count(*)::int AS n FROM recovery_codes WHERE user_id = $1', [u.id])).n : 0;
    const waiting = await q.one('SELECT email FROM email_codes WHERE slot = $1 AND code_until > $2', ['email:' + u.id, now]);
    return {
      id: u.id, username: u.username, picture: u.picture, admin: !!u.is_admin, created_at: iso(u.created_at), email: u.email, pending_email: waiting ? waiting.email : null,
      has_password: !!u.password_hash, password_changed_at: iso(u.password_changed_at), logins: logins.map((l) => ({ id: l.provider, name: l.name })),
      two_step: { on: !!u.two_step_secret, codes_left: left },
      emails: { orders: u.mail_orders, waitlist: u.mail_waitlist, low_balance: u.mail_low_balance, low_balance_cents: u.mail_low_balance_cents, news: u.mail_news },
    };
  };
  app.fresh = (q, id) => q.one('SELECT * FROM users WHERE id = $1', [id]);
}
