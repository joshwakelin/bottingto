// The admin panel: Overview (home.js), and what is set up from here: Upload (one platform at a time, with what's in stock by region), Accounts (every account held, to sell or for
// actions), Prices (what each thing costs, and whether it is for sale), and Users (everyone, or only the admins or
// who is suspended, and what can be done to each). What it asks for is in data.js; the renderer is the dashboard's own, in ../panel/core.js.
//
// Cookies and tokens are logins. A file is read here, on this page, only to count it and leave out what can't be used. No login is
// ever shown, kept in the browser or written to the console, and the page forgets them as soon as they are sent.
const TITLES = { 5: 'Overview', 1: 'Users', 0: 'Upload', 3: 'Accounts', 4: 'Prices' }, many = (n, w) => f(n) + ' ' + w + (n === 1 ? '' : 's'), oops = (e) => e && e.status && e.message ? e.message : OFFLINE;
const OVER = matchMedia('(max-width:1339px)'); // no room for an account beside the list: it opens over it
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1), signed = (c) => (c < 0 ? '\u2212' : '+') + money(Math.abs(c));

// Nothing of the panel is drawn until the server has said that an admin is looking (at the end of this file), and it is taken down the
// moment the server says otherwise. Anyone else gets a plain page that doesn't say what is here.
let app = null, ADMIN = null;
function closed(off) {
  app = null; document.title = 'alts.sc'; const box = document.createElement('div'), h = document.createElement('h1'), p = document.createElement('p'), a = document.createElement('a');
  box.className = 'nope'; h.textContent = off ? 'This page didn\u2019t load' : 'Page not found'; p.textContent = off ? 'We couldn\u2019t reach the server.' : 'There is nothing at this address.';
  a.className = 'btn prime sm'; a.href = off ? location.href : '../'; a.textContent = off ? 'Try again' : 'Go to the homepage'; if (off) a.addEventListener('click', (e) => { e.preventDefault(); location.reload(); });
  // a fresh root, so nothing still on its way can draw the panel again
  box.append(h, p, a); const root = document.createElement('div'); root.id = 'root'; root.append(box); document.getElementById('root').replaceWith(root);
}
// Any answer can be that the login has run out: sign in, then come back here. An upload says so in its box instead, so the file isn't lost.
// Being let go as an admin, or suspended, closes the panel.
for (const k of Object.keys(AdminData)) if (k !== 'part') { const ask = AdminData[k]; AdminData[k] = (...a) => ask(...a).catch((e) => { const n = e && e.status; if (n === 401 && k !== 'upload') { location.href = CONFIG.signIn + '?next=' + encodeURIComponent(location.pathname + location.hash); return new Promise(() => {}); } if (n === 403 && (e.code === 'not_admin' || e.code === 'suspended')) { closed(); return new Promise(() => {}); } throw e; }); }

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

// An account is kept to be sold, or for actions: the followers, likes and friend requests we sell, which it does itself and stays ours.
// Every platform's can be either. FIRST is what its page opens on: Instagram's are for actions, as selling them is switched off.
// sale, action and sold are the three lists on the Accounts page.
const FIRST = (pf) => (pf === 'instagram' ? 'action' : 'sale'), KINDS = { sale: { t: 'To sell', w: 'to sell', q: { purpose: 'sale', status: 'available' }, at: '' }, action: { t: 'For actions', w: 'for actions', q: { purpose: 'action', status: 'available' }, at: 'actions' }, sold: { t: 'Sold', w: 'sold', q: { status: 'sold' }, at: 'sold' }, held: { t: 'Held', w: 'held', q: { status: 'held' }, at: 'held' }, retired: { t: 'Retired', w: 'retired', q: { status: 'retired' }, at: 'retired' } };
const toList = (pf, kd) => { const k = kd === FIRST(pf) ? '' : '/' + (KINDS[kd].at || 'sell'); return '#accounts' + (pf === 'roblox' && !k ? '' : '/' + pf + k); };
const COUNTRY = (() => { try { const n = new Intl.DisplayNames(['en'], { type: 'region' }); return (c) => n.of(c.toUpperCase()).replace(' SAR China', ''); } catch (e) { return (c) => c.toUpperCase(); } })();
// the phone an account was made on, by the name people know it by; a file's `model` can be a build name
const phone = (d) => d && [d.name, d.profile, d.model].find((x) => typeof x === 'string' && x.trim()) || '';
// what has happened to an account, in its line of a file, and what tells it apart from the others
// a line can also say that an account has stopped working, or works again
const off = (a) => !!a && typeof a === 'object' && (a.retired === true || /^(retired|dead)$/i.test(a.status)), says = (a) => off(a) || !!a && a.status === 'live';
const acts = (a) => a && typeof a === 'object' && Array.isArray(a.activity) ? a.activity.length : 0, whoIs = (a, v) => a && typeof a === 'object' && (a.roblox_id && 'r' + a.roblox_id || typeof a.uuid === 'string' && a.uuid && 'u' + a.uuid.toLowerCase()) || v && 'c' + v || '';

// What is sold, as the Prices page shows it: [title, what a price is for, [[id, name, a line under it], ...]]. Accounts are the
// same on every platform, and each has its own actions. The prices are the API's.
const ABOUT = [['Accounts', 'Per account', [['accounts', 'Accounts', ''], ['country', 'Country targeting', 'Added to the price'], ['city', 'City targeting', "Added in place of the country's"]]],
  ['Changing accounts', 'Per account', [['avatar', 'Random avatar', ''], ['display_name', 'Display name', ''], ['bio', 'Bio', ''], ['rotate', 'Rotating profile', 'For each month it is on: a new avatar and name every three weeks']]]];
const SOLD = {
  roblox: [...ABOUT, ['Actions', 'Per 100', [['followers', 'Followers', ''], ['friend_requests', 'Friend requests', ''], ['game_likes', 'Game likes', '']]],
    ['Management', 'Per account', [['ban_check', 'Ban check', 'Finds and tags the moderated ones among all the accounts somebody has']]]],
  discord: [...ABOUT, ['Actions', 'Per 100', [['online_members', 'Online server members', 'For each month they are signed in'], ['offline_members', 'Offline server members', ''], ['dynamic_members', 'Dynamic server members', 'For each month they are signed in']]],
    ['Management', 'Per account', [['presence', 'Presence change', 'For each member, each time'], ['presence_text', 'Status text', 'Added when a change has text'], ['presence_hours', 'Set hours', 'Added when a change has hours']]]],
  instagram: [...ABOUT, ['Actions', 'Per 100', [['likes', 'Likes', ''], ['followers', 'Followers', ''], ['comments', 'Comments', ''], ['views', 'Views', '']]]]
};
// Everything sold has its line: one the API has no price for is off sale until it gets one
const priced = (l) => l.concat(...PFS.map((pf) => [].concat(...SOLD[pf].map(([, per, rows]) => rows.map(([k]) => ({ id: pf + '.' + k, platform: pf, per: per === 'Per account' ? 1 : 100, cents: null, selling: false }))))).filter((x) => !l.some((y) => y.id === x.id)));
// What was typed as a price, in cents: null when it isn't one. What is priced for each account can have parts of a cent ($0.018),
// so 0,018 is that too: a comma after nothing or a zero is a decimal, and never thousands.
const priceOf = (t, each) => { const v = String(t).trim().replace(/^\$\s*/, '').replace(/^(\d*),(\d+)$/, (m, a, b) => b.length < 3 || each && !+a ? (a || '0') + '.' + b : a + b).replace(/,/g, ''); return /^\d*\.?\d*$/.test(v) && /\d/.test(v) ? Math.round(Number(v) * 1e6) / 1e4 : null; };
const typedAs = (c) => (c / 100).toFixed(4).replace(/(\.\d\d\d?)0+$/, '$1').replace(/(\.\d\d)0$/, '$1');

// #overview first (tab 5). #upload, #upload/discord, #accounts, #accounts/roblox/actions, #accounts/discord/sold, #users, #users/admins, #users/suspended, #users/usr_1
const SHOWS = { all: 'Everyone', admins: 'Admins', suspended: 'Suspended' }, toUsers = (show) => '#users' + (show === 'all' ? '' : '/' + show);
const route = () => { const [a, b, c] = location.hash.slice(1).split('/'); if (a === 'accounts') { const pf = PF[b] ? b : 'roblox'; return { tab: 3, uid: '', pf, kd: { actions: 'action', sold: 'sold', held: 'held', retired: 'retired', sell: 'sale' }[c] || FIRST(pf) }; } if (a === 'prices') return { tab: 4, uid: '', pf: PF[b] ? b : 'roblox' }; if (a === 'admins') return { tab: 1, uid: '', show: 'admins' }; return a === 'upload' ? { tab: 0, uid: '', pf: PF[b] ? b : 'roblox' } : a !== 'users' ? { tab: 5, uid: '' } : /^usr_/.test(b) ? { tab: 1, uid: decodeURIComponent(b) } : { tab: 1, uid: '', show: b !== 'all' && Object.hasOwn(SHOWS, b || '') ? b : 'all' }; };

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.state = Object.assign({
      me: ADMIN, over: false, dg: null, to: '', un: null, say: '',   // over: a file is held over the page; dg the dialog; to the line at the bottom, un what its Undo does
      up: { roblox: { k: 'idle' }, discord: { k: 'idle' }, instagram: { k: 'idle' } }, aim: {}, // aim: what the next upload is for, on each platform
      stk: null, stE: null, few: false, order: [], open: {}, was: null, rise: false,   // was: a platform's stock before the last upload, for the +120 beside each region
      at: null, dl: null, dlO: {}, dlA: false, // the account open beside the list, and what happened to it
      sum: null, kd: 'sale', ac: null, acE: null, acB: false, ap: 1, sel: {}, aq: '', as: 'newest', lc: NOWHERE, apl: null, // how many there are of each kind; the list open on Accounts, its page, and what is ticked
      prs: null, prE: null, pv: {}, pe: {}, pb: '', pfo: false, pfq: '',      // the prices; what is being typed over one, what is wrong with it, and the one being saved
      q: '', show: 'all', sort: 'newest', pg: 1, us: null, usE: null, usB: false, mn: null, // the users, whether another page is on its way, and whose menu is open
      u: null, uE: null, ht: 'orders', hp: 1, h: null, hE: null,        // the open user, then their orders or balance changes
      svc: null, svcE: null, ins: null, insE: null, insF: '', iw: {}, vm: VWIN, logs: null, came: null, cmE: null, cmB: false, cm: CAME, // the Overview: balances, servers, the file being fetched, how many instances were just asked for, the window that is open and what one has written, then money in
      pf: 'roblox'
    }, route());
  }
  componentDidMount() {
    this.loadStk(); this.show();
    document.addEventListener('keydown', (e) => {
      if (this.state.mn) return this.menuKey(e);
      const vm = this.state.vm.k; if (vm) { if (e.key === 'Escape') this.vmShut(); else if (e.key === 'Tab') this.trap(e, vm === 'logs' ? 'lgd' : 'vmd'); return; }
      const dg = this.state.dg, at = !dg && this.state.at; if (!dg && !at) return;
      if (e.key === 'Escape') dg ? this.shut() : this.leave(); else if (e.key === 'Tab' && (dg || OVER.matches)) this.trap(e, dg ? 'dlg' : 'pnl');
    });
    OVER.addEventListener('change', () => this.setState({}));
    placePicker.watch(() => this.state.lc.open, () => this.setState({ lc: Object.assign({}, this.state.lc, { open: false }) }), () => this.setState({}));
    placePicker.watch(() => this.state.pfo, () => this.setState({ pfo: false }), () => {}, '.pfk');
    // a person's menu closes when anything else is pressed or the page moves under it
    const off = (e) => { const m = this.state.mn; if (m && !(e.target.closest && e.target.closest('#mnu')) && !(e.type === 'pointerdown' && m.b.contains(e.target))) this.setState({ mn: null }); };
    document.addEventListener('pointerdown', off, true); document.addEventListener('scroll', off, true); addEventListener('resize', off);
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
    if (s.tab === 5) this.loadHome(); else if (s.tab === 1 && s.uid) this.loadU(); else if (s.tab === 1) this.loadUs(); else if (s.tab === 3) { this.loadAc(); this.loadSum(); } else if (s.tab === 4 || !s.prs) this.loadPrs();
  }
  go() {
    const r = route(), from = this.state;
    this.setState(Object.assign({ dg: null, vm: VWIN, at: null, over: false, mn: null, pfo: false }, r, r.show && r.show !== from.show ? { pg: 1 } : {}, r.uid && r.uid !== from.uid ? { u: null, uE: null, ht: 'orders', hp: 1, h: null, hE: null } : {}, r.tab === 3 && (r.pf !== from.pf || r.kd !== from.kd || from.tab !== 3) ? { ac: null, acE: null, ap: 1, sel: {}, apl: null, lc: r.pf !== from.pf || from.tab !== 3 ? NOWHERE : Object.assign({}, from.lc, { open: false }) } : {}));
    this.show(); this.name();
    if (r.tab !== from.tab || r.uid !== from.uid || r.tab === 3 && r.pf !== from.pf) { document.getElementById('content').scrollTop = 0; scrollTo(0, 0); }
  }
  name() { const s = this.state; document.title = (s.tab === 1 && s.uid && s.u ? s.u.username : TITLES[s.tab]) + ' \u00b7 alts.sc admin'; }

  loadStk() {
    this.setState({ stE: null }); if (this.state.tab !== 3) this.loadSum();
    return AdminData.stock().then((stk) => { this.setState({ stk }); this.sort(this.state.few); }, (stE) => this.setState({ stE: stE || {} }));
  }
  loadSum() { return AdminData.accountsSummary().then((sum) => this.setState({ sum }), () => {}); }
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
    const good = [], bad = [], seen = new Map(), who = new Set(), other = {}; let broken = '', did = 0, only = 0, dead = 0;
    for (const x of list) {
      const own = list.length > 1 ? x.name + ', ' : '';
      let r; try { r = readFile(typeof x === 'string' ? x : await x.text(), pf); } catch (e) { r = { rows: [], broken: x.size > 4e8 ? 'This file is too big to read in one go. Split it into files under 400 MB.' : "This file can't be opened." }; }
      if (n !== this.nth) return;
      if (r.broken) { broken = broken || r.broken; if (own) bad.push({ at: x.name, why: r.broken }); }
      r.rows.forEach((w) => {
        const made = pf === 'roblox' && w.a && typeof w.a === 'object' && w.a.outcome, at = own && /^(Line|Account) /.test(w.at) ? own + w.at.toLowerCase() : w.at, { v, k } = w.login;
        const id = whoIs(w.a, v), add = (a) => { good.push(a); who.add(id); did += acts(a); if (off(a)) dead++; };
        if (made && made !== 'success') bad.push({ at, why: 'Marked as failed in the file' });
        // new actions for an account that is already here need no login: the server finds it by its Roblox ID
        else if (!k && id && (acts(w.a) || says(w.a))) { if (!who.has(id) && acts(w.a)) only++; add(w.a); }
        else if (k !== pf) { if (k) other[k] = (other[k] || 0) + 1; bad.push({ at, why: k ? 'This is for ' + PF[k].name : 'No ' + P.one + ' found' }); }
        else if (seen.has(v) && !acts(w.a) && !says(w.a)) bad.push({ at, why: 'Same ' + P.one + ' as ' + seen.get(v).replace(/^(Line|Account) /, (m) => m.toLowerCase()) });
        else { if (!seen.has(v)) seen.set(v, at); add(Object.assign({}, typeof w.a === 'object' ? w.a : null, { [P.field]: v })); }
      });
    }
    // the right file on the wrong platform: say so, and offer to move it over
    const swap = good.length ? '' : Object.keys(other).sort((a, b) => other[b] - other[a])[0] || '';
    this.hold = swap ? list : null;
    this.put(pf, good.length ? { k: 'ready', name, good, bad, num: who.size, did, only, dead, own: { sale: good.filter((a) => a.purpose === 'sale').length, action: good.filter((a) => a.purpose === 'action').length } } : { k: 'none', name, swap, bad: broken && list.length === 1 || swap ? [] : bad, why: list.length === 1 ? broken : '' });
    this.at(pf);
  }
  swap() { const to = this.box().swap, list = this.hold; this.hold = null; this.put(this.state.pf, { k: 'idle' }); location.hash = 'upload/' + to; if (list) this.take(list, to); }
  // in parts, so a break in the middle goes on from there and not from the start
  async send() {
    const pf = this.state.pf, U = this.box(); if (!U.good || U.k === 'send') return;
    const aim = this.state.aim[pf] || FIRST(pf), n = U.good.length, t = U.t || { at: 0, added: 0, updated: 0, already: 0, missing: 0, action: 0, events: 0, retired: 0 }, keep = { name: U.name, good: U.good, bad: U.bad, own: U.own, num: U.num, did: U.did, only: U.only, dead: U.dead, n };
    this.setState({ was: null, rise: false }); const part = () => this.put(pf, Object.assign({ k: 'send', part: t.at / n }, keep)); part();
    try {
      while (t.at < n) { const l = AdminData.part(U.good, t.at), r = await AdminData.upload(pf, l, { purpose: aim }); t.at += l.length; ['added', 'updated', 'already', 'missing', 'action', 'events', 'retired'].forEach((k) => { t[k] += r[k] || 0; }); part(); }
    } catch (e) { this.put(pf, Object.assign({ k: 'fail', msg: e && e.status === 401 ? "You've been logged out. Log in again in another tab, then come back and press " + (t.at ? 'the button.' : 'Try again.') : oops(e), t }, keep)); this.at(pf); if (t.added) this.loadStk(); return; }
    this.put(pf, Object.assign({}, t, { k: 'done' })); this.at(pf); this.loadSum();
    AdminData.stock().then((stk) => {
      const old = this.state.stk, was = {}, order = Object.assign({}, this.state.order); if (old) old[pf].countries.forEach((c) => { was[c.code] = c.stock; });
      order[pf] = (order[pf] || []).concat(stk[pf].countries.map((c) => c.code).filter((c) => (order[pf] || []).indexOf(c) < 0));
      this.setState({ stk, stE: null, order, was: { pf, by: was }, rise: true, say: many(t.added, PF[pf].name + ' account') + ' added' + (t.updated ? ', ' + f(t.updated) + ' updated' : '') + '.' });
    }, () => this.loadStk());
  }

  // ---- accounts
  // where the accounts of this list are, asked for when the choice of places is opened
  loadPl() {
    const s = this.state, q = s.aq.trim(), of = [s.pf, s.kd, q].join('|'); if (s.apl && s.apl.of === of) return;
    this.setState({ apl: null }); AdminData.accounts(Object.assign({ platform: s.pf, q, places: 1 }, KINDS[s.kd].q)).then((r) => { const t = this.state; if ([t.pf, t.kd, t.aq.trim()].join('|') === of) this.setState({ apl: { of, places: r.places || [], total: r.total } }); }, () => {});
  }
  findAc(aq) { this.setState({ aq, ap: 1, sel: {}, apl: null }); clearTimeout(this.aqt); this.aqt = setTimeout(() => this.loadAc(), 220); }
  loadAc(patch) {
    this.setState(Object.assign({ acE: null, acB: true }, patch));
    const s = this.state, n = (this.an = (this.an || 0) + 1), last = (g) => (v) => { if (n === this.an) g(v); };
    const q = s.aq.trim(), l = s.lc, list = [s.pf, s.kd, q, s.as, l.cc, l.ci].join('|'); if (this.list !== list) { this.list = list; this.ends = {}; } // where each page of this list ended: the next goes on from there
    return AdminData.accounts(Object.assign({ platform: s.pf, page: s.ap, after: this.ends[s.ap - 1], q, country: l.cc, city: l.ci, sort: s.as === 'newest' ? '' : s.as }, KINDS[s.kd].q)).then(last((ac) => {
      if (!ac.accounts.length && ac.total && s.ap > 1) return this.loadAc({ ap: Math.ceil(ac.total / ac.per_page) }); // the last page has just been emptied
      if (ac.accounts.length) this.ends[s.ap] = ac.accounts[ac.accounts.length - 1].id;
      this.setState({ ac, acB: false });
    }), last((e) => this.setState({ ac: null, acE: e || {}, acB: false })));
  }
  // moves accounts to the other kind, or takes them out for good. One that was sold in the meantime is left alone
  change(ids, op, to) {
    const one = ids.length === 1, from = this.state.kd, job = !one ? AdminData.accountsBulk(ids, op, to) : (op === 'remove' ? AdminData.accountRemove(ids[0]) : AdminData.accountPurpose(ids[0], to)).then(() => ({ changed: 1, skipped: 0 }));
    return job.then(({ changed: n, skipped }) => {
      const at = this.state.at; this.setState({ sel: {}, at: at && ids.indexOf(at.id) >= 0 ? null : at }); this.loadAc(); this.loadStk(); this.loadSum();
      const rest = skipped ? ' ' + (skipped === 1 ? "1 couldn't be changed, because it's" : f(skipped) + " couldn't be changed, because they're") + ' sold or gone.' : '';
      this.toast(!n ? rest.trim() : many(n, 'account') + (op === 'remove' ? ' removed.' : to === 'sale' ? (n === 1 ? ' is' : ' are') + ' for sale now.' : (n === 1 ? ' is' : ' are') + ' kept for actions now.') + rest, op === 'purpose' && n ? () => { this.toast(''); this.change(ids, 'purpose', from).catch((e) => this.toast(oops(e))); } : null);
    });
  }
  move(ids) { if (this.mv) return; this.mv = true; this.change(ids, 'purpose', this.state.kd === 'sale' ? 'action' : 'sale').catch((e) => { this.toast(oops(e)); this.loadAc(); }).then(() => { this.mv = false; this.setState({}); }); }

  // one account opens beside the list, or over it where there is no room, with everything that has happened to it when the
  // server can say (admin/FRONTEND.md); if it is slow, that follows
  see(a) {
    const n = (this.dn = (this.dn || 0) + 1), row = document.activeElement, got = AdminData.accountLogs(a.id).then((j) => j && j.logs || [], () => []), here = () => n === this.dn && this.state.tab === 3; let logs = [];
    const show = () => { if (!here()) return; this.row = row; this.setState({ at: a, dl: logs, dlO: {}, dlA: false }); document.getElementById('pnb').scrollTop = 0; setTimeout(() => { const i = document.getElementById('hpn'); if (i.offsetParent) i.focus({ preventScroll: true }); }, 40); };
    got.then((l) => { logs = l; if (here() && this.state.at === a) this.setState({ dl: l }); }); Promise.race([got, new Promise((ok) => setTimeout(ok, 200))]).then(show);
  }
  leave() { this.dn++; const b = this.row; this.setState({ at: null }); setTimeout(() => { (b && b.isConnected && b.offsetParent ? b : document.getElementById('content')).focus({ preventScroll: true }); }, 30); }

  // ---- prices. A switch counts at once. A price has to be saved, so nothing half typed is ever charged
  // what the page writes in a field counts even while someone is in it, unlike everything else drawn while they type
  fill(id) { const el = document.getElementById('pr-' + id.split('.')[1]); if (el) el._commit = true; return el; }
  loadPrs() { this.setState({ prE: null }); return AdminData.prices().then((r) => this.setState({ prs: priced(r.prices) }), (prE) => this.setState({ prE: prE || {} })); }
  setPrice(id, change, say, undo) {
    if (this.state.pb) return; this.setState({ pb: id, pe: {} });
    return AdminData.price(id, change).then((r) => {
      const pv = Object.assign({}, this.state.pv); if (change.cents != null) { delete pv[id]; this.fill(id); }
      this.setState({ pb: '', pv, prs: (this.state.prs || []).map((x) => (x.id === id ? r : x)) }); this.toast(say(r), undo ? () => { this.toast(''); this.setPrice(id, undo, say); } : null);
    }, (e) => this.setState({ pb: '', pe: { [id]: oops(e) } }));
  }

  // Everything of a platform on or off, one after the other. Undo puts back only what this changed
  setAll(pf, go, only) {
    if (this.state.pb) return; const l = (this.state.prs || []).filter((x) => x.platform === pf && x.selling !== go && (!go || x.cents != null) && (!only || only.indexOf(x.id) >= 0)).map((x) => x.id); if (!l.length) return;
    this.setState({ pb: 'all', pe: {} }); const got = {}, done = (say, undo) => { this.setState({ pb: '', prs: this.state.prs.map((x) => got[x.id] || x) }); this.toast(say, undo); };
    l.reduce((p, id) => p.then(() => AdminData.price(id, { selling: go })).then((r) => { got[id] = r; }), Promise.resolve())
      .then(() => done(only ? 'Put back as it was.' : PF[pf].name + (go ? ' is on sale.' : ' is off sale.'), only ? null : () => { this.toast(''); this.setAll(pf, !go, l); }), (e) => done(oops(e)));
  }

  // ---- users
  loadUs(patch) {
    this.setState(Object.assign({ usE: null, usB: true }, patch));
    const s = this.state, n = (this.un = (this.un || 0) + 1), last = (g) => (v) => { if (n === this.un) g(v); };
    return AdminData.users({ q: s.q.trim(), show: s.show === 'all' ? '' : s.show, sort: s.sort, page: s.pg }).then(last((us) => this.setState({ us, usB: false })), last((e) => this.setState({ us: null, usE: e || {}, usB: false })));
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
  // what an admin can do to someone, in the order it is offered: in the menu on their row, and on their page
  can(a) {
    const me = this.state.me && a.id === this.state.me.id, ask = (k) => () => this.ask(k, a);
    return { mk: !a.admin && !a.suspended && ask('mk'), rm: a.admin && !me && ask('rm'), ba: ask('ba'), su: !a.admin && !a.suspended && ask('su'), re: a.suspended && (() => this.restore(a)) };
  }
  menu(e, a) {
    const b = e.currentTarget || e.target.closest('button'), m = this.state.mn; if (m && m.a.id === a.id) return this.setState({ mn: null });
    const r = b.getBoundingClientRect(), up = innerHeight - r.bottom < 190; // no room under it: it opens above
    this.setState({ mn: { a, b, r: Math.max(8, document.documentElement.clientWidth - r.right) + 'px', t: up ? 'auto' : r.bottom + 6 + 'px', u: up ? innerHeight - r.top + 6 + 'px' : 'auto' } });
    setTimeout(() => { const i = document.querySelector('#mnu button'); if (i) i.focus({ preventScroll: true }); }, 20);
  }
  menuKey(e) {
    const { b } = this.state.mn, l = Array.from(document.querySelectorAll('#mnu button')), i = l.indexOf(document.activeElement), to = { ArrowDown: (i + 1) % l.length, ArrowUp: (i + l.length - (i < 0 ? 0 : 1)) % l.length, Home: 0, End: l.length - 1 }[e.key];
    if (to !== undefined) { e.preventDefault(); l[to].focus(); } else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); this.setState({ mn: null }); b.focus({ preventScroll: true }); }
  }

  // ---- the dialog and the line at the bottom. k is what it asks: mk or rm: make them an admin, or no longer one, ba: balance, su: suspend,
  // ra: take accounts out (a is their ids)
  ask(k, a) {
    if (!this.state.dg) this.from = document.activeElement; this.setState({ to: '', dg: { k, a, am: '', no: '', take: false, er: '', bad: '', wait: false } });
    setTimeout(() => { const i = document.getElementById(matchMedia('(pointer: fine)').matches ? { ba: 'd-am', su: 'd-no' }[k] || 'hdl' : 'hdl'); if (i) i.focus({ preventScroll: true }); }, 40);
  }
  shut() { if (this.state.dg && this.state.dg.wait) return; const b = this.from; this.setState({ dg: null }); setTimeout(() => { if (b && b.isConnected && b.offsetParent) b.focus({ preventScroll: true }); else document.getElementById('content').focus({ preventScroll: true }); }, 30); }
  trap(e, id) {
    const m = document.getElementById(id), all = Array.from(m.querySelectorAll('button, input, a[href], [tabindex="0"]')).filter((x) => x.offsetParent), a = document.activeElement, one = all[0], end = all[all.length - 1];
    if (!m.contains(a)) { e.preventDefault(); one.focus(); } else if (e.shiftKey && (a === one || a.tabIndex < 0)) { e.preventDefault(); end.focus(); } else if (!e.shiftKey && a === end) { e.preventDefault(); one.focus(); }
  }
  dset(p) { if (this.state.dg) this.setState({ dg: Object.assign({}, this.state.dg, p) }); }
  dgo() {
    const D = this.state.dg, k = D.k, note = D.no.trim(), c = cents(D.am); if (D.wait) return;
    const bad = (er, field) => { this.dset({ er, bad: field || '', wait: false }); const i = field && document.getElementById(field); if (i) i.focus(); };
    if (k === 'ba' && !c) return bad('Enter an amount.', 'd-am');
    if (k === 'ba' && D.take && c > D.a.balance_cents) return bad('They only have ' + money(D.a.balance_cents) + '.', 'd-am');
    if ((k === 'ba' || k === 'su') && !note) return bad('Say why, so other admins know.', 'd-no');
    this.dset({ wait: true, er: '', bad: '' });
    if (k === 'ra') { this.change(D.a, 'remove').then(() => { this.dset({ wait: false }); this.shut(); }, (e) => { bad(oops(e)); this.loadAc(); }); return; }
    const job = k === 'mk' ? AdminData.add(D.a.username) : k === 'rm' ? AdminData.remove(D.a.id) : k === 'ba' ? AdminData.balance(D.a.id, D.take ? -c : c, note) : AdminData.suspend(D.a.id, note);
    job.then((a) => {
      this.dset({ wait: false });
      if (!this.state.uid) this.loadUs(); else { this.setState({ u: k === 'mk' || k === 'rm' ? Object.assign({}, D.a, { admin: k === 'mk' }) : a }); if (k === 'ba') this.loadH({ ht: 'changes', hp: 1 }); }
      const n = D.a.username; this.shut(); this.toast(k === 'mk' ? n + ' is an admin now.' : k === 'rm' ? n + ' is no longer an admin.' : k === 'su' ? n + ' is suspended.' : n + ' now has ' + money(a.balance_cents) + '.');
    }, (e) => bad(oops(e), { ba: 'd-am', su: 'd-no' }[k]));
  }
  restore(u) { if (this.rw) return; this.rw = true; AdminData.restore(u.id).then((a) => { if (this.state.uid) { this.setState({ u: a }); document.getElementById('huv').focus({ preventScroll: true }); } else this.loadUs(); this.toast(a.username + ' can log in again.'); }, (e) => this.toast(oops(e))).then(() => { this.rw = false; }); }
  toast(to, un) { this.setState({ to, un: un || null }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ to: '', un: null }), un ? 9000 : 6000); }

  renderVals() {
    const s = this.state, on = (v) => v ? 'block' : 'none', fx = (v) => v ? 'flex' : 'none', btn = (v) => v ? 'inline-flex' : 'none', pf = s.pf, P = PF[pf], U = s.up[pf], k = U.k, S = s.stk && s.stk[pf];
    const pic = (a) => ({ p: a ? BotsAccount.picture(a.picture) : 'none', i: a && BotsAccount.picture(a.picture) === 'none' ? a.username.charAt(0).toUpperCase() : '' }), cur = (v) => v ? 'page' : 'false', seen = (t) => t ? ago(t).replace(/^on /, '') : 'never';
    const o = { upD: on(!s.tab), hmD: on(s.tab === 5), usD: on(s.tab === 1 && !s.uid), uvD: on(s.tab === 1 && s.uid), acD: on(s.tab === 3), prD: on(s.tab === 4), prH: '#prices' + (pf === 'roblox' ? '' : '/' + pf), cu: { hm: cur(s.tab === 5), pr: cur(s.tab === 4), up: cur(!s.tab), us: cur(s.tab === 1), ac: cur(s.tab === 3) }, acH: toList(pf, s.tab === 3 ? s.kd : FIRST(pf)),
      unD: btn(s.un), un: () => s.un && s.un(), upH: '#upload' + (pf === 'roblox' ? '' : '/' + pf), pfN: P.name, say: s.say, to: s.to, toD: fx(s.to), toX: () => this.setState({ to: '', un: null }) };
    o.me = Object.assign({ n: s.me ? s.me.username : '' }, pic(s.me));

    homeVals(this, o);

    // the platforms, each with how many accounts it has: to sell and for actions
    const has = (x, k) => s.sum && s.sum[x] ? k === 'sold' || k === 'held' || k === 'retired' ? (s.sum[x].sale[k] || 0) + (s.sum[x].action[k] || 0) : s.sum[x][k].available : null, held = (x) => s.sum && s.sum[x] ? has(x, 'sale') + has(x, 'action') : s.stk ? s.stk[x].total : null, tabs = (to) => PFS.map((x) => ({ href: to(x), on: String(x === pf), tl: x, ic: '#i-' + x, name: PF[x].name, n: s.up[x].k === 'send' ? 'Uploading\u2026' : held(x) == null ? '\u2014' : f(held(x)) }));
    o.pfs = tabs((x) => '#upload' + (x === 'roblox' ? '' : '/' + x)); 
    o.all = s.sum || s.stk ? many(PFS.reduce((t, x) => t + held(x), 0), 'account') : '';

    // the upload box
    const bad = U.bad || [], n = U.num || 0, len = U.good ? U.good.length : 0, m = U.only || 0, idle = k === 'idle', part = U.part || 0, aim = s.aim[pf] || FIRST(pf), shut = !!s.prs && s.prs.some((x) => x.id === pf + '.accounts' && !x.selling), own = U.own ? U.own[aim === 'sale' ? 'action' : 'sale'] : 0, left = U.t ? Math.ceil(n * (len - U.t.at) / len) : n;
    o.u = {
      o: s.over ? 'over' : '', one: P.one, idleD: fx(idle), saysD: fx(!idle && k !== 'send'), sendD: fx(k === 'send'),
      h: k === 'read' ? 'Reading\u2026' : k === 'ready' ? many(n, P.name + ' account') + ' ready' : k === 'none' ? (U.swap ? 'These are ' + PF[U.swap].name + ' accounts' : 'No ' + P.name + ' accounts found') : k === 'done' ? U.added ? many(U.added, P.name + ' account') + ' added' : U.updated ? many(U.updated, P.name + ' account') + ' updated' : 'Nothing new in this file' : k === 'fail' ? (U.t && U.t.at ? f(n - left) + ' of ' + f(n) + ' uploaded' : "That didn't upload") : '',
      p: k === 'none' && !U.swap && U.why ? U.why : k === 'done' ? [!U.added ? '' : !U.action ? (U.added === 1 ? "It's" : "They're") + (shut ? ' in stock. Selling them is switched off in Prices.' : ' for sale now.') : U.action === U.added ? (U.added === 1 ? "It's" : "They're") + ' kept for actions.' : f(U.added - U.action) + (shut ? ' in stock, ' : ' for sale, ') + f(U.action) + ' for actions.', U.added && U.updated ? f(U.updated) + ' already here ' + (U.updated === 1 ? 'was' : 'were') + ' updated.' : '', U.retired ? many(U.retired, 'account') + ' stopped working and ' + (U.retired === 1 ? 'is' : 'are') + ' off sale.' : '', U.events ? many(U.events, 'action') + (U.events === 1 ? ' was' : ' were') + ' added to ' + (U.added + U.updated === 1 ? 'its' : 'their') + ' logs.' : '', U.already ? (U.already === 1 ? '1 was' : f(U.already) + ' were') + ' already uploaded, with nothing new.' : '', U.missing ? (U.missing === 1 ? "1 has no " + P.one + " and isn't here, so it was left out." : f(U.missing) + ' have no ' + P.one + " and aren't here, so they were left out.") : ''].filter(Boolean).join(' ') : k === 'fail' ? U.msg : (U.name || '') + (k === 'ready' && U.did ? ', with ' + many(U.did, 'action') + ' for ' + (n === 1 ? 'its' : 'their') + ' logs' : '') + (k === 'ready' && m ? '. ' + (m === n ? (m === 1 ? 'It has' : 'They have') : f(m) + (m === 1 ? ' has' : ' have')) + ' no ' + P.one + ', so only ' + (m === 1 ? 'its' : 'their') + ' actions are added, to the ' + (m === 1 ? 'account' : 'accounts') + ' already here.' : '') + (k === 'ready' && U.dead ? '. ' + many(U.dead, 'account') + ' stopped working and will go off sale.' : '') + (k === 'ready' && own ? '. ' + (own === n ? (own === 1 ? 'It is' : 'All of them are') : f(own) + (own === 1 ? ' is' : ' are')) + ' marked ' + (aim === 'sale' ? 'for actions' : 'to sell') + ' in the file, and will go there.' : ''),
      goD: btn(k === 'ready' || k === 'fail' || U.swap), goL: k === 'fail' ? (left < n ? 'Upload the other ' + f(left) : 'Try again') : U.swap ? 'Switch to ' + PF[U.swap].name : 'Upload ' + many(n, 'account') + (!own ? ' ' + KINDS[aim].w : ''), reD: btn(k !== 'read'), reL: k === 'done' ? 'Upload more' : 'Choose another file',
      n: f(Math.round(part * n)), of: f(n), now: String(Math.round(part * 100)), w: (part * 100).toFixed(1) + '%',
      badD: on(bad.length && k !== 'send' && k !== 'done'), badT: many(bad.length, 'account') + " can't be used" + (n ? " and won't be uploaded" : ''), bad: bad.slice(0, 200).concat(bad.length > 200 ? [{ at: 'And ' + f(bad.length - 200) + ' more', why: '' }] : []),
      pick: () => this.pick(), paste: () => this.paste(), go: () => U.swap ? this.swap() : this.send(), file: (e) => this.take(Array.from(e.target.files))
    };
    o.u.pD = on(o.u.p);
    // choosing after an upload has finished is about the next one, so the box goes back to waiting for a file
    const set = (to) => () => { this.setState({ aim: Object.assign({}, this.state.aim, { [pf]: to }) }); if (k === 'done') this.put(pf, { k: 'idle' }); };
    Object.assign(o.u, { aimD: 'flex', aimV: k === 'send' || k === 'fail' && left < n ? 'hidden' : 'visible', sale: String(aim === 'sale'), act: String(aim === 'action'), saleT: set('sale'), actT: set('action'), aimT: aim === 'sale' ? shut ? 'They count as stock. Selling ' + P.name + ' accounts is switched off in Prices.' : 'Customers buy these. They count as stock.' : 'Kept for followers, likes and friend requests. Never sold.' });

    // what this platform has in stock
    const by = {}; (S ? S.countries : []).forEach((c) => { by[c.code] = c; });
    const was = s.was && s.was.pf === pf ? s.was.by : null, max = Math.max(1, ...(S ? S.countries : []).map((c) => c.stock)), rows = !S ? [] : (s.order[pf] || []).filter((c) => by[c]).map((code) => {
      const c = by[code], up = was ? c.stock - (was[code] || 0) : 0, key = pf + code, open = !!s.open[key];
      return { name: c.name, fl: flag(code), n: c.stock ? f(c.stock) : 'None', none: c.stock ? '' : 'none', w: c.stock ? Math.max(0.8, c.stock / max * 100).toFixed(2) + '%' : '0%', up: '+' + f(up), upD: up > 0 ? '' : 'none',
        say: c.name + ', ' + (c.stock ? f(c.stock) : 'none') + ' ' + PF[pf].at, open: String(open), ctD: open ? 'grid' : 'none', tgl: () => this.setState({ open: Object.assign({}, this.state.open, { [key]: !open }) }),
        cities: open ? c.cities.slice().sort((a, b) => b.stock - a.stock).map((x) => ({ name: x.name, n: x.stock ? f(x.stock) : 'None', none: x.stock ? '' : 'none' })) : [] };
    }), half = Math.ceil(rows.length / 2);
    o.st = {
      D: 'block', hd: 'Stock by region', n: S && S.total ? f(S.total) + ' to sell' : '', okD: rows.length ? 'flex' : 'none', liD: rows.length ? 'grid' : 'none', noD: on(S && !S.total), no: 'No ' + P.name + ' accounts to sell yet.', ldD: on(!S && !s.stE), erD: fx(!S && s.stE), er: s.stE ? oops(s.stE) : '', again: () => this.loadStk(),
      most: String(!s.few), few: String(s.few), mostT: () => this.sort(false), fewT: () => this.sort(true), rise: s.rise ? 'rise' : '',
      unD: on(S && S.ungrouped), un: S && S.ungrouped ? many(S.ungrouped, 'account') + (S.ungrouped === 1 ? ' has' : ' have') + ' no region yet' : '',
      cols: [{ rows: rows.slice(0, half) }, { rows: rows.slice(half) }]
    };

    const L = s.us, pager = (l, move) => { const p = l ? l.page : 1, per = l ? l.per_page : 1, end = l ? Math.min(l.total, p * per) : 0; return { pgD: fx(l && l.total > per), pgT: l ? f((p - 1) * per + 1) + '\u2013' + f(end) + ' of ' + f(l.total) : '', noP: String(p <= 1), noN: String(!l || end >= l.total), prev: () => { if (p > 1) move(p - 1); }, next: () => { if (l && end < l.total) move(p + 1); } }; };
    const top = () => { document.getElementById('content').scrollTop = 0; scrollTo(0, 0); };

    // accounts: one platform and one kind at a time
    const A = s.ac, kd = s.kd, K = KINDS[kd], sold = kd === 'sold', dead = kd === 'retired', gone = sold || kd === 'held', aq = s.aq.trim(), spot = s.lc.ci || s.lc.cn, AC = aq && A && A.counts, found = (k) => { const x = AC, q = KINDS[k].q; return ['sale', 'action'].reduce((n, p) => n + (q.purpose && q.purpose !== p ? 0 : x[p][q.status] || 0), 0); }, AL = A ? A.accounts : [], ids = Object.keys(s.sel), here = AL.filter((a) => s.sel[a.id]).length, land = (c) => { const x = c && s.stk ? PFS.map((p) => s.stk[p].countries.find((y) => y.code === c)).find(Boolean) : null; return x ? x.name : c ? COUNTRY(c) : ''; };
    const tick = (l, v) => { const sel = Object.assign({}, s.sel); l.forEach((a) => { if (v) sel[a.id] = 1; else delete sel[a.id]; }); this.setState({ sel, to: '', un: null }); };
    o.ac = Object.assign({
      kds: Object.keys(KINDS).filter((k) => k === kd || (k !== 'held' && k !== 'retired') || has(pf, k)).map((k) => ({ t: KINDS[k].t, n: AC ? f(found(k)) : has(pf, k) == null ? '' : f(has(pf, k)), on: String(k === kd), go: () => { location.hash = toList(pf, k); } })),
      cls: gone ? 'sold' : '', hdD: on(kd === 'held' && AL.length), busy: String(s.acB), liD: on(AL.length), ldD: on(!A && !s.acE), erD: fx(s.acE), er: s.acE ? oops(s.acE) : '', again: () => this.loadAc(), say: P.name + ' accounts ' + K.w,
      noneD: fx(A && !AL.length), q: s.aq, onQ: (e) => this.findAc(e.target.value), so: s.as, sort: (e) => this.loadAc({ as: e.target.value, ap: 1 }), clrD: btn(aq || spot), clrT: spot ? 'Any location' : 'Clear search', clr: () => this.loadAc(Object.assign({ ap: 1 }, spot ? { lc: NOWHERE } : { aq: '', apl: null })),
      none: aq ? 'No ' + K.t.toLowerCase().replace(/^to sell$/, 'accounts to sell').replace(/^for actions$/, 'accounts for actions').replace(/^(sold|held|retired)$/, '$1 accounts') + ' match \u201c' + aq + '\u201d' + (spot ? ' in ' + spot : '') : spot ? 'None in ' + spot : dead ? 'No ' + P.name + ' accounts have stopped working' : sold ? 'No ' + P.name + ' accounts sold yet' : 'No ' + P.name + ' accounts ' + K.w,
      noneP: spot ? 'Look in every location, or pick another one.' : aq ? 'Look under the others, or check the spelling.' : dead ? 'When a file says one has, it goes off sale and waits here.' : sold ? 'Each one shows here once someone buys it.' : gone ? 'When a customer deletes their alts.sc account, their accounts wait here. They never go back on sale.' : kd === 'sale' ? 'The ones you upload to sell show here.' : 'The ones you upload for actions show here.',
      ckD: gone ? 'none' : '', all: here && here === AL.length ? 'true' : here ? 'mixed' : 'false', allT: () => tick(AL, here < AL.length), idT: 'Account', pc: 'url("' + BotsAccount.face(pf) + '")', pcC: pf === 'roblox' ? 'sq' : '', whenT: sold ? 'Sold' : dead ? 'Retired' : gone ? 'Held since' : 'Added', devT: dead ? 'Why' : 'Made on',
      rows: AL.map((a) => ({ n: a.username || (a.roblox_id ? String(a.roblox_id) : a.id), sub: a.username && a.roblox_id ? String(a.roblox_id) : a.username || a.roblox_id ? a.id : '', fl: flag(a.country), city: a.city || a.region || land(a.country) || 'Not known', cty: a.city || a.region ? land(a.country) : '', dev: (dead ? a.retired_why : phone(a.device)) || '\u2014', when: day(sold ? a.sold_at : dead ? a.retired_at : gone ? a.held_at : a.added_at), sel: String(!!s.sel[a.id]), at: String(!!s.at && s.at.id === a.id), tgl: () => tick([a], !s.sel[a.id]), op: () => this.see(a) }))
    }, pager(A, (ap) => { this.loadAc({ ap }); top(); }));
    const other = kd === 'sale' ? 'Move to actions' : 'Put up for sale', canMove = !gone && !dead;
    o.ap = placePicker(s.lc, s.apl, (p) => { const lc = Object.assign({}, this.state.lc, p), moved = lc.cc !== this.state.lc.cc || lc.ci !== this.state.lc.ci; if (moved) this.loadAc({ lc, ap: 1, sel: {} }); else this.setState({ lc }); if (lc.open) this.loadPl(); });
    o.fb = { D: fx(s.tab === 3 && ids.length && !s.to && !s.dg), n: f(ids.length) + ' selected', mvD: canMove ? '' : 'none', mvL: other, dis: String(!!this.mv), mv: () => this.move(ids), rm: () => this.ask('ra', ids), x: () => this.setState({ sel: {} }) };

    // the account open beside the list
    const at = s.tab === 3 && s.at, lg = logView(at && s.dl || [], s.dlO, (dlO) => this.setState({ dlO }), s.dlA, (dlA) => this.setState({ dlA })), rid = at && at.roblox_id && String(at.roblox_id), who1 = at && (at.username || rid || at.id);
    const from = at ? [at.city, at.region, land(at.country)].filter((x, i, l) => x && l.indexOf(x) === i).join(', ') : '';
    o.pnC = at ? 'pn' : '';
    o.at = {
      D: at ? '' : 'none', role: OVER.matches ? 'dialog' : 'region', mod: String(OVER.matches), n: who1 || '', x: () => this.leave(),
      st: !at ? '' : at.retired_at ? 'Stopped working ' + date(at.retired_at) : at.sold_at ? 'Sold ' + date(at.sold_at) : at.held_at ? 'Held since ' + date(at.held_at) : at.purpose === 'action' ? 'Kept for actions' : 'For sale',
      facts: !at ? [] : [['Why', at.retired_why], ['Place', from, flag(at.country, true)], ['Made', [at.made_at && date(at.made_at), phone(at.device)].filter(Boolean).join(' on ')], ['Birth year', at.birth_year], ['Added', date(at.added_at)], ['Password', at.platform !== 'roblox' ? '' : at.has_password ? 'Saved' : 'Not in the file'], ['Roblox ID', who1 !== rid && rid], ['Account ID', who1 !== at.id && at.id], ['Customer', at.sold_to && 'See who bought it', '', '#users/' + encodeURIComponent(at.sold_to)]]
        .filter((x) => x[1]).map(([k, v, fl, h]) => ({ k, v: h ? '' : String(v), a: h ? v : '', fl: fl || '', flD: fl ? '' : 'none', h: h || '#accounts', hD: h ? '' : 'none', vD: h ? 'none' : '' })),
      lgD: on(lg.days.length), logs: lg.days, moreD: lg.moreD, moreA: lg.moreA, moreT: lg.moreT, more: lg.more,
      ftD: fx(at && !gone), rm: () => this.ask('ra', [at.id]), mvD: btn(canMove), mvL: other, mv: () => this.move([at.id])
    };

    // prices: one platform at a time
    const all = s.prs || [], price = (id) => all.find((x) => x.id === id), sells = (k) => all.filter((x) => x.platform === k && x.selling).length, tag = (x) => (!x.cents ? 'free' : x.per === 1 ? rateOf(x.cents) : money(x.cents)) + (x.per === 1 ? ' per account' : ' per 100');
    // which platform, as a choice with a search, so that there can be many. Prices, Accounts and a new server have the same one
    const pw = s.pfq.trim().toLowerCase(), pk = PFS.filter((k) => (' ' + PF[k].name.toLowerCase()).indexOf(' ' + pw) >= 0), choice = (n, pick, now) => ({ open: String(s.pfo), D: on(s.pfo), q: s.pfq, on: (e) => this.setState({ pfq: e.target.value }), say: 'Platform: ' + (now ? PF[now].name : 'none yet'), tl: now, ic: now ? '#i-' + now : '', name: now ? PF[now].name : 'Choose a platform',
      tgl: () => { const open = !this.state.pfo; this.setState({ pfo: open, pfq: '' }); if (open) setTimeout(placePicker.enter, 30); }, noD: on(!pk.length), no: 'No platform called \u201c' + s.pfq.trim() + '\u201d.',
      rows: pk.map((k) => ({ tl: k, ic: '#i-' + k, name: PF[k].name, n: n(k), on: String(k === now), go: () => { this.setState({ pfo: false, pfq: '' }); pick(k); placePicker.back('.pfk'); } })) });
    o.pq = choice((k) => (!s.prs ? '' : sells(k) ? f(sells(k)) + ' on sale' : 'Off'), (k) => { location.hash = 'prices' + (k === 'roblox' ? '' : '/' + k); }, pf); o.pa = choice((k) => (held(k) == null ? '' : f(held(k))), (k) => { location.hash = toList(k, FIRST(k)).slice(1); }, pf);
    o.vp = choice(() => '', (k) => this.vm({ pf: k, er: '' }), s.vm.pf); o.vp.tD = s.vm.pf ? '' : 'none'; o.vp.c = s.vm.pf ? '' : 'non';
    o.pp = {
      okD: s.prs ? 'grid' : 'none', ldD: !s.prs && !s.prE ? 'grid' : 'none', erD: fx(!s.prs && s.prE), er: s.prE ? oops(s.prE) : '', again: () => this.loadPrs(),
      // the whole platform at once. With nothing on, it isn't in the dashboard
      allD: fx(s.prs), all: String(sells(pf) > 0), allL: 'Sell on ' + P.name, allT: () => this.setAll(pf, !sells(pf)), allX: String(s.pb === 'all'),
      groups: !s.prs ? [] : SOLD[pf].map(([t, per, rows]) => ({ t, per, rows: rows.map(([k, name, line]) => {
        const id = pf + '.' + k, x = price(id);
        const typed = s.pv[id], one = x.per === 1, shown = x.cents == null ? '' : typedAs(x.cents), dirty = typed != null && typed.trim() !== shown, no = k === 'city' && x.selling && !price(pf + '.country').selling, er = s.pe[id] || '', say = (n) => name + (/s$/.test(name) ? ' are ' : ' is ') + n;
        const wrong = (m) => { this.setState({ pe: { [id]: m } }); const el = document.getElementById('pr-' + k); if (el) el.focus(); }, field = (v) => this.setState({ pv: Object.assign({}, s.pv, { [id]: v }), pe: {} });
        // what is in the field, if it can be a price
        const read = () => { const c = priceOf(typed, one); if (c == null) return wrong('Enter a price, like ' + (one ? '0.018.' : '1.25.')); if (!c && !x.may_be_free) return wrong('This one needs a price.'); if (Math.round(c * (one ? 100 : 1)) / (one ? 100 : 1) !== c) return wrong(one ? 'Use up to four decimals, like 0.0185.' : 'Use whole cents, like 1.25.'); if (c > 1e6) return wrong('The most is $10,000.'); return c; };
        const save = () => { if (!dirty) return; const c = read(); if (c === undefined) return; if (c === x.cents) { this.fill(id); return field(shown); } this.setPrice(id, { cents: c }, (r) => say(tag(r) + ' now.'), x.cents == null ? null : { cents: x.cents }); };
        return {
          id: 'pr-' + k, t: name, nm: name.toLowerCase(), s: no ? 'Needs country targeting on' : line, lab: name + ', price in dollars ' + (one ? 'for each account' : 'per 100'),
          v: typed != null ? typed : shown, c: er ? 'bad' : '', bad: String(!!er), er, erI: 'pe-' + k, erD: on(er), saD: fx(dirty), undo: () => { const el = this.fill(id); field(shown); if (el) el.focus(); }, dis: String(s.pb === id), sell: String(x.selling),
          on: (e) => field(e.target.value), save: (e) => { e.preventDefault(); save(); }, key: (e) => { if (e.key === 'Escape' && dirty) { e.stopPropagation(); this.fill(id); field(shown); } }, out: () => { if (typed != null && !dirty) { const pv = Object.assign({}, this.state.pv); delete pv[id]; this.setState({ pv }); } },
          tgl: () => {
            const go = !x.selling; let more = {}; if (go && (dirty || x.cents == null)) { if (!dirty) return wrong('Set a price first.'); const c = read(); if (c === undefined) return; more = { cents: c }; }
            this.setPrice(id, Object.assign({ selling: go }, more), (r) => say(r.selling ? 'for sale at ' + tag(r).replace(/^free/, 'no charge') + '.' : 'off sale.'), Object.assign({ selling: !go }, more.cents != null && x.cents != null ? { cents: x.cents } : {}));
          }
        };
      }) }))
    };

    // the users: everyone, only the admins, or only who is suspended
    const q = s.q.trim(), N = L && L.counts, few = s.show !== 'all', adm = s.show === 'admins', mine = s.me && s.me.id, also = few && q && N && N.all; // also: found, but not among these
    o.us = Object.assign({
      href: toUsers(s.show), q: s.q, on: (e) => this.find(e.target.value), busy: String(s.usB), liD: on(L && L.users.length), ldD: on(!L && !s.usE), erD: fx(s.usE), er: s.usE ? oops(s.usE) : '', again: () => this.loadUs(),
      noneD: fx(L && !L.users.length), none: q ? (adm ? 'No admins match' : few ? 'Nobody suspended matches' : 'No users match') + ' \u201c' + q + '\u201d' : few ? 'Nobody is suspended' : 'No users yet', noneP: also ? many(N.all, 'user') + (N.all === 1 ? ' does.' : ' do.') : q ? 'Check the spelling, or try their email.' : few ? 'Anyone you suspend shows here.' : 'Everyone who signs up shows here.',
      clrD: btn(q), clrT: also ? 'Show ' + (N.all === 1 ? 'them' : 'all ' + f(N.all)) : 'Clear search', clr: () => { if (also) { location.hash = toUsers('all'); return; } this.setState({ q: '', pg: 1 }); this.loadUs(); document.getElementById('uq').focus(); },
      shows: Object.keys(SHOWS).map((k) => ({ t: SHOWS[k], n: N ? f(N[k]) : '', on: String(s.show === k), go: () => { if (s.show !== k) location.hash = toUsers(k); } })),
      so: s.sort, sort: (e) => this.loadUs({ sort: e.target.value, pg: 1 }), c3: adm ? 'Two-step' : 'Spent',
      rows: L ? L.users.map((a) => Object.assign({ href: '#users/' + encodeURIComponent(a.id), n: a.username, tag: a.id === mine ? 'You' : a.admin && !adm ? 'Admin' : '', mail: a.email || 'No email', bal: money(a.balance_cents), c3: !adm ? money(a.spent_cents) : a.two_step ? 'On' : 'Off', c3C: adm && !a.two_step ? 'off' : '', orders: f(a.orders), seen: a.suspended ? 'Suspended' : seen(a.last_active_at), offC: a.suspended ? 'off' : '',
        mo: (e) => this.menu(e, a), moA: String(!!s.mn && s.mn.a.id === a.id) }, pic(a))) : []
    }, pager(L, (pg) => { this.loadUs({ pg }); top(); }));

    // one user
    const u = s.u, can = u ? this.can(u) : {}, H = s.h && s.h.of === s.ht ? s.h : null, od = s.ht === 'orders', list = H ? od ? H.orders : H.changes : [];
    o.v = Object.assign({
      okD: on(u), ldD: on(!u && !s.uE), erD: fx(!u && s.uE), er: s.uE ? (s.uE.status === 404 ? "This user can't be found." : oops(s.uE)) : '', agD: btn(!(s.uE && s.uE.status === 404)), again: () => this.loadU(),
      n: u ? u.username : '', mail: u ? u.email || 'No email' : '', bal: u ? money(u.balance_cents) : '', acD: fx(can.mk || can.rm || can.su || can.re), mkD: btn(can.mk), rmD: btn(can.rm), suD: btn(can.su), reD: on(can.re),
      sus: u && u.suspended ? 'Suspended ' + ago(u.suspended.at) + (u.suspended.by ? ' by ' + u.suspended.by : '') + (u.suspended.note ? ': ' + u.suspended.note : '') : '',
      facts: !u ? [] : [['Spent', money(u.spent_cents)], ['Orders', f(u.orders)], ['Joined', date(u.created_at)], ['Last active', cap(seen(u.last_active_at))], ['Logs in with', (u.logins || []).join(', ')], ['Two-step login', u.two_step ? 'On' : 'Off']].concat(u.admin ? [['Admin', 'Yes']] : [], [['User ID', u.id]]).map(([k, v]) => ({ k, v, c: '' })),
      mk: can.mk, rm: can.rm, su: can.su, ba: can.ba, re: can.re,
      t0: String(od), t1: String(!od), t0T: () => { if (!od) this.loadH({ ht: 'orders', hp: 1 }); }, t1T: () => { if (od) this.loadH({ ht: 'changes', hp: 1 }); },
      liD: on(list.length), hlD: on(!s.hE && !list.length), hl: !H ? 'Loading\u2026' : od ? 'No orders yet.' : 'Nothing has changed their balance yet.', heD: fx(s.hE), he: s.hE ? oops(s.hE) : '', hAgain: () => this.loadH(),
      rows: list.map((r) => od ? { tl: r.platform, ic: '#i-' + r.platform, pf: (PF[r.platform] || { name: '' }).name, tlD: '', t: r.title, sub: day(r.created_at) + (r.location ? ' \u00b7 ' + place(r.location) : ''), amt: r.total_cents == null ? '' : money(r.total_cents), st: cap(r.status), c: r.status === 'failed' ? 'off' : '' }
        : { tl: '', ic: '', pf: '', tlD: 'none', t: r.title, sub: r.note || '', amt: signed(r.cents), st: day(r.created_at), c: '' })
    }, pic(u), pager(H, (hp) => this.loadH({ hp })));

    // the menu on someone's row
    const M = s.mn, mc = M ? this.can(M.a) : {};
    o.mn = { D: on(M), l: M ? 'Actions for ' + M.a.username : '', r: M ? M.r : '0', t: M ? M.t : '0', b: M ? M.u : 'auto',
      items: [['mk', 'Make admin'], ['rm', 'Remove as admin'], ['ba', 'Change balance'], ['su', 'Suspend'], ['re', 'Let them back in']].filter(([k]) => mc[k]).map(([k, t]) => ({ t, go: () => { this.setState({ mn: null }); M.b.focus({ preventScroll: true }); mc[k](); } })) };

    // the dialog
    const D = s.dg || { k: '', am: '', no: '' }, dk = D.k, who = D.a ? D.a.username : '', c = cents(D.am), next = dk === 'ba' ? D.a.balance_cents + (D.take ? -c : c) : 0, is = (id) => D.bad === id;
    const nR = dk === 'ra' ? D.a.length : 0;
    o.d = {
      D: on(s.dg), h: { mk: 'Make ' + who + ' an admin?', rm: 'Remove ' + who + ' as an admin?', ba: "Change " + who + "'s balance", su: 'Suspend ' + who + '?', ra: 'Remove ' + many(nR, 'account') + '?' }[dk] || '',
      p: { mk: 'Admins can upload accounts, change balances, suspend users, and add or remove other admins.', rm: 'They lose access to the admin panel straight away. Their own alts.sc account stays as it is.', ba: '', su: "They're logged out and can't log in or order until an admin lets them back in. Orders they've already paid for still arrive, and their balance stays.", ra: (nR === 1 ? 'It leaves the pool for good, and its ' : 'They leave the pool for good, and their ') + P.one + (nR === 1 ? '' : 's') + (nR === 1 ? " can't be brought back." : " can't be brought back.") }[dk] || '',
      pD: on(dk !== 'ba'), baD: on(dk === 'ba'), noD: on(dk === 'ba' || dk === 'su'),
      add: String(!D.take), tak: String(!!D.take), addT: () => this.dset({ take: false, er: '', bad: '' }), takT: () => this.dset({ take: true, er: '', bad: '' }), am: D.am, amOn: (e) => this.dset({ am: e.target.value, er: '', bad: '' }), amC: is('d-am') ? 'bad' : '', amB: String(is('d-am')),
      nb: dk !== 'ba' ? '' : c && next >= 0 ? money(D.a.balance_cents) + ' now, ' + money(next) + ' after' : money(D.a.balance_cents) + ' now', no: D.no, noOn: (e) => this.dset({ no: e.target.value, er: '', bad: '' }), noP: dk === 'su' ? 'Chargeback on two payments' : 'Refund for a late order', noC: is('d-no') ? 'bad' : '', noB: String(is('d-no')),
      er: D.er || '', erC: D.er ? 'bad' : '', erD: on(s.dg && (D.er || dk === 'ba' || dk === 'su')), dis: String(!!D.wait), b: D.wait ? 'One moment\u2026' : { mk: 'Make admin', rm: 'Remove as admin', su: 'Suspend', ra: 'Remove', ba: (D.take ? 'Take away' : 'Add') + (c ? ' ' + money(c) : '') }[dk] || '', x: () => this.shut(), go: (e) => { e.preventDefault(); this.dgo(); }
    };
    return o;
  }
}

Object.assign(Component.prototype, HomeWork);
// Who is looking is asked first, and the panel is only made for an admin. An answer that isn't an account (a host with no API behind it
// may send a page instead) is a no like any other.
AdminData.me().then((me) => {
  if (!me || !me.id) return closed(); ADMIN = me;
  app = mount(Component, document.getElementById('app'), document.getElementById('root')); app.name();
  addEventListener('hashchange', () => { if (app && location.hash !== '#content') app.go(); });
  document.querySelector('.skip').addEventListener('click', (e) => { const c = document.getElementById('content'); if (c) { e.preventDefault(); c.focus(); } });
}, (e) => closed(!e || !e.status || e.status >= 500 && e.status !== 501));
// coming back with the browser's Back button, maybe after logging out, asks again
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
