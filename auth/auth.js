// Sign-up and login. Each page is a set of steps in its own HTML; this file moves between them
// and talks to the API in panel/API.md ("Signing up and logging in"). It holds no accounts of its own.
(() => {
const CONFIG = Object.assign({ api: '/api/v1', panel: '../panel/', login: '../login/', signup: '../signup/' }, window.BOTS_CONFIG || {});
const MOCK = window.BOTS_MOCK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const flow = document.body.dataset.flow, steps = Object.fromEntries($$('[data-step]').map((s) => [s.dataset.step, s]));
const Q = new URLSearchParams(location.search), KEY = 'bots.' + flow;
const mem = { get() { try { return JSON.parse(sessionStorage.getItem(KEY)) || {}; } catch { return {}; } }, set(v) { try { sessionStorage.setItem(KEY, JSON.stringify({ ...mem.get(), ...v })); } catch {} }, clear() { try { sessionStorage.removeItem(KEY); } catch {} } };

// where to go afterwards: only ever a page on this site
const next = (() => { const n = Q.get('next'); if (!n) return CONFIG.panel; try { const u = new URL(n, location.origin); return /^\/(?![/\\])/.test(n) && u.origin === location.origin ? u.pathname + u.search + u.hash : CONFIG.panel; } catch { return CONFIG.panel; } })();

class ApiError extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
async function api(method, path, body) {
  if (MOCK) return MOCK.request(method, path, body);
  let r;
  try { r = await fetch(CONFIG.api + path, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch { throw new ApiError(0, 'offline', "Couldn't reach bots.sc. Check your connection and try again."); }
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
  at = name; document.title = steps[name].dataset.title + ' · bots.sc';
  const url = location.pathname + (Q.get('next') ? '?next=' + encodeURIComponent(Q.get('next')) : '') + (name === 'start' ? '' : '#' + name);
  try { if (replace) history.replaceState({ step: name }, '', url); else if (push) history.pushState({ step: name }, '', url); } catch {} // some in-app browsers refuse
  $$('[data-email]').forEach((b) => { b.textContent = mem.get().email || 'your email'; });
  if (focus) { const i = $('input:not([type=hidden])', steps[name]); (i && matchMedia('(pointer:fine)').matches ? i : $('h1', steps[name])).focus({ preventScroll: true }); scrollTo(0, 0); }
}
function alertBox(text) { const a = $('.alert'); a.hidden = !text; a.textContent = text || ''; }
// a step is only open once the ones before it are done
const allowed = (s) => s === 'code' ? !!mem.get().email : s === 'finish' || s === 'password' ? !!mem.get().verified : !!steps[s];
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
function cooldown(s) { wait = s; clearInterval(tick); const b = $('#resend'), draw = () => { b.disabled = wait > 0; b.textContent = wait > 0 ? `Resend code in ${wait}s` : 'Resend code'; }; draw(); tick = setInterval(() => { wait--; draw(); if (wait <= 0) clearInterval(tick); }, 1000); }
async function send(email) { const r = await api('POST', '/auth/code', { email, intent: flow === 'signup' ? 'signup' : 'reset' }); mem.set({ email, verified: false }); cooldown(r.resend_in || 30); }
submit('f-email', async () => {
  const i = $('#email'), v = i.value.trim();
  if (!MAIL.test(v)) stop(i, v ? "That doesn't look like an email address." : 'Enter your email address.');
  await send(v); $('#code').value = ''; note($('#code')); show('code');
});
const resend = $('#resend');
if (resend) resend.addEventListener('click', async () => { try { resend.disabled = true; await send(mem.get().email); note($('#code'), 'New code sent.', 'ok'); } catch (e) { resend.disabled = false; alertBox(say(e)); } });
const code = $('#code');
if (code) code.addEventListener('input', () => { const v = code.value.replace(/\D/g, '').slice(0, 6); if (v !== code.value) code.value = v; if (v.length === 6) $('#f-code').requestSubmit(); });
submit('f-code', async () => {
  if (code.value.length < 6) stop(code, 'Enter the 6 numbers from the email.');
  let r; try { r = await api('POST', '/auth/verify', { email: mem.get().email, code: code.value, intent: flow === 'signup' ? 'signup' : 'reset' }); }
  catch (e) { if (e.status && e.status < 500 && e.status !== 429) { code.value = ''; stop(code, e.message || "That code isn't right. Check it and try again."); } throw e; }
  opened(r);
});
// the email is theirs. A new address goes on to pick a username; one that already has an account is let straight in
function opened(r) {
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
  try { await api('POST', '/auth/login', { login: l.value.trim(), password: p.value }); }
  catch (e) { if (e.status === 401 || e.status === 403) { p.select(); stop(p, e.message || "That email or username and password don't match."); } throw e; }
  done();
});
submit('f-password', async () => { const p = $('#new-password'); strong(p); await api('POST', '/auth/password', { password: p.value }); done(); });
function done() { mem.clear(); location.href = next; }

// ---- Discord and Google leave for the API, which sends them back here or on to the dashboard
$$('[data-oauth]').forEach((a) => { a.href = CONFIG.api + '/auth/' + a.dataset.oauth + '?intent=' + flow + '&next=' + encodeURIComponent(next === CONFIG.panel ? '/panel/' : next); if (MOCK && MOCK.oauth) a.addEventListener('click', (e) => { e.preventDefault(); MOCK.oauth(a.dataset.oauth, flow).then((r) => r.logged_in ? done() : flow === 'signup' ? opened(r) : (location.href = CONFIG.signup + '?step=username')); }); });
$$('[data-link]').forEach((a) => { a.href = CONFIG[a.dataset.link] + (Q.get('next') ? '?next=' + encodeURIComponent(Q.get('next')) : ''); });
const FROM = { access_denied: 'That was cancelled. Pick a way to continue.', no_account: "There's no account for that yet. Sign up first.", email_in_use: 'That email already has an account. Log in the way you did last time.', expired: 'That link has expired. Enter your email and we’ll send a new one.' };

(async () => {
  const token = Q.get('token'), err = Q.get('error'), want = Q.get('step') === 'username' ? 'finish' : location.hash.slice(1);
  if (token) { // opened from the email: take the token out of the address bar before anything else
    history.replaceState(null, '', location.pathname); alertBox();
    try { opened(await api('POST', '/auth/verify', { token })); } catch (e) { show(flow === 'signup' ? 'email' : 'forgot', { replace: true }); alertBox(e.status === 0 ? say(e) : FROM.expired); }
  } else if (want === 'finish' && steps.finish) {
    try { opened(await api('GET', '/auth/pending')); } catch { mem.clear(); show('start', { replace: true, focus: false }); }
  } else show(allowed(want) && want ? want : 'start', { replace: true, focus: !!want });
  if (at === 'code') cooldown(0);
  if (err) alertBox(FROM[err] || 'That didn’t work. Try again.');
})();

// ---- the meadow: blades of pixel grass in 3px cells, leaning in a slow wind
(() => {
  const cv = $('.grass'); if (!cv) return; const x = cv.getContext('2d'), CELL = 3, still = matchMedia('(prefers-reduced-motion:reduce)'), dark = matchMedia('(prefers-color-scheme:dark)');
  const DAY = [[190, 218, 122], [140, 188, 84], [98, 160, 62], [66, 131, 50], [40, 102, 42], [24, 74, 36], [14, 52, 30]], NIGHT = [[62, 128, 98], [40, 98, 74], [27, 74, 56], [18, 55, 43], [12, 40, 32], [8, 28, 24], [6, 19, 18]];
  const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  let w = 0, h = 0, im, B = [], last = 0, seen = true;
  const rnd = (() => { let s = 7; return () => { s = Math.imul(s ^ (s >>> 15), 2246822519) + 1013904223 | 0; return ((s ^ (s >>> 13)) >>> 0) / 4294967296; }; })();
  function lay() { const W = Math.ceil(cv.clientWidth / CELL), H = Math.round(cv.clientHeight / CELL); if (W === w && H === h) return; cv.width = w = W; cv.height = h = H; im = x.createImageData(w, h); B = [];
    for (let k = 0; k < 4; k++) { const n = Math.round(w * (k === 0 ? .62 : .8)); for (let i = 0; i < n; i++) { const c = (i + rnd()) / n * (w + 16) - 8, clump = .5 + .5 * Math.sin(c * .11 + k * 2.1) * Math.sin(c * .037 + k); B.push([c, h * (.60 - k * .17) * (.42 + .62 * rnd() * (.5 + clump)) + 3, h + 1 - (3 - k) * h * .13, (rnd() - .45) * 5, k, rnd()]); } } }
  function draw(t) { const P = dark.matches && document.documentElement.dataset.theme !== 'light' || document.documentElement.dataset.theme === 'dark' ? NIGHT : DAY, D = im.data; D.fill(0);
    const top = new Float32Array(w).fill(h);
    for (const [c, H, base, lean, k, r] of B) { const wind = Math.sin(c * .045 - t * .9 + k * .5) + .45 * Math.sin(c * .13 - t * 1.7), n = Math.ceil(H), bend = lean + wind * (.7 + H * .055);
      for (let j = 0; j < n; j++) { const u = j / n, X = Math.round(c + bend * u * u), Y = Math.round(base - j); if (X < 0 || X >= w || Y < 0 || Y >= h) continue;
        const s = 3.1 + (k - 1.5) * .75 - u * 2.9 + r * 1.3 - wind * u * .28 + (BY[(Y & 3) * 4 + (X & 3)] / 16 - .5) * .9, q = P[s < 0 ? 0 : s > 6 ? 6 : Math.round(s)], p = (Y * w + X) * 4; D[p] = q[0]; D[p + 1] = q[1]; D[p + 2] = q[2]; D[p + 3] = 255; if (Y < top[X]) top[X] = Y; if (u < .55 && X + 1 < w) { D[p + 4] = q[0]; D[p + 5] = q[1]; D[p + 6] = q[2]; D[p + 7] = 255; } } }
    // no daylight between the roots
    for (let c = 0; c < w; c++) for (let r = Math.round(h * .62); r < h; r++) { const p = (r * w + c) * 4; if (!D[p + 3]) { const q = P[5]; D[p] = q[0]; D[p + 1] = q[1]; D[p + 2] = q[2]; D[p + 3] = 255; } }
    x.putImageData(im, 0, 0); }
  const again = () => { lay(); draw(still.matches ? 0 : performance.now() / 1000); };
  function frame(now) { if (!still.matches) requestAnimationFrame(frame); if (!seen || now - last < 110) return; last = now; draw(now / 1000); }
  new ResizeObserver(again).observe(cv); dark.addEventListener('change', again); still.addEventListener('change', () => { again(); if (!still.matches) requestAnimationFrame(frame); });
  new IntersectionObserver((e) => { seen = e[0].isIntersecting; }).observe(cv); again(); if (!still.matches) requestAnimationFrame(frame);
})();
})();
