// Buy accounts, the status step: what others see next to each account, on a platform that shows it. It is there when the catalog has
// prices for it (presence_cents_per_account). The choice is state.ps (statusForm in core.js), and presenceOf is how the API takes it.
// The same choice in a few words, for the summary and an order's page
const statusSaid = (p) => !p ? 'Offline' : (p.mode === 'fixed' ? STATUS[p.status] : 'Dynamic') + (p.text ? ', with text' : '');
// what stops the order: too many lines, or one that is too long
const statusWrong = (s, R) => {
  if (!R || R.text == null || !s || s.m === 'none' || R[s.m] == null || !s.tx) return '';
  const l = linesOf(s.own), long = l.findIndex((x) => x.length > TEXT);
  return l.length > TEXTS ? 'That is ' + l.length + ' lines. The most is ' + TEXTS + '.' : long >= 0 ? 'Line ' + (long + 1) + ' has ' + l[long].length + ' characters. The most is ' + TEXT + '.' : '';
};

// Called from renderVals: `P` is the catalog's prices, `Q` the quote, `n` the number of the step before it
function statusVals(c, o, P, Q, n) {
  const s = c.state, p = s.ps, R = P.presence_cents_per_account, has = (k) => !!R && R[k] != null, cost = (k) => !has(k) ? '' : R[k] ? rateOf(R[k]) + (monthly(P, k) ? ' / mo' : '') : 'Free', any = has('fixed') || has('dynamic');
  const m = has(p.m) ? p.m : 'none', set = (x) => c.bump({ ps: Object.assign({}, p, x), psw: false }), seen = (v) => v ? '' : 'none', live = Object.keys(STATUS).filter((k) => p.of.indexOf(k) >= 0), wrong = s.psw && statusWrong(p, R);
  o.st = {
    D: any ? 'block' : 'none', N: String(n + 1), sD: any ? '' : 'none',
    modes: [['none', 'None', ''], ['fixed', 'One status', cost('fixed')], ['dynamic', 'Dynamic', cost('dynamic')]].filter((x) => x[0] === 'none' || has(x[0])).map(([k, t, pr]) => ({ t, pr, on: String(m === k), go: () => set({ m: k }) })),
    say: m === 'none' ? 'They show as offline until you sign in to them.' : m === 'fixed' ? 'We keep them signed in, always with this status.' : 'We keep them signed in, and their status changes at random through the day.',
    one: ['online', 'idle', 'dnd'].map((k) => ({ t: STATUS[k], on: String(p.one === k), go: () => set({ one: k }) })), oneD: seen(m === 'fixed'),
    // at least two, or nothing would change: the last two stay on
    of: Object.keys(STATUS).map((k) => { const on = p.of.indexOf(k) >= 0, stuck = on && live.length < 3; return { t: STATUS[k], on: String(on), off: String(stuck), go: () => { if (!stuck) set({ of: on ? live.filter((x) => x !== k) : live.concat(k) }); } }; }), dynD: seen(m === 'dynamic'),
    textD: seen(m !== 'none' && has('text')), textP: cost('text') + (m === 'dynamic' && has('text') && R.text && monthly(P, 'dynamic') ? ' / mo' : ''), textOn: String(p.tx), text: () => set({ tx: !p.tx }), ownD: seen(p.tx), own: p.own, onOwn: (e) => c.setState({ ps: Object.assign({}, p, { own: e.target.value }), psw: false }),
    ownX: String(!!wrong), ownC: wrong ? 'bad' : '', ownT: wrong || 'One on each line. Leave it empty and we write them.', sum: statusSaid(Q.presence), sumP: Q.pres ? '+' + money(Q.pres) : 'Free'
  };
}
// Before anything is bought: true when the lines need another look, with the field in view
function statusStop(c, P) {
  if (!statusWrong(c.state.ps, P.presence_cents_per_account)) return false;
  c.setState({ psw: true }); const el = document.getElementById('stown'); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return true;
}
