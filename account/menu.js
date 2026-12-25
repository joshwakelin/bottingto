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
    ['panel', 'Dashboard', '<path d="M10.66 4.75c0 .49.09.99.26 1.45c.28.76.84 1.35 1.62 1.62c.29.1.6.16.91.2c.39.05.78.08 1.18.08c.39 0 .77-.03 1.16-.08c.31-.04.63-.1.93-.2c.77-.27 1.33-.86 1.61-1.63c.17-.46.26-.95.26-1.44c0-.49-.09-.99-.26-1.45c-.28-.76-.84-1.35-1.62-1.62c-.29-.1-.6-.16-.91-.2c-.39-.05-.78-.08-1.18-.08c-.39 0-.77.03-1.16.08c-.31.04-.63.1-.93.2c-.77.27-1.33.86-1.61 1.63c-.17.46-.26.95-.26 1.44zM1.4 9.53l0 .94c.01 1.23.03 2.45.06 3.68c.01.35.03.7.04 1.06c.02.38.03.76.12 1.13c.08.38.24.74.48 1.05c.74.97 1.99 1.2 3.15 1.2c1.15 0 2.41-.22 3.15-1.2c.23-.31.4-.67.48-1.05c.09-.37.1-.75.12-1.13l.04-1.08c.03-1.22.05-2.44.06-3.66l0-.94c-.01-1.23-.03-2.45-.06-3.68c-.01-.35-.03-.7-.04-1.06c-.02-.38-.03-.76-.12-1.13c-.08-.38-.24-.74-.48-1.05c-.74-.97-1.99-1.2-3.15-1.2c-1.15 0-2.41.22-3.15 1.2c-.23.31-.4.67-.48 1.05c-.09.37-.1.75-.12 1.13l-.04 1.08c-.03 1.22-.05 2.44-.06 3.66zM10.66 14.13c0 .43.02.86.06 1.29c.04.4.09.8.22 1.18c.24.73.79 1.33 1.5 1.63c.65.28 1.49.36 2.19.36c.7 0 1.52-.08 2.17-.35c.72-.3 1.26-.9 1.51-1.64c.13-.37.18-.77.22-1.17c.04-.44.06-.88.06-1.32c0-.43-.02-.86-.06-1.29c-.04-.4-.09-.8-.22-1.18c-.25-.73-.8-1.33-1.51-1.63c-.65-.27-1.47-.35-2.17-.35c-.7 0-1.52.08-2.17.35c-.72.3-1.28.9-1.53 1.64c-.12.38-.17.78-.21 1.18c-.04.43-.06.86-.06 1.3z"/>'],
    ['add-funds', 'Add funds', '<path d="M1.4 12.45c0 .64.03 1.28.09 1.92c.04.52.09 1.05.24 1.55c.31 1.08 1.16 1.94 2.24 2.25c.62.18 1.32.19 1.96.22c1.32.07 2.65.11 3.98.11c1.23 0 2.47-.03 3.7-.09c.31-.02.62-.03.94-.06c.46-.03.93-.06 1.37-.21c.92-.29 1.68-1 2.04-1.89c.1-.25.18-.51.18-.78c.01-.84-.88-.76-1.48-.77l-1.58 0c-.43 0-.88.01-1.3-.1c-.99-.25-1.69-1.13-1.69-2.15c0-1.02.7-1.89 1.67-2.15c.41-.1.83-.1 1.25-.1l1.72 0c.58 0 1.41.05 1.41-.75c0-.42-.18-.87-.39-1.22c-.37-.64-.96-1.14-1.64-1.41c-.53-.2-1.1-.25-1.66-.28l-1.04-.06c-1.17-.05-2.34-.08-3.5-.08c-1.33 0-2.66.04-3.98.11c-.65.03-1.34.04-1.96.22c-1.08.31-1.93 1.17-2.24 2.25c-.15.5-.2 1.03-.24 1.55c-.06.64-.09 1.28-.09 1.92zM4.87 5.16c.23 0 .47-.02.7-.04c.36-.02.72-.04 1.08-.05c1.08-.05 2.17-.07 3.26-.07c.94 0 1.88.02 2.82.05c.31.01.62.03.94.04c.2.01.41.03.62.03c.43 0 .77-.15.77-.64c.01-.26-.06-.53-.11-.79c-.05-.29-.12-.58-.24-.86c-.39-.88-1.23-1.36-2.17-1.36c-.49 0-.99.05-1.48.09c-.96.09-1.91.2-2.86.33c-.48.07-.96.15-1.44.23c-.32.05-.64.1-.94.19c-.2.05-.4.13-.57.23c-.67.37-1.15 1.11-1.15 1.88c-.01.52.27.74.77.74z"/>'],
    ['settings', 'Account settings', '<path d="M3.84 12.95c0 .36-.2.67-.34.99c-.11.27-.18.55-.18.84c0 1.04.86 1.9 1.91 1.9c.3 0 .58-.08.85-.19c.31-.14.62-.33.96-.33c.17 0 .33.04.48.12c.5.28.55.9.8 1.36c.17.33.43.6.75.77c.28.16.6.24.92.25c.33 0 .65-.09.94-.24c.32-.19.59-.46.76-.79c.25-.46.3-1.07.79-1.35c.14-.08.3-.12.46-.12c.37 0 .68.2 1.01.34c.26.11.54.18.82.18c1.04 0 1.9-.85 1.91-1.9c0-.3-.07-.58-.19-.85c-.14-.32-.33-.63-.33-.98c0-.17.04-.33.13-.48c.28-.49.89-.54 1.35-.78c.32-.18.6-.44.78-.77c.15-.28.24-.6.24-.92c0-.32-.09-.64-.24-.92c-.18-.32-.45-.59-.78-.77c-.46-.24-1.07-.29-1.35-.78c-.09-.15-.13-.31-.13-.48c0-.36.2-.67.34-.99c.11-.27.18-.55.18-.84c0-1.04-.86-1.9-1.91-1.9c-.3 0-.58.08-.85.19c-.31.14-.62.33-.96.33c-.17 0-.33-.04-.48-.12c-.5-.28-.55-.9-.8-1.36c-.17-.33-.43-.6-.75-.77c-.28-.16-.6-.24-.92-.25c-.33 0-.65.09-.94.24c-.32.19-.59.46-.76.79c-.25.46-.3 1.07-.79 1.35c-.14.08-.3.12-.46.12c-.37 0-.68-.2-1.01-.34c-.26-.11-.54-.18-.82-.18c-1.04 0-1.9.85-1.91 1.9c0 .3.07.58.19.85c.14.32.33.63.33.98c0 .17-.04.33-.13.48c-.28.49-.89.54-1.35.78c-.32.18-.6.44-.78.77c-.15.28-.24.6-.24.92c0 .32.09.64.24.92c.18.32.45.59.78.77c.46.24 1.07.29 1.35.78c.09.15.13.31.13.48zM10.01 12.69c-1.48 0-2.69-1.21-2.7-2.68c0-1.48 1.21-2.69 2.68-2.7c1.48 0 2.69 1.21 2.7 2.68c0 1.48-1.21 2.69-2.68 2.7z"/>']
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
      + '<hr><button type="button" class="am-o">' + ic('<path d="M6.96 9.99c0 .26.08.52.22.74c.44.67 1.2.67 1.91.67l1.58 0c.34 0 .86-.03 1.13.19c.6.5-.17 2.18 1.15 3.11c.32.23.7.35 1.1.36c.35 0 .68-.1.99-.27c.37-.22.7-.51 1.01-.8c.69-.64 1.32-1.33 1.9-2.06c.24-.32.5-.65.68-1.01c.14-.29.23-.6.23-.92c-.01-.32-.09-.63-.23-.91c-.17-.36-.43-.69-.67-1c-.58-.75-1.22-1.44-1.91-2.08c-.32-.29-.64-.59-1.02-.8c-.29-.17-.63-.26-.97-.27c-.39 0-.78.12-1.1.35c-1.33.93-.56 2.59-1.15 3.11c-.26.23-.79.2-1.12.2l-1.6 0c-.71 0-1.48 0-1.91.67c-.14.21-.22.47-.22.72zM1.4 9.99c0 1.36.03 2.72.08 4.08c.01.34.03.67.04 1c.02.38.04.76.13 1.13c.1.41.28.79.54 1.12c.65.83 1.52 1.08 2.52 1.19c.45.06.89.08 1.34.08c.45 0 .89-.02 1.34-.08c.99-.11 1.85-.35 2.5-1.16c.25-.32.43-.68.54-1.07c.11-.43.13-.88.15-1.33c.02-.3.04-.61.03-.92c0-.37-.04-.78-.38-1c-.28-.18-.65-.17-.97-.18c-.4 0-.81.01-1.21-.04c-.79-.09-1.51-.47-1.99-1.1c-.37-.49-.58-1.1-.58-1.71c0-.62.21-1.23.58-1.71c.49-.63 1.21-1.01 1.99-1.1c.4-.05.81-.04 1.22-.04c.32-.01.68 0 .96-.18c.34-.22.38-.64.38-1.01c0-.3-.01-.6-.03-.9c-.02-.45-.04-.91-.15-1.34c-.11-.39-.29-.75-.53-1.06c-.66-.82-1.52-1.06-2.52-1.17c-.44-.06-.89-.08-1.34-.08c-.44 0-.89.02-1.33.08c-1 .12-1.86.36-2.51 1.18c-.26.33-.44.71-.54 1.12c-.1.37-.12.76-.14 1.14c-.01.34-.03.67-.04 1c-.05 1.36-.08 2.71-.08 4.06z"/>') + '<span>Log out</span></button></div>';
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
