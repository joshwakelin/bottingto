// The account, on every page: who is logged in, light or dark, and the menu under their picture.
//
// To give a page the menu, put these in its <head>:
//   <link rel="stylesheet" href="/account/bar.css"><link rel="stylesheet" href="/account/menu.css"><script src="/account/menu.js"></script>
// and this right after its header (the one with id="site"):
//   <script>BotsAccount.header()</script>
// The switch between light and dark comes with the header. A page without that header puts <theme-switch></theme-switch> where it wants it.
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
  const app = HTML.hasAttribute('data-app');
  // everybody has the same picture for now, whatever the account says
  const picture = () => 'url("' + ROOT + 'account/photos/default.svg")';
  // and so does every account we sell that has none of its own: Roblox's plain head, or the one people have on the other platforms
  // and the ones for an account that isn't named: blurred before they were put here. Roblox's is its plain head, the rest are photos
  // of nobody we sell (Unsplash), seen from behind or of a pet. How many there are is HIDDEN
  const HIDDEN = 12, hidden = (platform, n) => ROOT + 'account/photos/hidden/' + (platform === 'roblox' ? 'roblox' : (n % HIDDEN) + 1) + '.webp';
  const face = (platform) => ROOT + 'account/photos/' + (platform === 'roblox' ? 'roblox.webp' : 'default.svg');
  // unlike the dashboard's requests, a 401 here only means nobody is logged in
  const ask = (method, path) => window.BOTS_MOCK ? window.BOTS_MOCK.request(method, path) : fetch(API + path, { method, credentials: 'include', headers: { Accept: 'application/json' } })
    .then((r) => r.ok ? r.json().catch(() => null) : Promise.reject(Object.assign(new Error(''), { status: r.status })));

  // light or dark: one choice, and every page has it. Until somebody makes one, every page is light, whatever their device prefers.
  // 'auto' follows the device.
  const sys = matchMedia('(prefers-color-scheme:dark)'); let kept = '', now = null; // kept: the choice, in a browser that won't store one. now: the latest change under way
  const theme = () => { const t = read(THEME) || kept; return t === 'light' || t === 'dark' || t === 'auto' ? t : ''; };
  const dark = () => (HTML.dataset.theme || (sys.matches ? 'dark' : 'light')) === 'dark';
  const paint = () => {
    const t = theme() || 'light', set = t !== 'auto'; if (set) HTML.dataset.theme = t; else delete HTML.dataset.theme;
    // the browser's own bar, on the pages that colour it for each theme
    document.querySelectorAll('meta[name=theme-color][media]').forEach((m) => { if (!m.dataset.own) m.dataset.own = m.media; m.media = !set ? m.dataset.own : m.dataset.own.includes(t) ? 'all' : 'not all'; });
    document.querySelectorAll('theme-switch').forEach(show);
    const wait = []; dispatchEvent(new CustomEvent('bots:theme', { detail: { wait } })); return wait; // wait: what a page still has to load for it
  };
  // The whole page blends from one to the other as a single picture, while the switch that was pressed slides over. The pieces' own fades are off
  // meanwhile, or each would go at its own speed. It changes at once in a browser that can't blend, and for people who asked for less motion.
  const FLIP = '*,*::before,*::after{transition:none!important}::view-transition{pointer-events:none}'
    + '::view-transition-old(root),::view-transition-new(root){animation-duration:.45s;animation-timing-function:cubic-bezier(.4,0,.2,1)}'
    + '::view-transition-group(theme-switch){animation:none}::view-transition-old(theme-switch){display:none}::view-transition-new(theme-switch){animation:none}';
  const choose = (t, by) => {
    const was = dark(), css = document.createElement('style'); css.textContent = FLIP; document.head.append(css); kept = t; write(THEME, t);
    const flip = () => { const wait = paint(); getComputedStyle(document.body).color; return wait; }, done = () => { css.remove(); if (by && now === css) by.style.viewTransitionName = ''; };
    now = css;
    if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion:reduce)').matches || was === (t === 'auto' ? sys.matches : t === 'dark')) { flip(); requestAnimationFrame(() => requestAnimationFrame(done)); return; }
    if (by) by.style.viewTransitionName = 'theme-switch';
    const v = document.startViewTransition(() => Promise.race([Promise.allSettled(flip()), new Promise((ok) => setTimeout(ok, 400))]));
    v.ready.catch(() => {}); v.updateCallbackDone.catch(() => {}); v.finished.then(done, done);
  };

  // <theme-switch></theme-switch>: the switch between light and dark, wherever a page puts one. One press, anywhere on it, turns it over.
  // It draws itself in a shadow root, so it is the same on every page, and takes light or dark from where it stands.
  // "Match my device" is in the settings.
  const SWITCH = `<style>
:host{display:inline-flex;flex:none;vertical-align:middle}:host([hidden]){display:none}
button{position:relative;display:grid;grid-template-columns:var(--k,28px) var(--k,28px);place-items:center;box-sizing:border-box;width:calc(2*var(--k,28px) + 6px);height:calc(var(--k,28px) + 6px);margin:0;padding:3px;border:0;border-radius:99px;background:light-dark(#e6e6ea,#1a1d26);box-shadow:inset 0 0 0 1px light-dark(rgba(0,0,0,.06),rgba(255,255,255,.1));color:light-dark(#141416,#eef0f4);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background-color .45s cubic-bezier(.4,0,.2,1)}
button::after{content:"";position:absolute;inset:-5px}
button:focus-visible{outline:2px solid var(--focus,currentColor);outline-offset:2px}
i{position:absolute;top:3px;left:3px;width:var(--k,28px);height:var(--k,28px);border-radius:50%;background:linear-gradient(180deg,light-dark(#fff,#4a5061),light-dark(#f6f6f7,#343947));box-shadow:0 1px 2px light-dark(rgba(0,0,0,.18),rgba(0,0,0,.5)),0 0 0 .5px light-dark(rgba(0,0,0,.12),rgba(255,255,255,.14));transition:transform .28s cubic-bezier(.3,.8,.25,1)}
svg{position:relative;width:16px;height:16px;fill:currentColor;transition:transform .4s cubic-bezier(.3,.8,.25,1),opacity .2s}
[aria-checked=true] i{transform:translateX(var(--k,28px))}
[aria-checked=true] .sun{opacity:.55;transform:rotate(-90deg) scale(.88)}[aria-checked=false] .moon{opacity:.55;transform:rotate(35deg) scale(.88)}
button:hover svg{opacity:1}
@media (prefers-reduced-motion:reduce){button,i,svg{transition:none}}
@media (forced-colors:active){button{border:1px solid ButtonText;padding:2px}i{top:2px;left:2px;background:Highlight;forced-color-adjust:none}svg{fill:ButtonText}}
</style><button type="button" role="switch" aria-label="Dark mode"><i></i><svg class="sun" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5.85C12.29 5.85 14.15 7.71 14.15 10C14.15 12.29 12.29 14.15 10 14.15C7.71 14.15 5.85 12.29 5.85 10C5.85 7.71 7.71 5.85 10 5.85zM10 4.65C9.01 4.65 8.4 4.2 8.4 3.53C8.4 2.75 9.2 1.15 10 1.15C10.8 1.15 11.6 2.75 11.6 3.53C11.6 4.2 10.99 4.65 10 4.65zM13.78 6.22C13.08 5.52 12.97 4.77 13.44 4.29C14 3.74 15.69 3.18 16.26 3.74C16.82 4.31 16.26 6 15.71 6.56C15.23 7.03 14.48 6.92 13.78 6.22zM15.35 10C15.35 9.01 15.8 8.4 16.47 8.4C17.25 8.4 18.85 9.2 18.85 10C18.85 10.8 17.25 11.6 16.47 11.6C15.8 11.6 15.35 10.99 15.35 10zM13.78 13.78C14.48 13.08 15.23 12.97 15.71 13.44C16.26 14 16.82 15.69 16.26 16.26C15.69 16.82 14 16.26 13.44 15.71C12.97 15.23 13.08 14.48 13.78 13.78zM10 15.35C10.99 15.35 11.6 15.8 11.6 16.47C11.6 17.25 10.8 18.85 10 18.85C9.2 18.85 8.4 17.25 8.4 16.47C8.4 15.8 9.01 15.35 10 15.35zM6.22 13.78C6.92 14.48 7.03 15.23 6.56 15.71C6 16.26 4.31 16.82 3.74 16.26C3.18 15.69 3.74 14 4.29 13.44C4.77 12.97 5.52 13.08 6.22 13.78zM4.65 10C4.65 10.99 4.2 11.6 3.53 11.6C2.75 11.6 1.15 10.8 1.15 10C1.15 9.2 2.75 8.4 3.53 8.4C4.2 8.4 4.65 9.01 4.65 10zM6.22 6.22C5.52 6.92 4.77 7.03 4.29 6.56C3.74 6 3.18 4.31 3.74 3.74C4.31 3.18 6 3.74 6.56 4.29C7.03 4.77 6.92 5.52 6.22 6.22z"/></svg><svg class="moon" viewBox="0 0 20 20" aria-hidden="true"><path d="M16.9 12.2A7.6 7.6 0 1 1 7.8 3.1a6.4 6.4 0 0 0 9.1 9.1z" stroke="currentColor" stroke-width="1.1" stroke-linejoin="round"/></svg></button>`;
  const show = (el) => { const b = el.shadowRoot && el.shadowRoot.querySelector('button'); if (b) { b.setAttribute('aria-checked', dark()); b.title = dark() ? 'Switch to light' : 'Switch to dark'; } };
  if (window.customElements && !customElements.get('theme-switch')) customElements.define('theme-switch', class extends HTMLElement {
    connectedCallback() {
      if (!this.shadowRoot) { this.attachShadow({ mode: 'open' }).innerHTML = SWITCH; this.shadowRoot.querySelector('button').addEventListener('click', () => choose(dark() ? 'light' : 'dark', this)); }
      show(this);
    }
  });
  paint(); sys.addEventListener('change', paint);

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
    const m = me || {};
    ui.box.querySelectorAll('.am-p').forEach((p) => { p.style.backgroundImage = picture(); });
    ui.b.setAttribute('aria-label', 'Account menu' + (m.username ? ', ' + m.username : ''));
    ui.box.querySelector('b').textContent = m.username || ''; ui.box.querySelector('small').textContent = m.balance_cents == null ? '\u00a0' : 'Balance ' + money(m.balance_cents);
  }
  function open(on, back) {
    if (!ui || ui.b.getAttribute('aria-expanded') === String(on)) return;
    ui.b.setAttribute('aria-expanded', on); ui.m.hidden = !on;
    if (on) { const m = ui.site.querySelector('#menu[aria-expanded=true]'); if (m) m.click(); ui.site.classList.remove('away'); } else if (back) ui.b.focus();
  }

  // The bar itself. Over a picture (the homepage's, or an element .ph) it is clear, then a band of the picture's colour, then the page's own.
  // It leaves on the way down and is back on the way up, once somebody has clearly gone that way: a thumb that wobbles doesn't move it.
  // A press on a link to a place on the same page keeps it there for the arrival. data-stay: it never leaves.
  function bar(site, menu, links) {
    if (!menu || !links) return;
    // the picture comes after the bar on the page, so it is looked up when it is needed
    const pic = () => document.getElementById('hero') || (site.hasAttribute('data-over') && document.querySelector('.ph')), stay = site.hasAttribute('data-stay'), DOWN = 56, UP = 28;
    const isOpen = () => site.classList.contains('open');
    const set = (on, back) => { if (on === isOpen()) return; menu.setAttribute('aria-expanded', on); menu.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); site.classList.toggle('open', on); if (on) { site.classList.remove('away'); links.scrollTop = 0; } else if (back) menu.focus(); };
    [...links.children].forEach((e, i) => e.style.setProperty('--i', i));
    menu.addEventListener('click', () => set(!isOpen()));
    links.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) set(false, true); });
    // a press beside the sheet: on the dimmed page, which is the bar's own, or on anything that isn't the bar
    document.addEventListener('pointerdown', (e) => { if (isOpen() && (e.target === site || !site.contains(e.target))) set(false); });
    site.addEventListener('focusout', (e) => { if (isOpen() && e.relatedTarget && !site.contains(e.relatedTarget)) set(false); });
    matchMedia('(min-width:901px)').addEventListener('change', (e) => { if (e.matches) set(false); });
    // the page holds still under the open sheet; the sheet itself scrolls where it is taller than the screen
    const still = (e) => { if (isOpen() && !(links.contains(e.target) && links.scrollHeight > links.clientHeight)) e.preventDefault(); };
    site.addEventListener('wheel', still, { passive: false }); site.addEventListener('touchmove', still, { passive: false });
    // turn: the furthest it has gone the other way since it last came or went
    let turn = scrollY, wait = false, jump = 0;
    const where = () => Math.min(Math.max(0, scrollY), Math.max(0, HTML.scrollHeight - innerHeight));
    const upd = () => {
      wait = false; const over = pic(), y = where(), h = over ? over.offsetHeight - site.offsetHeight : 0, away = site.classList.contains('away');
      if (over) { site.classList.toggle('solid', y > 8); site.classList.toggle('page', y > h - 48); }
      if (stay) return;
      if (jump || isOpen() || y <= Math.max(120, h * .6)) { site.classList.remove('away'); turn = y; return; }
      turn = away ? Math.max(turn, y) : Math.min(turn, y);
      if (away ? turn - y > UP : y - turn > DOWN && !site.querySelector(':focus-visible')) { site.classList.toggle('away', !away); turn = y; }
    };
    const land = () => { jump = 0; turn = where(); }, go = (ms) => { clearTimeout(jump); jump = setTimeout(land, ms); };
    addEventListener('scroll', () => { if (jump) go(180); if (!wait) { wait = true; requestAnimationFrame(upd); } }, { passive: true });
    addEventListener('resize', upd); document.addEventListener('DOMContentLoaded', upd);
    document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href*="#"]'); if (a && a.hash.length > 1 && a.pathname === location.pathname && a.host === location.host) go(700); }, true);
    addEventListener('hashchange', () => go(400)); if (location.hash.length > 1) go(1200);
    site.addEventListener('focusin', () => site.classList.remove('away'));
    upd();
  }

  // Puts the menu where Log in and Sign up are, and hides those two while someone is logged in. The switch between light and dark goes
  // before them; on a phone it is in the site's menu instead.
  function header() {
    const site = document.getElementById('site'), acts = site && site.querySelector('.acts');
    if (!acts || ui) return;
    const links = site.querySelector('#links'); acts.prepend(document.createElement('theme-switch'));
    if (links) { const row = document.createElement('div'); row.className = 'thr'; row.innerHTML = '<span>Dark mode</span><theme-switch></theme-switch>'; links.insertBefore(row, links.querySelector('.lk-in')); }
    bar(site, site.querySelector('#menu'), links);
    const dash = document.createElement('a'), box = document.createElement('div'), here = location.href.split('#')[0];
    dash.className = 'btn plain sm am-d'; dash.href = to('panel');
    dash.innerHTML = 'Dashboard <svg width="12" height="12" viewBox="0 0 14 14" aria-hidden="true"><path d="M5.1 2.8 9.3 7l-4.2 4.2" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    box.className = 'am';
    box.innerHTML = '<button type="button" class="am-b" aria-expanded="false" aria-controls="am-m"><span class="am-p" aria-hidden="true"></span></button><div class="am-m" id="am-m" role="group" aria-label="Account" hidden>'
      + '<div class="am-h"><span class="am-p" aria-hidden="true"></span><span><b></b><small></small></span></div>'
      + ROWS.map(([k, t, d]) => '<a href="' + to(k) + '"' + (to(k) === here ? ' aria-current="page"' : '') + '>' + ic(d) + t + '</a>').join('')
      + '<hr><button type="button" class="am-o">' + ic('<path d="M8.14 10c0 .51.36.93.84 1.05c.24.05.49.05.74.05l3.88 0c.1 0 .59-.03.61.13c.01.13-.33.44-.42.54c-.07.08-.13.16-.19.25c-.1.17-.16.37-.16.57c-.01.58.47 1.07 1.05 1.07c.22.01.43-.06.62-.18c.26-.17.47-.4.68-.61l.81-.81c.25-.26.51-.52.77-.78c.21-.2.43-.4.59-.64c.13-.19.21-.41.2-.64c0-.23-.07-.45-.2-.64c-.16-.24-.38-.43-.58-.63c-.26-.27-.53-.53-.79-.79l-.81-.81c-.2-.21-.41-.44-.66-.6c-.18-.12-.4-.19-.62-.19c-.58 0-1.06.48-1.06 1.05c-.01.74.74 1.1.77 1.37c.01.17-.51.14-.62.14l-3.86 0c-.25 0-.51 0-.75.05c-.49.12-.85.55-.84 1.05zM1.6 9.42l0 1.14c.01 1.07.02 2.14.04 3.2l.03 1.18c.02.6.03 1.22.26 1.79c.28.71.87 1.28 1.59 1.56c.53.2 1.12.23 1.68.27c.48.02.96.04 1.44.04c.51 0 1.02-.02 1.52-.05c1.1-.06 2.04-.19 2.78-1.1c.29-.35.48-.76.58-1.2c.09-.44.09-.89.11-1.33c.01-.4.02-.8.02-1.2c0-.22.01-.45-.07-.66c-.15-.41-.59-.44-.97-.46l-.53 0c-.49 0-.99.01-1.47-.1c-1.15-.28-1.98-1.31-1.98-2.5c0-1.18.82-2.21 1.96-2.49c.49-.12.99-.11 1.49-.11l.54 0c.37-.02.8-.05.95-.45c.08-.2.08-.44.08-.65c0-.4-.01-.8-.02-1.2c-.02-.45-.02-.91-.11-1.35c-.1-.44-.29-.86-.58-1.2c-.75-.92-1.68-1.04-2.78-1.1c-.5-.03-1-.05-1.5-.05c-.49 0-.97.02-1.46.04c-.57.04-1.15.07-1.69.27c-.72.28-1.3.85-1.58 1.57c-.23.56-.24 1.18-.26 1.78l-.03 1.16c-.02 1.07-.03 2.13-.04 3.2z"/>') + '<span>Log out</span></button></div>';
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

  window.BotsAccount = { header, remember, forget, leave, picture, face, hidden, link: to, theme: (t) => { if (t) choose(t); return theme(); } };
})();
