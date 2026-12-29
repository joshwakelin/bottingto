// Server resolution, for the dashboard: pick one of your accounts (or Random), give a game, and have it join a public server and
// report that server back — its job ID, region, how full it is, and when. The page (index.html) gives its class everything in
// ResolveWork, and calls resolveVals from renderVals. What it asks the API for is in API.md, "Server resolution".
//
// It joins a random public server of the game, or the one whose job ID you paste in. It never takes a person to find: there is no
// "follow a user" here, and the result never carries a server IP. It is server metadata only.
const RV_PAGE = 50, RV_FORM = { place: '', job: '', acc: null };
// a game link or a bare place ID becomes the place ID; anything else is nothing
const placeOf = (v) => { const t = String(v || '').trim(); const m = /roblox\.com\/(?:[a-z]{2}\/)?games\/(\d+)/i.exec(t); return m ? m[1] : /^\d{3,}$/.test(t) ? t : ''; };
const shortId = (j) => { const s = String(j || ''); return s.length > 13 ? s.slice(0, 8) + '…' : s; };
const fillPct = (x) => (x && x.max_players ? Math.round(((x.players || 0) / x.max_players) * 100) : null);
const RST = { running: 'Running', done: 'Resolved', failed: 'Failed' };

const ResolveWork = {
  loadRes() {
    const was = this.state.res && this.state.res.list.find((x) => x.status === 'running');
    return this.get('res', this.at('/resolutions?per_page=6'), (j) => {
      const list = j.resolutions || [];
      // a resolution is quick: while one is running, look again soon
      clearTimeout(this.rvt); if (list.some((x) => x.status === 'running')) this.rvt = setTimeout(() => { if (this.state.vw === 'rv' && !document.hidden) this.loadRes(); }, 2000);
      const now = was && list.find((x) => x.id === was.id);
      if (now && now.status === 'done') this.toast(now.job_id ? 'Server resolved: ' + shortId(now.job_id) + '.' : 'That game had no public server to join.', {}, true);
      if (now && now.status === 'failed') this.toast(now.message || "That couldn't be resolved. Try again.", {}, true);
      return { list };
    });
  },
  // the form
  rvForm(p) { this.setState({ rv: Object.assign({}, this.state.rv, p) }); },
  rvGo() {
    const F = this.state.rv, place = placeOf(F.place);
    if (!place) return this.toast('Add a game link or place ID.', {}, true);
    const job = (F.job || '').trim();
    this.send('rv', this.at('/resolutions'), once({ account: F.acc ? F.acc.id : null, place, job: job || null }), (x) => {
      once.sent(); const r = this.state.res || { list: [] };
      if (x && x.id) this.setState({ rvi: x.id, res: { list: [x].concat(r.list.filter((z) => z.id !== x.id)).slice(0, 6) } });
    });
  },
  rvSee(id) { return () => this.setState({ rvi: id }); },

  // ---- the account: Random, or one picked in the window
  rvm(p) { this.setState({ rvm: Object.assign({}, this.state.rvm, p) }); },
  rvpOpen() { delete this.keys.rvl; this.lastRq = ''; this.setState({ rvp: null, rvm: { open: true, q: '' } }); },
  rvpShut() { this.setState({ rvm: { open: false, q: '' }, rvp: null }); },
  rvRandom() { this.setState({ rv: Object.assign({}, this.state.rv, { acc: null }), rvm: { open: false, q: '' }, rvp: null }); },
  rvPick(a) { return () => this.setState({ rv: Object.assign({}, this.state.rv, { acc: { id: a.id, username: a.username, display_name: a.display_name, avatar_url: a.avatar_url } }), rvm: { open: false, q: '' }, rvp: null }); },
  rvAbout() { return 'q=' + encodeURIComponent((this.state.rvm.q || '').trim().replace(/^@/, '')); },
  loadRvl(page) {
    const k = this.rvAbout(); this.rvlAt = page; if (page === 1) { const l = document.querySelector('.rvl'); if (l) l.scrollTop = 0; }
    return this.get('rvp', this.at('/accounts?') + k + '&page=' + page + '&per_page=' + RV_PAGE + '&sort=newest', (j) => { const was = this.state.rvp; return { k, total: j.total, page, rows: page > 1 && was && was.k === k ? was.rows.concat(j.accounts) : j.accounts }; });
  },
  rvMore(e) { const l = e.currentTarget, p = this.state.rvp; if (p && p.k === this.rvAbout() && p.rows.length < p.total && this.rvlAt === p.page && l.scrollTop + l.clientHeight > l.scrollHeight - 500) this.loadRvl(p.page + 1); }
};

// N is how many accounts they have here
const resolveVals = (c, o, N) => {
  const s = c.state, R = s.res, list = R ? R.list : null, busy = s.busy === 'rv', F = s.rv;
  const cur = list && (list.find((x) => x.id === s.rvi) || list[0]) || null;
  // one recent run, in the list
  const row = (x) => { const st = x.status, on = st === 'running', bad = st === 'failed'; return { on: String(x.id === (cur && cur.id)), st: RST[st] || st, sC: bad ? 'fail' : on ? 'run' : 'ok', job: x.job_id ? shortId(x.job_id) : bad ? '—' : 'No server', place: x.place != null ? 'Place ' + f(x.place) : '', when: on ? 'Running' : ago(x.finished_at || x.created_at), go: c.rvSee(x.id) }; };
  o.rv = {
    acc: F.acc ? '@' + F.acc.username : 'Random account', accPh: F.acc ? 'none' : '',
    accPick: () => c.rvpOpen(),
    place: F.place, onPlace: (e) => c.rvForm({ place: e.target.value }), onPlaceC: (e) => c.rvForm({ place: e.target.value }),
    job: F.job, onJob: (e) => c.rvForm({ job: e.target.value }), onJobC: (e) => c.rvForm({ job: e.target.value }),
    go: () => { if (!busy) c.rvGo(); }, L: busy ? 'Resolving\u2026' : 'Resolve', dis: String(busy), idle: busy ? 'idle' : '',
    gD: N || !s.me ? '' : 'none', zD: N || !s.me ? 'none' : 'flex',
    rec: list ? list.map(row) : [], L0: list ? 'none' : 'block', E: list && !list.length ? 'block' : 'none'
  };
  // the result, in fixed columns. No server IP: this shows server metadata only
  const x = cur, fl = fillPct(x), copied = s.cp === 'rvjob';
  o.rr = !x ? { D: 'none', eD: 'flex' } : {
    D: 'block', eD: 'none', st: RST[x.status] || x.status, sC: x.status === 'failed' ? 'fail' : x.status === 'running' ? 'run' : 'ok',
    jobD: x.job_id ? 'flex' : 'none', job: x.job_id || '', copy: () => { if (x.job_id) c.copyText('rvjob', x.job_id); }, copied: copied ? 'Copied' : 'Copy', copC: copied ? 'ok' : '',
    region: x.region || '\u2014', players: x.max_players ? f(x.players || 0) + ' / ' + f(x.max_players) : x.players != null ? f(x.players) : '\u2014',
    fillD: fl == null ? 'none' : 'flex', fillW: (fl || 0) + '%', fillT: fl == null ? '' : fl + '%',
    place: x.place != null ? 'Place ' + f(x.place) : '\u2014', acc: x.account ? x.account.username ? '@' + x.account.username : x.account : 'Random',
    start: x.created_at ? at(x.created_at) : '\u2014', fin: x.status === 'running' ? 'Running\u2026' : x.finished_at ? at(x.finished_at) : '\u2014',
    msgD: x.status === 'failed' && x.message ? 'block' : 'none', msg: x.message || '', noJob: !x.job_id && x.status === 'done' ? 'block' : 'none'
  };
  // the window an account is picked in
  const M = s.rvm, P = M.open && s.rvp, up = !!P && P.k === c.rvAbout();
  o.rvp = {
    D: M.open ? 'flex' : 'none', sD: M.open ? 'block' : 'none', x: () => c.rvpShut(), q: M.q, onQ: (e) => c.rvm({ q: e.target.value }),
    rnd: () => c.rvRandom(), rndOn: String(!F.acc),
    rows: P ? P.rows.map((a) => ({ av: a.avatar_url || BotsAccount.face(s.plat), dn: a.display_name || a.username, un: '@' + a.username, on: String(!!F.acc && F.acc.id === a.id), go: c.rvPick(a) })) : [],
    cnt: !up ? 'Loading' : f(P.total) + (P.total === 1 ? ' account' : ' accounts'), more: (e) => c.rvMore(e),
    ldD: !P || P.rows.length < P.total ? '' : 'none', dim: P && !up ? 'dim' : '', noD: up && !P.total ? 'block' : 'none'
  };
};
