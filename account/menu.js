// The account, on every page: who is logged in, light or dark, and the menu under their picture.
//
// To give a page the menu, put these in its <head>:
//   <link rel="stylesheet" href="/account/menu.css"><script src="/account/menu.js"></script>
// and this right after its header (the one with id="site"):
//   <script>BotsAccount.header()</script>
//
// Visitors who never logged in cost nothing: no request is made for them. The dashboard and the settings page leave a small
// note in this browser (name and picture, nothing else), which is what tells other pages to show the menu. /me then confirms it.
(function () {
  const HTML = document.documentElement, ROOT = new URL('../', document.currentScript.src).href, C = window.BOTS_CONFIG || {}, ME = 'bots.me', THEME = 'bots.theme';
  const to = (k) => new URL((C.links || {})[k] || k + '/', ROOT).href, API = C.api || '/api/v1';
  const read = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } }, write = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {} };
  const note = () => { try { const m = JSON.parse(read(ME)); return m && m.username ? m : null; } catch (e) { return null; } };
  const PICS = ['tortoise', 'sailboat', 'palm', 'lighthouse', 'balloon', 'tent', 'windmill', 'iceberg'], app = HTML.hasAttribute('data-app');
  const picture = (n) => PICS.indexOf(n) >= 0 ? 'url("' + ROOT + 'account/photos/' + n + '.png")' : 'none';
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
    ['panel', 'Dashboard', '<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>', ''],
    ['panel', 'Add funds', '<rect x="3.5" y="6" width="17" height="13" rx="2.6"/><path d="M3.5 10h17M15.5 14.8h1.5"/>', '#add-funds'],
    ['settings', 'Account settings', '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c.7-3.4 3.4-5.5 7-5.5s6.3 2.1 7 5.5"/>', '']
  ];
  const money = (c) => typeof c === 'number' ? '$' + (Math.round(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';

  function draw() {
    mark();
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
      + ROWS.map(([k, t, d, h]) => '<a href="' + to(k) + h + '"' + (to(k) === here && !h ? ' aria-current="page"' : '') + '>' + ic(d) + t + '</a>').join('')
      + '<hr><button type="button" class="am-o">' + ic('<path d="M10 4.5H6.500a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M15 8l4 4-4 4M19 12H9.500"/>'.replace(/\.500/g, '.5')) + '<span>Log out</span></button></div>';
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
