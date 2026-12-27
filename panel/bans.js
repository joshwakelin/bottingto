// The ban check, for the dashboard: which accounts it is for, choosing them by hand, and the check itself. The page (index.html)
// gives its class everything in BanWork, and calls banVals from renderVals. What it asks the API for is in API.md, "Ban check".
//
// WHO is which accounts: `k` is all of them, the `n` newest (new), the ones with a tag (tag, by `tf`) or picked by hand (pick,
// `ids`). PICKER is the window they are picked in: what it shows, and `sel`, what is ticked, which only counts once it is used.
const WHO = { k: 'all', n: 100, tf: NOTAGS, ids: [] }, PICKER = { open: false, q: '', sort: 'newest', tf: NOTAGS, sel: {}, qn: '100', qk: 'newest', was: 'all', busy: false, err: '' }, PICK_PAGE = 50;
// "Select the 100 …": what each is to the API
const QUICK = { newest: 'sort=newest', oldest: 'sort=oldest', checked: 'sort=checked', stale: 'sort=stale', never: 'sort=newest&checked=never' };

const BanWork = {
  loadChk() {
    const was = this.state.chk && this.state.chk.checks.find((x) => x.status === 'running');
    return this.get('chk', this.at('/ban-checks?per_page=4'), (j) => {
      const now = was && j.checks.find((x) => x.id === was.id);
      // a check is quick, so while one is running the page looks more often than it does for orders
      clearTimeout(this.bt); if (j.checks.some((x) => x.status === 'running')) this.bt = setTimeout(() => { if (this.state.vw === 'bc' && !document.hidden) this.loadChk(); }, 2000);
      if (now && now.status === 'done') { const n = now.moderated; this.loadTags(); this.toast(n ? f(n) + ' moderated account' + (n === 1 ? '' : 's') + ' found and tagged.' : 'None of them are moderated.', {}, n ? { tag: now.tag } : true); }
      return j;
    });
  },
  banTag(id) {
    const chk = this.state.chk; if (!chk || chk.tag === id) return; this.setState({ chk: Object.assign({}, chk, { tag: id }) });
    api('POST', this.at('/ban-checks/tag'), { tag: id }).catch((e) => { this.setState({ chk: Object.assign({}, this.state.chk, { tag: chk.tag }) }); this.tagFail(e); });
  },
  // My accounts, with only the ones that tag is on
  banSee(id) { return () => { this.setState({ vw: 'ac', tf: { ids: [id], all: false, none: false }, lc: NOWHERE, aq: '', pg: 1, sel: {}, allP: false, toast: '' }); this.top('hac'); }; },
  // It is paid for like everything else: with a key of its own, and the total that was on the screen
  banGo(total) {
    const W = this.state.bw, F = W.tf, who = W.k === 'new' ? { pick: 'newest', newest: W.n } : W.k === 'tag' ? { pick: 'tags', tags: F.none ? 'none' : F.ids, match: F.all ? 'all' : 'any' } : W.k === 'pick' ? { pick: 'ids', account_ids: W.ids } : { pick: 'all' };
    this.send('bc', this.at('/ban-checks'), once(Object.assign(who, { total_cents: total })), (x) => { once.sent(); const c = this.state.chk; if (x && x.id) this.setState({ toast: '', chk: Object.assign({}, c, { checks: [x].concat(c.checks.filter((z) => z.id !== x.id)).slice(0, 4) }) }); });
  },

  // ---- which accounts
  bw(p) { this.setState({ bw: Object.assign({}, this.state.bw, p) }); },
  bm(p) { this.setState({ bm: Object.assign({}, this.state.bm, { err: '' }, p) }); },
  // what the page needs for it: how many have the tags that were chosen, and the list in the window
  banWants(want) {
    const { bw, bm } = this.state, t = inTags(bw.tf);
    if (bw.k === 'tag' && t) want('bn', t, () => this.get('bn', this.at('/accounts/tags?') + t.slice(1), (j) => ({ k: t, total: j.total })));
    if (bm.open) { const k = this.bpAbout(); want('pkl', k, () => this.loadPkl(1), bm.q !== this.lastBq ? 250 : 0); this.lastBq = bm.q; }
  },
  bpAbout(sort) { const b = this.state.bm; return 'q=' + encodeURIComponent(b.q.trim().replace(/^@/, '')) + inTags(b.tf) + '&' + (sort || 'sort=' + b.sort); },
  loadPkl(page) {
    const k = this.bpAbout(); this.pklAt = page; if (page === 1) { const l = document.querySelector('.bpl'); if (l) l.scrollTop = 0; }
    return this.get('pkl', this.at('/accounts?') + k + '&page=' + page + '&per_page=' + PICK_PAGE, (j) => { const was = this.state.pkl; return { k, total: j.total, page, rows: page > 1 && was && was.k === k ? was.rows.concat(j.accounts) : j.accounts }; });
  },
  bpOpen() { const W = this.state.bw; delete this.keys.pkl; this.lastBq = ''; this.bpLast = null; this.setState({ pkl: null, toast: '', bm: Object.assign({}, PICKER, { open: true, was: W.ids.length ? 'pick' : W.k === 'pick' ? 'all' : W.k, sel: Object.assign({}, ...W.ids.map((id) => ({ [id]: 1 }))) }) }); },
  // shutting it without using it leaves things as they were
  bpShut() { const { bm } = this.state; if (this.state.tg.on) this.tagsShut(); this.setState({ bm: PICKER, pkl: null }); this.bw({ k: bm.was }); },
  bpUse() { const ids = Object.keys(this.state.bm.sel); if (!ids.length) return; if (this.state.tg.on) this.tagsShut(); this.setState({ bm: PICKER, pkl: null }); this.bw({ k: 'pick', ids }); },
  // one of them, or with Shift, everything from the last one that was pressed to this one
  bpTick(i, e) {
    const l = this.state.pkl.rows, sel = Object.assign({}, this.state.bm.sel), on = !sel[l[i].id], from = e.shiftKey && this.bpLast != null ? this.bpLast : i;
    for (let k = Math.min(i, from); k <= Math.max(i, from); k++) if (on) sel[l[k].id] = 1; else delete sel[l[k].id]; this.bpLast = i; this.bm({ sel });
  },
  // Many at once, further than the list has been loaded: the API says which they are. With `n`, that many of them
  bpMany(about, n) {
    if (this.state.bm.busy) return; this.bm({ busy: true });
    api('GET', this.at('/accounts/ids?') + this.bpAbout(about) + (n ? '&limit=' + n : '')).then((j) => {
      const b = this.state.bm; if (!b.open) return; this.bm({ busy: false, sel: Object.assign({}, b.sel, ...j.ids.map((id) => ({ [id]: 1 }))), err: j.ids.length ? '' : 'There are none like that here.' });
    }, (e) => { if (this.state.bm.open) this.bm({ busy: false, err: why(e) }); });
  },
  bpMore(e) { const l = e.currentTarget, p = this.state.pkl; if (p && p.k === this.bpAbout() && p.rows.length < p.total && this.pklAt === p.page && l.scrollTop + l.clientHeight > l.scrollHeight - 500) this.loadPkl(p.page + 1); }
};

// `ask`: what it costs for each account, their balance, and whether it is off sale. N is how many accounts they have here
const banVals = (c, o, N, ask) => {
  const s = c.state, C = s.chk, l = C ? C.checks : [], live = l.find((x) => x.status === 'running'), own = (s.tags || []).find((t) => t.built_in), T = c.tag(C && C.tag) || own || { name: 'Moderated', color: 'deep_red' }, last = l.find((x) => x.status === 'done'), busy = s.busy === 'bc', acc = (n) => f(n) + ' account' + (n === 1 ? '' : 's');
  // which accounts, and how many that is: null while it is being counted
  const W = s.bw, F = W.tf, tagged = inTags(F), n = W.k === 'new' ? Math.min(W.n, N) : W.k === 'pick' ? W.ids.length : W.k !== 'tag' ? N : !tagged ? 0 : s.bn && s.bn.k === tagged ? s.bn.total : null, words = tagged ? c.tagWords(F) : '';
  const chosen = F.ids.map((id) => c.tag(id)).filter(Boolean), w = o.bcw = {}, set = (k) => () => { if (k === 'pick' && !W.ids.length) return c.bpOpen(); c.bw({ k }); }, num = (v) => c.clamp(v, 1, Math.max(1, N)), step = (x) => (x > 1000 ? 500 : x > 100 ? 100 : 10);
  ['all', 'new', 'tag', 'pick'].forEach((k) => { w[k] = String(W.k === k); w[k + 'G'] = set(k); w[k + 'D'] = W.k === k ? '' : 'none'; });
  Object.assign(w, { n: s.nd && s.nd.k === 'bw' ? s.nd.v : f(Math.min(W.n, Math.max(1, N))), max: f(N), on: (e) => { c.setState({ nd: { k: 'bw', v: e.target.value } }); c.bw({ n: num(c.num(e)) }); }, dec: () => c.bw({ n: num(Math.min(W.n, N) - step(Math.min(W.n, N))) }), inc: () => c.bw({ n: num(W.n + step(W.n + 1)) }),
    tags: chosen.slice(0, 4).map((t) => ({ n: t.name, c: 't-' + t.color })), more: chosen.length > 4 ? '+' + (chosen.length - 4) : F.none ? 'Accounts with no tags' : '', phD: tagged ? 'none' : '', tagT: !tagged ? 'Pick one or more tags.' : n == null ? 'Counting' : n ? acc(n) + (n === 1 ? ' is ' : ' are ') + words.replace(/^with/, 'there with') + '.' : 'No accounts are ' + words.replace(/^with/, 'there with') + '.',
    open: () => c.bpOpen(), picked: W.ids.length ? acc(W.ids.length) + ' picked' : 'Choose accounts' });
  const tot = n == null ? null : forAll(ask.rate, n), low = tot != null && ask.bal != null && tot > ask.bal, of = { newest: 'The newest', tags: '', ids: 'Picked by hand' };
  const row = (x) => {
    const on = x.status === 'running', p = x.progress, k = c.tag(x.tag), bad = x.status === 'failed', n = x.moderated, tf = x.tags === 'none' ? { ids: [], none: true } : { ids: x.tags || [], all: x.match === 'all' }, which = x.pick === 'tags' ? cap(c.tagWords(tf)) : of[x.pick] || '';
    return { t: (on ? 'Checking ' : '') + acc(p.total) + (on ? '' : ' checked'), sub: bad ? x.message || "Roblox couldn't be reached. Try again." : [on ? 'Started ' + ago(x.created_at) : at(x.created_at), which, x.unknown ? acc(x.unknown) + " couldn't be found" : ''].filter(Boolean).join('. '), n: bad ? 'Failed' : f(n), st: bad ? '' : on ? 'moderated so far' : 'moderated', sD: bad ? 'fail' : '', of: on ? f(p.done) + ' of ' + f(p.total) : x.new && n > x.new ? f(x.new) + ' new' : '',
      bc: on ? 'on' : 'done', w: on ? pct(p) : '0%', vD: !on && n && k ? '' : 'none', see: k ? c.banSee(k.id) : null };
  };
  const wait = !N || !C || !!live || !!s.busy || (n !== 0 && tot == null), first = () => (W.k === 'pick' ? c.bpOpen() : c.toast(tagged ? 'No accounts are ' + words.replace(/^with/, 'there with') + '.' : 'Pick a tag first.', {}, true));
  o.bc = { n: n == null ? '\u2026' : f(n), gD: N || !s.me ? '' : 'none', zD: N || !s.me || ask.off ? 'none' : 'flex', nT: 'account' + (n === 1 ? '' : 's'), sh: ask.off, tag: T.name, tc: 't-' + T.color, on: String(!!N && !ask.off), dis: String(wait), idle: live || busy ? 'idle' : '',
    which: { all: 'All of them', new: 'The newest', tag: words ? cap(words) : 'No tag picked', pick: W.ids.length ? 'Picked by hand' : 'None picked' }[W.k], rate: ask.rate == null ? '' : ask.rate ? rateOf(ask.rate) + ' per account' : 'Free', tot: n && ask.rate === 0 ? 'Free' : money(tot), pay: live ? "You can start another when it's done." : !tot ? '\u00a0' : low ? 'Your balance is ' + money(ask.bal) + '. You need ' + money(tot - ask.bal) + ' more.' : 'Paid from your balance.',
    go: () => { if (wait) return; if (!n) return first(); if (low) return ask.pay(); c.banGo(tot); }, L: live ? 'Checking' : busy ? 'Starting' : low ? 'Add funds' : n ? 'Check ' + acc(n) : 'Check accounts', S: live ? 'Checking' : low ? 'Add funds' : 'Check',
    last: live ? 'Running now' : last ? cap(ago(last.finished_at || last.created_at).replace(/^on /, '')) : 'Never', b2: live ? f(live.progress.done) + ' of ' + f(live.progress.total) + ' checked' : n == null ? 'Counting' : acc(n), rec: l.map(row), L0: C ? 'none' : 'block', E: C && !l.length ? 'block' : 'none' };
  // the window accounts are picked in
  const B = s.bm, P = B.open && s.pkl, up = !!P && P.k === c.bpAbout(), have = Object.keys(B.sel).length, some = !!(B.q.trim() || inTags(B.tf)), sel = (k) => (e) => c.bm({ [k]: e.target.value });
  o.bp = { D: B.open ? 'flex' : 'none', sD: B.open ? 'block' : 'none', x: () => c.bpShut(), q: B.q, onQ: sel('q'), sort: B.sort, onSort: sel('sort'), qn: B.qn, onQn: sel('qn'), qk: B.qk, onQk: sel('qk'), more: (e) => c.bpMore(e),
    quick: () => { const k = parseInt(String(B.qn).replace(/[^0-9]/g, ''), 10); if (!k) return c.bm({ err: 'Say how many.' }); c.bpMany(QUICK[B.qk], Math.min(k, N)); }, key: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); o.bp.quick(); } },
    all: () => c.bpMany(), allT: up ? 'Select all ' + f(P.total) : 'Select all', clr: () => c.bm({ sel: {} }), clrX: have ? '' : 'none', cnt: !up ? 'Loading' : acc(P.total) + (some ? (P.total === 1 ? ' matches' : ' match') : ''), busy: String(B.busy), err: B.err, eD: B.err ? 'block' : 'none',
    rows: P ? P.rows.map((a, i) => { const cell = tagCell(c, a, 2); return { on: String(!!B.sel[a.id]), av: a.avatar_url || BotsAccount.face(s.plat), dn: a.display_name, un: a.username, tags: cell.l, m: cell.m, mD: cell.mD, at: a.checked_at ? 'Checked ' + ago(a.checked_at) : 'Never checked', go: (e) => c.bpTick(i, e) }; }) : [], ldD: !P || P.rows.length < P.total ? '' : 'none', dim: P && !up ? 'dim' : '', noD: up && !P.total ? 'block' : 'none',
    have: have ? f(have) + ' selected' : 'None selected', use: () => c.bpUse(), useL: have ? 'Use ' + acc(have) : 'Use accounts', dis: String(!have), cost: have && ask.rate ? money(forAll(ask.rate, have)) : '' };
};
