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
    ['panel', 'Dashboard', '<path d="M11.02 4.86c0 .35.09.7.26 1c.41.74 1.09 1.01 1.88 1.14c.36.06.73.09 1.1.09c.36 0 .73-.03 1.09-.09c.78-.13 1.46-.41 1.87-1.13c.17-.31.26-.67.26-1.03c0-.35-.09-.7-.26-1c-.41-.74-1.09-1.01-1.88-1.14c-.36-.06-.73-.09-1.1-.09c-.36 0-.73.03-1.09.09c-.78.13-1.46.41-1.87 1.13c-.17.31-.26.67-.26 1.03zM2.5 10c0 1.08.02 2.16.05 3.24l.05 1.16c.05 1.12.23 2.03 1.31 2.6c.48.26 1.04.38 1.59.38c.54 0 1.1-.12 1.59-.38c1.08-.57 1.26-1.48 1.31-2.6l.05-1.16c.03-1.08.05-2.16.05-3.24c0-1.08-.02-2.16-.05-3.24l-.05-1.16c-.05-1.12-.23-2.03-1.31-2.6c-.48-.26-1.04-.38-1.59-.38c-.54 0-1.1.12-1.59.38c-1.08.57-1.26 1.48-1.31 2.6l-.05 1.16c-.03 1.08-.05 2.16-.05 3.24zM11 13.51c0 .69.05 1.64.29 2.27c.47 1.24 1.75 1.61 2.96 1.61c1.21 0 2.5-.38 2.96-1.61c.24-.64.29-1.59.29-2.27c0-.69-.05-1.65-.29-2.29c-.47-1.23-1.74-1.61-2.94-1.61c-1.22-.01-2.51.37-2.98 1.61c-.25.64-.29 1.6-.29 2.29z"/>'],
    ['add-funds', 'Add funds', '<path d="M2.01 12.81c0 .5.03 1.01.08 1.51c.05.43.11.86.25 1.27c.3.87 1 1.55 1.89 1.8c.6.17 1.25.18 1.88.21c1.22.07 2.45.1 3.68.1c1.18 0 2.37-.03 3.56-.09c.64-.04 1.33-.03 1.96-.2c.59-.16 1.17-.51 1.52-1.03c.1-.14.19-.31.19-.48c.01-.57-.87-.5-1.24-.5l-1.56 0c-.46 0-.92 0-1.36-.12c-1.12-.29-1.92-1.32-1.93-2.48c0-1.15.8-2.19 1.92-2.48c.44-.12.89-.12 1.34-.12l1.6 0c.37 0 1.22.06 1.23-.47c.01-.25-.15-.48-.3-.66c-.33-.4-.78-.68-1.27-.84c-.67-.21-1.4-.2-2.1-.24c-1.18-.06-2.37-.09-3.56-.09c-1.23 0-2.46.03-3.69.1c-.63.03-1.28.04-1.88.21c-.88.26-1.58.93-1.87 1.79c-.14.41-.21.84-.26 1.27c-.05.51-.08 1.02-.08 1.54zM14.51 11.53c-.69 0-1.28.57-1.28 1.26c0 .69.57 1.28 1.26 1.28c.69 0 1.28-.57 1.28-1.26c0-.69-.57-1.28-1.26-1.28zM5.59 6.12c.5 0 1-.05 1.49-.07c.91-.03 1.82-.05 2.72-.05c.8 0 1.6.01 2.4.04c.45.02.9.05 1.34.05c.37 0 .65-.11.66-.53c0-.26-.07-.52-.11-.78c-.06-.27-.11-.55-.23-.8c-.33-.76-1.04-1.15-1.85-1.14c-.44 0-.88.04-1.32.08c-.88.07-1.75.17-2.62.31c-.58.08-1.21.16-1.77.33c-.18.05-.35.12-.51.22c-.56.34-.89.97-.89 1.62c0 .5.18.72.69.72z"/>'],
    ['settings', 'Account settings', '<path d="M4.56 12.64c.01.41-.28.72-.48 1.06c-.14.26-.24.55-.24.85c0 .87.72 1.61 1.6 1.61c.3 0 .6-.09.87-.25c.33-.19.63-.47 1.03-.48c.18 0 .35.05.5.14c.53.31.47.95.67 1.45c.12.32.35.6.64.78c.25.16.55.25.84.25c.31 0 .61-.09.87-.25c.29-.19.51-.46.64-.78c.19-.5.13-1.14.65-1.45c.15-.08.32-.13.49-.13c.41-.01.72.28 1.06.48c.26.14.55.24.85.24c.87 0 1.61-.72 1.61-1.6c0-.3-.09-.6-.25-.87c-.19-.33-.47-.63-.48-1.03c0-.18.05-.35.14-.5c.31-.53.95-.47 1.45-.67c.32-.12.6-.35.78-.64c.16-.25.25-.55.25-.84c0-.31-.09-.61-.25-.87c-.19-.29-.46-.51-.78-.64c-.5-.19-1.14-.13-1.45-.65c-.08-.15-.13-.32-.13-.49c-.01-.41.28-.72.48-1.06c.14-.26.24-.55.24-.85c0-.87-.72-1.61-1.6-1.61c-.3 0-.6.09-.87.25c-.33.19-.63.47-1.03.48c-.18 0-.35-.05-.5-.14c-.53-.31-.47-.95-.67-1.45c-.12-.32-.35-.6-.64-.78c-.25-.16-.55-.25-.84-.25c-.31 0-.61.09-.87.25c-.29.19-.51.46-.64.78c-.19.5-.13 1.14-.65 1.45c-.15.08-.32.13-.49.13c-.41.01-.72-.28-1.06-.48c-.26-.14-.55-.24-.85-.24c-.87 0-1.61.72-1.61 1.6c0 .3.09.6.25.87c.19.33.47.63.48 1.03c0 .18-.05.35-.14.5c-.31.53-.95.47-1.45.67c-.32.12-.6.35-.78.64c-.16.25-.25.55-.25.84c0 .31.09.61.25.87c.19.29.46.51.78.64c.5.19 1.14.13 1.45.65c.08.15.13.32.13.49zM10 13.39c-1.86 0-3.39-1.52-3.39-3.39c0-1.86 1.52-3.39 3.39-3.39c1.86 0 3.39 1.52 3.39 3.39c0 1.86-1.52 3.39-3.39 3.39z"/>']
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
    dash.innerHTML = 'Dashboard <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.1 2.8 9.3 7l-4.2 4.2" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    box.className = 'am';
    box.innerHTML = '<button type="button" class="am-b" aria-expanded="false" aria-controls="am-m"><span class="am-p" aria-hidden="true"></span></button><div class="am-m" id="am-m" role="group" aria-label="Account" hidden>'
      + '<div class="am-h"><span class="am-p" aria-hidden="true"></span><span><b></b><small></small></span></div>'
      + ROWS.map(([k, t, d]) => '<a href="' + to(k) + '"' + (to(k) === here ? ' aria-current="page"' : '') + '>' + ic(d) + t + '</a>').join('')
      + '<hr><button type="button" class="am-o">' + ic('<path d="M7.22 9.99c0 .23.06.46.19.66c.41.62 1.16.6 1.81.6l1.52 0c.32 0 .81-.04 1.07.17c.56.45-.12 1.99 1.06 2.82c.28.2.62.31.97.31c.31 0 .62-.09.89-.24c.96-.53 2.75-2.5 3.22-3.49c.13-.26.2-.54.2-.83c0-.28-.07-.55-.2-.81c-.47-.98-2.26-2.96-3.21-3.49c-.28-.15-.58-.24-.9-.24c-.34 0-.68.11-.96.31c-1.19.82-.51 2.36-1.06 2.81c-.27.22-.75.18-1.07.18l-1.54 0c-.64 0-1.39-.01-1.79.6c-.13.18-.2.41-.2.64zM2.2 10.01c0 1.19.02 2.37.07 3.56c.03.66.02 1.51.18 2.14c.4 1.62 1.96 2.07 3.44 2.08c1.4 0 2.92-.41 3.41-1.88c.17-.53.19-1.12.19-1.68c0-.31-.03-.67-.32-.86c-.33-.22-1.09-.17-1.51-.24c-1.51-.27-2.63-1.58-2.63-3.13c0-1.54 1.12-2.86 2.63-3.13c.42-.07 1.18-.02 1.51-.24c.28-.19.32-.55.32-.86c0-.55-.02-1.15-.19-1.67c-.49-1.48-2.01-1.89-3.41-1.89c-1.48.01-3.04.46-3.44 2.07c-.16.64-.15 1.49-.18 2.15c-.05 1.19-.07 2.38-.07 3.58z"/>') + '<span>Log out</span></button></div>';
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
