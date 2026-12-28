// Which part is being read: marked in the list beside the words, where a stretch of its line follows, and named in the folded list on small
// screens, which closes once a part is chosen. The print button appears where printing works.
const side = document.querySelector('.side ol'), box = document.querySelector('.onp'), now = box.querySelector('.now'), of = box.querySelector('.of'), print = document.querySelector('.pr'), all = [side, box].map((e) => [...e.querySelectorAll('a')]), heads = all[0].map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1))));
let wait = false, was = null; const mark = () => {
  wait = false; const end = innerHeight + scrollY > document.documentElement.scrollHeight - 4, line = Math.max(200, innerHeight * 0.3); let k = -1; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < line) k = i; }); if (end) k = heads.length - 1;
  if (k !== was) { was = k; for (const L of all) L.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); now.textContent = k < 0 ? 'On this page' : all[1][k].lastChild.textContent; of.textContent = k < 0 ? '' : `${k + 1} of ${heads.length}`; }
  const a = all[0][Math.max(0, k)], z = all[0].at(-1); side.style.setProperty('--y', a.offsetTop + 'px'); side.style.setProperty('--h', (k < 0 ? 0 : a.offsetHeight) + 'px'); side.style.setProperty('--all', z.offsetTop + z.offsetHeight + 'px'); if (k >= 0 && side.scrollHeight > side.clientHeight) side.scrollTop = a.offsetTop - side.clientHeight / 2;
}, soon = () => { if (!wait) { wait = true; requestAnimationFrame(mark); } };
addEventListener('scroll', soon, { passive: true }); addEventListener('resize', soon); mark(); if (document.fonts) document.fonts.ready.then(mark);
box.addEventListener('click', (e) => { if (e.target.closest('a')) box.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.open) { box.open = false; box.querySelector('summary').focus(); } });
document.addEventListener('pointerdown', (e) => { if (box.open && !box.contains(e.target)) box.open = false; });
if (window.print) { print.hidden = false; print.addEventListener('click', () => window.print()); }
