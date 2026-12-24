// The account, on every page: who is logged in, light or dark, and the menu under their picture.
//
// To give a page the menu, put these in its <head>:
//   <link rel="stylesheet" href="/account/menu.css"><script src="/account/menu.js"></script>
// and this right after its header (the one with id="site"):
//   <script>BotsAccount.header()</script>
//
// A button that starts with signing up can go straight to the place itself for somebody who is logged in:
//   <a href="signup/" data-in="panel#buy">
//
// Visitors who never logged in cost nothing: no request is made for them. The dashboard and the account's own pages leave a small
// note in this browser (name and picture, nothing else), which is what tells other pages to show the menu. /me then confirms it.
(function () {
  const HTML = document.documentElement, ROOT = new URL('../', document.currentScript.src).href, C = window.BOTS_CONFIG || {}, ME = 'bots.me', THEME = 'bots.theme';
  const to = (k) => new URL((C.links || {})[k] || k + '/', ROOT).href, API = C.api || '/api/v1';
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const note = () => { try { const m = JSON.parse(read(ME)); return m && m.username ? m : null; } catch (e) { return null; } };
  const PICS = ['tortoise', 'sailboat', 'palm', 'lighthouse', 'balloon', 'tent', 'windmill', 'iceberg'], app = HTML.hasAttribute('data-app');
  const picture = (n) => PICS.indexOf(n) >= 0 ? 'url("' + ROOT + 'account/photos/' + n + '.png?v=2")' : 'none';
  // unlike the dashboard's requests, a 401 here only means nobody is logged in
  const ask = (method, path) => window.BOTS_MOCK ? window.BOTS_MOCK.request(method, path) : fetch(API + path, { method, credentials: 'include', headers: { Accept: 'application/json' } })
    .then((r) => r.ok ? r.json().catch(() => null) : Promise.reject(Object.assign(new Error(''), { status: r.status })));

  // light or dark: a choice made in the settings holds on every page. With none made, the dashboard and the settings are light and
  // the rest of the site follows the device.
  const theme = () => { const t = read(THEME); return t === 'light' || t === 'dark' || t === 'auto' ? t : ''; };
  const paint = () => { const t = theme() || (app ? 'light' : ''); if (t === 'light' || t === 'dark') HTML.dataset.theme = t; else delete HTML.dataset.theme; };
  paint();

  let me = note(), ui = null;
  const mark = () => HTML.classList.toggle('me', !!me || app);
  mark();

  const ic = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const ROWS = [
    ['panel', 'Dashboard', '<path d="M3 6.5c0-.93 0-1.396.122-1.773a2.5 2.5 0 0 1 1.605-1.605C5.104 3 5.57 3 6.5 3s1.396 0 1.773.122a2.5 2.5 0 0 1 1.605 1.605C10 5.104 10 5.57 10 6.5s0 1.396-.122 1.773a2.5 2.5 0 0 1-1.605 1.605C7.896 10 7.43 10 6.5 10s-1.396 0-1.773-.122a2.5 2.5 0 0 1-1.605-1.605C3 7.896 3 7.43 3 6.5Zm11 0c0-.93 0-1.396.122-1.773a2.5 2.5 0 0 1 1.605-1.605C16.104 3 16.57 3 17.5 3s1.396 0 1.773.122a2.5 2.5 0 0 1 1.605 1.605C21 5.104 21 5.57 21 6.5s0 1.396-.122 1.773a2.5 2.5 0 0 1-1.605 1.605C18.896 10 18.43 10 17.5 10s-1.396 0-1.773-.122a2.5 2.5 0 0 1-1.605-1.605C14 7.896 14 7.43 14 6.5Zm-11 11c0-.93 0-1.396.122-1.773a2.5 2.5 0 0 1 1.605-1.605C5.104 14 5.57 14 6.5 14s1.396 0 1.773.122a2.5 2.5 0 0 1 1.605 1.605c.122.377.122.842.122 1.773s0 1.396-.122 1.773a2.5 2.5 0 0 1-1.605 1.605C7.896 21 7.43 21 6.5 21s-1.396 0-1.773-.122a2.5 2.5 0 0 1-1.605-1.605C3 18.896 3 18.43 3 17.5Zm11 0c0-.93 0-1.396.122-1.773a2.5 2.5 0 0 1 1.605-1.605C16.104 14 16.57 14 17.5 14s1.396 0 1.773.122a2.5 2.5 0 0 1 1.605 1.605c.122.377.122.842.122 1.773s0 1.396-.122 1.773a2.5 2.5 0 0 1-1.605 1.605C18.896 21 18.43 21 17.5 21s-1.396 0-1.773-.122a2.5 2.5 0 0 1-1.605-1.605C14 18.896 14 18.43 14 17.5Z"/>'],
    ['add-funds', 'Add funds', '<path d="M10 4h4c3.771 0 5.657 0 6.828 1.172S22 8.229 22 12s0 5.657-1.172 6.828S17.771 20 14 20h-4c-3.771 0-5.657 0-6.828-1.172S2 15.771 2 12s0-5.657 1.172-6.828S6.229 4 10 4M2.5 9h19M14 15h4"/>'],
    ['settings', 'Account settings', '<path d="M20 21a7.53 7.53 0 0 0-7.005-6.934L12 14q-.531.015-1 .038c-3.7.181-6.716 3.268-7 6.962"/><circle cx="12" cy="7" r="4"/>']
  ];
  const money = (c) => typeof c === 'number' ? '$' + (Math.round(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

  function ways() {
    document.querySelectorAll('a[data-in]').forEach((a) => {
      if (!a.dataset.out) a.dataset.out = a.getAttribute('href');
      const [k, at] = a.dataset.in.split('#'); a.setAttribute('href', me ? to(k) + (at ? '#' + at : '') : a.dataset.out);
    });
  }
  document.addEventListener('DOMContentLoaded', ways);
  function draw() {
    mark(); ways();
    if (!ui) return;
    ui.box.hidden = ui.dash.hidden = !me && !app;
    const m = me || {}, bg = picture(m.picture), first = bg === 'none' && m.username ? m.username.charAt(0).toUpperCase() : '';
    ui.box.querySelectorAll('.am-p').forEach((p) => { p.style.backgroundImage = bg; p.textContent = first; });
    ui.b.setAttribute('aria-label', 'Account menu' + (m.username ? ', ' + m.username : ''));
    ui.box.querySelector('b').textContent = m.username || ''; ui.box.querySelector('small').textContent = m.balance_cents == null ? '\u00a0' : 'Balance ' + money(m.balance_cents);
  }
  function open(on, back) {
    if (!ui || ui.b.getAttribute('aria-expanded') === String(on)) return;
    ui.b.setAttribute('aria-expanded', on); ui.m.hidden = !on;
    if (on) { const m = ui.site.querySelector('#menu[aria-expanded=true]'); if (m) m.click(); ui.site.classList.remove('away'); } else if (back) ui.b.focus();
  }

  // Puts the menu where Log in and Sign up are, and hides those two while someone is logged in.
  function header() {
    const site = document.getElementById('site'), acts = site && site.querySelector('.acts');
    if (!acts || ui) return;
    const dash = document.createElement('a'), box = document.createElement('div'), here = location.href.split('#')[0];
    dash.className = 'btn white sm am-d'; dash.href = to('panel');
    dash.innerHTML = 'Dashboard <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
    box.className = 'am';
    box.innerHTML = '<button type="button" class="am-b" aria-expanded="false" aria-controls="am-m"><span class="am-p" aria-hidden="true"></span></button><div class="am-m" id="am-m" role="group" aria-label="Account" hidden>'
      + '<div class="am-h"><span class="am-p" aria-hidden="true"></span><span><b></b><small></small></span></div>'
      + ROWS.map(([k, t, d]) => '<a href="' + to(k) + '"' + (to(k) === here ? ' aria-current="page"' : '') + '>' + ic(d) + t + '</a>').join('')
      + '<hr><button type="button" class="am-o">' + ic('<path d="M15.5 8.04c-.041-1.16-.178-1.885-.636-2.453c-.653-.812-1.77-1.066-4.004-1.576l-1-.228c-3.395-.774-5.092-1.161-6.226-.27C2.5 4.405 2.5 6.126 2.5 9.568v4.864c0 3.442 0 5.164 1.134 6.055s2.83.504 6.225-.27l1.002-.228c2.233-.51 3.35-.764 4.003-1.576c.458-.567.595-1.293.636-2.453m3-6.948s3 2.21 3 3s-3 3-3 3m2.5-3H8.5"/>') + '<span>Log out</span></button></div>';
    const menu = site.querySelector('#menu'); acts.insertBefore(dash, menu); acts.insertBefore(box, menu);
    ui = { site, box, dash, b: box.querySelector('.am-b'), m: box.querySelector('.am-m') };
    draw();
    ui.b.addEventListener('click', () => open(ui.m.hidden));
    ui.m.addEventListener('click', (e) => { if (e.target.closest('a')) open(false); });
    box.addEventListener('focusout', (e) => { if (e.relatedTarget && !box.contains(e.relatedTarget)) open(false); });
    document.addEventListener('pointerdown', (e) => { if (!box.contains(e.target)) open(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ui.m.hidden) open(false, true); });
    addEventListener('scroll', () => { if (!ui.m.hidden && site.classList.contains('away')) open(false); }, { passive: true });
    box.querySelector('.am-o').addEventListener('click', () => {
      const t = box.querySelector('.am-o span'); if (t.dataset.busy) return; t.dataset.busy = 1; t.textContent = 'Logging out\u2026';
      leave().then(() => { open(false); if (app) location.href = C.signIn || to('login'); }, () => { t.textContent = "That didn't work. Try again"; }).then(() => { delete t.dataset.busy; if (!me) t.textContent = 'Log out'; });
    });
    if (me && !app) check();
  }
  const check = () => ask('GET', '/me').then(remember, (e) => { if (e && e.status === 401) forget(); });

  // The dashboard and the settings call these two as they learn who is logged in.
  function remember(m) { if (!m || !m.username) return; me = Object.assign({}, me, m); write(ME, JSON.stringify({ username: m.username, picture: m.picture || '' })); draw(); }
  function forget() { me = null; write(ME, null); try { sessionStorage.removeItem('bots.funds'); } catch (e) {} draw(); }
  const leave = () => ask('POST', '/auth/logout').then(forget, (e) => e && e.status === 401 ? forget() : Promise.reject(e));

  // another tab changed the picture, the theme, or logged out; or this page came back from the back button
  addEventListener('storage', (e) => { if (e.key === THEME) paint(); if (e.key === ME) { const m = note(); me = m && Object.assign({}, me, m); draw(); } });
  addEventListener('pageshow', (e) => { if (!e.persisted) return; paint(); me = note() && Object.assign({}, me, note()); draw(); if (me && ui && !app) check(); });

  window.BotsAccount = { header, remember, forget, leave, picture, PICS, link: to, theme: (t) => { if (t) { write(THEME, t); paint(); if (!theme()) HTML.dataset.theme = t; } return theme(); } };
})();
