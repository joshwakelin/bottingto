// The header's own menu on phones, for pages whose header is always there (settings, add funds). Goes last on the page.
{
  const site = document.getElementById('site'), menu = document.getElementById('menu'), links = document.getElementById('links');
  const set = (on) => { menu.setAttribute('aria-expanded', on); menu.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); links.classList.toggle('open', on); }, isOpen = () => links.classList.contains('open');
  menu.addEventListener('click', () => set(!isOpen()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { set(false); menu.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !menu.contains(e.target) && !links.contains(e.target)) set(false); });
  site.querySelector('.am').addEventListener('click', () => set(false));
}
