// Discord and Google: logging in, signing up, and connecting one to an account from the settings.
//
// What keeps this safe (SECURITY.md, "Discord and Google"):
//   - The trip out carries a `state` made for it. It is kept as a hash, works once, lasts 10 minutes and only in the
//     browser that started it (a cookie says so). The PKCE verifier and the nonce are worked out from the state with a
//     key only the server has, so neither is ever stored or sent to the browser.
//   - The address to come back to is fixed: ORIGIN + /api/v1/auth/{provider}/callback, and nothing in a request changes it.
//   - A person is who the provider's own id says they are, never who their email says. An email that matches an
//     account is not joined to it.
import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { Refused, wrong, text, email as emailField, emailKey, safeNext, withQuery } from './http.js';
import { token, same } from './secrets.js';
import { broke } from './db.js';

const TITLES = { discord: 'Discord', google: 'Google' };
const b64 = (s) => Buffer.from(s, 'base64url');
const clean = (s, most = 100) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, most);
const goodEmail = (v) => { try { return emailField(v); } catch { return null; } };
class Declined extends Error {} // the provider said no, or said something that cannot be trusted

// One call to a provider: a short wait, no following of redirects, and an answer of a sensible size.
async function call(fetch, url, init) {
  const r = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  const body = await r.text();
  if (!r.ok || body.length > 100_000) throw new Declined(`${new URL(url).host} answered ${r.status}`);
  try { return { json: JSON.parse(body), headers: r.headers }; } catch { throw new Declined(`${new URL(url).host} did not answer with JSON`); }
}
const form = (o) => new URLSearchParams(o).toString();

// ---- Discord. https://docs.discord.com/developers/topics/oauth2
export function discord({ id, secret }, { fetch = globalThis.fetch, agent = 'DiscordBot (https://bots.sc, 1)' } = {}) {
  return {
    issuer: 'https://discord.com',
    url: ({ redirect, state, challenge }) => 'https://discord.com/oauth2/authorize?' + form({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: 'identify email', state, code_challenge: challenge, code_challenge_method: 'S256' }),
    async identity({ code, verifier, redirect }) {
      const { json: t } = await call(fetch, 'https://discord.com/api/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', authorization: 'Basic ' + Buffer.from(`${encodeURIComponent(id)}:${encodeURIComponent(secret)}`).toString('base64'), 'user-agent': agent },
        body: form({ grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier }) });
      if (typeof t.access_token !== 'string' || String(t.token_type).toLowerCase() !== 'bearer' || !String(t.scope || '').split(' ').includes('identify')) throw new Declined('discord: not the token that was asked for');
      const { json: u } = await call(fetch, 'https://discord.com/api/v10/users/@me', { headers: { authorization: 'Bearer ' + t.access_token, accept: 'application/json', 'user-agent': agent } });
      if (typeof u.id !== 'string' || !/^\d{5,25}$/.test(u.id)) throw new Declined('discord: no id');
      // Discord says whether the person has proved the address. One that isn't proved is not kept.
      return { subject: u.id, name: clean(u.global_name || u.username) || 'Discord', email: u.verified === true ? goodEmail(u.email) : null, handle: clean(u.username) };
    },
  };
}

// ---- Google. https://developers.google.com/identity/openid-connect/openid-connect
const GOOGLE_KEYS = 'https://www.googleapis.com/oauth2/v3/certs', GOOGLE_ISS = ['https://accounts.google.com', 'accounts.google.com'];
export function google({ id, secret }, { fetch = globalThis.fetch, now = () => Date.now() } = {}) {
  let keys = new Map(), goodUntil = 0, askedAt = 0;
  // Google's signing keys, kept for as long as Google says they are good. A key id we have not seen makes us ask
  // again, though not more than once a minute.
  async function keyFor(kid) {
    if ((!keys.has(kid) || now() >= goodUntil) && now() - askedAt > 60_000) {
      askedAt = now();
      const { json, headers } = await call(fetch, GOOGLE_KEYS, { headers: { accept: 'application/json' } });
      const age = /max-age=(\d+)/.exec(headers.get('cache-control') || '');
      keys = new Map((json.keys || []).filter((k) => k.kty === 'RSA' && (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256') && typeof k.kid === 'string').map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
      goodUntil = now() + Math.min(86_400, Math.max(300, age ? +age[1] : 3600)) * 1000;
    }
    return keys.get(kid) || null;
  }
  // Every check OpenID Connect Core 3.1.3.7 asks for, and Google's own list: the signature, who made it, who it
  // is for, that it is still good, and that it answers the request this browser made.
  async function readIdToken(jwt, nonce) {
    const parts = String(jwt).split('.'); if (parts.length !== 3) throw new Declined('google: not a token');
    let head, claims; try { head = JSON.parse(b64(parts[0])); claims = JSON.parse(b64(parts[1])); } catch { throw new Declined('google: not a token'); }
    if (head.alg !== 'RS256' || typeof head.kid !== 'string') throw new Declined('google: wrong kind of signature');
    const key = await keyFor(head.kid); if (!key) throw new Declined('google: signed with a key Google does not list');
    if (!verifySignature('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, b64(parts[2]))) throw new Declined('google: bad signature');
    const at = now() / 1000, aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!GOOGLE_ISS.includes(claims.iss)) throw new Declined('google: wrong issuer');
    if (aud.length !== 1 || aud[0] !== id || (claims.azp !== undefined && claims.azp !== id)) throw new Declined('google: made for someone else');
    if (typeof claims.exp !== 'number' || claims.exp <= at - 60) throw new Declined('google: token has run out');
    if (typeof claims.iat !== 'number' || claims.iat > at + 60 || claims.iat < at - 600) throw new Declined('google: token is from another time');
    if (typeof claims.nonce !== 'string' || !same(Buffer.from(claims.nonce), Buffer.from(nonce))) throw new Declined('google: answers another request');
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 255) throw new Declined('google: no id');
    return claims;
  }
  return {
    issuer: 'https://accounts.google.com',
    url: ({ redirect, state, challenge, nonce }) => 'https://accounts.google.com/o/oauth2/v2/auth?' + form({ client_id: id, redirect_uri: redirect, response_type: 'code', scope: 'openid email', state, nonce, code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' }),
    async identity({ code, verifier, redirect, nonce }) {
      const { json: t } = await call(fetch, 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: form({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: id, client_secret: secret, code_verifier: verifier }) });
      const c = await readIdToken(t.id_token, nonce);
      // Google's word on an address counts only where Google runs the mailbox: gmail.com, or a Workspace domain (`hd`).
      const mail = c.email_verified === true && typeof c.email === 'string' && (/@gmail\.com$/i.test(c.email) || (typeof c.hd === 'string' && c.hd)) ? goodEmail(c.email) : null;
      return { subject: c.sub, name: clean(c.email || c.name) || 'Google', email: mail, handle: '' };
    },
  };
}

export function oauthRoutes(app) {
  const { cfg, db, hash, on, take, audit, send, letter, idps, write, confirmed, needConfirm, TIMES, log } = app;
  const back = (provider) => `${cfg.origin}/api/v1/auth/${provider}/callback`;
  const pageFor = (intent) => (intent === 'signup' ? '/signup/' : '/login/');
  const browserOf = (c) => { const b = c.cookie('oauth'); return b && /^[\w-]{20,64}$/.test(b) ? b : null; };

  // Sets off for the provider. Gives the address to send the browser to.
  async function leave(c, provider, intent, next, { user = null, session = null } = {}) {
    const idp = idps[provider], state = token(), browser = browserOf(c) || token();
    await db.q('INSERT INTO oauth_states (state_hash, browser_hash, provider, intent, user_id, session_id, next, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
      [hash('oauth', state), hash('oauth-browser', browser), provider, intent, user, session, next, new Date(+c.now + TIMES.oauth)]);
    c.setCookie('oauth', browser, TIMES.oauth / 1000);
    const verifier = hash('pkce', state).toString('base64url');
    return idp.url({ redirect: back(provider), state, nonce: hash('nonce', state).toString('base64url'), challenge: createHash('sha256').update(verifier).digest('base64url') });
  }

  for (const provider of ['discord', 'google']) {
    // A page visit, not a fetch: sends the browser to Discord or Google.
    on(`GET /auth/${provider}`, { auth: 'none' }, async (c) => {
      const intent = c.url.searchParams.get('intent') === 'signup' ? 'signup' : 'login';
      try { await take(c, 'oauthAddress', c.who); } catch (e) { if (!(e instanceof Refused)) throw e; return c.redirect(withQuery(pageFor(intent), { error: 'slow_down' })); }
      if (!idps[provider]) return c.redirect(withQuery(pageFor(intent), { error: 'not_set_up' }));
      return c.redirect(await leave(c, provider, intent, safeNext(c.url.searchParams.get('next'), cfg.origin)));
    });

    // Back from the provider. Every answer is a redirect to one of our own pages.
    on(`GET /auth/${provider}/callback`, { auth: 'maybe' }, async (c) => {
      const p = c.url.searchParams, state = p.get('state') || '';
      try { await take(c, 'oauthAddress', c.who); } catch (e) { if (!(e instanceof Refused)) throw e; return c.redirect('/login/?error=slow_down'); }
      // The state is used up by being looked at, whatever comes next.
      const row = /^[\w-]{20,64}$/.test(state) ? await db.q.one('DELETE FROM oauth_states WHERE state_hash = $1 RETURNING *', [hash('oauth', state)]) : null;
      const browser = browserOf(c);
      if (!row || row.provider !== provider || row.expires_at <= c.now || !browser || !same(row.browser_hash, hash('oauth-browser', browser))) {
        await audit(db.q, c, 'oauth_refused', { provider, why: !row ? 'unknown_state' : row.provider !== provider ? 'wrong_provider' : row.expires_at <= c.now ? 'expired' : 'other_browser' });
        return c.redirect('/login/?error=expired');
      }
      const connect = row.intent === 'connect', next = safeNext(row.next, cfg.origin, connect ? '/settings/#security' : '/panel/');
      const fail = (error) => c.redirect(connect ? withQuery(next, { error }) : withQuery(pageFor(row.intent), { error }));
      const idp = idps[provider]; if (!idp) return fail('not_set_up');
      if (p.get('error')) { await audit(db.q, c, 'oauth_refused', { provider, why: 'provider_error', user: row.user_id }); return fail(p.get('error') === 'access_denied' ? 'access_denied' : 'failed'); }
      // RFC 9207: both say who is answering, so an answer from anyone else, or with no name on it, is refused.
      if (p.get('iss') !== idp.issuer || !p.get('code') || p.get('code').length > 2000) { await audit(db.q, c, 'oauth_refused', { provider, why: p.get('iss') !== idp.issuer ? 'wrong_issuer' : 'no_code', user: row.user_id }); return fail('failed'); }
      // A connect belongs to the session that asked for it, and to nobody else.
      // And the confirmation that let it start must still stand when it comes back.
      const refuse = async () => { await audit(db.q, c, 'oauth_refused', { provider, why: 'other_session', user: row.user_id }); return fail('expired'); };
      const mine = connect && c.session && c.session.fresh && c.session.id === row.session_id && c.user.id === row.user_id;
      if (connect) { try { if (!mine) return await refuse(); confirmed(c, 'window'); } catch (e) { if (e instanceof Refused) return refuse(); throw e; } }

      let who;
      try { who = await idp.identity({ code: p.get('code'), verifier: hash('pkce', state).toString('base64url'), nonce: hash('nonce', state).toString('base64url'), redirect: back(provider) }); }
      catch (e) { log.warn(`oauth: ${provider} sign-in refused (${e instanceof Declined ? e.message : e && e.name})`); await audit(db.q, c, 'oauth_refused', { provider, why: 'identity', user: row.user_id }); return fail('failed'); }

      if (connect) {
        try {
          const done = await write(c, async (q) => {
            await needConfirm(c, 'window', q);
            const has = await q.one('SELECT subject FROM logins WHERE user_id = $1 AND provider = $2', [c.user.id, provider]);
            if (has) return has.subject === who.subject ? 'same' : 'another';
            await q('INSERT INTO logins (provider, subject, user_id, name, created_at) VALUES ($1, $2, $3, $4, $5)', [provider, who.subject, c.user.id, who.name, c.now]);
            await audit(q, c, 'login_connected', { user: c.user.id, session: c.session.id, provider });
            return 'new';
          });
          if (done === 'another') return fail('failed');
          if (done === 'new') send(c.user.email, letter.connected({ name: TITLES[provider] }));
          return c.redirect(next);
        } catch (e) {
          if (e instanceof Refused) return refuse(); // the session or its confirmation did not last until Discord or Google answered
          if (broke(e) !== 'logins_pkey') throw e;
          await audit(db.q, c, 'oauth_refused', { provider, why: 'already_linked', user: c.user.id });
          return fail('already_linked');
        }
      }

      const known = await db.q.one('SELECT u.* FROM logins l JOIN users u ON u.id = l.user_id WHERE l.provider = $1 AND l.subject = $2', [provider, who.subject]);
      if (known) {
        // The account is held, and then the link is looked at again: one that was disconnected while this was on its
        // way to us lets nobody in.
        let r; try { r = await db.tx(async (q) => { await app.still(q, known); if (!(await q.one('UPDATE logins SET name = $3 WHERE provider = $1 AND subject = $2 AND user_id = $4 RETURNING provider', [provider, who.subject, who.name, known.id]))) return null; return app.enter(q, c, known, provider); }); }
        // a person is on their way back from Discord or Google: they are sent to a page, not shown an error in JSON
        catch (e) { if (!(e instanceof Refused)) throw e; await audit(db.q, c, 'oauth_refused', { provider, why: e.code, user: known.id }); return fail('failed'); }
        if (!r) { await audit(db.q, c, 'oauth_refused', { provider, why: 'disconnected', user: known.id }); return fail('no_account'); }
        return c.redirect(r.two_step ? withQuery('/login/', { step: 'two-step', next: next === '/panel/' ? null : next }) : next);
      }
      if (row.intent === 'login') return fail('no_account');
      // Someone new. An address that already has an account is not joined to this login: they log in the way they did before.
      if (who.email && (await db.q.one('SELECT 1 AS yes FROM users WHERE email_key = $1', [emailKey(who.email)]))) { await audit(db.q, c, 'oauth_refused', { provider, why: 'email_in_use' }); return fail('email_in_use'); }
      const handle = who.handle.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 20), t = token();
      await db.q('INSERT INTO pending_signups (token_hash, method, email, email_key, subject, provider_name, suggested_username, expires_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [hash('pending', t), provider, who.email, who.email && emailKey(who.email), who.subject, who.name, handle && !app.nameProblem(handle) ? handle : null, new Date(+c.now + TIMES.pendingSignup)]);
      c.setCookie('pending', t, TIMES.pendingSignup / 1000);
      return c.redirect(withQuery('/signup/', { step: 'username', next: next === '/panel/' ? null : next }));
    });

    // From the settings: connect this provider to the account that is logged in.
    on(`POST /me/logins/${provider}/connect`, { body: { 'next?': text(512) } }, async (c) => {
      if (!idps[provider]) throw wrong(`${TITLES[provider]} login isn't set up on this site yet.`, 'not_set_up');
      if (await db.q.one('SELECT 1 AS yes FROM logins WHERE user_id = $1 AND provider = $2', [c.user.id, provider])) throw new Refused(409, 'already_connected', `${TITLES[provider]} is already connected.`);
      await write(c, (q) => needConfirm(c, 'window', q));
      await take(c, 'oauthAddress', c.who);
      return { url: await leave(c, provider, 'connect', safeNext(c.body.next, cfg.origin, '/settings/#security'), { user: c.user.id, session: c.session.id }) };
    });

    on(`POST /me/logins/${provider}/disconnect`, {}, async (c) => {
      if (!(await db.q.one('SELECT 1 AS yes FROM logins WHERE user_id = $1 AND provider = $2', [c.user.id, provider]))) throw new Refused(409, 'not_connected', `${TITLES[provider]} isn't connected.`);
      await write(c, async (q) => {
        await needConfirm(c, 'window', q);
        // the account's row is held while its ways in are counted, so two disconnects at once cannot both pass
        const u = c.user, { n } = await q.one('SELECT count(*)::int AS n FROM logins WHERE user_id = $1', [u.id]);
        if (!u.password_hash && n < 2) throw new Refused(409, 'only_way_in', `Add a password first. ${TITLES[provider]} is the only way into your account.`);
        if (!(await q.one('DELETE FROM logins WHERE user_id = $1 AND provider = $2 RETURNING provider', [c.user.id, provider]))) throw new Refused(409, 'not_connected', `${TITLES[provider]} isn't connected.`);
        await q('DELETE FROM oauth_states WHERE user_id = $1', [c.user.id]);
        // a login that came this way and is still waiting for its second step ends with the link
        await q('DELETE FROM pending_logins WHERE user_id = $1 AND via = $2', [c.user.id, provider]);
        await audit(q, c, 'login_disconnected', { user: c.user.id, session: c.session.id, provider });
        c.later.push(() => send(c.user.email, letter.disconnected({ name: TITLES[provider] })));
      });
      return app.settingsOf(db.q, await app.fresh(db.q, c.user.id), c.now);
    });
  }
}
