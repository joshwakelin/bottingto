// Buy accounts, the status step: what others see next to each account, on a platform that shows it. It is there when the catalog has
// prices for it (presence_cents_per_account). The choice is state.ps (statusForm in core.js), and presenceOf is how the API takes it.
const EVERY = [['hourly', 'Hourly'], ['few_hours', 'Every few hours'], ['daily', 'Daily']];
// examples of the lines we write, for the picture of a day
const LINES = ['brb', 'studying', 'at work', 'afk, dinner', 'back later', 'new playlist', 'gym', 'half asleep'];
// the same choice in a few words, for the summary and an order's page
const statusSaid = (p) => {
  if (!p) return 'Offline until you sign in';
  const n = (p.statuses || []).length, t = p.text ? p.text.mode === 'own' ? 'your own text' : 'our text' : '';
  return (p.mode === 'fixed' ? 'Always ' + STATUS[p.status].replace(/^[OI]/, (c) => c.toLowerCase()) : 'Dynamic, ' + n + ' status' + (n === 1 ? '' : 'es')) + (t ? ', ' + t : '');
};
// what stops the order: lines were asked for and there are none, or one is too long
const statusWrong = (s, R) => {
  if (!R || R.text == null || !s || s.m === 'none' || R[s.m] == null || s.tx !== 'own') return '';
  const l = linesOf(s.own), long = l.findIndex((x) => x.length > TEXT);
  return !l.length ? 'Add at least one line.' : l.length > TEXTS ? 'That is ' + l.length + ' lines. The most is ' + TEXTS + '.' : long >= 0 ? 'Line ' + (long + 1) + ' has ' + l[long].length + ' characters. The most is ' + TEXT + '.' : '';
};

// Called from renderVals: `P` is the catalog's prices, `Q` the quote, `n` the number of the step before it
function statusVals(c, o, P, Q, n) {
  const s = c.state, p = s.ps, R = P.presence_cents_per_account, has = (k) => !!R && R[k] != null, cost = (k) => !has(k) ? '' : R[k] ? rateOf(R[k]) : 'Free', any = has('fixed') || has('dynamic');
  const m = has(p.m) ? p.m : 'none', set = (x) => c.bump({ ps: Object.assign({}, p, x) }), seen = (v) => v ? '' : 'none';
  const pick = (k, l) => l.map(([v, t]) => ({ t, on: String(p[k] === v), go: () => set({ [k]: v }) })), dot = (k) => ({ ic: '#st-' + k, c: 'sd ' + k, t: STATUS[k] });
  const wrong = statusWrong(p, R), lines = linesOf(p.own).length, live = Object.keys(STATUS).filter((k) => p.of.indexOf(k) >= 0);
  o.st = {
    D: any ? 'block' : 'none', N: String(n + 1), sD: any ? '' : 'none',
    modes: [['none', 'None', 'Free', 'offline'], ['fixed', 'One status', cost('fixed'), 'online'], ['dynamic', 'Dynamic', cost('dynamic'), 'mix']].filter((x) => x[0] === 'none' || has(x[0])).map(([k, t, pr, ic]) => ({ t, pr, ic: '#st-' + ic, c: 'sd ' + ic, on: String(m === k), go: () => set({ m: k }) })),
    say: m === 'none' ? 'They show as offline until you sign in to them.' : m === 'fixed' ? 'We keep them signed in, and this is what others always see.' : 'We keep them signed in and change what others see, each at its own times.',
    one: ['online', 'idle', 'dnd'].map((k) => Object.assign(dot(k), { on: String(p.one === k), go: () => set({ one: k }) })), oneD: m === 'fixed' ? '' : 'none',
    // at least two, or nothing would change: the last two stay on
    of: Object.keys(STATUS).map((k) => { const on = p.of.indexOf(k) >= 0, stuck = on && live.length < 3; return Object.assign(dot(k), { on: String(on), off: String(stuck), go: () => { if (!stuck) set({ of: on ? live.filter((x) => x !== k) : live.concat(k) }); } }); }), dynD: m === 'dynamic' ? '' : 'none',
    two: live.length < 3 ? 'At least two, so there is something to change to.' : '', every: pick('ev', EVERY),
    hours: [[true, 'By day'], [false, 'Around the clock']].map(([v, t]) => ({ t, on: String(p.day === v), go: () => set({ day: v }) })), hoursT: p.day ? 'Offline at night, by the clock where each account lives.' : 'They change all night too.',
    text: pick('tx', [['none', 'None'], ['ours', 'Written for you'], ['own', 'Your own']]), textD: m !== 'none' && has('text') ? '' : 'none', textP: p.tx === 'none' || !has('text') ? '' : cost('text'),
    textT: p.tx === 'ours' ? 'Short everyday lines, like \u201cbrb\u201d or \u201cstudying\u201d.' : p.tx === 'none' ? 'The words next to their status.' : '', hintD: p.tx === 'own' ? 'none' : '',
    ownD: p.tx === 'own' ? '' : 'none', own: p.own, onOwn: (e) => c.setState({ ps: Object.assign({}, p, { own: e.target.value }), psw: false }), ownX: String(!!(s.psw && wrong)), ownC: s.psw && wrong ? 'bad' : '',
    ownT: s.psw && wrong ? wrong : !lines ? 'One on each line, up to ' + TEXT + ' characters.' : f(lines) + (lines === 1 ? ' line, on every account.' : m === 'fixed' ? ' lines, shared out between the accounts.' : ' lines. A new one comes with each change.'),
    sum: statusSaid(Q.presence), sumP: Q.pres ? '+' + money(Q.pres) : 'Free'
  };
  // the picture of a day is drawn once this is on the page (dayStrip, from componentDidUpdate)
  c.day = s.vw === 'buy' && any && m === 'dynamic' ? { of: live, ev: p.ev, day: p.day, text: !has('text') || p.tx === 'none' ? [] : p.tx === 'ours' ? LINES : linesOf(p.own), pics: !!s.pf.av } : null;
}
// Before anything is bought: true when the lines need another look, with the field in view
function statusStop(c, P) {
  const R = P.presence_cents_per_account; if (!statusWrong(c.state.ps, R)) return false;
  c.setState({ psw: true }); const el = document.getElementById('stown'); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return true;
}

// The picture of a day: four made-up accounts from midnight to midnight, in the same small squares as the progress bars. A line goes along
// the day, and beside each strip is what others would see just then. It draws itself into #stday and only looks again when a choice or the
// width has changed. Pointing at it moves the line; the button holds it still, and with reduced motion it starts that way.
const dayStrip = {
  N: 4, PX: 3, H: 4, INK: { online: [35, 165, 90], idle: [240, 178, 50], dnd: [242, 63, 67] }, at: 14.5 * 60, held: null, key: '',
  // the same numbers each time for the same row, so a choice changes only what it is about
  dice(seed) { let n = seed * 2654435761 >>> 0; return () => { n = (Math.imul(n ^ n >>> 15, 2246822519) + 1640531527) >>> 0; return ((n ^ n >>> 13) >>> 0) / 4294967296; }; },
  // one account's day, as [from, status, line] in minutes
  plan(row, d) {
    const r = this.dice(row * 7 + 11), up = 380 + Math.round(r() * 170), down = 1290 + Math.round(r() * 140), out = [], w = { online: 9, idle: 4, dnd: 1, offline: 2 }, [lo, hi] = { hourly: [35, 95], few_hours: [120, 290], daily: [1500, 1500] }[d.ev];
    let t = d.ev === 'daily' ? -Math.round(200 + r() * 1100) : -Math.round(r() * lo), was = '', i = row * 3;
    while (t < 1440) {
      const l = d.of.filter((k) => k !== was), sum = l.reduce((a, k) => a + w[k], 0); let x = r() * sum, k = l[0]; for (const y of l) { x -= w[y]; if (x <= 0) { k = y; break; } }
      out.push([t, k, d.text.length ? d.text[i++ % d.text.length] : '']); was = k; t += Math.round(lo + r() * (hi - lo));
    }
    return { list: out, up, down };
  },
  see(plan, d, t) { if (d.day && (t < plan.up || t >= plan.down)) return ['offline', '']; let e = plan.list[0]; for (const x of plan.list) if (x[0] <= t) e = x; return [e[1], e[1] === 'offline' ? '' : e[2]]; },
  build(host) {
    const icon = (k) => '<svg class="sd ' + k + '" viewBox="0 0 12 12"><use href="#st-' + k + '"></use></svg>';
    host.innerHTML = '<div class="dyh"><span>A day, in their own time</span><b class="dyc"></b><button type="button" class="dyb"><svg viewBox="0 0 16 16" aria-hidden="true"><path></path></svg></button></div><p class="vh"></p><div class="dyg" aria-hidden="true">'
      + ('<div class="dyr"><span class="hs"><img alt=""><i>' + icon('online') + '</i></span><span class="dyt"><b></b><small></small></span><span class="dys"><canvas></canvas></span></div>').repeat(this.N)
      + '<div class="dyx"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div><i class="dyp"></i></div>';
    this.rows = [...host.querySelectorAll('.dyr')].map((el) => ({ el, img: el.querySelector('img'), use: el.querySelector('use'), svg: el.querySelector('i svg'), b: el.querySelector('b'), small: el.querySelector('small'), strip: el.querySelector('.dys'), cv: el.querySelector('canvas') }));
    this.clock = host.querySelector('.dyc'); this.line = host.querySelector('.dyp'); this.box = host.querySelector('.dyg'); this.btn = host.querySelector('.dyb'); this.say = host.querySelector('.vh');
    if (this.held == null) this.held = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.btn.addEventListener('click', () => { this.held = !this.held; this.button(); }); this.button();
    const to = (e) => { const r = this.rows[0].strip.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right) { this.over = false; return; } this.over = true; this.at = Math.min(1439, (e.clientX - r.left) / r.width * 1440); this.move(); };
    this.box.addEventListener('pointermove', to); this.box.addEventListener('pointerdown', to); ['pointerleave', 'pointerup', 'pointercancel'].forEach((k) => this.box.addEventListener(k, (e) => { if (k === 'pointerleave' || e.pointerType !== 'mouse') this.over = false; }));
    new ResizeObserver(() => { if (this.d && host.offsetWidth) this.draw(); }).observe(host);
  },
  button() { this.btn.setAttribute('aria-label', this.held ? 'Play the example day' : 'Pause the example day'); this.btn.querySelector('path').setAttribute('d', this.held ? 'M5 3.2v9.6L12.6 8z' : 'M4.4 3.2h2.4v9.6H4.4zM9.2 3.2h2.4v9.6H9.2z'); },
  show(d) {
    const host = document.getElementById('stday'); if (!host) return;
    if (!d) { this.d = null; this.key = ''; clearInterval(this.tick); this.tick = 0; return; }
    const key = JSON.stringify(d); if (key === this.key) return; this.key = key; this.d = d;
    if (!host.firstChild) this.build(host);
    this.plans = this.rows.map((_, i) => this.plan(i + 1, d));
    const PIC = ['lighthouse', 'tortoise', 'balloon', 'tent']; this.rows.forEach((r, i) => { const u = d.pics ? new URL('../account/photos/' + PIC[i] + '.png', location.href).href : BotsAccount.face('discord'); if (r.img.src !== u) r.img.src = u; });
    this.say.textContent = 'Each account moves between ' + listed(d.of.map((k) => STATUS[k])) + (d.day ? ', and is offline at night.' : ', day and night.');
    this.draw(); if (!this.tick) this.tick = setInterval(() => { if (!this.held && !this.over && !document.hidden && this.box.offsetWidth) { this.at = (this.at + 1440 / this.cols) % 1440; this.move(); } }, 260);
  },
  draw() {
    const n = this.cols = Math.max(24, Math.floor(this.rows[0].strip.clientWidth / this.PX)), H = this.H;
    this.rows.forEach((row, y) => {
      const cv = row.cv, r = this.dice(y * 31 + 5); const z = this.PX, g = cv.getContext('2d'); cv.width = n * z; cv.height = H * z; const S = Array.from({ length: n }, (_, x) => this.see(this.plans[y], this.d, (x + .5) / n * 1440)[0]);
      for (let x = 0; x < n; x++) for (let v = 0; v < H; v++) {
        // the squares either side of a change are mixed, as at the end of a progress bar
        const near = S[x + 1] && S[x + 1] !== S[x] && (x + v) % 2 ? S[x + 1] : S[x - 1] && S[x - 1] !== S[x] && !((x + v) % 3) ? S[x - 1] : S[x], c = this.INK[near], q = r(); if (!c) continue;
        const l = (v === 0 ? 1.12 : v === H - 1 ? .84 : 1) * (.92 + q * .16); g.fillStyle = 'rgb(' + c.map((i) => Math.min(255, Math.round(i * l))).join() + ')'; g.fillRect(x * z, v * z, z, z);
        g.fillStyle = 'rgba(2,3,10,.24)'; g.fillRect(x * z, v * z, 1, z); g.fillRect(x * z + 1, v * z, z - 1, 1);
      }
    });
    this.move();
  },
  move() {
    const t = Math.min(1439, this.at), q = Math.floor(t / 5) * 5, x = Math.min(this.cols - 1, Math.floor(t / 1440 * this.cols)), a = this.rows[0].strip.getBoundingClientRect(), b = this.box.getBoundingClientRect();
    this.clock.textContent = String(Math.floor(q / 60)).padStart(2, '0') + ':' + String(q % 60).padStart(2, '0'); this.line.style.transform = 'translateX(' + (a.left - b.left + x * this.PX) + 'px)';
    this.rows.forEach((r, i) => { const [k, w] = this.see(this.plans[i], this.d, (x + .5) / this.cols * 1440); if (r.k !== k) { r.k = k; r.svg.setAttribute('class', 'sd ' + k); r.use.setAttribute('href', '#st-' + k); r.b.textContent = STATUS[k]; } if (r.w !== w) { r.w = w; r.small.textContent = w; } });
  }
};
