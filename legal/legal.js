// The folded list on small screens says which part you are in and closes once you choose one; the print button appears where printing works.
const box = document.querySelector('.onp'), now = box.querySelector('.now'), links = [...box.querySelectorAll('a')], heads = links.map((a) => document.getElementById(decodeURIComponent(a.hash.slice(1)))), print = document.querySelector('.pr');
let wait = false; const mark = () => { wait = false; let k = -1; heads.forEach((h, i) => { if (h.getBoundingClientRect().top < 200) k = i; }); links.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); now.textContent = k < 0 ? 'On this page' : links[k].textContent.replace(/^\d+/, ''); };
addEventListener('scroll', () => { if (!wait) { wait = true; requestAnimationFrame(mark); } }, { passive: true }); mark();
box.addEventListener('click', (e) => { if (e.target.closest('a')) box.open = false; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.open) { box.open = false; box.querySelector('summary').focus(); } });
document.addEventListener('pointerdown', (e) => { if (box.open && !box.contains(e.target)) box.open = false; });
if (window.print) { print.hidden = false; print.addEventListener('click', () => window.print()); }
