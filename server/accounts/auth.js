// Signing up and logging in by email: the first table in panel/API.md. Discord and Google are in oauth.js.
import { randomInt } from 'node:crypto';
import { Refused, wrong, text, oneOf, email as emailField, emailKey, maskEmail } from './http.js';
import { token, pick } from './secrets.js';
import { broke } from './db.js';
import { PICTURES } from './shared.js';

// A password is taken exactly as typed: no trimming, nothing refused for the characters in it.
const password = (v, name) => { if (typeof v !== 'string') throw wrong(`"${name}" must be text.`); return v; };

export function authRoutes(app) {
  const { db, hash, pw, on, take, giveBack, known, audit, send, letter, TIMES, ID } = app;
  const badCode = () => new Refused(400, 'wrong_code', "That code isn't right, or it has run out. Check it, or ask for a new one.");
  // Is this cookie a half-done login of another kind, still good? Then a request meant for the wrong step leaves it be.
  const otherStage = async (th, c) => !!(await db.q.one('SELECT 1 AS yes FROM pending_logins WHERE token_hash = $1 AND expires_at > $2', [th, c.now]));
  const pendingSignup = (c) => { const t = c.cookie('pending'); return t ? db.q.one('SELECT * FROM pending_signups WHERE token_hash = $1 AND expires_at > $2', [hash('pending', t), c.now]) : null; };

  // Emails a code and a link. The answer, and the work done to give it, are the same whether or not the address has
  // an account: the email is what says which.
  on('POST /auth/code', { auth: 'none', body: { email: emailField, intent: oneOf('signup', 'reset') } }, async (c) => {
    const { email, intent } = c.body, key = emailKey(email), slot = intent + ':' + key;
    await take(c, 'codeAddress', c.who);
    const user = await db.q.one('SELECT id, email FROM users WHERE email_key = $1', [key]);
    // A browser that has logged in to this account before has its own allowance, so a stranger who keeps asking
    // for codes to someone's address cannot use up the owner's.
    const mine = await known(c, user && user.id), allowance = await take(c, 'codeEmail', mine ? key + ' ' + app.deviceHash(c).toString('hex') : key, user && user.id);
    const purpose = intent === 'signup' ? (user ? 'login' : 'signup') : user ? 'reset' : 'none', bound = token();
    let made; try { made = await app.newCode(c, { slot, purpose, userId: user && user.id, email: user ? user.email : email, emailKey: key, bound, link: true }); } catch (e) { await giveBack(allowance); throw e; }
    c.setCookie('code', bound, TIMES.code / 1000);
    await audit(db.q, c, 'code_sent', { user: user && user.id, intent, to: maskEmail(email) });
    // to the address on the account when there is one, never to how it was typed this time
    send(user ? user.email : email, purpose === 'none' ? letter.nobody() : letter[purpose](made));
    return { resend_in: TIMES.resend / 1000 };
  });

  // Checks the code, or the token from the link. The link works in any browser; the code only where it was asked for.
  on('POST /auth/verify', { auth: 'maybe', body: { 'token?': text(100), 'email?': emailField, 'code?': text(12), 'intent?': oneOf('signup', 'reset') } }, async (c) => {
    const b = c.body, byLink = b.token !== undefined;
    if (byLink ? b.email !== undefined || b.code !== undefined || b.intent !== undefined : b.email === undefined || b.code === undefined || b.intent === undefined) throw wrong('Send a token, or an email, a code and an intent.');
    await take(c, 'verifyAddress', c.who);
    let misses = null;
    if (byLink) {
      // A link works in any browser, so anyone can be sent one. Opened where somebody is already logged in to a
      // different account, it is left alone and unused: a link does not swap one person's account for another's.
      const l = c.session && (await db.q.one('SELECT user_id FROM email_codes WHERE token_hash = $1 AND token_until > $2', [hash('link', b.token), c.now]));
      if (l && l.user_id !== c.user.id) throw new Refused(409, 'logged_in', `You're logged in as ${c.user.username}. Log out first, then open the link again.`);
    } else {
      // Wrong codes are counted against the address they were typed for, across every code sent to it, so asking for
      // code after code buys no more guesses. A browser the account has used before keeps a count of its own.
      const key = emailKey(b.email), owner = await db.q.one('SELECT id FROM users WHERE email_key = $1', [key]), mine = await known(c, owner && owner.id);
      try { misses = await take(c, 'codeMisses', mine ? key + ' ' + app.deviceHash(c).toString('hex') : key, owner && owner.id); }
      catch (e) { if (e instanceof Refused && e.status === 429) e.message = 'Too many wrong codes for that address. Open the link in the email instead, or try again later.'; throw e; }
    }
    const found = byLink ? null : await app.tryCode(c, b.intent + ':' + emailKey(b.email), c.cookie('code'), b.code);
    if (!byLink && !found) { await audit(db.q, c, 'code_failed', { intent: b.intent, to: maskEmail(b.email) }); throw badCode(); }
    if (misses) await app.forget(misses);
    return db.tx(async (q) => {
      const row = byLink ? await q.one("DELETE FROM email_codes WHERE token_hash = $1 AND token_until > $2 AND purpose IN ('signup', 'login', 'reset') RETURNING *", [hash('link', b.token), c.now]) : await app.takeCode(q, found);
      if (!row) throw badCode();
      c.dropCookie('code');
      if (row.purpose === 'signup') {
        const t = token();
        await q('INSERT INTO pending_signups (token_hash, method, email, email_key, expires_at) VALUES ($1, $2, $3, $4, $5)', [hash('pending', t), 'email', row.email, row.email_key, new Date(+c.now + TIMES.pendingSignup)]);
        c.setCookie('pending', t, TIMES.pendingSignup / 1000);
        return { email: row.email, method: 'email', needs_password: true };
      }
      // the account is held still from here, and the code must be for the address it has now: one sent to an
      // address the account has since left opens nothing
      const user = row.user_id && (await q.one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [row.user_id])); if (!user || user.email_key !== row.email_key) throw badCode();
      if (row.purpose === 'login') return app.enter(q, c, user, 'email');
      if (row.purpose !== 'reset') throw badCode();
      await app.halfLogin(q, c, user, 'password', 'reset');
      return { email: user.email, method: 'email', needs_password: true };
    });
  });

  on('GET /auth/pending', { auth: 'none' }, async (c) => {
    const p = await pendingSignup(c); if (!p) throw new Refused(404, 'no_signup', 'There is no sign-up waiting here.');
    return { email: p.email, method: p.method, needs_password: p.method === 'email', suggested_username: p.suggested_username };
  });

  // Usernames are public, so this may say that one is taken. It does not say whose it is, or why.
  on('GET /auth/username', { auth: 'maybe' }, async (c) => {
    await take(c, 'nameAddress', c.who);
    const name = String(c.url.searchParams.get('name') || '').slice(0, 60), why = app.nameProblem(name);
    if (why) return { available: false, reason: why.message };
    return { available: await app.nameFree(db.q, name, c.user && c.user.id, c.now) };
  });

  // Makes the account. Until this succeeds there is none: only a pending sign-up that can do nothing.
  on('POST /auth/signup', { auth: 'none', body: { username: text(40), 'password?': password } }, async (c) => {
    const expired = () => { c.dropCookie('pending'); return new Refused(401, 'signup_expired', 'That took a little too long. Start again.'); };
    await take(c, 'signupAddress', c.who);
    const p = await pendingSignup(c); if (!p) throw expired();
    const { username } = c.body, why = app.nameProblem(username); if (why) throw new Refused(why.status, why.code, why.message);
    let made = null;
    if (p.method === 'email') {
      if (c.body.password === undefined) throw new Refused(400, 'weak_password', 'Choose a password.');
      const weak = await pw.refuse(c.body.password, { username, email: p.email }); if (weak) throw new Refused(400, 'weak_password', weak);
      made = await pw.hash(c.body.password);
    } else if (c.body.password !== undefined) throw wrong('This sign-up does not take a password.');
    const id = 'usr_' + pick(ID, 8), kept = c.out;
    try {
      return await db.tx(async (q) => {
        // the pending sign-up is used up here, so it can make one account and no more
        const row = await q.one('DELETE FROM pending_signups WHERE token_hash = $1 AND expires_at > $2 RETURNING *', [p.token_hash, c.now]); if (!row) throw expired();
        const user = await q.one(`INSERT INTO users (id, username, username_key, email, email_key, password_hash, password_pepper, password_changed_at, picture, created_at)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`, [id, username, username.toLowerCase(), row.email, row.email_key, made && made.hash, made && made.pepper, made ? c.now : null, PICTURES[randomInt(PICTURES.length)], c.now]);
        if (!(await app.claimName(q, id, username, c.now))) throw app.nameTaken(username);
        if (row.method !== 'email') await q('INSERT INTO logins (provider, subject, user_id, name, created_at) VALUES ($1, $2, $3, $4, $5)', [row.method, row.subject, id, row.provider_name || '', c.now]);
        await app.logIn(q, c, user, row.method, { first: true });
        return { logged_in: true };
      });
    } catch (e) {
      // the database, not a check made a moment earlier, is what decides who got a name or an address first
      c.out = kept; const rule = broke(e);
      if (rule === 'users_username_key_key') throw app.nameTaken(username);
      if (rule === 'users_email_key_key') throw new Refused(409, 'email_in_use', 'That email already has an account. Log in instead.');
      if (rule === 'logins_pkey') throw new Refused(409, 'already_linked', 'That login already belongs to an account. Log in instead.');
      throw e;
    }
  });

  // One answer for every wrong pair, after the same work: an address with no account is checked against a password
  // nobody has, so neither the words nor the time taken say whether the account exists.
  on('POST /auth/login', { auth: 'none', body: { login: text(254), password } }, async (c) => {
    await take(c, 'loginAddress', c.who);
    const key = c.body.login.toLowerCase(), user = await db.q.one(`SELECT * FROM users WHERE ${key.includes('@') ? 'email_key' : 'username_key'} = $1`, [key]);
    // Wrong passwords are counted against the account, with growing waits. A browser the account has used before has a
    // count of its own, so someone hammering the account from elsewhere cannot lock its owner out.
    // The count is kept against what was typed, not against the account it leads to: an email and a username that
    // shared one count would tell anyone who filled it with one whether the other belongs to the same person.
    const mine = await known(c, user && user.id), tries = await take(c, mine ? 'loginDevice' : 'loginAccount', mine ? user.id + ' ' + app.deviceHash(c).toString('hex') : 'typed ' + key, user && user.id);
    const { ok, stale } = await pw.check(c.body.password, user && { hash: user.password_hash, pepper: user.password_pepper });
    if (!ok) { await audit(db.q, c, 'login_failed', { user: user && user.id, known_device: mine }); throw new Refused(401, 'wrong_login', "That email or username and password don't match."); }
    await app.forget(tries);
    if (stale) { const made = await pw.hash(c.body.password); if (await db.q.one('UPDATE users SET password_hash = $2, password_pepper = $3 WHERE id = $1 AND password_hash = $4 RETURNING id', [user.id, made.hash, made.pepper, user.password_hash])) Object.assign(user, { password_hash: made.hash, password_pepper: made.pepper }); }
    return db.tx((q) => app.enter(q, c, user, 'password'));
  });

  // The second step. Five wrong codes end the login it belongs to.
  on('POST /auth/two-step', { auth: 'none', body: { code: text(20) } }, async (c) => {
    const over = (keep) => { if (!keep) c.dropCookie('login'); return new Refused(401, 'login_expired', 'That took a little too long. Log in again.'); };
    const t = c.cookie('login'); if (!t) throw over();
    const th = hash('login', t), p = await db.q.one("UPDATE pending_logins SET tries = tries + 1 WHERE token_hash = $1 AND stage = 'two_step' AND expires_at > $2 AND tries < $3 RETURNING *", [th, c.now, TIMES.tries]);
    // out of tries or out of time: it is over. (A reset still waiting for its new password is neither, and keeps its cookie.)
    if (!p) { await db.q("DELETE FROM pending_logins WHERE token_hash = $1 AND stage = 'two_step'", [th]); throw over(await otherStage(th, c)); }
    const user = await app.fresh(db.q, p.user_id); if (!user || !user.two_step_secret) throw over();
    // whoever is here has the password already, so when the day's tries are used up the owner is told
    const mine = await known(c, user.id), tries = await take(c, mine ? 'twoStepDevice' : 'twoStepAccount', mine ? user.id + ' ' + app.deviceHash(c).toString('hex') : user.id, user.id, () => send(user.email, letter.twoStepMissed()));
    const how = await app.secondStep(db.q, c, user, c.body.code);
    if (!how) {
      await audit(db.q, c, 'two_step_failed', { user: user.id, via: p.via });
      // the first step was passed and the second failed five times: its owner should know
      if (p.tries >= TIMES.tries) send(user.email, letter.twoStepMissed());
      throw new Refused(400, 'wrong_code', "That code isn't right. Check it and try again.");
    }
    await app.forget(tries);
    return db.tx(async (q) => {
      const row = await q.one('DELETE FROM pending_logins WHERE token_hash = $1 RETURNING *', [th]); if (!row) throw over();
      await app.still(q, user);
      if (how === 'recovery') await app.recoveryUsed(q, c, user);
      // a password chosen in a reset only takes effect now, with the second step passed
      if (row.new_password_hash) { await app.setPassword(q, c, user, { hash: row.new_password_hash, pepper: row.new_password_pepper }); await audit(q, c, 'password_reset', { user: user.id }); c.later.push(() => send(user.email, letter.passwordChanged())); }
      await app.logIn(q, c, user, row.via);
      return { logged_in: true };
    });
  });

  // A new password after a reset. It logs in, unless two-step login is on: then the password waits for the code.
  on('POST /auth/password', { auth: 'none', body: { password } }, async (c) => {
    const over = (keep) => { if (!keep) c.dropCookie('login'); return new Refused(401, 'reset_expired', 'That took a little too long. Ask for a new code.'); };
    await take(c, 'verifyAddress', c.who);
    const t = c.cookie('login'); if (!t) throw over();
    const th = hash('login', t), p = await db.q.one("SELECT * FROM pending_logins WHERE token_hash = $1 AND stage = 'password' AND expires_at > $2", [th, c.now]); if (!p) throw over(await otherStage(th, c));
    const user = await app.fresh(db.q, p.user_id); if (!user) throw over();
    const weak = await pw.refuse(c.body.password, { username: user.username, email: user.email }); if (weak) throw new Refused(400, 'weak_password', weak);
    const made = await pw.hash(c.body.password);
    return db.tx(async (q) => {
      if (!(await q.one("DELETE FROM pending_logins WHERE token_hash = $1 AND stage = 'password' AND expires_at > $2 RETURNING user_id", [th, c.now]))) throw over();
      const u = await q.one('SELECT * FROM users WHERE id = $1 FOR UPDATE', [p.user_id]); if (!u) throw over();
      if (u.two_step_secret) { await app.halfLogin(q, c, u, 'two_step', 'reset', made); return { two_step: true }; }
      await app.setPassword(q, c, u, made); await audit(q, c, 'password_reset', { user: u.id }); c.later.push(() => send(u.email, letter.passwordChanged()));
      await app.logIn(q, c, u, 'reset');
      return { logged_in: true };
    });
  });

  on('POST /auth/logout', { auth: 'maybe' }, async (c) => {
    if (c.session) { await db.q('DELETE FROM sessions WHERE id = $1', [c.session.id]); await audit(db.q, c, 'logout', { user: c.user.id, session: c.session.id }); }
    // what this browser had half done goes with it, so a copy of one of its cookies finishes nothing
    const gone = async (name, table, column, kind) => { const t = c.cookie(name); if (t) await db.q(`DELETE FROM ${table} WHERE ${column} = $1`, [hash(kind, t)]); };
    await gone('login', 'pending_logins', 'token_hash', 'login'); await gone('pending', 'pending_signups', 'token_hash', 'pending'); await gone('oauth', 'oauth_states', 'browser_hash', 'oauth-browser');
    for (const n of ['session', 'pending', 'login', 'code', 'oauth']) c.dropCookie(n);
    return null;
  });
}
