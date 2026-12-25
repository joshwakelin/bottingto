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

  const ic = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true">' + d + '</svg>';
  const ROWS = [
    ['panel', 'Dashboard', '<path opacity=".46" d="M8.12 17L8.12 7.47L10.81 3L14.83 3C16.86 3 18 4.14 18 6.17L18 13.83C18 15.86 16.86 17 14.83 17zM2.87 16.22L6.88 9.55L6.88 17L5.17 17C4.18 17 3.41 16.73 2.87 16.22zM10.75 7L10.75 8.5L15 8.5L15 7zM10.75 10.5L10.75 12L15 12L15 10.5z"/><path opacity=".407" d="M10.75 10.5L10.75 12L11.9 12L8.12 14.36L8.12 7.47L10.81 3L14.83 3C16.86 3 18 4.14 18 6.17L18 8.19L14.3 10.5zM6.88 15.14L4.1 16.88C3.61 16.75 3.19 16.53 2.87 16.22L6.88 9.55L6.88 15.14zM10.75 7L10.75 8.5L15 8.5L15 7z"/><path d="M2 6.17C2 4.14 3.14 3 5.17 3L6.88 3L6.88 10.22L2.94 16.28C2.33 15.75 2 14.92 2 13.83zM11.57 3L8.12 8.3L8.12 3L11.57 3z"/>'],
    ['add-funds', 'Add funds', '<path opacity=".46" d="M2.52 16.8L8.86 6.25L14.83 6.25C16.86 6.25 18 7.39 18 9.42L18 10.25L13.86 10.25C12.67 10.25 12 10.92 12 12.11L12 12.14C12 13.33 12.67 14 13.86 14L18 14L18 14.83C18 16.86 16.86 18 14.83 18L5.17 18C3.94 18 3.04 17.58 2.52 16.8zM9.61 5L11.22 2.32L11.86 2.12C12.72 1.85 13.41 2.16 13.78 2.97L14.46 4.48C14.62 4.81 14.5 5 14.13 5L9.61 5z"/><path opacity=".407" d="M12 11.94L3.16 17.46C2.91 17.28 2.69 17.06 2.52 16.8L8.86 6.25L14.83 6.25C16.44 6.25 17.49 6.97 17.86 8.28L14.7 10.25L13.86 10.25C12.73 10.25 12.07 10.85 12 11.94zM9.61 5L11.22 2.32L11.86 2.12C12.72 1.85 13.41 2.16 13.78 2.97L14.46 4.48C14.62 4.81 14.5 5 14.13 5L9.61 5z"/><path d="M2 8.2C2 6.95 2.7 6.25 3.95 6.25L9.46 6.25L2.56 16.87C2.19 16.35 2 15.66 2 14.83zM4.2 5C3.18 5 3.15 4.83 4.13 4.52L11.86 2.12C11.97 2.08 12.08 2.06 12.19 2.04L10.27 5z"/>'],
    ['settings', 'Account settings', '<path opacity=".46" d="M3.41 15.33L11.46 1.93C11.57 2.07 11.64 2.26 11.67 2.48L11.81 3.43C11.84 3.65 11.97 3.82 12.18 3.9L12.77 4.15C12.97 4.23 13.19 4.21 13.37 4.07L14.13 3.5C14.62 3.13 15.14 3.17 15.57 3.6L16.4 4.43C16.83 4.86 16.87 5.38 16.5 5.87L15.93 6.63C15.79 6.81 15.77 7.03 15.85 7.23L16.1 7.82C16.18 8.03 16.35 8.16 16.57 8.19L17.52 8.33C18.12 8.41 18.46 8.8 18.46 9.41L18.46 10.59C18.46 11.2 18.12 11.59 17.52 11.67L16.57 11.81C16.35 11.84 16.18 11.97 16.1 12.18L15.85 12.77C15.77 12.97 15.79 13.19 15.93 13.37L16.5 14.13C16.87 14.62 16.83 15.14 16.4 15.57L15.57 16.4C15.14 16.83 14.62 16.87 14.13 16.5L13.37 15.93C13.19 15.79 12.97 15.77 12.77 15.85L12.18 16.1C11.97 16.18 11.84 16.35 11.81 16.57L11.67 17.52C11.59 18.12 11.2 18.46 10.59 18.46L9.41 18.46C8.8 18.46 8.41 18.12 8.33 17.52L8.19 16.57C8.16 16.35 8.03 16.18 7.82 16.1L7.23 15.85C7.03 15.77 6.81 15.79 6.63 15.93L5.87 16.5C5.38 16.87 4.86 16.83 4.43 16.4L3.6 15.57C3.52 15.49 3.46 15.41 3.41 15.33zM7.5 10C7.5 11.38 8.62 12.5 10 12.5C11.38 12.5 12.5 11.38 12.5 10C12.5 8.62 11.38 7.5 10 7.5C8.62 7.5 7.5 8.62 7.5 10z"/><path opacity=".407" d="M17.71 8.37L4.61 16.56C4.55 16.51 4.49 16.46 4.43 16.4L3.6 15.57C3.52 15.49 3.46 15.41 3.41 15.33L11.46 1.93C11.57 2.07 11.64 2.26 11.67 2.48L11.81 3.43C11.84 3.65 11.97 3.82 12.18 3.9L12.77 4.15C12.97 4.23 13.19 4.21 13.37 4.07L14.13 3.5C14.62 3.13 15.14 3.17 15.57 3.6L16.4 4.43C16.83 4.86 16.87 5.38 16.5 5.87L15.93 6.63C15.79 6.81 15.77 7.03 15.85 7.23L16.1 7.82C16.18 8.03 16.35 8.16 16.57 8.19L17.52 8.33C17.59 8.34 17.65 8.35 17.71 8.37zM7.5 10C7.5 11.38 8.62 12.5 10 12.5C11.38 12.5 12.5 11.38 12.5 10C12.5 8.62 11.38 7.5 10 7.5C8.62 7.5 7.5 8.62 7.5 10z"/><path d="M7.82 3.9C8.03 3.82 8.16 3.65 8.19 3.43L8.33 2.48C8.41 1.88 8.8 1.54 9.41 1.54L10.59 1.54C11.2 1.54 11.59 1.88 11.67 2.48L11.71 2.77L7.94 8.58C7.91 8.62 7.89 8.66 7.86 8.7L3.49 15.44C3.17 15.04 3.17 14.57 3.5 14.13L4.07 13.37C4.21 13.19 4.23 12.97 4.15 12.77L3.9 12.18C3.82 11.97 3.65 11.84 3.43 11.81L2.48 11.67C1.88 11.59 1.54 11.2 1.54 10.59L1.54 9.41C1.54 8.8 1.88 8.41 2.48 8.33L3.43 8.19C3.65 8.16 3.82 8.03 3.9 7.82L4.15 7.23C4.23 7.03 4.21 6.81 4.07 6.63L3.5 5.87C3.13 5.38 3.17 4.86 3.6 4.43L4.43 3.6C4.86 3.17 5.38 3.13 5.87 3.5L6.63 4.07C6.81 4.21 7.03 4.23 7.23 4.15z"/>']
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
      + '<hr><button type="button" class="am-o">' + ic('<path opacity=".46" d="M2.52 16.8L7.5 8.51L7.5 9L14.34 9L12.29 6.96L13.71 5.54L18.16 10L13.71 14.46L12.29 13.04L14.34 11L7.5 11L7.5 12.25L11.5 12.25L12.25 13L12.25 14.83C12.25 16.86 11.11 18 9.08 18L5.17 18C3.94 18 3.04 17.58 2.52 16.8zM7.96 7.75L11.09 2.54C11.85 3.07 12.25 3.96 12.25 5.17L12.25 7L11.5 7.75L7.96 7.75z"/><path opacity=".407" d="M11.5 12.25L3.16 17.46C2.91 17.28 2.69 17.06 2.52 16.8L7.5 8.51L7.5 9L14.34 9L12.29 6.96L13.71 5.54L16.99 8.82L13.5 11L7.5 11L7.5 12.25L11.5 12.25L11.5 12.25zM11.09 2.54C11.85 3.07 12.25 3.96 12.25 5.17L12.25 7L11.5 7.75L7.96 7.75L11.09 2.54z"/><path d="M2 5.17C2 3.14 3.14 2 5.17 2L9.08 2C10.19 2 11.04 2.34 11.57 2.99L8.48 7.75L7.5 7.75L7.5 9L7.67 9L2.56 16.87C2.19 16.35 2 15.66 2 14.83z"/>') + '<span>Log out</span></button></div>';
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
