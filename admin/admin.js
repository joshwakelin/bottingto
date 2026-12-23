// The admin panel: Upload (with what's in stock, by region) and All admins. What it asks for is in data.js; the renderer is the
// dashboard's own, in ../panel/core.js.
//
// Cookies are logins. A file is read here, on this page, only to count it and leave out what can't be used. No cookie is ever shown,
// kept in the browser or written to the console, and the page forgets them as soon as they are sent.
const TABS = ['upload', 'admins'], TITLES = ['Upload', 'All admins'], tabNow = () => Math.max(0, TABS.indexOf(location.hash.slice(1)));
const many = (n, w) => f(n) + ' ' + w + (n === 1 ? '' : 's'), oops = (e) => e && (e.status || e.code) && e.message ? e.message : OFFLINE;

// What is in a file: { good: [accounts to send], bad: [{ at, why }], broken: a reason nothing could be read }
const cookieOf = (c) => { const v = typeof c === 'string' ? c.trim() : ''; return !/\s/.test(v) && (v.startsWith('_|WARNING') ? v.length > 120 : v.length >= 100) ? v : ''; };
function readFile(text) {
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
    list.forEach((a, i) => out.push({ at: a && typeof a.username === 'string' && a.username ? a.username : 'Account ' + f(i + 1), cookie: cookieOf(a && a.cookie), a }));
  } else t.split(/\r?\n/).forEach((l, i) => { const c = cookieOf(l); if (l.trim()) out.push({ at: 'Line ' + f(i + 1), cookie: c, a: { cookie: c } }); });
  return { rows: out };
}

class Component extends DCLogic {
  constructor(p) {
    super(p);
    // tab, me, no: this account isn't an admin; ads and stk the two lists, adE and stE why one didn't load; few: fewest first,
    // order the regions as they stand, open the ones showing cities, was the stock before the last upload, rise while it comes in;
    // up the upload box, over a file is being held over the page; dg the dialog; to the line at the bottom
    this.state = { tab: tabNow(), me: null, no: false, ads: null, adE: null, stk: null, stE: null, few: false, order: [], open: {}, was: null, rise: false, up: { k: 'idle' }, over: false, dg: null, to: '', say: '' };
  }
  componentDidMount() {
    this.tide = new Tide(document.querySelector('#tide canvas')); this.tide.rise(36);
    this.boot();
    document.addEventListener('keydown', (e) => { if (this.state.dg) { if (e.key === 'Escape') this.shut(); else if (e.key === 'Tab') this.trap(e); } });
    // a file can be dropped anywhere on the page, and pasting works without pressing the button
    const can = () => !this.state.tab && !this.state.dg && ['send', 'read'].indexOf(this.state.up.k) < 0, files = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') >= 0;
    let off; const out = () => { clearTimeout(off); this.setState({ over: false }); };
    addEventListener('dragover', (e) => { if (!files(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = can() ? 'copy' : 'none'; if (can() && !this.state.over) this.setState({ over: true }); clearTimeout(off); off = setTimeout(out, 180); });
    addEventListener('drop', (e) => { if (!files(e)) return; e.preventDefault(); out(); if (can()) this.take(Array.from(e.dataTransfer.files)); });
    addEventListener('paste', (e) => {
      if (!can() || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'file') return;
      const d = e.clipboardData, l = d ? Array.from(d.files) : []; if (l.length) this.take(l); else if (d && d.getData('text').trim()) this.take([d.getData('text')]);
    });
    addEventListener('beforeunload', (e) => { if (this.state.up.k === 'send') e.preventDefault(); });
  }
  componentDidUpdate() {
    if (!this.tide) return;
    const { up, over } = this.state, v = up.k === 'send' ? up.part * 100 + '%' : over ? 81 : up.k === 'ready' ? 57 : 36;
    if (v !== this.high) { this.high = v; this.tide.rise(v); }
    this.tide.wake(over || up.k === 'send' || up.k === 'read');
  }
  boot() {
    AdminData.me().then((me) => this.setState({ me }), (e) => { if (e && e.status === 401) location.href = CONFIG.signIn + '?next=' + encodeURIComponent(location.pathname + location.hash); else if (e && e.status === 403) this.setState({ no: true }); });
    this.loadAds(); this.loadStk();
  }
  loadAds() { this.setState({ adE: null }); return AdminData.admins().then((ads) => this.setState({ ads }), (adE) => this.setState({ adE: adE || {} })); }
  loadStk() {
    this.setState({ stE: null });
    return AdminData.stock().then((stk) => { this.setState({ stk }); this.sort(this.state.few); }, (stE) => this.setState({ stE: stE || {} }));
  }
  sort(few) { this.setState({ few, was: null, rise: false, order: this.state.stk.countries.slice().sort((a, b) => (few ? a.stock - b.stock : b.stock - a.stock) || a.name.localeCompare(b.name)).map((c) => c.code) }); }

  // ---- upload
  pick() { const i = document.getElementById('file'); i.value = ''; i.click(); }
  paste() {
    const no = () => this.toast(matchMedia('(pointer: coarse)').matches ? "Your browser didn't allow that. Choose a file instead." : "Your browser didn't allow that. Press Ctrl+V or ⌘V instead.");
    if (!navigator.clipboard || !navigator.clipboard.readText) return no();
    navigator.clipboard.readText().then((t) => t.trim() ? this.take([t]) : this.toast('There is nothing to paste.'), no);
  }
  at() { setTimeout(() => { const h = document.getElementById('uh'); if (h && h.offsetParent) h.focus({ preventScroll: true }); }, 40); }
  async take(list) {
    if (!list.length || this.state.up.k === 'send') return;
    const name = typeof list[0] === 'string' ? 'What you pasted' : list.length > 1 ? list.length + ' files' : list[0].name, n = (this.nth = (this.nth || 0) + 1);
    document.getElementById('left').open = false;
    this.setState({ up: { k: 'read', name }, say: '' });
    const good = [], bad = [], seen = new Map(); let broken = '';
    for (const x of list) {
      const own = list.length > 1 ? x.name + ', ' : '';
      let r; try { r = readFile(typeof x === 'string' ? x : await x.text()); } catch (e) { r = { rows: [], broken: "This file can't be opened." }; }
      if (n !== this.nth) return;
      if (r.broken) { broken = broken || r.broken; if (own) bad.push({ at: x.name, why: r.broken }); }
      r.rows.forEach((w) => {
        const at = own && /^(Line|Account) /.test(w.at) ? own + w.at.toLowerCase() : w.at;
        if (!w.cookie) bad.push({ at, why: 'No cookie found' });
        else if (seen.has(w.cookie)) bad.push({ at, why: 'Same cookie as ' + seen.get(w.cookie).replace(/^(Line|Account) /, (m) => m.toLowerCase()) });
        else { seen.set(w.cookie, at); good.push(w.a); }
      });
    }
    this.setState({ up: good.length ? { k: 'ready', name, good, bad } : { k: 'none', name, bad: broken && !bad.length ? [] : bad, why: list.length === 1 ? broken : '' } });
    this.at();
  }
  send() {
    const U = this.state.up; if (!U.good || U.k === 'send') return;
    const n = U.good.length, keep = { name: U.name, good: U.good, bad: U.bad };
    this.setState({ was: null, rise: false, up: Object.assign({ k: 'send', part: 0, n }, keep) });
    AdminData.upload(U.good, (part) => { if (this.state.up.k === 'send') this.setState({ up: Object.assign({}, this.state.up, { part: Math.max(0, Math.min(1, part)) }) }); }).then((r) => {
      this.setState({ up: { k: 'done', added: r.added, already: r.already || 0, bad: [] } }); this.at();
      return AdminData.stock().then((stk) => {
        // the regions keep their places while the water comes in
        const old = this.state.stk, was = {}; (old ? old.countries : []).forEach((c) => { was[c.code] = c.stock; });
        const order = this.state.order.concat(stk.countries.map((c) => c.code).filter((c) => this.state.order.indexOf(c) < 0));
        this.setState({ stk, stE: null, order, was, rise: true, say: many(r.added, 'account') + ' added. ' + f(stk.total) + ' in stock.' });
        clearTimeout(this.rt); this.rt = setTimeout(() => this.setState({ rise: false }), 5200);
      }, () => this.loadStk());
    }, (e) => { this.setState({ up: Object.assign({ k: 'fail', msg: oops(e) }, keep) }); this.at(); });
  }

  // ---- admins, the dialog and the line at the bottom
  ask(k, a) {
    this.from = document.activeElement; this.setState({ to: '', dg: { k, a, v: '', er: '', wait: false } });
    setTimeout(() => { const i = document.getElementById(k === 'add' && matchMedia('(pointer: fine)').matches ? 'd-un' : 'hdl'); if (i) i.focus({ preventScroll: true }); }, 40);
  }
  shut() { if (this.state.dg && this.state.dg.wait) return; const b = this.from; this.setState({ dg: null }); setTimeout(() => { if (b && b.isConnected && b.offsetParent) b.focus({ preventScroll: true }); else document.getElementById('content').focus({ preventScroll: true }); }, 30); }
  trap(e) {
    const m = document.getElementById('dlg'), all = Array.from(m.querySelectorAll('button, input')).filter((x) => x.offsetParent), a = document.activeElement, one = all[0], end = all[all.length - 1];
    if (!m.contains(a)) { e.preventDefault(); one.focus(); } else if (e.shiftKey && (a === one || a.id === 'hdl')) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && a === end) { e.preventDefault(); one.focus(); }
  }
  dset(p) { if (this.state.dg) this.setState({ dg: Object.assign({}, this.state.dg, p) }); }
  dgo() {
    const D = this.state.dg, name = D.v.trim().replace(/^@/, ''); if (D.wait) return;
    const bad = (er) => { this.dset({ er, wait: false }); const i = document.getElementById('d-un'); if (i.offsetParent) i.focus(); };
    if (D.k === 'add') {
      if (!name) return bad('Enter a username.');
      if ((this.state.ads || []).some((a) => a.username.toLowerCase() === name.toLowerCase())) return bad(name + ' is already an admin.');
    }
    this.dset({ wait: true, er: '' });
    (D.k === 'add' ? AdminData.add(name) : AdminData.remove(D.a.id)).then((a) => {
      const l = this.state.ads || [];
      this.dset({ wait: false }); this.setState({ ads: D.k === 'add' ? l.concat(a) : l.filter((x) => x.id !== D.a.id) }); this.shut();
      this.toast(D.k === 'add' ? a.username + ' is an admin now.' : D.a.username + ' is no longer an admin.');
    }, (e) => bad(oops(e)));
  }
  toast(to) { this.setState({ to }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ to: '' }), 6000); }

  renderVals() {
    const s = this.state, on = (v) => v ? 'block' : 'none', U = s.up, k = U.k, S = s.stk, pic = (a) => ({ p: a ? BotsAccount.picture(a.picture) : 'none', i: a && BotsAccount.picture(a.picture) === 'none' ? a.username.charAt(0).toUpperCase() : '' });
    const o = { noD: on(s.no), yesD: s.no ? 'none' : '', upD: on(!s.tab), adD: on(s.tab === 1), cu: { up: s.tab ? 'false' : 'page', ad: s.tab ? 'page' : 'false' }, say: s.say, to: s.to, toD: s.to ? 'flex' : 'none', toX: () => this.setState({ to: '' }) };
    o.me = Object.assign({ n: s.me ? s.me.username : '' }, pic(s.me));

    // the upload box
    const bad = U.bad || [], n = U.good ? U.good.length : 0, idle = k === 'idle';
    o.u = {
      o: s.over ? 'over' : '', idleD: idle ? 'flex' : 'none', saysD: !idle && k !== 'send' ? 'flex' : 'none', sendD: k === 'send' ? 'flex' : 'none',
      h: k === 'read' ? 'Reading\u2026' : k === 'ready' ? many(n, 'account') + ' ready' : k === 'none' ? 'No accounts to upload' : k === 'done' ? many(U.added, 'account') + ' added' : k === 'fail' ? "That didn't upload" : '',
      p: k === 'none' ? U.why || 'No cookies were found in ' + (U.name === 'What you pasted' ? 'what you pasted.' : U.name + '.') : k === 'done' ? (U.already ? (U.already === 1 ? '1 was' : f(U.already) + ' were') + ' already in stock and left out.' : '') : k === 'fail' ? U.msg : U.name || '',
      goD: k === 'ready' || k === 'fail' ? 'inline-flex' : 'none', goL: k === 'fail' ? 'Try again' : 'Upload ' + many(n, 'account'), reD: k === 'read' ? 'none' : 'inline-flex', reL: k === 'done' ? 'Upload more' : 'Choose another file',
      n: f(Math.round((U.part || 0) * (U.n || 0))), of: f(U.n), now: String(Math.round((U.part || 0) * 100)),
      badD: on(bad.length && k !== 'send' && k !== 'done'), badT: many(bad.length, 'account') + " can't be used" + (n ? " and won't be uploaded" : ''), bad: bad.slice(0, 200).concat(bad.length > 200 ? [{ at: 'And ' + f(bad.length - 200) + ' more', why: '' }] : []),
      pick: () => this.pick(), paste: () => this.paste(), go: () => this.send(), file: (e) => this.take(Array.from(e.target.files))
    };
    o.u.pD = on(o.u.p);

    // what's in stock
    const by = {}; (S ? S.countries : []).forEach((c) => { by[c.code] = c; });
    const max = Math.max(1, ...(S ? S.countries : []).map((c) => c.stock)), rows = !S ? [] : s.order.filter((c) => by[c]).map((code) => {
      const c = by[code], up = s.was ? c.stock - (s.was[code] || 0) : 0, num = c.stock ? f(c.stock) : 'None', open = !!s.open[code];
      return { name: c.name, fl: flag(code), n: num, none: c.stock ? '' : 'none', w: c.stock ? Math.max(0.8, c.stock / max * 100).toFixed(2) + '%' : '0%', on: s.rise && up > 0 ? 'on' : '', up: '+' + f(up), upD: up > 0 ? '' : 'none',
        say: c.name + ', ' + (c.stock ? f(c.stock) + ' in stock' : 'none in stock'), open: String(open), ctD: open ? 'grid' : 'none', tgl: () => this.setState({ open: Object.assign({}, this.state.open, { [code]: !open }) }),
        cities: open ? c.cities.slice().sort((a, b) => b.stock - a.stock).map((x) => ({ name: x.name, n: x.stock ? f(x.stock) : 'None', none: x.stock ? '' : 'none' })) : [] };
    }), half = Math.ceil(rows.length / 2);
    o.st = {
      total: S ? f(S.total) : '\u2014', okD: S ? 'flex' : 'none', liD: S ? 'grid' : 'none', ldD: on(!S && !s.stE), erD: !S && s.stE ? 'flex' : 'none', er: s.stE ? oops(s.stE) : '', agD: s.stE && s.stE.code === 'not_connected' ? 'none' : 'inline-flex', again: () => this.loadStk(),
      most: String(!s.few), few: String(s.few), mostT: () => this.sort(false), fewT: () => this.sort(true), rise: s.rise ? 'rise' : '',
      unD: on(S && S.ungrouped), un: S && S.ungrouped ? f(S.ungrouped) + (S.ungrouped === 1 ? ' of them has' : ' of them have') + ' no region yet' : '',
      cols: [{ rows: rows.slice(0, half) }, { rows: rows.slice(half) }]
    };

    // all admins: you first, then whoever was here last
    const mine = s.me && s.me.id, ads = (s.ads || []).slice().sort((a, b) => (b.id === mine) - (a.id === mine) || new Date(b.last_active_at || 0) - new Date(a.last_active_at || 0));
    o.ad = {
      liD: on(s.ads), ldD: on(!s.ads && !s.adE), erD: !s.ads && s.adE ? 'flex' : 'none', er: s.adE ? oops(s.adE) : '', agD: s.adE && s.adE.code === 'not_connected' ? 'none' : 'inline-flex', again: () => this.loadAds(), add: () => this.ask('add'),
      rows: ads.map((a) => Object.assign({ n: a.username, mail: a.email, seen: a.last_active_at ? ago(a.last_active_at) : 'never', two: a.two_step ? 'on' : 'off', offC: a.two_step ? '' : 'off', youD: a.id === mine ? 'inline' : 'none', rmD: a.id === mine ? 'none' : 'inline-flex', rm: () => this.ask('rm', a) }, pic(a)))
    };

    // the dialog
    const D = s.dg, add = D && D.k === 'add';
    o.d = {
      D: on(D), h: !D ? '' : add ? 'Add an admin' : 'Remove ' + D.a.username + '?', p: !D ? '' : add ? 'They need a bots.sc account. Admins can upload accounts, and add or remove other admins.' : 'They lose access to the admin panel straight away. Their own bots.sc account stays as it is.',
      inD: on(add), v: D ? D.v : '', on: (e) => this.dset({ v: e.target.value, er: '' }), er: D ? D.er : '', erC: D && D.er ? 'bad' : '', erD: on(D && (add || D.er)), bad: String(!!(D && D.er)), dis: String(!!(D && D.wait)), b: !D ? '' : D.wait ? 'One moment\u2026' : add ? 'Add admin' : 'Remove', x: () => this.shut(), go: (e) => { e.preventDefault(); this.dgo(); }
    };
    return o;
  }
}

const app = mount(Component, document.getElementById('app'), document.getElementById('root'));
const title = () => { document.title = TITLES[app.state.tab] + ' · bots.sc admin'; };
title();
addEventListener('hashchange', () => { if (location.hash === '#content') return; app.setState({ tab: tabNow(), dg: null, over: false }); title(); document.getElementById('content').scrollTop = 0; scrollTo(0, 0); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); document.getElementById('content').focus(); });
