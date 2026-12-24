// The admin panel: Upload (one platform at a time, with what's in stock by region), All users and All admins. What it asks for is
// in data.js; the renderer is the dashboard's own, in ../panel/core.js.
//
// Cookies and tokens are logins. A file is read here, on this page, only to count it and leave out what can't be used. No login is
// ever shown, kept in the browser or written to the console, and the page forgets them as soon as they are sent.
const TITLES = ['Upload', 'All users', 'All admins'], many = (n, w) => f(n) + ' ' + w + (n === 1 ? '' : 's'), oops = (e) => e && (e.status || e.code) && e.message ? e.message : OFFLINE, off = (e) => !!e && e.code === 'not_connected';
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), signed = (c) => (c < 0 ? '\u2212' : '+') + money(Math.abs(c));

// What each platform's accounts log in with, and how to tell it apart from the others. field is its name in a JSON file.
const PF = {
  roblox: { name: 'Roblox', at: 'in stock', one: 'cookie', field: 'cookie', is: (v) => !/\s/.test(v) && (v.startsWith('_|WARNING') ? v.length > 120 : v.length >= 100) },
  discord: { name: 'Discord', at: 'in stock', one: 'token', field: 'token', is: (v) => /^(mfa\.[\w-]{60,}|[\w-]{18,}\.[\w-]{5,8}\.[\w-]{25,})$/.test(v) },
  // these are never sold: likes, followers, comments and views come from them
  instagram: { name: 'Instagram', at: 'in the pool', one: 'cookie', field: 'cookie', is: (v) => /^(.*;\s*)?(sessionid=)?"?\d{3,}(%3A|:)[\w-]{6,}(%3A|:)\d+/i.test(v) }
}, PFS = Object.keys(PF), FIELDS = ['cookie', 'token', 'session', 'sessionid', 'session_id'];
const kindOf = (v) => ['instagram', 'discord', 'roblox'].find((k) => PF[k].is(v)) || '';
// the login in one account: the first that fits this platform, or else the first that fits another
const loginOf = (a, pf) => { const l = (typeof a === 'string' ? [a] : a && typeof a === 'object' ? FIELDS.map((k) => a[k]) : []).filter((v) => typeof v === 'string').map((v) => ({ v: v.trim(), k: kindOf(v.trim()) })).filter((x) => x.k); return l.find((x) => x.k === pf) || l[0] || { v: '', k: '' }; };

// What is in a file: { rows: [{ at, login, a }], broken: a reason nothing could be read }
function readFile(text, pf) {
  const t = text.replace(/^\uFEFF/, '').trim(), out = [];
  if (!t) return { rows: out, broken: 'This file is empty.' };
  if (t[0] === '[' || t[0] === '{') {
    let j; try { j = JSON.parse(t); } catch (e) {
      // one account on each line is fine too; if not, say which line stopped it, and never quote the file
      const L = t.split(/\r?\n/).filter((x) => x.trim());
      try { j = L.length > 1 ? L.map((x) => JSON.parse(x)) : null; } catch (e2) { j = null; }
      if (!j) { const p = /position (\d+)/.exec(e.message); return { rows: out, broken: "This JSON can't be read" + (p ? '. Check line ' + f(t.slice(0, +p[1]).split('\n').length) + '.' : '. It may be cut off at the end.') }; }
    }
    const list = Array.isArray(j) ? j : Array.isArray(j.accounts) ? j.accounts : [j];
    list.forEach((a, i) => out.push({ at: a && typeof a.username === 'string' && a.username ? a.username : 'Account ' + f(i + 1), login: loginOf(a, pf), a }));
  } else t.split(/\r?\n/).forEach((l, i) => { if (l.trim()) { const g = loginOf(l, pf); out.push({ at: 'Line ' + f(i + 1), login: g, a: { [PF[pf].field]: g.v } }); } });
  return { rows: out };
}

// #upload, #upload/discord, #users, #users/usr_1, #admins
const route = () => { const [a, b] = location.hash.slice(1).split('/'); return a === 'users' ? { tab: 1, uid: b ? decodeURIComponent(b) : '' } : a === 'admins' ? { tab: 2, uid: '' } : { tab: 0, uid: '', pf: PF[b] ? b : 'roblox' }; };

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = Object.assign({
      me: null, no: false, over: false, dg: null, to: '', say: '',      // no: not an admin; over: a file is held over the page; dg the dialog; to the line at the bottom
      up: { roblox: { k: 'idle' }, discord: { k: 'idle' }, instagram: { k: 'idle' } },
      stk: null, stE: null, few: false, order: [], open: {}, was: null, rise: false,   // was: a platform's stock before the last upload, for the +120 beside each region
      q: '', sort: 'newest', pg: 1, us: null, usE: null, usB: false,    // the users, and whether another page is on its way
      u: null, uE: null, ht: 'orders', hp: 1, h: null, hE: null,        // the open user, then their orders or balance changes
      ads: null, adE: null, pf: 'roblox'
    }, route());
  }
  componentDidMount() {
    AdminData.me().then((me) => this.setState({ me }), (e) => { if (e && e.status === 401) location.href = CONFIG.signIn + '?next=' + encodeURIComponent(location.pathname + location.hash); else if (e && e.status === 403) this.setState({ no: true }); });
    this.loadStk(); this.show();
    document.addEventListener('keydown', (e) => { if (this.state.dg) { if (e.key === 'Escape') this.shut(); else if (e.key === 'Tab') this.trap(e); } });
    // a file can be dropped anywhere on the page, and pasting works without pressing the button
    const can = () => !this.state.tab && !this.state.dg && ['send', 'read'].indexOf(this.box().k) < 0, files = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') >= 0;
    let t; const out = () => { clearTimeout(t); this.setState({ over: false }); };
    addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = can() ? 'copy' : 'none'; if (can() && !this.state.over) this.setState({ over: true }); clearTimeout(t); t = setTimeout(out, 180); });
    addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); out(); if (can()) this.take(Array.from(e.dataTransfer.files)); });
    addEventListener('paste', (e) => {
      if (!can() || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'file') return;
      const d = e.clipboardData, l = d ? Array.from(d.files) : []; if (l.length) this.take(l); else if (d && d.getData('text').trim()) this.take([d.getData('text')]);
    });
    addEventListener('beforeunload', (e) => { if (PFS.some((k) => this.state.up[k].k === 'send')) e.preventDefault(); });
  }
  // what the page in view needs, asked for when it is opened
  show() {
    const s = this.state;
    if (s.tab === 1 && s.uid) this.loadU(); else if (s.tab === 1) this.loadUs(); else if (s.tab === 2) this.loadAds();
  }
  go() {
    const r = route(), from = this.state;
    this.setState(Object.assign({ dg: null, over: false }, r, r.uid && r.uid !== from.uid ? { u: null, uE: null, ht: 'orders', hp: 1, h: null, hE: null } : {}));
    this.show(); this.name();
    if (r.tab !== from.tab || r.uid !== from.uid) { document.getElementById('content').scrollTop = 0; scrollTo(0, 0); }
  }
  name() { const s = this.state; document.title = (s.tab === 1 && s.uid && s.u ? s.u.username : TITLES[s.tab]) + ' \u00b7 bots.sc admin'; }

  loadStk() {
    this.setState({ stE: null });
    return AdminData.stock().then((stk) => { this.setState({ stk }); this.sort(this.state.few); }, (stE) => this.setState({ stE: stE || {} }));
  }
  // countries keep their place in each platform until the order is changed
  sort(few) { const order = {}; PFS.forEach((k) => { order[k] = this.state.stk[k].countries.slice().sort((a, b) => (few ? a.stock - b.stock : b.stock - a.stock) || a.name.localeCompare(b.name)).map((c) => c.code); }); this.setState({ few, was: null, rise: false, order }); }

  // ---- upload
  box(pf) { return this.state.up[pf || this.state.pf]; }
  put(pf, v) { this.setState({ up: Object.assign({}, this.state.up, { [pf]: v }) }); }
  pick() { const i = document.getElementById('file'); i.value = ''; i.click(); }
  paste() {
    const no = () => this.toast(matchMedia('(pointer: coarse)').matches ? "Your browser didn't allow that. Choose a file instead." : "Your browser didn't allow that. Press Ctrl+V or \u2318V instead.");
    if (!navigator.clipboard || !navigator.clipboard.readText) return no();
    navigator.clipboard.readText().then((t) => t.trim() ? this.take([t]) : this.toast('There is nothing to paste.'), no);
  }
  at(pf) { setTimeout(() => { const h = document.getElementById('uh'); if (h && h.offsetParent && this.state.pf === pf) h.focus({ preventScroll: true }); }, 40); }
  async take(list, to) {
    const pf = to || this.state.pf, P = PF[pf];
    if (!list.length || this.box(pf).k === 'send') return;
    const pasted = typeof list[0] === 'string', name = pasted ? 'What you pasted' : list.length > 1 ? list.length + ' files' : list[0].name, n = (this.nth = (this.nth || 0) + 1);
    document.getElementById('left').open = false;
    this.put(pf, { k: 'read', name }); this.setState({ say: '' });
    const good = [], bad = [], seen = new Map(), other = {}; let broken = '';
    for (const x of list) {
      const own = list.length > 1 ? x.name + ', ' : '';
      let r; try { r = readFile(typeof x === 'string' ? x : await x.text(), pf); } catch (e) { r = { rows: [], broken: "This file can't be opened." }; }
      if (n !== this.nth) return;
      if (r.broken) { broken = broken || r.broken; if (own) bad.push({ at: x.name, why: r.broken }); }
      r.rows.forEach((w) => {
        const at = own && /^(Line|Account) /.test(w.at) ? own + w.at.toLowerCase() : w.at, { v, k } = w.login;
        if (k !== pf) { if (k) other[k] = (other[k] || 0) + 1; bad.push({ at, why: k ? 'This is for ' + PF[k].name : 'No ' + P.one + ' found' }); }
        else if (seen.has(v)) bad.push({ at, why: 'Same ' + P.one + ' as ' + seen.get(v).replace(/^(Line|Account) /, (m) => m.toLowerCase()) });
        else { seen.set(v, at); good.push(w.a); }
      });
    }
    // the right file on the wrong platform: say so, and offer to move it over
    const swap = good.length ? '' : Object.keys(other).sort((a, b) => other[b] - other[a])[0] || '';
    this.hold = swap ? list : null;
    this.put(pf, good.length ? { k: 'ready', name, good, bad } : { k: 'none', name, swap, bad: broken && list.length === 1 || swap ? [] : bad, why: list.length === 1 ? broken : '' });
    this.at(pf);
  }
  swap() { const to = this.box().swap, list = this.hold; this.hold = null; this.put(this.state.pf, { k: 'idle' }); location.hash = 'upload/' + to; if (list) this.take(list, to); }
  send() {
    const pf = this.state.pf, U = this.box(); if (!U.good || U.k === 'send') return;
    const n = U.good.length, keep = { name: U.name, good: U.good, bad: U.bad };
    this.setState({ was: null, rise: false }); this.put(pf, Object.assign({ k: 'send', part: 0, n }, keep));
    AdminData.upload(pf, U.good, (part) => { const b = this.box(pf); if (b.k === 'send') this.put(pf, Object.assign({}, b, { part: Math.max(0, Math.min(1, part)) })); }).then((r) => {
      this.put(pf, { k: 'done', added: r.added, already: r.already || 0 }); this.at(pf);
      return AdminData.stock().then((stk) => {
        const old = this.state.stk, was = {}, order = Object.assign({}, this.state.order); if (old) old[pf].countries.forEach((c) => { was[c.code] = c.stock; });
        order[pf] = (order[pf] || []).concat(stk[pf].countries.map((c) => c.code).filter((c) => (order[pf] || []).indexOf(c) < 0));
        this.setState({ stk, stE: null, order, was: { pf, by: was }, rise: true, say: many(r.added, PF[pf].name + ' account') + ' added. ' + f(stk[pf].total) + ' ' + PF[pf].at + '.' });
      }, () => this.loadStk());
    }, (e) => { this.put(pf, Object.assign({ k: 'fail', msg: oops(e) }, keep)); this.at(pf); });
  }

  // ---- users
  loadUs(patch) {
    this.setState(Object.assign({ usE: null, usB: true }, patch));
    const s = this.state, n = (this.un = (this.un || 0) + 1), last = (g) => (v) => { if (n === this.un) g(v); };
    return AdminData.users({ q: s.q.trim(), sort: s.sort, page: s.pg }).then(last((us) => this.setState({ us, usB: false })), last((e) => this.setState({ us: null, usE: e || {}, usB: false })));
  }
  find(q) { this.setState({ q, pg: 1 }); clearTimeout(this.qt); this.qt = setTimeout(() => this.loadUs(), 220); }
  loadU() {
    const id = this.state.uid, mine = (g) => (v) => { if (id === this.state.uid) g(v); };
    this.setState({ uE: null }); this.loadH();
    return AdminData.user(id).then(mine((u) => { const first = !this.state.u; this.setState({ u }); this.name(); if (first && !this.state.dg) setTimeout(() => { const h = document.getElementById('huv'); if (h.offsetParent) h.focus({ preventScroll: true }); }, 30); }), mine((e) => this.setState({ uE: e || {} })));
  }
  loadH(patch) {
    this.setState(Object.assign({ hE: null }, patch)); const { uid, ht, hp } = this.state, n = (this.hn = (this.hn || 0) + 1);
    return AdminData[ht](uid, hp).then((h) => { if (n === this.hn) this.setState({ h: Object.assign({ of: ht }, h) }); }, (e) => { if (n === this.hn) this.setState({ h: null, hE: e || {} }); });
  }
  loadAds() { this.setState({ adE: null }); return AdminData.admins().then((ads) => this.setState({ ads }), (adE) => this.setState({ adE: adE || {} })); }

  // ---- the dialog and the line at the bottom. k is what it asks: add or rm an admin, mk: this user an admin, ba: balance, su: suspend
  ask(k, a) {
    this.from = document.activeElement; this.setState({ to: '', dg: { k, a, v: '', am: '', no: '', take: false, er: '', bad: '', wait: false } });
    setTimeout(() => { const i = document.getElementById(matchMedia('(pointer: fine)').matches ? { add: 'd-un', ba: 'd-am', su: 'd-no' }[k] || 'hdl' : 'hdl'); if (i) i.focus({ preventScroll: true }); }, 40);
  }
  shut() { if (this.state.dg && this.state.dg.wait) return; const b = this.from; this.setState({ dg: null }); setTimeout(() => { if (b && b.isConnected && b.offsetParent) b.focus({ preventScroll: true }); else document.getElementById('content').focus({ preventScroll: true }); }, 30); }
  trap(e) {
    const m = document.getElementById('dlg'), all = Array.from(m.querySelectorAll('button, input')).filter((x) => x.offsetParent), a = document.activeElement, one = all[0], end = all[all.length - 1];
    if (!m.contains(a)) { e.preventDefault(); one.focus(); } else if (e.shiftKey && (a === one || a.id === 'hdl')) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && a === end) { e.preventDefault(); one.focus(); }
  }
  dset(p) { if (this.state.dg) this.setState({ dg: Object.assign({}, this.state.dg, p) }); }
  dgo() {
    const D = this.state.dg, k = D.k, name = D.v.trim().replace(/^@/, ''), note = D.no.trim(), c = cents(D.am); if (D.wait) return;
    const bad = (er, field) => { this.dset({ er, bad: field || '', wait: false }); const i = field && document.getElementById(field); if (i) i.focus(); };
    if (k === 'add' && !name) return bad('Enter a username.', 'd-un');
    if (k === 'add' && (this.state.ads || []).some((a) => a.username.toLowerCase() === name.toLowerCase())) return bad(name + ' is already an admin.', 'd-un');
    if (k === 'ba' && !c) return bad('Enter an amount.', 'd-am');
    if (k === 'ba' && D.take && c > D.a.balance_cents) return bad('They only have ' + money(D.a.balance_cents) + '.', 'd-am');
    if ((k === 'ba' || k === 'su') && !note) return bad('Say why, so other admins know.', 'd-no');
    this.dset({ wait: true, er: '', bad: '' });
    const job = k === 'add' ? AdminData.add(name) : k === 'mk' ? AdminData.add(D.a.username) : k === 'rm' ? AdminData.remove(D.a.id) : k === 'ba' ? AdminData.balance(D.a.id, D.take ? -c : c, note) : AdminData.suspend(D.a.id, note);
    job.then((a) => {
      const l = this.state.ads || []; this.dset({ wait: false });
      if (k === 'add') this.setState({ ads: l.concat(a) }); else if (k === 'rm') this.setState({ ads: l.filter((x) => x.id !== D.a.id) }); else if (k === 'mk') this.setState({ u: Object.assign({}, D.a, { admin: true }) }); else this.setState({ u: a });
      if (k === 'ba') this.loadH({ ht: 'changes', hp: 1 });
      this.shut(); this.toast(k === 'add' ? a.username + ' is an admin now.' : k === 'mk' ? D.a.username + ' is an admin now.' : k === 'rm' ? D.a.username + ' is no longer an admin.' : k === 'su' ? a.username + ' is suspended.' : a.username + ' now has ' + money(a.balance_cents) + '.');
    }, (e) => bad(oops(e), { add: 'd-un', ba: 'd-am', su: 'd-no' }[k]));
  }
  restore() { const u = this.state.u; if (this.rw) return; this.rw = true; AdminData.restore(u.id).then((a) => { this.setState({ u: a }); this.toast(a.username + ' can log in again.'); document.getElementById('huv').focus({ preventScroll: true }); }, (e) => this.toast(oops(e))).then(() => { this.rw = false; }); }
  toast(to) { this.setState({ to }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ to: '' }), 6000); }

  renderVals() {
    const s = this.state, on = (v) => v ? 'block' : 'none', fx = (v) => v ? 'flex' : 'none', btn = (v) => v ? 'inline-flex' : 'none', pf = s.pf, P = PF[pf], U = s.up[pf], k = U.k, S = s.stk && s.stk[pf];
    const pic = (a) => ({ p: a ? BotsAccount.picture(a.picture) : 'none', i: a && BotsAccount.picture(a.picture) === 'none' ? a.username.charAt(0).toUpperCase() : '' }), cur = (v) => v ? 'page' : 'false', seen = (t) => t ? ago(t).replace(/^on /, '') : 'never';
    const o = { noD: on(s.no), yesD: s.no ? 'none' : '', upD: on(!s.tab), usD: on(s.tab === 1 && !s.uid), uvD: on(s.tab === 1 && s.uid), adD: on(s.tab === 2), cu: { up: cur(!s.tab), us: cur(s.tab === 1), ad: cur(s.tab === 2) }, upH: '#upload' + (pf === 'roblox' ? '' : '/' + pf), pfN: P.name, say: s.say, to: s.to, toD: fx(s.to), toX: () => this.setState({ to: '' }) };
    o.me = Object.assign({ n: s.me ? s.me.username : '' }, pic(s.me));

    // the platforms, each with what it has in stock
    o.pfs = PFS.map((x) => ({ href: '#upload' + (x === 'roblox' ? '' : '/' + x), on: String(x === pf), tl: x, ic: '#i-' + x, name: PF[x].name, n: s.up[x].k === 'send' ? 'Uploading\u2026' : s.stk ? f(s.stk[x].total) : '\u2014' }));

    // the upload box
    const bad = U.bad || [], n = U.good ? U.good.length : 0, idle = k === 'idle', part = U.part || 0;
    o.u = {
      o: s.over ? 'over' : '', one: P.one, idleD: fx(idle), saysD: fx(!idle && k !== 'send'), sendD: fx(k === 'send'),
      h: k === 'read' ? 'Reading\u2026' : k === 'ready' ? many(n, P.name + ' account') + ' ready' : k === 'none' ? (U.swap ? 'These are ' + PF[U.swap].name + ' accounts' : 'No ' + P.name + ' accounts found') : k === 'done' ? many(U.added, P.name + ' account') + ' added' : k === 'fail' ? "That didn't upload" : '',
      p: k === 'none' && !U.swap && U.why ? U.why : k === 'done' ? (U.already ? (U.already === 1 ? '1 was' : f(U.already) + ' were') + ' already ' + PF[pf].at + ' and left out.' : '') : k === 'fail' ? U.msg : U.name || '',
      goD: btn(k === 'ready' || k === 'fail' || U.swap), goL: k === 'fail' ? 'Try again' : U.swap ? 'Switch to ' + PF[U.swap].name : 'Upload ' + many(n, 'account'), reD: btn(k !== 'read'), reL: k === 'done' ? 'Upload more' : 'Choose another file',
      n: f(Math.round(part * (U.n || 0))), of: f(U.n), now: String(Math.round(part * 100)), w: (part * 100).toFixed(1) + '%',
      badD: on(bad.length && k !== 'send' && k !== 'done'), badT: many(bad.length, 'account') + " can't be used" + (n ? " and won't be uploaded" : ''), bad: bad.slice(0, 200).concat(bad.length > 200 ? [{ at: 'And ' + f(bad.length - 200) + ' more', why: '' }] : []),
      pick: () => this.pick(), paste: () => this.paste(), go: () => U.swap ? this.swap() : this.send(), file: (e) => this.take(Array.from(e.target.files))
    };
    o.u.pD = on(o.u.p);

    // what this platform has in stock
    const by = {}; (S ? S.countries : []).forEach((c) => { by[c.code] = c; });
    const was = s.was && s.was.pf === pf ? s.was.by : null, max = Math.max(1, ...(S ? S.countries : []).map((c) => c.stock)), rows = !S ? [] : (s.order[pf] || []).filter((c) => by[c]).map((code) => {
      const c = by[code], up = was ? c.stock - (was[code] || 0) : 0, key = pf + code, open = !!s.open[key];
      return { name: c.name, fl: flag(code), n: c.stock ? f(c.stock) : 'None', none: c.stock ? '' : 'none', w: c.stock ? Math.max(0.8, c.stock / max * 100).toFixed(2) + '%' : '0%', up: '+' + f(up), upD: up > 0 ? '' : 'none',
        say: c.name + ', ' + (c.stock ? f(c.stock) : 'none') + ' ' + PF[pf].at, open: String(open), ctD: open ? 'grid' : 'none', tgl: () => this.setState({ open: Object.assign({}, this.state.open, { [key]: !open }) }),
        cities: open ? c.cities.slice().sort((a, b) => b.stock - a.stock).map((x) => ({ name: x.name, n: x.stock ? f(x.stock) : 'None', none: x.stock ? '' : 'none' })) : [] };
    }), half = Math.ceil(rows.length / 2);
    o.st = {
      hd: pf === 'instagram' ? 'Pool by region' : 'Stock by region', all: s.stk ? f(PFS.reduce((t, x) => t + s.stk[x].total, 0)) : '', okD: S ? 'flex' : 'none', liD: S ? 'grid' : 'none', ldD: on(!S && !s.stE), erD: fx(!S && s.stE), er: s.stE ? oops(s.stE) : '', agD: btn(!off(s.stE)), again: () => this.loadStk(),
      most: String(!s.few), few: String(s.few), mostT: () => this.sort(false), fewT: () => this.sort(true), rise: s.rise ? 'rise' : '',
      unD: on(S && S.ungrouped), un: S && S.ungrouped ? many(S.ungrouped, 'account') + (S.ungrouped === 1 ? ' has' : ' have') + ' no region yet' : '',
      cols: [{ rows: rows.slice(0, half) }, { rows: rows.slice(half) }]
    };

    // all users
    const L = s.us, pager = (l, move) => { const p = l ? l.page : 1, per = l ? l.per_page : 1, end = l ? Math.min(l.total, p * per) : 0; return { pgD: fx(l && l.total > per), pgT: l ? f((p - 1) * per + 1) + '\u2013' + f(end) + ' of ' + f(l.total) : '', noP: String(p <= 1), noN: String(!l || end >= l.total), prev: () => { if (p > 1) move(p - 1); }, next: () => { if (l && end < l.total) move(p + 1); } }; };
    o.us = Object.assign({
      total: L && !s.q.trim() ? many(L.total, 'user') : '', q: s.q, on: (e) => this.find(e.target.value), busy: String(s.usB), liD: on(L && L.users.length), ldD: on(!L && !s.usE), erD: fx(s.usE), er: s.usE ? oops(s.usE) : '', agD: btn(!off(s.usE)), again: () => this.loadUs(),
      noneD: fx(L && !L.users.length), none: s.q.trim() ? 'No users match \u201c' + s.q.trim() + '\u201d' : 'No users yet', noneP: s.q.trim() ? 'Check the spelling, or try their email.' : 'Everyone who signs up shows here.', clrD: btn(s.q.trim()), clr: () => { this.setState({ q: '', pg: 1 }); this.loadUs(); document.getElementById('uq').focus(); },
      sorts: [['newest', 'Newest'], ['active', 'Last active'], ['spent', 'Most spent']].map(([v, t]) => ({ t, on: String(s.sort === v), go: () => { if (s.sort !== v) this.loadUs({ sort: v, pg: 1 }); } })),
      rows: L ? L.users.map((a) => Object.assign({ href: '#users/' + encodeURIComponent(a.id), n: a.username, mail: a.email || 'No email', bal: money(a.balance_cents), spent: money(a.spent_cents), orders: f(a.orders), seen: a.suspended ? 'Suspended' : seen(a.last_active_at), offC: a.suspended ? 'off' : '' }, pic(a))) : []
    }, pager(L, (pg) => { this.loadUs({ pg }); document.getElementById('content').scrollTop = 0; scrollTo(0, 0); }));

    // one user
    const u = s.u, H = s.h && s.h.of === s.ht ? s.h : null, od = s.ht === 'orders', list = H ? od ? H.orders : H.changes : [];
    o.v = Object.assign({
      okD: on(u), ldD: on(!u && !s.uE), erD: fx(!u && s.uE), er: s.uE ? (s.uE.status === 404 ? "This user can't be found." : oops(s.uE)) : '', agD: btn(!off(s.uE) && !(s.uE && s.uE.status === 404)), again: () => this.loadU(),
      n: u ? u.username : '', mail: u ? u.email || 'No email' : '', bal: u ? money(u.balance_cents) : '', acD: fx(u && !u.admin), mkD: btn(u && !u.admin && !u.suspended), suD: btn(u && !u.admin && !u.suspended), reD: on(u && u.suspended),
      sus: u && u.suspended ? 'Suspended ' + ago(u.suspended.at) + (u.suspended.by ? ' by ' + u.suspended.by : '') + (u.suspended.note ? ': ' + u.suspended.note : '') : '',
      facts: !u ? [] : [['Spent', money(u.spent_cents)], ['Orders', f(u.orders)], ['Joined', date(u.created_at)], ['Last active', cap(seen(u.last_active_at))], ['Logs in with', (u.logins || []).join(', ')], ['Two-step login', u.two_step ? 'On' : 'Off']].concat(u.admin ? [['Admin', 'Yes']] : [], [['User ID', u.id]]).map(([k, v]) => ({ k, v, c: '' })),
      mk: () => this.ask('mk', u), su: () => this.ask('su', u), ba: () => this.ask('ba', u), re: () => this.restore(),
      t0: String(od), t1: String(!od), t0T: () => { if (!od) this.loadH({ ht: 'orders', hp: 1 }); }, t1T: () => { if (od) this.loadH({ ht: 'changes', hp: 1 }); },
      liD: on(list.length), hlD: on(!s.hE && !list.length), hl: !H ? 'Loading\u2026' : od ? 'No orders yet.' : 'Nothing has changed their balance yet.', heD: fx(s.hE), he: s.hE ? oops(s.hE) : '', hAgain: () => this.loadH(),
      rows: list.map((r) => od ? { tl: r.platform, ic: '#i-' + r.platform, pf: (PF[r.platform] || { name: '' }).name, tlD: '', t: r.title, sub: day(r.created_at) + (r.location ? ' \u00b7 ' + place(r.location) : ''), amt: r.total_cents == null ? '' : money(r.total_cents), st: cap(r.status), c: r.status === 'failed' ? 'off' : '' }
        : { tl: '', ic: '', pf: '', tlD: 'none', t: r.title, sub: r.note || '', amt: signed(r.cents), st: day(r.created_at), c: '' })
    }, pic(u), pager(H, (hp) => this.loadH({ hp })));

    // all admins: you first, then whoever was here last
    const mine = s.me && s.me.id, ads = (s.ads || []).slice().sort((a, b) => (b.id === mine) - (a.id === mine) || new Date(b.last_active_at || 0) - new Date(a.last_active_at || 0));
    o.ad = {
      liD: on(s.ads), ldD: on(!s.ads && !s.adE), erD: fx(!s.ads && s.adE), er: s.adE ? oops(s.adE) : '', agD: btn(!off(s.adE)), again: () => this.loadAds(), add: () => this.ask('add'),
      rows: ads.map((a) => Object.assign({ href: '#users/' + encodeURIComponent(a.id), n: a.username, mail: a.email, seen: seen(a.last_active_at), two: a.two_step ? 'on' : 'off', offC: a.two_step ? '' : 'off', youD: a.id === mine ? 'inline' : 'none', rmD: btn(a.id !== mine), rm: () => this.ask('rm', a) }, pic(a)))
    };

    // the dialog
    const D = s.dg || { k: '', v: '', am: '', no: '' }, dk = D.k, who = D.a ? D.a.username : '', c = cents(D.am), next = dk === 'ba' ? D.a.balance_cents + (D.take ? -c : c) : 0, is = (id) => D.bad === id;
    o.d = {
      D: on(s.dg), h: { add: 'Add an admin', mk: 'Make ' + who + ' an admin?', rm: 'Remove ' + who + '?', ba: "Change " + who + "'s balance", su: 'Suspend ' + who + '?' }[dk] || '',
      p: { add: 'They need a bots.sc account. Admins can upload accounts, change balances, suspend users, and add or remove other admins.', mk: 'Admins can upload accounts, change balances, suspend users, and add or remove other admins.', rm: 'They lose access to the admin panel straight away. Their own bots.sc account stays as it is.', ba: '', su: "They're logged out and can't log in or order until an admin lets them back in. Orders they've already paid for still arrive, and their balance stays." }[dk] || '',
      pD: on(dk !== 'ba'), inD: on(dk === 'add'), baD: on(dk === 'ba'), noD: on(dk === 'ba' || dk === 'su'), v: D.v, on: (e) => this.dset({ v: e.target.value, er: '', bad: '' }), unC: is('d-un') ? 'bad' : '', unB: String(is('d-un')),
      add: String(!D.take), tak: String(!!D.take), addT: () => this.dset({ take: false, er: '', bad: '' }), takT: () => this.dset({ take: true, er: '', bad: '' }), am: D.am, amOn: (e) => this.dset({ am: e.target.value, er: '', bad: '' }), amC: is('d-am') ? 'bad' : '', amB: String(is('d-am')),
      nb: dk !== 'ba' ? '' : c && next >= 0 ? money(D.a.balance_cents) + ' now, ' + money(next) + ' after' : money(D.a.balance_cents) + ' now', no: D.no, noOn: (e) => this.dset({ no: e.target.value, er: '', bad: '' }), noP: dk === 'su' ? 'Chargeback on two payments' : 'Refund for a late order', noC: is('d-no') ? 'bad' : '', noB: String(is('d-no')),
      er: D.er || '', erC: D.er ? 'bad' : '', erD: on(s.dg && (D.er || dk === 'add' || dk === 'ba' || dk === 'su')), dis: String(!!D.wait), b: D.wait ? 'One moment\u2026' : { add: 'Add admin', mk: 'Make admin', rm: 'Remove', su: 'Suspend', ba: (D.take ? 'Take away' : 'Add') + (c ? ' ' + money(c) : '') }[dk] || '', x: () => this.shut(), go: (e) => { e.preventDefault(); this.dgo(); }
    };
    return o;
  }
}

const app = mount(Component, document.getElementById('app'), document.getElementById('root'));
app.name();
addEventListener('hashchange', () => { if (location.hash !== '#content') app.go(); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('content').focus(); });
