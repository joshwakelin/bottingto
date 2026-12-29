// New blog posts by email. Nobody is written to until they have said yes from the inbox itself, and every email has a
// way out that takes one press and no login. The answer to signing up never says whether an address is already here.
import { Refused, text, email as emailField, emailKey, maskEmail } from './http.js';
import { same, pick } from './secrets.js';

const DAY = 86_400_000, WAIT = 3 * DAY, KEEP = 30 * DAY, BATCH = 40, TRIES = 3, AGAIN = 10 * 60_000;

export function readerRoutes(app) {
  const { db, hash, on, take, room, giveBack, audit, send, post, letter, cfg, log, ID } = app;
  // A link's token is the reader and a signature over what it is for, so there is nothing secret to keep. The two kinds
  // do not work in each other's place, and neither works once the reader is gone.
  const sign = (what, r) => hash('reader ' + what, r.id, r.email_key), make = (what, r) => `${r.id}.${sign(what, r).toString('base64url')}`;
  const whose = async (q, what, token) => {
    const m = /^([A-Za-z0-9]{16})\.([\w-]{43})$/.exec(token), r = m && (await q.one('SELECT * FROM blog_readers WHERE id = $1', [m[1]]));
    return r && same(sign(what, r), Buffer.from(m[2], 'base64url')) ? r : null;
  };
  const old = () => new Refused(400, 'old_link', 'That link has run out. Sign up again and we’ll send a new one.');
  // what every email to a reader carries: a page to stop on, and the address a mail program can call by itself (RFC 8058)
  const out = (r) => { const t = make('stop', r); return { page: `${cfg.origin}/blog/mail/#stop=${t}`, headers: { 'List-Unsubscribe': `<${cfg.origin}/api/v1/readers/stop/${t}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } }; };

  on('POST /readers', { auth: 'none', body: { email: emailField } }, async (c) => {
    const { email } = c.body, key = emailKey(email); await take(c, 'readerAddress', c.who);
    // the same answer whatever happens next, and one address is only ever written to a few times a day because of this
    if (!(await room(c, 'readerEmail', key))) return { sent: true };
    const r = await db.q.one(`INSERT INTO blog_readers (id, email, email_key, asked_at) VALUES ($1, $2, $3, $4)
        ON CONFLICT (email_key) DO UPDATE SET asked_at = CASE WHEN blog_readers.confirmed_at IS NULL THEN EXCLUDED.asked_at ELSE blog_readers.asked_at END RETURNING *`, [pick(ID, 16), email, key, c.now]);
    await audit(db.q, c, 'reader_asked', { to: maskEmail(email) }); const o = out(r);
    send(r.email, r.confirmed_at ? { ...letter.readerAlready({ stop: o.page }), headers: o.headers } : letter.readerConfirm({ link: `${cfg.origin}/blog/mail/#confirm=${make('confirm', r)}` }));
    return { sent: true };
  });

  on('POST /readers/confirm', { auth: 'none', body: { token: text(80) } }, async (c) => {
    const tried = await take(c, 'readerAddress', c.who), r = await whose(db.q, 'confirm', c.body.token);
    if (!r || (!r.confirmed_at && +r.asked_at <= +c.now - WAIT)) throw old(); await giveBack(tried);
    if ((await db.q('UPDATE blog_readers SET confirmed_at = $2 WHERE id = $1 AND confirmed_at IS NULL RETURNING id', [r.id, c.now])).length) await audit(db.q, c, 'reader_confirmed', {});
    return { email: r.email };
  });

  // Stopping always works, however often it is pressed: a link whose reader is gone has done what it was for.
  const stop = async (c, token) => { const r = await whose(db.q, 'stop', token); if (r && (await db.q('DELETE FROM blog_readers WHERE id = $1 RETURNING id', [r.id])).length) await audit(db.q, c, 'reader_stopped', {}); return { stopped: true }; };
  on('POST /readers/stop', { auth: 'none', body: { token: text(80) } }, async (c) => { await take(c, 'readerAddress', c.who); return stop(c, c.body.token); });
  // The same from a mail program's own "unsubscribe" button. It comes from the program's servers, so it has no Origin:
  // the signature in the address is what says it may.
  on('POST /readers/stop/:token', { auth: 'none', hook: true }, async (c) => { await take(c, 'readerStop', c.who); return stop(c, c.params.token); });

  app.readers = async () => (await db.q.one('SELECT count(*)::int AS n FROM blog_readers WHERE confirmed_at IS NOT NULL')).n;
  // Puts a new post down to be sent to everybody. Gives how many that is: none when this post has been announced before.
  app.announce = (p, at) => db.tx(async (q) => {
    if (!(await q.one('INSERT INTO blog_posts_told (post_id, title, description, url, at) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING post_id', [p.id, p.title, p.description || '', `${cfg.origin}/blog/${p.slug}/`, at]))) return 0;
    return (await q('INSERT INTO blog_letters (post_id, reader_id) SELECT $1, id FROM blog_readers WHERE confirmed_at IS NOT NULL RETURNING reader_id', [p.id])).length;
  });
  // The post came off the blog: whatever has not gone yet does not go. True when nobody had been told, so it may be announced again.
  app.recall = (id, at) => db.tx(async (q) => {
    await q('DELETE FROM blog_letters WHERE post_id = $1 AND tries = 0', [id]);
    return (await q('DELETE FROM blog_posts_told WHERE post_id = $1 AND at > $2 AND NOT EXISTS (SELECT 1 FROM blog_letters WHERE post_id = $1) RETURNING post_id', [id, new Date(+at - KEEP)])).length > 0;
  });
  // Sends some of what is waiting. A letter is marked before it goes, so two servers never both send it; one that could
  // not be sent is tried again after ten minutes, three times in all.
  app.letters = async (at) => {
    const L = await db.q(`UPDATE blog_letters l SET tries = l.tries + 1, tried_at = $1 FROM blog_readers r, blog_posts_told p
        WHERE r.id = l.reader_id AND p.post_id = l.post_id AND (l.post_id, l.reader_id) IN (SELECT post_id, reader_id FROM blog_letters
          WHERE sent_at IS NULL AND tries < $2 AND (tried_at IS NULL OR tried_at <= $3) ORDER BY tried_at NULLS FIRST LIMIT $4 FOR UPDATE SKIP LOCKED)
        RETURNING l.post_id, l.reader_id, r.id, r.email, r.email_key, p.title, p.description, p.url`, [at, TRIES, new Date(+at - AGAIN), BATCH]);
    let sent = 0; for (const l of L) { const o = out(l); try { await post({ to: l.email, ...letter.newPost({ title: l.title, description: l.description, url: l.url, stop: o.page }), headers: o.headers }); await db.q('UPDATE blog_letters SET sent_at = $3 WHERE post_id = $1 AND reader_id = $2', [l.post_id, l.reader_id, at]); sent++; } catch (e) { log.error(`mail: could not send a new post to ${maskEmail(l.email)} (${e && e.name})`); } }
    return sent;
  };
  app.readersSweep = async (at) => { await db.q('DELETE FROM blog_readers WHERE confirmed_at IS NULL AND asked_at <= $1', [new Date(+at - WAIT)]); await db.q('DELETE FROM blog_letters l USING blog_posts_told p WHERE p.post_id = l.post_id AND p.at <= $1', [new Date(+at - KEEP)]); };
}
