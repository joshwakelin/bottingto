// Buy accounts, the status step: what others see next to each account, on a platform that shows it. It is there when the catalog has
// prices for it (presence_cents_per_account). The choice is state.ps (statusForm in core.js), and presenceOf is how the API takes it.
const EVERY = [['hourly', 'Hourly'], ['few_hours', 'Every few hours'], ['daily', 'Daily']];
// examples of the lines we write, for the members on the page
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
    modes: [['none', 'None', 'Free', 'offline'], ['fixed', 'One status', cost('fixed'), m === 'fixed' ? p.one : 'online'], ['dynamic', 'Dynamic', cost('dynamic'), 'mix']].filter((x) => x[0] === 'none' || has(x[0])).map(([k, t, pr, ic]) => ({ t, pr, ic: '#st-' + ic, c: 'sd ' + ic, on: String(m === k), go: () => set({ m: k }) })),
    say: m === 'none' ? 'They show as offline until you sign in to them.' : m === 'fixed' ? 'We keep them signed in, and this is what others always see.' : 'We keep them signed in and change what others see, each at its own times.',
    one: ['online', 'idle', 'dnd'].map((k) => Object.assign(dot(k), { on: String(p.one === k), go: () => set({ one: k }) })), oneD: m === 'fixed' ? '' : 'none', seeD: m === 'none' ? 'none' : '',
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
  // the members are drawn once this is on the page (from componentDidUpdate)
  c.seen = s.vw === 'buy' && any && m !== 'none' ? { m, one: p.one, of: live, ev: p.ev, day: p.day, text: !has('text') || p.tx === 'none' ? [] : p.tx === 'ours' ? LINES : linesOf(p.own), pics: !!s.pf.av, names: !!s.pf.dn } : null;
}
// Before anything is bought: true when the lines need another look, with the field in view
function statusStop(c, P) {
  const R = P.presence_cents_per_account; if (!statusWrong(c.state.ps, R)) return false;
  c.setState({ psw: true }); const el = document.getElementById('stown'); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return true;
}

// What others would see: six made-up members, drawn into #stsee. With one status they keep it. With dynamic, one of them changes every moment
// or so, at random, the way the choices say. A choice only touches the members it is about: a status that is switched off moves whoever had
// it, and one that is switched on turns up straight away. Shuffle deals them all again, and with reduced motion that is the only way they move.
const members = {
  WHO: [['reef.fern', 'Fern', 'lighthouse'], ['nightowl_', 'Night Owl', 'tent'], ['jo.pixel', 'Jo', 'balloon'], ['redfox22', 'Red Fox', 'palm'], ['novaaa', 'Nova', 'iceberg'], ['tidepool', 'Tide', 'tortoise']],
  OFTEN: { online: 9, idle: 4, dnd: 1, offline: 2 }, PACE: { hourly: 800, few_hours: 1300, daily: 2600 }, held: null, key: '',
  one(l) { return l[Math.floor(Math.random() * l.length)]; },
  status(not) { const l = this.d.of.filter((k) => k !== not); let x = Math.random() * l.reduce((a, k) => a + this.OFTEN[k], 0); for (const k of l) { x -= this.OFTEN[k]; if (x <= 0) return k; } return l[0]; },
  // a line that nobody else has just now, while there are enough of them
  line(r) { const t = this.d.text, free = t.filter((x) => x !== r.w && !this.rows.some((o) => o !== r && o.w === x)), other = t.filter((x) => x !== r.w); return !t.length ? '' : this.one(free.length ? free : other.length ? other : t); },
  // by day only, somebody is always asleep: they live in different places
  asleep() { return this.d.day && !this.rows.some((r) => r.night); },
  put(r, k, night) { r.k = k; r.night = !!night; r.w = this.line(r); this.draw(r, true); },
  change() { const r = this.one(this.rows.filter((x) => x !== this.last && x.el.offsetWidth)); // on a phone only four are shown
    this.last = r; if (this.asleep() && Math.random() < .5) this.put(r, 'offline', true); else this.put(r, this.status(r.k)); },
  deal() {
    const d = this.d, l = d.m === 'fixed' ? [] : d.of.slice(); while (l.length < this.rows.length) l.push(d.m === 'fixed' ? d.one : this.status()); for (let i = l.length - 1; i; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    this.rows.forEach((r) => { r.w = ''; }); const z = d.day ? l.indexOf('online') : -1; this.rows.forEach((r, i) => this.put(r, i === z && l.lastIndexOf('online') > z ? 'offline' : l[i], i === z && l.lastIndexOf('online') > z));
  },
  draw(r, pop) {
    r.svg.setAttribute('class', 'sd ' + r.k); r.use.setAttribute('href', '#st-' + r.k); r.el.className = 'mbx' + (r.k === 'offline' ? ' off' : '');
    // Discord shows no text on somebody who is offline
    const t = r.night ? 'Offline for the night' : r.k === 'offline' ? STATUS.offline : r.w || STATUS[r.k]; if (r.small.textContent !== t) r.small.textContent = t;
    if (pop && !this.calm) { r.dot.animate([{ transform: 'scale(.4)' }, { transform: 'scale(1.25)', offset: .6 }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); r.small.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); }
  },
  build(host) {
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; if (this.held == null) this.held = this.calm;
    host.innerHTML = '<div class="mbh"><span>What others see<i></i></span><button type="button" class="q sm mbs"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 4.5h2.2c1 0 1.9.5 2.5 1.3l2.6 4.4c.6.8 1.5 1.3 2.5 1.3H14M2 11.5h2.2c1 0 1.9-.5 2.5-1.3M9.3 5.8c.6-.8 1.5-1.3 2.5-1.3H14M12 2.5l2 2-2 2M12 9.5l2 2-2 2"></path></svg>Shuffle</button><button type="button" class="q sm mbp"><svg viewBox="0 0 16 16" aria-hidden="true"><path></path></svg></button></div><p class="vh"></p><div class="mbg" aria-hidden="true">'
      + '<div class="mbx"><span class="mba"><img alt=""><i><svg class="sd online" viewBox="0 0 12 12"><use href="#st-online"></use></svg></i></span><span class="mbt"><b></b><small></small></span></div>'.repeat(this.WHO.length) + '</div>';
    const at = (q) => host.querySelector(q); this.fast = at('.mbh span i'); this.shuffle = at('.mbs'); this.pause = at('.mbp'); this.say = at('.vh'); this.box = at('.mbg');
    this.rows = [...host.querySelectorAll('.mbx')].map((el) => ({ el, img: el.querySelector('img'), dot: el.querySelector('i'), svg: el.querySelector('i svg'), use: el.querySelector('use'), b: el.querySelector('b'), small: el.querySelector('small'), k: '', w: '' }));
    this.shuffle.addEventListener('click', () => { this.deal(); this.next(); }); this.pause.addEventListener('click', () => { this.held = !this.held; this.button(); this.next(); }); this.button();
  },
  button() { this.pause.setAttribute('aria-label', this.held ? 'Let them change' : 'Hold them still'); this.pause.querySelector('path').setAttribute('d', this.held ? 'M5 3.2v9.6L12.6 8z' : 'M4.4 3.2h2.4v9.6H4.4zM9.2 3.2h2.4v9.6H9.2z'); },
  next() { clearTimeout(this.timer); if (!this.d || this.d.m === 'fixed' || this.held) return; this.timer = setTimeout(() => { if (!document.hidden && this.box.offsetWidth) this.change(); this.next(); }, this.PACE[this.d.ev] * (.6 + Math.random() * .8)); },
  show(d) {
    const host = document.getElementById('stsee'); if (!host) return;
    if (!d) { this.d = null; this.key = ''; clearTimeout(this.timer); return; }
    const key = JSON.stringify(d); if (key === this.key) return; const was = this.d; this.key = key; this.d = d; if (!host.firstChild) this.build(host);
    this.rows.forEach((r, i) => { const [un, dn, pic] = this.WHO[i], u = d.pics ? new URL('../account/photos/' + pic + '.png', location.href).href : BotsAccount.face('discord'); if (r.img.src !== u) r.img.src = u; r.b.textContent = d.names ? dn : un; });
    const fixed = d.m === 'fixed'; this.fast.textContent = fixed ? '' : ', sped up'; this.shuffle.style.display = this.pause.style.display = fixed ? 'none' : '';
    this.say.textContent = fixed ? 'Every account shows as ' + STATUS[d.one] + '.' : 'Each account moves between ' + listed(d.of.map((k) => STATUS[k])) + (d.day ? ', and is offline at night.' : ', day and night.');
    if (!was || was.m !== d.m) this.deal();
    else if (fixed) this.rows.forEach((r) => { if (r.k !== d.one) this.put(r, d.one); else if (d.text.indexOf(r.w) < 0) { r.w = this.line(r); this.draw(r, true); } });
    else {
      this.rows.forEach((r) => { if (r.night ? !d.day : d.of.indexOf(r.k) < 0) this.put(r, this.status()); else if (r.w ? d.text.indexOf(r.w) < 0 : d.text.length) { r.w = this.line(r); this.draw(r, true); } });
      d.of.filter((k) => was.of.indexOf(k) < 0).forEach((k) => { const r = this.one(this.rows.filter((x) => !x.night)); this.put(r, k); }); if (d.day && !was.day) this.put(this.one(this.rows), 'offline', true);
    }
    this.next();
  }
};
