// What a reader's page does: the header, code tabs and copy buttons, the list of parts, search and the line chart's reading.
// Everything can be read without it. enhance(root) returns a function that undoes the page-wide listeners.
export function enhance(root) {
  const $ = (q, e = root) => e.querySelector(q), $$ = (q, e = root) => [...e.querySelectorAll(q)], off = [], on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); };
  const site = $('#site'), menu = $('#menu'), links = $('#links');
  if (site) {
    // over the art it is clear, then solid, then the page's own colour; it leaves on the way down and is back on the way up
    const over = site.hasAttribute('data-over') && $('.ph'), open = () => menu.getAttribute('aria-expanded') === 'true', set = (o) => { menu.setAttribute('aria-expanded', o); menu.setAttribute('aria-label', o ? 'Close menu' : 'Open menu'); links.classList.toggle('open', o); if (o) site.classList.remove('away'); };
    on(menu, 'click', () => set(!open())); on(links, 'click', (e) => { if (e.target.closest('a')) set(false); }); on(document, 'keydown', (e) => { if (e.key === 'Escape' && open()) { set(false); menu.focus(); } }); on(document, 'pointerdown', (e) => { if (open() && !site.contains(e.target)) set(false); });
    let last = scrollY, wait = false; const upd = () => { wait = false; const y = Math.max(0, scrollY), h = over ? over.offsetHeight - site.offsetHeight : 0, d = y - last; if (over) { site.classList.toggle('solid', y > 8); site.classList.toggle('page', y > h - 60); } if (Math.abs(d) > 6) { if (d > 0 && y > Math.max(120, h * 0.6) && !open() && !site.contains(document.activeElement)) site.classList.add('away'); else if (d < 0) site.classList.remove('away'); last = y; } if (y < 60) site.classList.remove('away'); const toc = $('.toc'); if (toc) toc.style.top = site.classList.contains('away') ? '' : '104px'; };
    on(window, 'scroll', () => { if (!wait) { wait = true; requestAnimationFrame(upd); } }, { passive: true }); on(window, 'resize', upd); on(site, 'focusin', () => site.classList.remove('away')); upd();
  }
  const say = (b, t) => { const s = $('span', b) || b, was = b.dataset.was || (b.dataset.was = s.textContent); s.textContent = t; clearTimeout(b.t); b.t = setTimeout(() => { s.textContent = was; }, 1600); }, copy = (b, t) => navigator.clipboard.writeText(t).then(() => say(b, 'Copied'), () => say(b, 'Press Ctrl C'));
  on(root, 'click', (e) => {
    const c = e.target.closest('[data-copy]'), l = e.target.closest('[data-link]'), t = e.target.closest('.code [role=tab]');
    if (c) { const p = $$('pre', c.closest('.code')).find((x) => !x.hidden); if (p) copy(c, p.textContent.replace(/\n$/, '')); }
    if (l) copy(l, location.href.replace(/#.*$/, '')); if (t) pick(t);
  });
  const pick = (t) => { const box = t.closest('.code'); $$('[role=tab]', box).forEach((x) => { const s = x === t; x.setAttribute('aria-selected', s); x.tabIndex = s ? 0 : -1; const p = box.querySelector('#' + CSS.escape(x.getAttribute('aria-controls'))); if (p) p.hidden = !s; }); };
  on(root, 'keydown', (e) => { const t = e.target.closest && e.target.closest('.code [role=tab]'); if (!t || !/^(Arrow(Left|Right)|Home|End)$/.test(e.key)) return; e.preventDefault(); const T = $$('[role=tab]', t.parentNode), i = T.indexOf(t), n = e.key === 'Home' ? 0 : e.key === 'End' ? T.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + T.length) % T.length; pick(T[n]); T[n].focus(); });

  // the part being read, in the list beside the post
  const toc = $$('.toc a'); if (toc.length) { const heads = toc.map((a) => root.querySelector('#' + CSS.escape(decodeURIComponent(a.hash.slice(1))))).filter(Boolean), mark = () => { let k = 0; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < innerHeight * 0.32) k = i; }); toc.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); }; let q = false; on(window, 'scroll', () => { if (!q) { q = true; requestAnimationFrame(() => { q = false; mark(); }); } }, { passive: true }); mark(); }

  // category and search: the stories make way for a plain list of what matches
  const find = $('.find'); if (find) { const top = $('[data-top]'), more = $('[data-more]'), found = $('[data-found]'), box = $('input', find), none = $('.none', found); let cat = ''; const run = () => { const w = box.value.toLowerCase().split(/\s+/).filter(Boolean), all = !cat && !w.length; let n = 0; $$('li', found).forEach((li) => { const y = (!cat || li.dataset.c === cat) && w.every((x) => li.dataset.q.includes(x)); li.hidden = !y; if (y) n++; }); top.hidden = !all; if (more) more.hidden = !all; found.hidden = all; none.hidden = n > 0; };
    on(find, 'click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; cat = b.dataset.cat; $$('[data-cat]', find).forEach((x) => x.setAttribute('aria-pressed', x === b)); run(); }); on(box, 'input', run); on(box, 'keydown', (e) => { if (e.key === 'Escape') { box.value = ''; run(); } });
    // /blog/#in=Guides and /blog/#by=name, from a post's own page
    const ask = () => { const q = new URLSearchParams(location.hash.slice(1).replace(/^[^=]*&/, '')), b = $$('[data-cat]', find).find((x) => x.dataset.cat && x.dataset.cat === q.get('in')); if (b) b.click(); else if (q.get('by')) { box.value = q.get('by'); run(); } }; on(window, 'hashchange', ask); ask(); }

  off.push(moving(root));
  charts(root);
  return () => off.forEach((f) => f());
}
// Covers that move. The still is always there underneath, and is all there is without this, for people who ask for less motion or less
// data, and after Pause, which every page remembers. The big cover moves by itself while it is in view, a small one when you point at
// it, or while it is in view where there is nothing to point with
const PAUSE = '<path d="M4 7c0-1.414 0-2.121.44-2.56C4.878 4 5.585 4 7 4s2.121 0 2.56.44C10 4.878 10 5.585 10 7v10c0 1.414 0 2.121-.44 2.56C9.122 20 8.415 20 7 20s-2.121 0-2.56-.44C4 19.122 4 18.415 4 17zm10 0c0-1.414 0-2.121.44-2.56C14.878 4 15.585 4 17 4s2.121 0 2.56.44C20 4.878 20 5.585 20 7v10c0 1.414 0 2.121-.44 2.56c-.439.44-1.146.44-2.56.44s-2.121 0-2.56-.44C14 19.122 14 18.415 14 17z"/>', PLAY = '<path d="M18.89 12.846c-.353 1.343-2.023 2.292-5.364 4.19c-3.23 1.835-4.845 2.752-6.146 2.384a3.25 3.25 0 0 1-1.424-.841C5 17.614 5 15.743 5 12s0-5.614.956-6.579a3.25 3.25 0 0 1 1.424-.84c1.301-.37 2.916.548 6.146 2.383c3.34 1.898 5.011 2.847 5.365 4.19a3.3 3.3 0 0 1 0 1.692Z"/>', quiet = () => { try { return localStorage.getItem('covers') === 'still'; } catch { return false; } };
export function moving(root) {
  const C = [...root.querySelectorAll('.cells[data-scene]')], calm = matchMedia('(prefers-reduced-motion:reduce)'), thin = matchMedia('(max-width:720px)'), hover = matchMedia('(hover:hover)').matches, net = navigator.connection; if (!C.length || (net && net.saveData)) return () => {};
  const off = [], on = (t, e, f, o) => { t.addEventListener(e, f, o); off.push(() => t.removeEventListener(e, f, o)); }, want = new Set(), warm = [], can = () => !paused && !calm.matches; let paused = quiet(), gone = false, player = null;
  const shape = (c) => (c.dataset.shape === 'card' ? 'card' : thin.matches ? 'tall' : 'hero'), end = (c) => { const m = c.mv; c.mv = null; if (m) { m.play && m.play.stop(); m.canvas && m.canvas.remove(); } };
  const start = async (c) => {
    if (!can() || !want.has(c)) return; if (c.mv && c.mv.shape === shape(c)) { if (c.mv.play) { c.mv.play.hold(false); c.mv.canvas && c.mv.canvas.classList.remove('out'); } return; }
    end(c); const m = (c.mv = { shape: shape(c) }); try { player = player || import('./art/play.js'); const { play } = await player; if (gone || c.mv !== m) return; m.play = play(JSON.parse(c.dataset.scene), m.shape, { ready: (v) => { m.canvas = v; v.className = 'mv' + (want.has(c) ? '' : ' out'); c.insertBefore(v, c.querySelector('.dots')); }, failed: (e) => { console.warn('The cover stays still:', e.message); m.play = null; if (m.canvas) m.canvas.remove(); } }); if (!can() || !want.has(c)) m.play.hold(true); } catch (e) { console.warn('The cover stays still:', e.message); }
  };
  // out of view it waits. A small one goes back to its still, and the last two pointed at are kept ready to go on
  const rest = (c) => { const m = c.mv; if (!m || !m.play) return; m.play.hold(true); if (!small.includes(c)) return; if (m.canvas) m.canvas.classList.add('out'); const i = warm.indexOf(c); if (i >= 0) warm.splice(i, 1); warm.push(c); while (warm.length > 2) { const d = warm.shift(); if (!want.has(d)) end(d); } };
  const all = () => C.forEach((c) => (can() ? start(c) : calm.matches ? end(c) : c.mv && c.mv.play && c.mv.play.hold(true))), go = (c, yes) => { if (yes) { want.add(c); start(c); } else { want.delete(c); rest(c); } };
  const big = C.filter((c) => !c.closest('.cover.sm')), small = C.filter((c) => c.closest('.cover.sm')), first = big[0];
  // the first picture and the words come first, the motion after them
  const begin = () => { const see = new IntersectionObserver((E) => E.forEach((e) => { const c = e.target.firstElementChild; go(c, big.includes(c) ? e.isIntersecting : e.intersectionRatio > 0.6); }), { threshold: [0, 0.65] }); big.forEach((c) => see.observe(c.parentNode)); if (!hover) small.forEach((c) => see.observe(c.parentNode)); off.push(() => see.disconnect()); };
  if (document.readyState === 'complete') begin(); else on(window, 'load', begin, { once: true });
  if (hover) small.forEach((c) => { const a = c.closest('a') || c.parentNode; let t; on(a, 'pointerenter', () => { clearTimeout(t); t = setTimeout(() => go(c, true), 90); }); on(a, 'pointerleave', () => { clearTimeout(t); if (!a.matches(':focus-visible')) go(c, false); }); on(a, 'focusin', () => { if (a.matches(':focus-visible')) go(c, true); }); on(a, 'focusout', () => go(c, false)); });
  on(calm, 'change', all); on(thin, 'change', all);
  if (first && !calm.matches) { const b = document.createElement('button'), dress = () => { b.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${paused ? PLAY : PAUSE}</svg>`; b.setAttribute('aria-label', paused ? 'Play the picture' : 'Pause the picture'); b.title = paused ? 'Play' : 'Pause'; }; b.type = 'button'; b.className = 'btn black sm hold'; dress(); const lead = first.closest('a'); lead ? lead.after(b) : first.parentNode.append(b); off.push(() => b.remove()); on(b, 'click', () => { paused = !paused; try { paused ? localStorage.setItem('covers', 'still') : localStorage.removeItem('covers'); } catch {} dress(); all(); }); }
  return () => { gone = true; off.forEach((f) => f()); C.forEach(end); };
}
// point at the line to read a value off it
export function charts(root) {
  root.querySelectorAll('.line[data-line]').forEach((el) => {
    if (el.ready) return; el.ready = 1; const P = JSON.parse(el.dataset.line), plot = el.querySelector('.plot'), bar = document.createElement('i'), tip = document.createElement('div'); bar.className = 'tipl'; tip.className = 'tipb'; const hide = () => { bar.remove(); tip.remove(); };
    plot.addEventListener('pointermove', (e) => { const r = plot.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 100, p = P.reduce((a, b) => (Math.abs(b[2] - x) < Math.abs(a[2] - x) ? b : a)); bar.style.left = p[2] + '%'; tip.replaceChildren(Object.assign(document.createElement('b'), { textContent: p[1] }), ' ' + p[0]); plot.append(bar, tip); const w = tip.offsetWidth / 2, X = Math.max(w, Math.min(r.width - w, p[2] / 100 * r.width)); tip.style.left = X + 'px'; }); plot.addEventListener('pointerleave', hide);
  });
}
