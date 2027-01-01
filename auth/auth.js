// Sign-up and login. Each page is a set of steps in its own HTML; this file moves between them
// and talks to the API in panel/API.md ("Signing up and logging in"). It holds no accounts of its own.
(() => {
const CONFIG = Object.assign({ api: '/api/v1', panel: '../panel/', login: '../login/', signup: '../signup/' }, window.BOTS_CONFIG || {});
const MOCK = window.BOTS_MOCK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const flow = document.body.dataset.flow, steps = Object.fromEntries($$('[data-step]').map((s) => [s.dataset.step, s]));
const Q = new URLSearchParams(location.search), KEY = 'bots.' + flow;
const mem = { get() { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } }, set(v) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...mem.get(), ...v })); } catch {} }, clear() { try { sessionStorage.removeItem(KEY); } catch {} } };

// where to go afterwards: only ever a page on this site. What is tested is the address as the browser reads it, not the text that was given
const next = (() => { const n = Q.get('next'); if (!n) return CONFIG.panel; try { const u = new URL(n, location.origin), to = u.pathname + u.search + u.hash; return n[0] === '/' && u.origin === location.origin && /^\/(?![/\\])/.test(to) ? to : CONFIG.panel; } catch { return CONFIG.panel; } })();

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
async function api(method, path, body) {
  if (MOCK) return MOCK.request(method, path, body);
  let r;
  try { r = await fetch(CONFIG.api + path, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new ApiError(0, 'offline', "Couldn't reach alts.sc. Check your connection and try again."); }
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, (j.error || {}).code || '', (j.error || {}).message || '');
  return j;
}
const say = (e) => e.message || (e.status === 429 ? 'Too many tries. Wait a minute, then try again.' : 'Something went wrong on our side. Try again.');

// ---- steps
let at = 'start';
function show(name, { push = true, focus = true, replace = false } = {}) {
  if (!steps[name]) name = 'start';
  alertBox();
  for (const k in steps) steps[k].hidden = k !== name;
  at = name; document.title = steps[name].dataset.title + ' · alts.sc';
  const url = location.pathname + (Q.get('next') ? '?next=' + encodeURIComponent(Q.get('next')) : '') + (name === 'start' ? '' : '#' + name);
  try { if (replace) history.replaceState({ step: name }, '', url); else if (push) history.pushState({ step: name }, '', url); } catch {} // some in-app browsers refuse
  $$('[data-email]').forEach((b) => { b.textContent = mem.get().email || 'your email'; });
  if (focus) { const i = $('input:not([type=hidden])', steps[name]); (i && matchMedia('(pointer:fine)').matches ? i : $('h1', steps[name])).focus({ preventScroll: true }); scrollTo(0, 0); }
}
function alertBox(text) { const a = $('.alert'); a.hidden = !text; a.textContent = text || ''; }
// a step is only open once the ones before it are done
const allowed = (s) => s === 'link' ? !!link : s === 'two-step' ? !!mem.get().two : s === 'code' ? !!mem.get().email : s === 'finish' || s === 'password' ? !!mem.get().verified : !!steps[s];
addEventListener('popstate', (e) => { const s = (e.state && e.state.step) || location.hash.slice(1) || 'start'; if (allowed(s)) show(s, { push: false }); else show('start', { replace: true }); });
$$('[data-go]').forEach((b) => b.addEventListener('click', () => show(b.dataset.go)));

// ---- fields
const note = (input, text, kind) => { const n = $('#' + input.id + '-n'); if (!n) return; n.textContent = text == null ? n.dataset.hint || '' : text; n.className = 'note' + (kind ? ' ' + kind : ''); input.closest('.inp').classList.toggle('bad', kind === 'no'); if (kind === 'no') input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); };
$$('.note').forEach((n) => { n.dataset.hint = n.textContent; });
$$('.inp input').forEach((i) => i.addEventListener('input', () => { if (i.id !== 'username') note(i); }));
$$('.show').forEach((b) => b.addEventListener('click', () => { const i = $('#' + b.dataset.for), on = i.type === 'password'; i.type = on ? 'text' : 'password'; b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Hide' : 'Show') + ' password'); i.focus(); }));
const fail = (input, text) => { note(input, text, 'no'); input.focus(); return false; };
function submit(id, fn) {
  const f = $('#' + id); if (!f) return;
  const b = $('.btn', f), label = b.textContent;
  f.addEventListener('submit', async (e) => { e.preventDefault(); if (b.getAttribute('aria-busy') === 'true') return; alertBox(); b.setAttribute('aria-busy', 'true'); b.textContent = b.dataset.busy; try { await fn(f); } catch (x) { if (!(x instanceof Handled)) alertBox(say(x)); } finally { b.setAttribute('aria-busy', 'false'); b.textContent = label; } });
}
class Handled extends Error {}
const stop = (input, text) => { fail(input, text); throw new Handled(); };
const MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---- email, then the code
let wait = 0, tick;
function cooldown(s) { wait = s; if (s > 0) mem.set({ again: Date.now() + s * 1000 }); clearInterval(tick); const b = $('#resend'), draw = () => { b.disabled = wait > 0; b.textContent = wait > 0 ? `Resend code in ${wait}s` : 'Resend code'; }; draw(); tick = setInterval(() => { wait--; draw(); if (wait <= 0) clearInterval(tick); }, 1000); }
async function send(email) { const r = await api('POST', '/auth/code', { email, intent: flow === 'signup' ? 'signup' : 'reset' }); mem.set({ email, verified: false }); cooldown(r.resend_in || 30); }
submit('f-email', async () => {
  const i = $('#email'), v = i.value.trim();
  if (!MAIL.test(v)) stop(i, v ? "That doesn't look like an email address." : 'Enter your email address.');
  await send(v); $('#code').value = ''; note($('#code')); show('code');
});
const resend = $('#resend');
if (resend) resend.addEventListener('click', async () => { try { resend.disabled = true; alertBox(); await send(mem.get().email); note($('#code'), 'New code sent.', 'ok'); } catch (e) { resend.disabled = false; alertBox(say(e)); } });
const code = $('#code');
if (code) code.addEventListener('input', () => { const v = code.value.replace(/\D/g, '').slice(0, 6); if (v !== code.value) code.value = v; if (v.length === 6) $('#f-code').requestSubmit(); });
submit('f-code', async () => {
  if (code.value.length < 6) stop(code, 'Enter the 6 numbers from the email.');
  let r; try { r = await api('POST', '/auth/verify', { email: mem.get().email, code: code.value, intent: flow === 'signup' ? 'signup' : 'reset' }); }
  catch (e) { if (e.status && e.status < 500 && e.status !== 429) { code.value = ''; stop(code, e.message || "That code isn't right. Check it and try again."); } throw e; }
  opened(r);
});
// a link from an email. Somebody could have sent it to put this browser in their own account, so nothing happens until it is pressed
let link = '';
submit('f-link', async () => {
  try { opened(await api('POST', '/auth/verify', { token: link })); }
  catch (e) { if (!e.status || e.status === 429 || e.status > 499) throw e; link = ''; show(flow === 'signup' ? 'email' : 'forgot', { replace: true }); alertBox(e.status === 409 && e.message ? e.message : FROM.expired); throw new Handled(); }
});
// the email is theirs. A new address goes on to pick a username; one that already has an account is let straight in
function opened(r) {
  if (r.two_step) return into(r);
  if (r.logged_in) return done();
  mem.set({ verified: true, email: r.email || mem.get().email, method: r.method || 'email' });
  if (flow === 'signup') { finish(r); show('finish', { replace: at === 'code' }); } else show('password', { replace: at === 'code' });
}

// ---- username and password: the account is only made here
const user = $('#username'); let seq = 0, timer, good = '';
const RULE = /^[A-Za-z0-9_]{3,20}$/;
function finish(r) {
  const pw = r.needs_password !== false; $('#pw-row').hidden = !pw; $('#password').disabled = !pw;
  $('#finish-lead').textContent = pw ? "Pick a username and password. That's what makes your account." : `You're connected with ${r.method === 'google' ? 'Google' : 'Discord'}. Pick a username to make your account.`;
  if (r.suggested_username && !user.value) { user.value = r.suggested_username; check(); }
}
async function check() {
  const v = user.value.trim(), me = ++seq; clearTimeout(timer); good = '';
  if (!v) return note(user);
  if (/[^A-Za-z0-9_]/.test(v)) return note(user, 'Only letters, numbers and underscores.', 'no');
  if (v.length < 3) return note(user);
  if (v.length > 20) return note(user, 'Keep it to 20 characters or fewer.', 'no');
  note(user, 'Checking…');
  timer = setTimeout(async () => { try { const r = await api('GET', '/auth/username?name=' + encodeURIComponent(v)); if (me !== seq) return; if (r.available) { good = v; note(user, `${v} is available`, 'ok'); } else note(user, r.reason || `${v} is taken`, 'no'); } catch { if (me === seq) note(user, "Couldn't check that name. We'll check it again when you create your account."); } }, 280);
}
if (user) user.addEventListener('input', check);
const strong = (i) => { if (i.value.length < 10) stop(i, i.value ? `${10 - i.value.length} more character${i.value.length === 9 ? '' : 's'} needed.` : 'Choose a password.'); };
submit('f-finish', async () => {
  const v = user.value.trim(), p = $('#password');
  if (!RULE.test(v)) stop(user, v.length < 3 ? 'Use at least 3 characters.' : 'Only letters, numbers and underscores, up to 20.');
  if (!p.disabled) strong(p);
  try { await api('POST', '/auth/signup', p.disabled ? { username: v } : { username: v, password: p.value }); }
  catch (e) { seq++; if (e.code === 'username_taken') stop(user, `${v} is taken`); if (e.code === 'weak_password') stop(p, e.message || 'That password is too easy to guess.'); if (e.status === 401) { mem.clear(); show('email'); alertBox('That took a little too long. Enter your email and we’ll send a new code.'); throw new Handled(); } throw e; }
  done();
});

// ---- login, and a new password
submit('f-login', async () => {
  const l = $('#login'), p = $('#password'); if (!l.value.trim()) stop(l, 'Enter your email or username.'); if (!p.value) stop(p, 'Enter your password.');
  let r; try { r = await api('POST', '/auth/login', { login: l.value.trim(), password: p.value }); }
  catch (e) { if (e.status === 401 || e.status === 403) { p.select(); stop(p, e.message || "That email or username and password don't match."); } throw e; }
  into(r);
});
submit('f-password', async () => { const p = $('#new-password'); strong(p); let r; try { r = await api('POST', '/auth/password', { password: p.value }); } catch (e) { if (e.code === 'weak_password') stop(p, e.message || 'That password is too easy to guess.'); throw e; } into(r); });
// logged in, unless the account asks for a code from an app as well
function into(r) { if (r && r.two_step && !steps['two-step']) location.href = CONFIG.login + '?step=two-step' + (Q.get('next') ? '&next=' + encodeURIComponent(Q.get('next')) : ''); else if (r && r.two_step) { mem.set({ two: true }); appCode(false); show('two-step'); } else done(); }
const two = $('#two'), sw = $('#two-sw'); let spare = false;
function appCode(v) {
  spare = v; two.value = ''; note(two); two.inputMode = v ? 'text' : 'numeric'; two.autocomplete = v ? 'off' : 'one-time-code'; two.placeholder = v ? 'xxxxx-xxxxx' : '000000'; two.maxLength = v ? 12 : 7; two.closest('.inp').classList.toggle('code', !v);
  $('#two-l').textContent = v ? 'Enter one of the recovery codes you saved. Each one works once.' : 'Open your authenticator app and enter the 6 numbers it shows for alts.sc.'; $('#two-t').textContent = v ? 'Recovery code' : '6-digit code'; sw.textContent = v ? 'Use your authenticator app' : 'Lost your phone? Use a recovery code';
}
if (two) {
  sw.addEventListener('click', () => { appCode(!spare); two.focus(); });
  two.addEventListener('input', () => { if (spare) return; const v = two.value.replace(/\D/g, '').slice(0, 6); if (v !== two.value) two.value = v; if (v.length === 6) $('#f-two').requestSubmit(); });
}
submit('f-two', async () => {
  const v = two.value.trim(); if (v.length < 6) stop(two, spare ? 'Enter a recovery code.' : 'Enter the 6 numbers from the app.');
  try { await api('POST', '/auth/two-step', { code: v }); }
  catch (e) { if (e.status === 401) { mem.clear(); show('start'); alertBox(e.message || 'That took a little too long. Log in again.'); throw new Handled(); } if (e.status && e.status < 500 && e.status !== 429) { two.value = ''; stop(two, e.message || "That code isn't right. Check it and try again."); } throw e; }
  done();
});
function done() { mem.clear(); location.href = next; }

// ---- Discord and Google leave for the API, which sends them back here or on to the dashboard
$$('[data-oauth]').forEach((a) => { a.href = CONFIG.api + '/auth/' + a.dataset.oauth + '?intent=' + flow + '&next=' + encodeURIComponent(next === CONFIG.panel ? '/panel/' : next); if (MOCK && MOCK.oauth) a.addEventListener('click', (e) => { e.preventDefault(); MOCK.oauth(a.dataset.oauth, flow).then((r) => r.logged_in ? done() : flow === 'signup' ? opened(r) : (location.href = CONFIG.signup + '?step=username')); }); });
$$('[data-link]').forEach((a) => { a.href = CONFIG[a.dataset.link] + (Q.get('next') ? '?next=' + encodeURIComponent(Q.get('next')) : ''); });
const FROM = { access_denied: 'That was cancelled. Pick a way to continue.', no_account: "There's no account for that yet. Sign up first.", email_in_use: 'That email already has an account. Log in the way you did last time.', expired: 'That link has expired. Enter your email and we’ll send a new one.' };

(async () => {
  const token = Q.get('token'), err = Q.get('error'), want = Q.get('step') === 'username' ? 'finish' : Q.get('step') || location.hash.slice(1);
  if (want === 'two-step' && Q.get('step')) mem.set({ two: true }); // back from Discord or Google, with the code still to enter
  if (token) { // opened from the email: take the token out of the address bar, then wait. It is only used once they say it was them
    history.replaceState(null, '', location.pathname + (Q.get('next') ? '?next=' + encodeURIComponent(Q.get('next')) : '')); link = token; show('link', { push: false });
  } else if (want === 'finish' && steps.finish) {
    try { opened(await api('GET', '/auth/pending')); } catch { mem.clear(); show('start', { replace: true, focus: false }); }
  } else show(allowed(want) && want ? want : 'start', { replace: true, focus: !!want });
  if (at === 'code') cooldown(Math.max(0, Math.ceil(((mem.get().again || 0) - Date.now()) / 1000)));
  // already logged in: there is nothing to do here
  if (!MOCK && !err && at === 'start') try { if (localStorage.getItem('bots.me')) { await api('GET', '/me'); if (at === 'start') location.replace(next); } } catch {}
  if (err) alertBox(FROM[err] || 'That didn’t work. Try again.');
})();

// ---- the cove along the foot of the page: a painted scene in 3px cells, with the water moving over it.
// cove-*-map.png says how far out each cell of water is: 1 is the top of the beach, 255 is 14 m offshore.
(() => {
  const cv = $('.cove'); if (!cv) return; const x = cv.getContext('2d'), HERE = $('script[src$="auth.js"]').src;
  const still = matchMedia('(prefers-reduced-motion:reduce)'), sys = matchMedia('(prefers-color-scheme:dark)'), small = matchMedia('(max-width:700px)');
  const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + .5) / 16 - .5);
  const load = (n) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL('cove-' + n + '.png', HERE); });
  let art, w = 0, h = 0, im, px, sea = [], last = 0, seen = true, turn = 0;
  async function pick() {
    const me = ++turn, night = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : sys.matches, k = small.matches ? 'phone' : 'wide';
    const [pic, map] = await Promise.all([load(k + (night ? '-night' : '-day')), load(k + '-map')]); if (me !== turn) return;
    art = { pic, map, night, m: small.matches ? [.085, .29] : [.106, .41] }; lay(true); cv.classList.add('on');
  }
  function lay(force) {
    if (!art) return; const cell = Math.max(3, Math.ceil(document.documentElement.clientWidth / art.pic.width)), W = Math.min(art.pic.width, Math.ceil(document.documentElement.clientWidth / cell)), H = art.pic.height;
    if (!force && W === w && H === h) return; cv.width = w = W; cv.height = h = H; cv.style.width = W * cell + 'px'; cv.style.height = H * cell + 'px';
    const sx = (art.pic.width - W) >> 1; sea = []; x.drawImage(art.map, -sx, 0); let map; try { map = x.getImageData(0, 0, W, H).data; } catch { map = null; }
    x.clearRect(0, 0, W, H); x.drawImage(art.pic, -sx, 0); if (!map) return; im = x.getImageData(0, 0, W, H); px = new Uint32Array(im.data.buffer);
    const N = art.night, mix = (p, c, t) => (255 << 24 | Math.round((p >> 16 & 255) * (1 - t) + c[2] * t) << 16 | Math.round((p >> 8 & 255) * (1 - t) + c[1] * t) << 8 | Math.round((p & 255) * (1 - t) + c[0] * t)) >>> 0;
    const LIT = N ? [112, 176, 222] : [240, 255, 244], DEEP = N ? [4, 14, 32] : [30, 140, 146], WET = N ? [58, 72, 98] : [196, 170, 138], FOAM = N ? [186, 206, 232] : [255, 255, 252], THIN = N ? [64, 98, 132] : [196, 232, 220], MOON = [214, 230, 252];
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { const i = r * W + c, v = map[i * 4]; if (!v || !(px[i] >>> 24)) continue; const s = (v - 1) / 254 * 15 - .95, p = px[i], t = N ? .6 : 1;
      sea.push({ i, s, X: (c - W / 2) * art.m[0], Z: r * art.m[1], d: BY[(r & 3) * 4 + (c & 3)], n: c * 7 + r * 13, k: Math.min(1, Math.max(0, (s - .15) / 1.6)), up: s < 1.6,
        // how much of the moon's path lies on this bit of water: narrow by the beach, wider towards you
        g: N ? Math.exp(-((((c - W / 2) * art.m[0] - 1.2) / (2.6 + Math.max(0, s) * .55)) ** 2)) * Math.min(1, Math.max(0, (s - .3) / 1.2)) : 0, moon: mix(p, MOON, .8), pale: mix(p, MOON, .34), c: [mix(p, DEEP, .17 * t), p, mix(p, LIT, .20 * t), mix(p, LIT, .44 * t), mix(p, LIT, .72 * t)], wet: mix(p, WET, s > 0 ? .8 : .45), thin: mix(p, THIN, .55), foam: mix(p, FOAM, N ? .62 : .94) }); }
    draw(still.matches ? 3 : performance.now() / 1000);
  }
  function draw(t) {
    if (!sea.length) return; const S = Math.sin, B = Math.floor(t * 2.5);
    for (const a of sea) { const { X, Z, s } = a;
      if (a.up) { // a small wave runs up the sand, thins out and slides back
        const e = .12 + .36 * S(t * .62 + X * .10) + .17 * S(t * .97 - X * .27) + .07 * S(X * 1.3 + t * .4) + a.d * .10, out = s + e;
        if (out < 0) { px[a.i] = s > -.55 ? a.wet : a.c[1]; continue; } if (out < .20) { px[a.i] = a.foam; continue; } if (s < .25) { px[a.i] = out < .42 && a.d > .12 ? a.foam : a.thin; continue; } if (out > 1.02 && out < 1.20 && a.d > .05 + .3 * S(X * 2.1 + t)) { px[a.i] = a.c[4]; continue; } }
      // sunlight bent into a net on the seabed
      const u = X * 1.9 + .35 * S(Z * .9 + t * .3), v = Z * 1.55, n1 = S(u + 1.5 * S(v * .8 + t * .75) + t * .35), n2 = S(v * 1.15 + 1.5 * S(u * .72 - t * .62) - t * .28), n3 = S((u + v) * .62 + 1.2 * S(u * .5 - v * .4 + t * .5));
      let q = 1 - Math.min(Math.abs(n1), Math.abs(n2), Math.abs(n3) + .12); q = q * q * q; q = q * q; const l = 1 + a.k * (q * 2.5 - .75) + a.d * .85;
      px[a.i] = a.c[l < 0 ? 0 : l > 3 ? 3 : Math.round(l)];
      // the moon on the water: short bright dashes that come and go on the backs of the ripples
      if (a.g > .04) { const r = .5 + .5 * S(X * 1.9 + 2.2 * S(Z * 2.6 + t * .8) - t * .7 + 1.4 * S(X * .7 - Z * 1.9 + t * .45)), e = r * (.55 + .75 * a.g) + a.d * .16 - (1.12 - a.g * .42); if (e > 0) { px[a.i] = e > .1 ? a.moon : a.pale; continue; } }
      if (q > .9 && Math.imul(a.n + B * 31, 2654435761) >>> 24 > 246) px[a.i] = a.c[4]; }
    x.putImageData(im, 0, 0);
  }
  function frame(now) { if (still.matches) return; requestAnimationFrame(frame); if (!seen || now - last < 100) return; last = now; draw(now / 1000); }
  new ResizeObserver(() => lay()).observe(document.documentElement); new IntersectionObserver((e) => { seen = e[0].isIntersecting; }).observe(cv);
  const again = () => pick().catch(() => {}); addEventListener('bots:theme', (e) => { const p = again(); if (e.detail) e.detail.wait.push(p); }); small.addEventListener('change', again); still.addEventListener('change', () => { draw(3); requestAnimationFrame(frame); }); again(); requestAnimationFrame(frame);
})();
})();
