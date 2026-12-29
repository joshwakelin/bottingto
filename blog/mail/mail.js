// Answers the link that was opened: #confirm=… starts the emails, #stop=… ends them. Nothing is sent before the button is pressed.
const show = (k) => { for (const s of document.querySelectorAll('[data-say]')) s.hidden = s.dataset.say !== k; }, bad = document.querySelector('.bad');
const read = () => { const m = /^#(confirm|stop)=([\w.-]{20,80})$/.exec(location.hash); bad.textContent = ''; show(m ? m[1] : 'none'); return m; };
addEventListener('hashchange', read); read();
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'), m = b && read(); if (!m) return; b.disabled = true;
  try {
    const r = await fetch('/api/v1/readers/' + m[1], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: m[2] }) }), j = await r.json().catch(() => null);
    if (r.ok && j) { if (j.email) document.querySelector('[data-who]').textContent = j.email; show(m[1] === 'stop' ? 'stopped' : 'confirmed'); const h = document.querySelector('[data-say]:not([hidden]) h2'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
    else if (j && j.error && j.error.code === 'old_link') show('old'); else throw new Error((j && j.error && j.error.message) || '');
  } catch (x) { bad.textContent = (x instanceof TypeError ? '' : x.message) || 'That didn’t work. Check your connection and try again.'; }
  b.disabled = false;
});
