// Add funds: pick an amount, pick a way to pay, and look back at earlier payments. Everything on the page comes from the API (Adding
// funds in panel/API.md). The renderer, the API client and the QR maker are the dashboard's own, in panel/core.js.

// One payment has an address of its own, #payment/pay_9Qw1, which is where people come back to after paying somewhere else.
const payNow = () => { const m = /^#payment\/(.+)/.exec(location.hash); try { return m ? decodeURIComponent(m[1]) : ''; } catch (e) { return ''; } };
const hashOf = (s) => s.pid ? '#payment/' + encodeURIComponent(s.pid) : '';
// payments still under way, what each state is called, and the marks we have
const OPEN = ['waiting', 'confirming'], PST = { waiting: 'Not paid yet', confirming: 'Confirming', paid: 'Paid', failed: 'Declined', expired: 'Expired', refunded: 'Refunded', cancelled: 'Cancelled' };
// a card is always shown as its own brand. The empty tile with a plus is for one that hasn't been typed in yet.
const MARKS = ['visa', 'mastercard', 'amex', 'discover', 'diners', 'jcb', 'unionpay', 'apple_pay', 'google_pay', 'paypal', 'crypto'], known = (i) => (MARKS.indexOf(i) >= 0 ? i : 'add'), mark = (i) => '#pm-' + known(i), called = (m) => (known(m.icon) === 'add' && !m.last4 ? 'New card' : m.name) + (m.last4 ? ' •••• ' + m.last4 : '');
// a coin is shown as its own logo, from coins/ (design/coins.mjs). BTCPay calls one by its code and network, "btc-chain"; a payment has the code
const LOGOS = ['btc', 'ltc', 'xmr'], codeOf = (c) => String((c && (c.id || c.coin)) || '').split('-')[0].toLowerCase(), hasLogo = (c) => LOGOS.includes(codeOf(c)), logo = (c) => 'coins/' + (hasLogo(c) ? codeOf(c) : LOGOS[0]) + '.svg';
// under its name: the network, where that isn't the coin's own, or the letters it goes by
const coinLine = (c) => (c.network && c.network !== c.name ? c.network : codeOf(c).toUpperCase());
const applePay = (() => { try { return !!(window.ApplePaySession && ApplePaySession.canMakePayments()); } catch (e) { return false; } })();
// the dashboard's pages, for the way back
const PANEL = BotsAccount.link('panel'), BACK = { '': 'Overview', buy: 'Buy accounts', accounts: 'My accounts', account: 'the account', followers: 'Followers', 'friend-requests': 'Friend requests', 'game-likes': 'Game likes', 'online-members': 'Online members', 'offline-members': 'Offline members', likes: 'Likes', comments: 'Comments', views: 'Views', orders: 'Orders', order: 'the order' };
// what is picked here, kept for when paying means leaving the page
const PICKED = ['amt', 'amtS', 'how', 'coin'];

// the server has no such address yet
const unbuilt = (e) => !!e && (e.status === 404 || e.status === 501);
class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.seq = {}; this.bag = bag.get();
    // amt in cents, or null for the suggested one; amtS what was typed on the stamp, amtE once it may be called wrong, typ while the
    // cursor is in it; fail why the last try didn't work; pid the payment being shown; perP how many earlier ones; hit counts the
    // postmark's presses; mp while a new balance is on its way; shut when the server has no billing yet; cp what was just copied
    this.state = { amt: null, amtS: null, amtE: false, typ: false, how: '', coin: '', moreM: false, fail: null, pid: payNow(), perP: 10, hit: 0, mp: false, cp: '',
      busy: '', toast: '', err: '', shut: false, me: null, cat: null, opts: null, pays: null, pay: null };
    PICKED.forEach((k) => { if (this.bag[k] != null) this.state[k] = this.bag[k]; });
    this.was = { pid: this.state.pid, perP: this.state.perP };
  }
  componentDidMount() {
    // back with the browser's own back button: from the payment company, or from an order that has been placed since
    window.addEventListener('pageshow', (e) => { if (e.persisted) { this.bag = bag.get(); this.setState({ busy: '' }); this.boot(); } });
    setInterval(() => { const p = this.shown(); if (!document.hidden && p && OPEN.indexOf(p.status) >= 0) this.loadPay(); }, 5000);
    this.boot();
  }
  shown() { const s = this.state; return s.pid && s.pay && s.pay.id === s.pid ? s.pay : null; }
  componentDidUpdate() {
    const s = this.state, was = this.was, p = this.shown();
    if (s.perP !== was.perP) { was.perP = s.perP; this.loadPays(); }
    if (s.pid !== was.pid) { was.pid = s.pid; if (s.pid) { this.loadPay(); this.top('hpy'); } }
    // a card payment is through in seconds, so look for it more often than every five
    const tick = p && p.status === 'waiting' && p.crypto ? 1000 : p && p.status === 'confirming' && !p.crypto ? 1500 : 0;
    if (tick !== this.every) { clearInterval(this.sec); this.every = tick; if (tick) this.sec = setInterval(() => { if (tick === 1000) this.setState({}); else if (!document.hidden) this.loadPay(); }, tick); }
  }
  top(id) { window.scrollTo(0, 0); const el = document.getElementById(id); if (el) el.focus({ preventScroll: true }); }
  boot() {
    this.setState({ err: '' }); this.loadMe(); this.loadOpts(); this.loadPays();
    if (this.state.pid) this.loadPay();
    if (this.bag.pend) this.loadCat();
  }
  get(key, path) {
    const n = (this.seq[key] = (this.seq[key] || 0) + 1);
    return api('GET', path).then((j) => { if (n === this.seq[key]) this.setState({ [key]: j }); }).catch((e) => { if (n === this.seq[key]) this.fail(e, key); });
  }
  fail(e, key) {
    if (e && e.status === 401) return;
    if (key === 'pay' && e && e.status === 404) { this.swap = true; this.setState({ pid: '', pay: null }); this.toast("That payment wasn't found."); return; }
    // no billing on the server yet: say so, instead of blaming the connection
    if (key === 'opts' && unbuilt(e)) return this.setState({ shut: true });
    if (key === 'pays' && unbuilt(e)) return this.setState({ pays: { total: 0, payments: [] } });
    this.setState({ err: why(e) });
  }
  loadMe() { return this.get('me', '/me'); }
  at(path) { return '/' + (/^[a-z]+$/.test(this.bag.plat) ? this.bag.plat : 'roblox') + path; } // the platform the waiting order is for
  loadCat() { return this.get('cat', this.at('/catalog')); }
  loadOpts() { return this.get('opts', '/billing/options'); }
  loadPays() { return this.get('pays', '/billing/payments?page=1&per_page=' + this.state.perP); }
  loadPay() { return this.get('pay', '/billing/payments/' + encodeURIComponent(this.state.pid)).then(() => this.settle()); }
  // A payment was made or looked at again. Once it's paid, the balance is new; if it was declined, go back to the
  // form with everything as it was, and say why next to the ways to pay.
  settle() {
    const p = this.shown();
    if (!p || this.seen === p.id + p.status) return;
    this.seen = p.id + p.status;
    if (p.status === 'failed') { this.swap = true; this.again(p, { t: 'Your payment was declined.', p: p.message || 'You weren\u2019t charged. Try again, or pick another way to pay.' }); }
    else if (p.status === 'paid') { const done = () => this.setState({ mp: false }); this.setState({ mp: true }); this.loadMe().then(done, done); this.hold(false); }
    this.loadPays();
  }
  // the form again, filled in from a payment
  again(p, fail) {
    const pr = ((this.state.opts || {}).presets || []).some((x) => x.amount_cents === p.amount_cents);
    this.setState({ pid: '', pay: null, amt: pr ? p.amount_cents : null, amtS: pr ? null : String(p.amount_cents / 100), amtE: false, how: p.method ? p.method.id : '', fail: fail || null });
    setTimeout(() => fail ? this.tell() : this.top('haf'), 30);
  }
  // why a payment didn't work, brought to where it can be seen
  tell() { const el = document.getElementById('affl'); if (!el) return; el.focus({ preventScroll: true }); const r = el.getBoundingClientRect(); if (r.top < 80 || r.bottom > innerHeight - 110) el.scrollIntoView({ block: 'center' }); }
  // keep the waiting order, and with `on` what is picked here too
  hold(on) { const b = Object.assign({}, this.bag); PICKED.forEach((k) => { if (on) b[k] = this.state[k]; else delete b[k]; }); this.bag = b; bag.put(b); }
  copyText(key, text) {
    navigator.clipboard.writeText(text).then(() => { this.setState({ cp: key }); clearTimeout(this.ct); this.ct = setTimeout(() => this.setState({ cp: '' }), 1500); })
      .catch(() => this.toast("Couldn't copy that. Select it and copy it by hand."));
  }
  toast(t) { this.setState({ toast: t }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ toast: '' }), 6000); }
  sorry(e) { this.setState({ busy: '' }); if (!(e && e.status === 401)) this.toast(e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE); }
  // changing your mind about deleting the account
  stay() { if (this.state.busy) return; this.setState({ busy: 'keep' }); api('POST', '/me/deletion/cancel').then(() => { this.setState({ busy: '' }); this.loadMe(); this.toast("Your account won't be deleted."); setTimeout(() => { const h = document.getElementById(this.state.shut ? 'hsh' : this.state.pid ? 'hpy' : 'haf'); if (h && document.activeElement === document.body) h.focus({ preventScroll: true }); }, 60); }, (e) => this.sorry(e)); }
  // The Buy accounts order that was waiting for this money. It lands on the order's own page.
  buy(order, Q) {
    if (this.state.busy) return;
    this.setState({ busy: 'buy' });
    api('POST', this.at('/orders/accounts'), orderBody(order, Q, false)).then((r) => { once.sent(); bag.put({ g: order.g }); location.href = PANEL + (r && r.id ? '#order/' + encodeURIComponent(r.id) : '#orders'); })
      .catch((e) => { if (e && ['out_of_stock', 'price_changed', 'bad_place'].indexOf(e.code) >= 0) this.loadCat(); if (e && e.code === 'insufficient_balance') this.loadMe(); this.sorry(e); });
  }
  renderVals() {
    const s = this.state, me = s.me, cat = s.cat, o = {}, busy = (k) => s.busy === k;
    const bal = me ? me.balance_cents : null;
    // leaving: a line at the top of every page until the day comes
    o.dlD = me && me.deletes_at ? 'flex' : 'none'; o.dlT = me && me.deletes_at ? 'Your account will be deleted on ' + new Date(me.deletes_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : ''; o.keep = () => this.stay();
    o.erD = s.err ? 'flex' : 'none'; o.erT = s.err; o.retry = () => this.boot();
    o.tsD = s.toast ? 'flex' : 'none'; o.tsT = s.toast; o.tsX = () => this.setState({ toast: '' });
    // the order that is waiting: what it comes to, and what it still needs
    const W = this.bag.pend && this.bag.qa ? this.bag : null, Q = W && cat ? quote(cat, W) : null, tot = Q ? Q.total : null, short = !!Q && W.qa > Q.stock;
    const need = !short && tot != null && bal != null && tot > bal ? tot - bal : 0, orderS = Q ? f(W.qa) + ' accounts, ' + (!Q.C ? 'any location' : Q.K ? Q.K.name + ', ' + Q.C.name : Q.C.name) : '';
    // the way back, for people who came from the dashboard
    const from = typeof this.bag.from === 'string' && /^(#.*)?$/.test(this.bag.from) ? this.bag.from : null, name = from == null ? null : BACK[from.slice(1).replace(/^(discord|instagram)(\/|$)/, '').split('/')[0]];
    o.bkD = name ? 'inline-flex' : 'none'; o.bkH = PANEL + (from || ''); o.bkL = W ? 'Back to your order' : 'Back to ' + name;

    // how much. With an order waiting, not before we know what it needs.
    const Op = W && !(cat && me) && !s.err ? null : s.opts, Pre = (Op && Op.presets) || [], lo = Op ? Op.min_cents : 0, hi = Op ? Op.max_cents : 0;
    const needed = Op && need > 0 ? Math.min(hi, Math.max(lo, need)) : 0;
    const typed = s.amtS != null, amt = !Op ? null : typed ? cents(s.amtS) : s.amt != null ? s.amt : needed || Op.default_cents;
    const isNeed = !typed && needed > 0 && amt === needed;
    const extraOf = (c) => { let t = 0; Pre.forEach((x) => { if (c >= x.amount_cents) t = x.bonus_cents || 0; }); return t; };
    // Another amount: the postmark comes down again, once per change. iOS keeps the cursor in the field when a button is tapped.
    const out = () => { const el = document.getElementById('afo'); if (document.activeElement === el) el.blur(); };
    const setAmt = (c, patch) => { out(); this.setState(Object.assign({ amtE: false, amtS: null, hit: s.hit + (c === amt ? 0 : 1) }, patch)); };
    o.afL = Op ? 'none' : 'block'; o.balD = me ? 'block' : 'none'; o.balT = money(bal); o.afLg = Op ? 'none' : 'grid';
    const nets = me ? (me.platforms || []).map((p) => p.name) : []; o.afIn = nets.length > 1 ? 'One balance for ' + nets.slice(0, -1).join(', ') + ' and ' + nets[nets.length - 1] + '.' : 'Orders are paid from your balance.';
    const pmk = (d) => [String(d.getDate()), d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()]; [o.afDd, o.afMm] = pmk(new Date());
    o.amts = Pre.map((x) => ({ t: whole(x.amount_cents), on: String(!typed && !s.typ && !isNeed && amt === x.amount_cents), xD: x.bonus_cents ? 'inline' : 'none', x: x.bonus_cents ? '+' + whole(x.bonus_cents) : '', pick: () => setAmt(x.amount_cents, { amt: x.amount_cents }) }));
    o.afNeedD = needed ? 'flex' : 'none'; o.afNeedP = String(isNeed && !s.typ); o.afNeedT = money(needed); o.afNeed = () => setAmt(needed, { amt: null });
    o.afNeedS = orderS + (needed > need ? '. ' + whole(lo) + ' is the least you can add.' : '');
    // the amount on the stamp is the field for any other one
    const off = typed && (amt < lo || amt > hi), plain = (c) => whole(c).slice(1);
    o.afVD = Op ? 'inline-flex' : 'none'; o.afV = !Op ? '' : typed && (s.typ || off) ? s.amtS : plain(amt); o.afOtP = String(typed || s.typ); o.afOtD = Op ? 'inline-flex' : 'none';
    // as wide as what is in it: full stops and commas take about half the room of a figure
    const inIt = s.typ && s.amtS == null && this.empty ? '' : o.afV, dots = (inIt.match(/[.,]/g) || []).length; o.afVN = String(Math.max(1, inIt.length - dots * .55)); o.afVC = inIt.length > 6 ? 'long' : '';
    o.afOt = () => { const el = document.getElementById('afo'); el.focus(); };
    // everything in it is picked out, so typing replaces it; once more after the click that got here, unless typing has started
    o.afFo = (e) => { const el = e.target, v = el.value; this.was.amt = amt; el.select(); this.setState({ typ: true }); setTimeout(() => { if (document.activeElement === el && el.value === v) el.select(); }, 0); };
    o.afOn = (e) => { const v = e.target.value; this.empty = !v; this.setState(v.trim() ? { amtS: v, amtE: false } : { amtS: null, amt: null, amtE: false }); };
    o.afCh = () => this.setState({ amtE: true });
    o.afBl = () => { this.empty = false; this.setState({ typ: false, hit: s.hit + (amt !== this.was.amt && !off ? 1 : 0) }); };
    o.afHit = s.hit ? 'h' + (s.hit % 2) : '';
    o.afBad = String(s.amtE && off); o.afErC = s.amtE && off ? 'bad' : ''; o.afEr = !Op ? '' : !s.amtE || !off ? 'Any amount from ' + whole(lo) + ' to ' + whole(hi) + '.' : amt > hi ? 'The most you can add at once is ' + whole(hi) + '.' : 'The least you can add is ' + whole(lo) + '.';

    // ways to pay: the first four, then the rest on request. Apple Pay only shows where it works.
    const ways = ((Op && Op.methods) || []).filter((m) => m.icon !== 'apple_pay' || applePay), way = ways.find((m) => m.id === s.how) || ways[0] || null;
    const feeOf = (m, c) => Math.round(c * (m.fee_percent || 0) / 100) + (m.fee_cents || 0), coin = way && way.coins ? way.coins.find((c) => c.id === s.coin) || way.coins[0] : null;
    const many = ways.length > 5 && !s.moreM && ways.indexOf(way) < 4;
    const list = many ? ways.slice(0, 4) : ways, choose = (m) => this.setState({ how: m.id, fail: null });
    const coinsOf = (m) => (m.coins || []).map((c) => ({ n: c.name, s: coinLine(c), ic: logo(c), icD: hasLogo(c) ? '' : 'none', on: String(m === way && c === coin), pick: () => this.setState({ how: m.id, coin: c.id, fail: null }) }));
    // with crypto as the only way there is nothing to pick but the coin
    const sole = ways.length === 1 && ways[0].kind === 'crypto'; o.cnD = sole ? 'grid' : 'none'; o.coins = sole ? coinsOf(ways[0]) : [];
    o.pmD = list.length && !sole ? 'grid' : 'none';
    o.pms = list.map((m, i) => ({
      id: 'way-' + i, name: m.name, last4: m.last4 || '', lD: m.last4 ? 'inline' : 'none', note: m.note || (m.expires ? 'Expires ' + m.expires : ''), nD: m.note || m.expires ? 'block' : 'none', sD: m.kind === 'saved' ? 'inline' : 'none',
      k: 'k-' + known(m.icon), ic: mark(m.icon), on: String(m === way), ti: m === way ? '0' : '-1', pick: () => choose(m),
      // the arrow keys walk the list, as they do in any set of radio buttons
      key: (e) => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const n = (i + d + list.length) % list.length; choose(list[n]); const el = document.getElementById('way-' + n); if (el) el.focus(); },
      fee: (m.fee_percent ? m.fee_percent + '%' : '') + (m.fee_percent && m.fee_cents ? ' + ' : '') + (m.fee_cents ? money(m.fee_cents) : '') + ' fee', fD: m.fee_percent || m.fee_cents ? 'inline' : 'none',
      cD: m === way && m.coins && m.coins.length > 1 ? 'block' : 'none', coins: coinsOf(m)
    }));
    o.pmMD = many ? 'inline' : 'none'; o.pmM = () => this.setState({ moreM: true });
    o.afFlD = s.fail ? 'block' : 'none'; o.afFlT = s.fail ? s.fail.t : ''; o.afFlP = s.fail ? s.fail.p : '';
    o.afNote = !way ? '' : way.kind === 'crypto' ? 'You get an address and a code to scan. Your balance goes up once the payment is confirmed. Nothing renews.' : way.kind === 'saved' ? 'Paid right away, on this page. One payment, nothing renews.' : 'You pay on ' + (way.provider ? way.provider + '\u2019s' : 'a secure payment') + ' page, then come straight back here. One payment, nothing renews.';

    // what it comes to
    const ok = !!(Op && way && amt && !off), fee = way && amt && !off ? feeOf(way, amt) : 0, plus = amt && !off ? extraOf(amt) : 0, then = tot != null ? tot : 0;
    const later = bal == null || !amt ? null : bal + amt + plus, due = ok ? amt + fee : null;
    o.afXD = plus ? 'flex' : 'none'; o.afX = '+' + money(plus); o.afSxD = plus && !off ? 'block' : 'none'; o.afSx = '+ ' + whole(plus) + ' extra'; o.afFee = !way ? '—' : fee ? money(fee) : 'None';
    o.afOrD = then ? 'flex' : 'none'; o.afOrS = orderS; o.afOrT = '−' + money(then);
    const left = later != null && !off && then && later >= then; o.afBal = later == null || off ? '—' : money(left ? later - then : later); o.afBalL = left ? 'Balance after your order' : 'New balance';
    o.afSuC = plus || then ? 'more' : ''; o.afDis = String(!Op || !way || !me || !!s.busy);
    o.afBtn = busy('pay') ? 'One moment' : !ok ? 'Pay' : way.kind === 'crypto' ? 'Pay with ' + coin.name : 'Pay ' + money(due);
    // the bar along the bottom on phones
    o.afMb = ok && later != null ? 'New balance ' + money(later) : ''; o.afMbS = !ok ? '' : fee ? 'Includes a ' + money(fee) + ' fee' : 'No fee';
    o.payGo = () => {
      if (!Op || !me || s.busy) return;
      if (off || !amt) { this.setState({ amtE: true }); const el = document.getElementById('afo'); if (el) el.focus(); return; }
      if (!way) return;
      this.setState({ busy: 'pay', fail: null, toast: '' });
      api('POST', '/billing/payments', { amount_cents: amt, method: way.id, coin: coin ? coin.id : null }).then((p) => {
        this.hold(true);
        if (p.url && OPEN.indexOf(p.status) >= 0) { location.href = p.url; return; }
        this.seen = ''; this.setState({ busy: '', pid: p.id, pay: p }); this.settle();
      }).catch((e) => {
        this.setState({ busy: '' }); if (e && e.status === 401) return;
        this.setState({ fail: { t: 'That payment didn\u2019t start.', p: e && e.status && e.message ? e.message : e && e.status ? 'You weren\u2019t charged. Try again, or pick another way to pay.' : OFFLINE } }); setTimeout(() => this.tell(), 30);
      });
    };

    // one payment: being made, or done
    const Py = this.shown(), cr = Py && Py.crypto, stt = Py ? Py.status : '', paid = stt === 'paid', wait = stt === 'waiting';
    o.pyF = s.pid || s.shut ? 'none' : 'block'; o.shD = s.shut && !s.pid ? 'block' : 'none'; o.shH = PANEL; o.pyP = s.pid ? 'block' : 'none'; o.pyMb = s.pid || s.shut ? 'off' : '';
    const secs = cr && cr.expires_at ? Math.max(0, Math.floor((new Date(cr.expires_at).getTime() - Date.now()) / 1000)) : 0, sumT = cr ? cr.amount + ' ' + cr.coin : '', part = cr && cr.received && +cr.received > 0 && +cr.received < +cr.amount, dueT = !cr ? '' : (part && cr.due || cr.amount) + ' ' + cr.coin; // with part of it here, only the rest is asked for
    const code = cr && wait ? qr(cr.uri || cr.address) || qr(cr.address) : null, ready = !!W && paid && !short && (s.mp || !need) && tot != null && !!me;
    const rcOf = (p) => NET.file('/billing/payments/' + encodeURIComponent(p.id) + '/receipt');
    const act = (t, go) => ({ goL: t, go, goD: 'inline-flex' }), link = (t, h) => ({ toL: t, toH: PANEL + h, toD: 'inline-flex' });
    o.py = Object.assign({
      artD: paid || stt === 'confirming' ? 'block' : 'none', v: Py ? whole(Py.amount_cents) : '', mkD: paid ? 'block' : 'none', dt: paid ? pmk(new Date(Py.created_at)).join(' ') : '', back: () => { this.setState({ pid: '', pay: null }); setTimeout(() => this.top('haf'), 0); },
      h: !Py ? 'Loading' : paid ? money(Py.amount_cents + (Py.bonus_cents || 0)) + ' added' : wait && cr ? (part ? 'Almost there' : 'Send ' + sumT) : wait ? 'Not paid yet' : stt === 'confirming' ? (cr ? 'Payment on its way' : 'Checking your payment') : { expired: 'Time ran out', refunded: 'Payment refunded', cancelled: 'Payment cancelled' }[stt] || PST[stt] || stt,
      p: !Py ? '' : paid ? (Py.balance_after_cents != null ? 'Your balance is now ' + money(Py.balance_after_cents) + '. ' : '') + (ready ? 'Your order is ready to place: ' + orderS + ', ' + money(tot) + '.' : 'The receipt stays under Payments on Add funds.')
        : Py.message ? Py.message : wait && cr ? (part ? cr.received + ' of ' + sumT + ' has arrived. Send the other ' + dueT + ' to the same address.' : money(Py.amount_cents) + ' goes on your balance once it arrives. You can leave this page and come back to it from Add funds.')
        : wait ? 'This payment of ' + money(Py.amount_cents) + ' was started but not finished.' : stt === 'confirming' ? (cr ? 'We can see your ' + sumT + '. Your balance goes up as soon as the network confirms it. You can leave this page.' : 'This page updates by itself once it goes through.')
        : stt === 'expired' ? 'Nothing arrived in time, so nothing was added.' : stt === 'refunded' ? money(Py.amount_cents) + ' went back to where it came from.' : 'Nothing was charged.',
      crD: cr && wait ? 'grid' : 'none', qv: code ? code.v : '0 0 1 1', qd: code ? code.d : '', sumL: part ? 'Send the rest' : 'Send exactly', sum: dueT, cn: logo(cr), cnD: hasLogo(cr) ? '' : 'none', adr: !cr ? '' : cr.address.length > 100 ? cr.address.slice(0, 34) + '\u2026' + cr.address.slice(-14) : cr.address, net: cr ? 'Send ' + cr.coin + (cr.network ? ' on the ' + cr.network + ' network' : '') + ' only. Any fee your wallet adds goes on top.' : '',
      cpA: () => { if (cr) this.copyText('pyA', dueT.split(' ')[0]); }, cpB: () => { if (cr) this.copyText('pyB', cr.address); }, cpAL: s.cp === 'pyA' ? 'Copied' : 'Copy', cpBL: s.cp === 'pyB' ? 'Copied' : 'Copy',
      tD: cr && wait && cr.expires_at ? 'flex' : 'none', t: secs ? 'Waiting for your payment' : 'Checking for your payment', left: secs ? Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0') + ' left' : '',
      uri: cr && wait && cr.uri ? cr.uri : '#', uriD: cr && wait && cr.uri ? 'inline-flex' : 'none', rc: paid || stt === 'refunded' ? rcOf(Py) : '#', rcD: paid || stt === 'refunded' ? 'inline-flex' : 'none', goD: 'none', toD: 'none', toH: PANEL
    }, paid ? (ready ? act(busy('buy') ? 'Placing order' : 'Buy ' + f(W.qa) + ' accounts', () => { if (!s.mp) this.buy(W, Q); }) : W ? link('Back to your order', from || '#buy') : name ? link('Back to ' + name, from) : link('Open the dashboard', ''))
      : wait && !cr && Py.url ? act('Finish paying', () => { location.href = Py.url; }) : Py && OPEN.indexOf(stt) < 0 ? act('Add funds again', () => this.again(Py)) : {});
    o.py.btD = [o.py.goD, o.py.toD, o.py.uriD, o.py.rcD].some((x) => x !== 'none') ? 'flex' : 'none'; o.py.goX = String(!!s.busy || (ready && s.mp));

    // payments so far
    const isCoin = (p) => hasLogo(p.crypto);
    const Ps = s.pays ? s.pays.payments : null;
    o.pays = (Ps || []).map((p) => ({
      t: money(p.amount_cents), by: (p.method ? called(p.method) + ', ' : '') + (Date.now() - new Date(p.created_at).getTime() < 6e4 ? 'just now' : day(p.created_at)), ic: mark(p.method && p.method.icon), k: 'k-' + known(p.method && p.method.icon), pD: isCoin(p) ? 'none' : '', cD: isCoin(p) ? '' : 'none', cn: logo(p.crypto), st: p.status === 'paid' ? '' : PST[p.status] || p.status, stC: p.status === 'paid' ? '' : p.status === 'failed' ? 'pst fail' : 'pst',
      rc: rcOf(p), rcD: p.status === 'paid' || p.status === 'refunded' ? 'inline-flex' : 'none', opD: OPEN.indexOf(p.status) >= 0 ? 'inline-flex' : 'none', op: () => { this.seen = ''; this.setState({ pid: p.id, pay: p }); },
      rtD: ['failed', 'expired', 'cancelled'].indexOf(p.status) >= 0 ? 'inline-flex' : 'none', rt: () => this.again(p)
    }));
    o.pysL = Ps ? 'none' : 'block'; o.pysE = Ps && !Ps.length ? 'block' : 'none';
    o.pyMD = Ps && s.pays.total > Ps.length ? 'flex' : 'none'; o.pyMT = Ps ? 'Latest ' + f(Ps.length) + ' of ' + f(s.pays.total) : ''; o.pyM = () => this.setState({ perP: s.perP + 20 });
    return o;
  }
}

// Start
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href="#"]'); if (a) e.preventDefault(); });
const app = mount(Component, document.getElementById('app'), document.getElementById('main'));
const title = () => { document.title = (app.state.pid ? 'Payment' : 'Add funds') + ' · alts.sc'; };
let shown = hashOf(app.state), seen = null, popping = false;
title();
app._after = () => {
  // the header shows a new balance as soon as the page does
  if (app.state.me !== seen) { seen = app.state.me; BotsAccount.remember(seen); }
  const h = hashOf(app.state);
  if (h !== shown) { shown = h; title(); if (!popping) history[app.swap ? 'replaceState' : 'pushState'](null, '', h || location.pathname + location.search); }
  popping = false; app.swap = false;
};
window.addEventListener('popstate', () => { popping = true; app.setState({ pid: payNow(), fail: null }); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); app.top(app.state.pid ? 'hpy' : app.state.shut ? 'hsh' : 'haf'); });
