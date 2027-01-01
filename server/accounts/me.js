// The logged-in person: GET /me, and Account settings in panel/API.md. Every query here is limited to the account
// whose session made the request (c.user.id), so one person's request can never reach another's rows.
import { randomBytes } from 'node:crypto';
import { Refused, wrong, text, oneOf, bool, whole, email as emailField, emailKey, maskEmail } from './http.js';
import { broke } from './db.js';
import { PICTURES, iso } from './shared.js';
import { PLATFORMS } from './prices.js';
import { newSecret, base32, otpauth, isAppCode, stepFor, newRecoveryCodes, tidyRecovery } from './twostep.js';
import { zip } from './zip.js';

const password = (v, name) => { if (typeof v !== 'string') throw wrong(`"${name}" must be text.`); return v; };
const MAILS = { orders: bool, waitlist: bool, low_balance: bool, news: bool, low_balance_cents: whole(100, 1_000_000) };
const mails = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw wrong('"emails" is not valid.');
  const keys = Object.keys(v); if (!keys.length || keys.some((k) => !Object.hasOwn(MAILS, k))) throw wrong('"emails" is not valid.');
  return Object.fromEntries(keys.map((k) => [k, MAILS[k](v[k], k)]));
};
const NAMES = { roblox: 'Roblox', discord: 'Discord', instagram: 'Instagram' };
const GRACE_DAYS = 14;

export function meRoutes(app) {
  const { db, pw, on, take, giveBack, audit, send, letter, write, confirmed, needConfirm, methodFor, rotate, seal, open, TIMES } = app;
  const settings = async (c, q = db.q) => app.settingsOf(q, await app.fresh(q, c.user.id), c.now);
  // A wrong password or code typed inside a session. Twenty of them end the session: whoever holds it is guessing.
  const MISSES = 20;
  const missed = async (c, event, detail = {}) => {
    const { n } = await db.q.one('UPDATE sessions SET confirm_misses = confirm_misses + 1 WHERE id = $1 RETURNING confirm_misses AS n', [c.session.id]) || { n: 0 };
    await audit(db.q, c, event, { user: c.user.id, session: c.session.id, ...detail });
    if (n < MISSES) return;
    await db.q('DELETE FROM sessions WHERE id = $1', [c.session.id]); c.dropCookie('session');
    await audit(db.q, c, 'session_ended_for_guessing', { user: c.user.id, session: c.session.id });
    throw loggedOut('Too many wrong tries, so this device has been logged out. Log in again.');
  };

  // The balance, and each platform: what is for sale there, how many accounts they have, and whether it is open to them. One
  // that has been switched off stays open to whoever has accounts or orders there
  on('GET /me', {}, async (c) => { const [own, on, had] = await Promise.all([app.owns(c.user.id), app.selling(), app.orderedOn(c.user.id)]); return { username: c.user.username, picture: c.user.picture, admin: !!c.user.is_admin, balance_cents: Number(c.user.balance_cents), deletes_at: iso(c.user.deletes_at), platforms: PLATFORMS.map((id) => ({ id, name: NAMES[id], accounts: own[id] || 0, selling: on[id], open: !!(on[id].length || own[id] || had.includes(id)) })) }; });
  on('GET /me/settings', {}, (c) => settings(c));

  // One thing at a time: a picture, a username, or which emails to get.
  on('PATCH /me/settings', { body: { 'picture?': oneOf(...PICTURES), 'username?': text(40), 'emails?': mails } }, async (c) => {
    const b = c.body, name = b.username, renaming = name !== undefined && name !== c.user.username;
    if (Object.keys(b).length !== 1) throw wrong('Change one thing at a time.');
    // The name is how other people know whose account this is, and letting it go frees it for someone else in 30
    // days. So it is asked for like the other changes that matter, not taken from whoever holds the cookie.
    if (renaming) { const why = app.nameProblem(name); if (why) throw new Refused(why.status, why.code, why.message); confirmed(c, 'window'); }
    try {
      await write(c, async (q) => {
        const u = c.user;
        if (b.picture) await q('UPDATE users SET picture = $2 WHERE id = $1', [u.id, b.picture]);
        if (b.emails) for (const k in b.emails) await q(`UPDATE users SET mail_${k} = $2 WHERE id = $1`, [u.id, b.emails[k]]); // k is one of the five names in MAILS
        if (!renaming || name === u.username) return;
        await needConfirm(c, 'window', q);
        if (name.toLowerCase() === u.username_key) { await q('UPDATE users SET username = $2 WHERE id = $1', [u.id, name]); return; } // only the capitals changed
        // Going back to a name this account still holds is always allowed: if someone else changed it, its owner
        // can undo that at once. Anything else, once every 14 days.
        const back = await q.one('SELECT 1 AS yes FROM usernames WHERE name_key = $1 AND user_id = $2 AND held_until > $3', [name.toLowerCase(), u.id, c.now]);
        const next = !back && u.username_changed_at && +u.username_changed_at + TIMES.nameChange;
        if (next && next > +c.now) { const days = Math.ceil((next - +c.now) / 86_400_000); throw new Refused(400, 'too_soon', `You changed your username not long ago. You can change it again in ${days} day${days === 1 ? '' : 's'}.`); }
        if (!(await app.claimName(q, u.id, name, c.now))) throw app.nameTaken(name);
        // the old name is kept out of anyone else's reach for 30 days, so nobody can pass for its owner
        await q('UPDATE usernames SET held_until = $3 WHERE name_key = $1 AND user_id = $2', [u.username_key, u.id, new Date(+c.now + TIMES.nameHold)]);
        // An account keeps two old names back at most. Going to and fro between names it holds would otherwise keep
        // any number of them out of everyone's reach for good; a third lets go of the one it left longest ago.
        await q('DELETE FROM usernames WHERE user_id = $1 AND held_until IS NOT NULL AND name_key NOT IN (SELECT name_key FROM usernames WHERE user_id = $1 AND held_until IS NOT NULL ORDER BY held_until DESC, name_key LIMIT 2)', [u.id]);
        await q('UPDATE users SET username = $2, username_key = $3, username_changed_at = $4 WHERE id = $1', [u.id, name, name.toLowerCase(), c.now]);
        await audit(q, c, 'username_changed', { user: u.id, session: c.session.id, from: u.username, to: name });
        c.later.push(() => send(u.email, letter.usernameChanged({ from: u.username, to: name })));
      });
    } catch (e) { if (broke(e) === 'users_username_key_key') throw app.nameTaken(name); throw e; }
    return settings(c);
  });

  // "Confirm it's you" never answers 401: the page treats that as logged out and leaves, mid-sentence.
  const loggedOut = (message = "You've been logged out. Log in again, then try that once more.") => new Refused(400, 'signed_out', message);

  // ---- email
  // Sends a code to the new address. Nothing changes until it is entered. The answer is the same when the address
  // belongs to another account: that address gets a note instead of a code.
  on('POST /me/email', { body: { email: emailField } }, async (c) => {
    const key = emailKey(c.body.email);
    if (c.user.email_key === key) throw new Refused(400, 'same_email', "That's the email you have now.");
    await write(c, (q) => needConfirm(c, 'window', q));
    const u = c.user;
    await take(c, 'emailChange', u.id);
    // However many accounts ask, one address is only written to so often. The count is this endpoint's own: what
    // other accounts do here uses up none of the codes the address's owner can ask for to log in or reset.
    await take(c, 'codeEmail', 'change ' + key);
    const other = await db.q.one('SELECT id FROM users WHERE email_key = $1', [key]);
    const made = await app.newCode(c, { slot: 'email:' + u.id, purpose: other ? 'none' : 'email', userId: u.id, email: c.body.email, emailKey: key, bound: c.session.id });
    await audit(db.q, c, 'email_change_asked', { user: u.id, session: c.session.id, to: maskEmail(c.body.email) });
    // The note to an address that has an account carries no link and nothing to do, so one a day says all there is
    // to say. The count is looked at either way, so the work is the same whether or not there is an account.
    const tell = await app.room(c, 'emailNote', key);
    if (!other) send(c.body.email, letter.newEmail(made)); else if (tell) send(c.body.email, letter.emailTaken());
    return { resend_in: TIMES.resend / 1000 };
  });
  // The confirmation that let the change be asked for must still stand when it is finished: a change that someone
  // set going earlier cannot be completed later on the strength of a new confirmation, or of none.
  on('POST /me/email/verify', { body: { code: text(12) } }, async (c) => {
    confirmed(c, 'window');
    const found = await app.tryCode(c, 'email:' + c.user.id, c.session.id, c.body.code);
    const bad = () => new Refused(400, 'wrong_code', "That code isn't right, or it has run out. Check it, or ask for a new one.");
    if (!found || found.purpose !== 'email') { await audit(db.q, c, 'code_failed', { user: c.user.id, session: c.session.id, intent: 'email' }); throw bad(); }
    try {
      await write(c, async (q) => {
        const u = c.user;
        await needConfirm(c, 'window', q);
        const row = await app.takeCode(q, found); if (!row) throw bad();
        await q('UPDATE users SET email = $2, email_key = $3 WHERE id = $1', [u.id, row.email, row.email_key]);
        // codes and links sent to the old address stop working
        await q('DELETE FROM email_codes WHERE user_id = $1', [u.id]);
        await q('DELETE FROM pending_logins WHERE user_id = $1', [u.id]);
        await audit(q, c, 'email_changed', { user: u.id, session: c.session.id, from: u.email ? maskEmail(u.email) : null, to: maskEmail(row.email) });
        await rotate(q, c);
        c.later.push(() => { send(u.email, letter.emailChangedOld({ to: row.email })); send(row.email, letter.emailChangedNew()); });
      });
    } catch (e) { if (broke(e) === 'users_email_key_key') throw new Refused(409, 'email_in_use', 'That address now belongs to another account.'); throw e; }
    return settings(c);
  });

  // ---- password
  // To change one, the current one is the check. To add the first one, "Confirm it's you" is.
  on('POST /me/password', { body: { 'current?': password, password } }, async (c) => {
    const was = c.user, has = !!was.password_hash;
    if (has) {
      if (c.body.current === undefined) throw new Refused(400, 'wrong_password', 'Enter the password you use now.');
      const tries = await take(c, 'confirm', c.session.id);
      if (!(await pw.check(c.body.current, { hash: was.password_hash, pepper: was.password_pepper })).ok) { await missed(c, 'password_change_failed'); throw new Refused(400, 'wrong_password', "That isn't your current password."); }
      await giveBack(tries);
      if (c.body.current === c.body.password) throw new Refused(400, 'weak_password', "That's the password you have now. Choose a new one.");
    } else {
      if (c.body.current !== undefined) throw wrong('This account has no password yet.');
      confirmed(c, 'window');
    }
    const weak = await pw.refuse(c.body.password, { username: was.username, email: was.email }); if (weak) throw new Refused(400, 'weak_password', weak);
    const made = await pw.hash(c.body.password);
    // `write` goes on only if the password that was checked above is still the account's, and this cookie still its session's
    await write(c, async (q) => {
      const u = c.user;
      if (!has) await needConfirm(c, 'window', q);
      await app.setPassword(q, c, u, made, c.session.id);
      await audit(q, c, has ? 'password_changed' : 'password_added', { user: u.id, session: c.session.id });
      await rotate(q, c);
      c.later.push(() => send(u.email, has ? letter.passwordChanged() : letter.passwordAdded()));
    });
    return settings(c);
  });

  // ---- two-step login
  const recovery = async () => { const codes = newRecoveryCodes(8), salt = randomBytes(16); return { codes, salt, hashes: await Promise.all(codes.map((x) => pw.short(tidyRecovery(x), salt))) }; };
  const keepCodes = async (q, id, r) => { await q('UPDATE users SET recovery_salt = $2 WHERE id = $1', [id, r.salt]); await q('DELETE FROM recovery_codes WHERE user_id = $1', [id]); for (const h of r.hashes) await q('INSERT INTO recovery_codes (user_id, code_hash) VALUES ($1, $2)', [id, h]); };
  const alreadyOn = () => new Refused(409, 'already_on', 'Two-step login is already on.'), notOn = () => new Refused(409, 'not_on', 'Two-step login is off.');
  const tooLong = () => new Refused(400, 'setup_expired', 'That took a little too long. Start setting it up again.');

  // Starts set-up: a new secret, shown this once and kept locked. Nothing is on until a code from it is entered.
  on('POST /me/two-step', {}, async (c) => {
    if (c.user.two_step_secret) throw alreadyOn();
    const secret = newSecret();
    await write(c, async (q) => {
      await needConfirm(c, 'window', q);
      await q('UPDATE users SET two_step_setup = $2, two_step_setup_at = $3 WHERE id = $1', [c.user.id, seal(secret, c.user.id), c.now]);
      await audit(q, c, 'two_step_started', { user: c.user.id, session: c.session.id });
    });
    return { key: base32(secret), uri: otpauth(secret, c.user.username) };
  });
  on('POST /me/two-step/verify', { body: { code: text(12) } }, async (c) => {
    const was = c.user;
    if (was.two_step_secret) throw alreadyOn();
    if (!was.two_step_setup || +was.two_step_setup_at + TIMES.twoStepSetup <= +c.now) throw tooLong();
    confirmed(c, 'window');
    const tries = await take(c, 'setup', c.session.id);
    const step = isAppCode(c.body.code) ? stepFor(open(was.two_step_setup, was.id), c.body.code, +c.now) : null;
    if (step === null) throw new Refused(400, 'wrong_code', "That code isn't right. Check that your phone's clock is correct, then try again.");
    await giveBack(tries);
    const r = await recovery();
    await write(c, async (q) => {
      const u = c.user;
      await needConfirm(c, 'window', q);
      // the secret the code was checked against must be the one waiting now, and not one started since
      if (u.two_step_setup !== was.two_step_setup) throw tooLong();
      // the code that turned it on counts as used, so it cannot also be the first login's code
      await q('UPDATE users SET two_step_secret = two_step_setup, two_step_setup = NULL, two_step_setup_at = NULL, two_step_last = $2 WHERE id = $1', [u.id, step]);
      await keepCodes(q, u.id, r);
      // Every other session got in with the password alone, which is no longer enough for this account: they end,
      // with logins half done and the standing of other browsers. This one's confirmation is spent too.
      await app.shutOthers(q, c, u.id, c.session.id);
      await q('UPDATE sessions SET confirmed_at = NULL, confirm_once_until = NULL WHERE user_id = $1', [u.id]);
      await audit(q, c, 'two_step_on', { user: u.id, session: c.session.id });
      await rotate(q, c);
      c.later.push(() => send(u.email, letter.twoStepOn()));
    });
    return { codes: r.codes };
  });
  on('POST /me/two-step/codes', {}, async (c) => {
    if (!c.user.two_step_secret) throw notOn();
    confirmed(c, 'once');
    const r = await recovery();
    await write(c, async (q) => {
      await needConfirm(c, 'once', q);
      await keepCodes(q, c.user.id, r);
      await audit(q, c, 'recovery_codes_new', { user: c.user.id, session: c.session.id });
      c.later.push(() => send(c.user.email, letter.recoveryCodes()));
    });
    return { codes: r.codes };
  });
  on('POST /me/two-step/off', {}, async (c) => {
    if (!c.user.two_step_secret) throw notOn();
    await write(c, async (q) => {
      const u = c.user;
      await needConfirm(c, 'once', q);
      await q('UPDATE users SET two_step_secret = NULL, two_step_setup = NULL, two_step_setup_at = NULL, recovery_salt = NULL WHERE id = $1', [u.id]);
      await q('DELETE FROM recovery_codes WHERE user_id = $1', [u.id]);
      await q('DELETE FROM pending_logins WHERE user_id = $1', [u.id]);
      await q('UPDATE sessions SET confirmed_at = NULL, confirm_once_until = NULL WHERE user_id = $1', [u.id]);
      await audit(q, c, 'two_step_off', { user: u.id, session: c.session.id });
      await rotate(q, c);
      c.later.push(() => send(u.email, letter.twoStepOff()));
    });
    return settings(c);
  });

  // ---- sessions
  on('GET /me/sessions', {}, async (c) => {
    const rows = await db.q('SELECT id, kind, browser, os, location, created_at, last_active_at FROM sessions WHERE user_id = $1 AND expires_at > $2 AND last_active_at > $3 ORDER BY (id = $4) DESC, last_active_at DESC, id', [c.user.id, c.now, new Date(+c.now - TIMES.idle), c.session.id]);
    return { sessions: rows.map((s) => ({ id: s.id, kind: s.kind, browser: s.browser, os: s.os, location: s.location, created_at: iso(s.created_at), last_active_at: iso(s.last_active_at), current: s.id === c.session.id })) };
  });
  on('POST /me/sessions/end-others', {}, async (c) => {
    await write(c, async (q) => {
      await needConfirm(c, 'window', q);
      const count = await app.shutOthers(q, c, c.user.id, c.session.id);
      await audit(q, c, 'sessions_ended', { user: c.user.id, session: c.session.id, count });
    });
    return null;
  });
  // Ending a session deletes its row, so its cookie stops working that instant. Another person's session is not found.
  on('POST /me/sessions/:id/end', {}, async (c) => {
    const id = c.params.id, missing = () => new Refused(404, 'not_found', "That session wasn't found.");
    if (!/^ses_[A-Za-z0-9]{12}$/.test(id)) throw missing();
    if (!(await db.q.one('SELECT 1 AS yes FROM sessions WHERE id = $1 AND user_id = $2', [id, c.user.id]))) throw missing();
    await write(c, async (q) => {
      if (id !== c.session.id) await needConfirm(c, 'window', q);
      if (!(await q.one('DELETE FROM sessions WHERE id = $1 AND user_id = $2 RETURNING id', [id, c.user.id]))) throw missing();
      await audit(q, c, 'session_ended', { user: c.user.id, session: c.session.id, ended: id });
    });
    if (id === c.session.id) c.dropCookie('session');
    return null;
  });

  // ---- a copy of everything
  on('GET /me/export', {}, async (c) => {
    await take(c, 'exportAccount', c.user.id);
    const u = c.user, mine = await settings(c), json = (v) => JSON.stringify(v, null, 2) + '\n';
    const logins = await db.q('SELECT provider, name, created_at FROM logins WHERE user_id = $1 ORDER BY created_at', [u.id]);
    const sessions = await db.q('SELECT id, kind, browser, os, location, method, created_at, last_active_at FROM sessions WHERE user_id = $1 ORDER BY created_at', [u.id]);
    const log = await db.q('SELECT at, event, host(ip) AS ip, detail FROM audit_log WHERE user_id = $1 ORDER BY id', [u.id]);
    await audit(db.q, c, 'export', { user: u.id, session: c.session.id });
    const files = [
      { name: 'README.txt', data: `A copy of the alts.sc account ${u.username} (${u.id}), made ${iso(c.now)}.\n\naccount.json    your profile and settings\nlogins.json     the ways you can log in, where you are logged in, and every login\nlogs.json       the security record of your account\norders.json     your orders\nbalance.json    every time your balance changed\npayments.json   your payments\naccounts.json   the accounts you bought\n\nPasswords, two-step secrets and recovery codes are never in a copy.\n` },
      { name: 'account.json', data: json(mine) },
      { name: 'logins.json', data: json({ methods: [...(u.password_hash ? [{ id: 'password', since: iso(u.password_changed_at) }] : []), ...logins.map((l) => ({ id: l.provider, name: l.name, since: iso(l.created_at) }))], sessions: sessions.map((s) => ({ ...s, created_at: iso(s.created_at), last_active_at: iso(s.last_active_at) })), history: log.filter((l) => l.event === 'login' || l.event === 'signup').map((l) => ({ at: iso(l.at), ip: l.ip, via: l.detail.via })) }) },
      { name: 'logs.json', data: json(log.map((l) => ({ at: iso(l.at), event: l.event, ip: l.ip, ...l.detail }))) },
      { name: 'orders.json', data: json(await app.ordersAll(u.id)) }, { name: 'balance.json', data: json(await app.balanceAll(u.id)) }, { name: 'payments.json', data: json(await app.paymentsAll(u.id)) }, { name: 'accounts.json', data: json(await app.ownedAll(u.id)) },
    ];
    return c.file(zip(files, c.now), 'application/zip', `alts-sc-${u.username}.zip`);
  });

  // ---- deleting the account
  on('GET /me/deletion', {}, async (c) => ({ balance_cents: Number(c.user.balance_cents), accounts: Object.values(await app.owns(c.user.id)).reduce((a, n) => a + n, 0), active_orders: await app.activeOrders(c.user.id), grace_days: GRACE_DAYS }));
  on('POST /me/deletion', { body: { username: text(40) } }, async (c) => {
    if (c.body.username.toLowerCase() !== c.user.username_key) throw new Refused(400, 'wrong_username', "That isn't your username.");
    if (c.user.deletes_at) return { deletes_at: iso(c.user.deletes_at) };
    const when = await write(c, async (q) => {
      const u = c.user;
      if (u.deletes_at) return u.deletes_at;
      await needConfirm(c, 'once', q);
      const row = await q.one('UPDATE users SET deletes_at = $2 WHERE id = $1 RETURNING deletes_at', [u.id, new Date(+c.now + TIMES.deletion)]);
      await audit(q, c, 'deletion_asked', { user: u.id, session: c.session.id, on: iso(row.deletes_at) });
      c.later.push(() => send(u.email, letter.deletion({ on: row.deletes_at })));
      return row.deletes_at;
    });
    return { deletes_at: iso(when) };
  });
  on('POST /me/deletion/cancel', {}, async (c) => {
    await write(c, async (q) => {
      if (!c.user.deletes_at) return;
      await q('UPDATE users SET deletes_at = NULL WHERE id = $1', [c.user.id]);
      await audit(q, c, 'deletion_cancelled', { user: c.user.id, session: c.session.id });
      c.later.push(() => send(c.user.email, letter.deletionCancelled()));
    });
    return null;
  });

  // ---- "Confirm it's you"
  // With no session there is nothing to confirm, and the answer is still not 401 (see loggedOut above).
  on('POST /me/confirm', { auth: 'maybe', body: { 'password?': password, 'code?': text(20) } }, async (c) => {
    if (!c.session || !c.session.fresh) throw loggedOut();
    const was = c.user, how = methodFor(was), b = c.body;
    if ((b.password === undefined) === (b.code === undefined)) throw wrong('Send a password or a code.');
    if (how === 'password' && b.password === undefined) throw new Refused(400, 'wrong_password', 'Enter your password.');
    if (how !== 'password' && b.code === undefined) throw new Refused(400, 'wrong_code', how === 'app' ? 'Enter the code from your authenticator app, or a recovery code.' : 'Enter the code from the email.');
    const tries = await take(c, 'confirm', c.session.id);
    // What was typed is worked out first, against the account as it was read. It is used up, and the session marked
    // confirmed and given its new cookie, in one step that only this session's live cookie can take.
    let typed = null, found = null, ok;
    if (how === 'password') ok = (await pw.check(b.password, { hash: was.password_hash, pepper: was.password_pepper })).ok;
    else if (how === 'app') ok = !!(typed = await app.stepTyped(was, b.code, c.now));
    else ok = !!(found = await app.tryCode(c, 'confirm:' + c.session.id, c.session.id, b.code));
    if (ok) ok = await write(c, async (q) => {
      if (how === 'app') { const used = await app.useStep(q, c.user, typed); if (!used) return false; if (used === 'recovery') await app.recoveryUsed(q, c, c.user); }
      if (how === 'email' && !(await app.takeCode(q, found))) return false;
      await q('UPDATE sessions SET confirmed_at = $2, confirm_once_until = $3, confirm_misses = 0 WHERE id = $1', [c.session.id, c.now, new Date(+c.now + TIMES.confirmOnce)]);
      await rotate(q, c); // re-authenticating gives the session a new cookie
      await audit(q, c, 'confirmed', { user: c.user.id, session: c.session.id, how });
      return true;
    });
    if (!ok) { await missed(c, 'confirm_failed', { how }); throw new Refused(400, how === 'password' ? 'wrong_password' : 'wrong_code', how === 'password' ? "That isn't your password." : how === 'app' ? "That code isn't right, or it was used already. Wait for the next one and try again." : "That code isn't right, or it has run out. Check it, or ask for a new one."); }
    await app.forget(tries);
    return null;
  });
  on('POST /me/confirm/code', {}, async (c) => {
    const u = c.user, how = methodFor(u);
    if (how !== 'email') throw wrong(how === 'app' ? 'Use the code from your authenticator app.' : 'Use your password.');
    if (!u.email) throw new Refused(400, 'no_email', "Your account has no email address to send a code to. Log out, log in again, and do this within 10 minutes.");
    // each session has its own code, so one device asking cannot cancel the code another is waiting for
    const slot = 'confirm:' + c.session.id, last = await db.q.one('SELECT sent_at FROM email_codes WHERE slot = $1 AND code_until > $2', [slot, c.now]);
    // asked again too soon: the code already on its way still works, so say when the next can be asked for
    if (last && +last.sent_at + TIMES.resend > +c.now) return { resend_in: Math.ceil((+last.sent_at + TIMES.resend - +c.now) / 1000) };
    // counted for each session, so one device (or someone with a copy of its cookie) cannot use up another's
    await take(c, 'codeEmail', 'confirm ' + c.session.id); await take(c, 'confirmMail', u.id);
    const made = await app.newCode(c, { slot, purpose: 'confirm', userId: u.id, email: u.email, emailKey: u.email_key, bound: c.session.id });
    await audit(db.q, c, 'code_sent', { user: u.id, session: c.session.id, intent: 'confirm' });
    send(u.email, letter.confirm(made));
    return { resend_in: TIMES.resend / 1000 };
  });
}
