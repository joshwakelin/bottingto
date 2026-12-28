// The admin panel's Overview: what is left with everything bots.sc pays for, the servers it has running on Vast.ai, and the money that
// came in. The page (index.html) gives its class everything in HomeWork, and calls homeVals from renderVals. What it asks the API
// for is in data.js, and in FRONTEND.md under "Overview".
// the API has no such thing, or not yet
const unmade = (e) => !!e && (e.status === 404 || e.status === 501);
const MIN = 6e4, HOUR = 60 * MIN, DAY = 24 * HOUR;
// how far back Money in goes: days, or `own`, the two dates that were picked
const SPANS = [['1', 'Day'], ['7', '7 days'], ['14', '14 days'], ['30', '30 days'], ['90', '90 days'], ['own', 'Custom']];
const CAME = { k: '14', from: '', to: '', at: -1 }; // `at` is the bar being pointed at
// the windows: `k` is new, start a server; set, say which platform one is for; or logs. `id` is whose, `pf` and `ty` what was picked
const VWIN = { k: '', id: '', pf: '', er: '', wait: false, q: '', cp: false }, LOG_MOST = 500;
const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const units = (n, w) => f(n) + ' ' + w + (n === 1 || w === 'min' || w === 'hr' ? '' : 's');
// how long something has been going, by its two biggest parts: 2 days 4 hr, 3 hr 12 min, 8 min
const lasted = (ms) => {
  const m = Math.max(0, Math.floor(ms / MIN)), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24, two = (a, b) => [a, b].filter(Boolean).join(' ');
  return d ? two(units(d, 'day'), h && units(h, 'hr')) : h ? two(units(h, 'hr'), m % 60 && units(m % 60, 'min')) : m ? units(m, 'min') : 'Under a minute';
};
// the top of a chart: the first round number, in cents, that everything fits under
const roof = (c) => { const p = 10 ** Math.floor(Math.log10(Math.max(c, 100))); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((v) => v >= c); };
const short = (c) => (c >= 1e5 ? '$' + (c / 1e5).toLocaleString('en-US', { maximumFractionDigits: 1 }) + 'k' : '$' + (c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 }));

// what the sky is like at an hour of the day, and how to say hello then
const skyAt = (h) => (h < 5 || h >= 21 ? 'night' : h < 10 ? 'morning' : h < 17 ? 'day' : h < 20 ? 'sunset' : 'dusk');
const hello = (h) => (h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening');

// doing nothing, though it has had ten minutes to get going
const lazy = (x) => x.gpu_use != null && x.gpu_use < 5 && Date.now() - new Date(x.started_at) > 6e5;

// how many instances a server should have: what it was told last, or else what it has
const goal = (x) => (x.workers_wanted == null ? x.workers : x.workers_wanted), MOST = 999;

const HomeWork = {
  loadHome() { this.loadSvc(); this.loadIns(); this.loadCame(); this.beat(); if (this.sky) this.sky.hold(false); else setTimeout(() => { const el = document.getElementById('sky'); if (el && !this.sky) { this.sky = AdminSky(el); this.sky.set(skyAt(new Date().getHours())); } }, 0); },
  // While the page is open, how long things have been running moves on by itself, and the servers are asked about again
  beat() {
    let n = 0; clearInterval(this.hb);
    this.hb = setInterval(() => {
      if (this.state.tab !== 5) { this.sky.hold(true); return clearInterval(this.hb); } if (document.hidden) return; n++; this.sky.set(skyAt(new Date().getHours()));
      if (!(n % 3) && !unmade(this.state.insE)) this.loadIns(); if (!(n % 15)) { if (!unmade(this.state.svcE)) this.loadSvc(); this.loadCame(); } this.setState({});
    }, 20000);
  },
  loadSvc() { return AdminData.services().then((svc) => this.setState({ svc, svcE: null }), (e) => this.setState({ svcE: e || {} })); },
  loadIns() {
    clearTimeout(this.it); const n = (this.inN = (this.inN || 0) + 1);
    return AdminData.instances().then((r) => {
      if (n !== this.inN) return; const go = this.stopping = this.stopping || {};
      // one that was told to stop can say it is running for a moment longer
      const list = r.instances.map((x) => { if (x.status !== 'running') delete go[x.id]; return go[x.id] ? Object.assign({}, x, { status: 'stopping' }) : x; });
      this.setState({ ins: Object.assign({}, r, { instances: list }), insE: null });
      if (list.some((x) => x.status === 'stopping' || x.status === 'starting' || x.status === 'running' && x.workers != null && x.workers !== goal(x)) && this.state.tab === 5) this.it = setTimeout(() => this.loadIns(), 3000);
    }, (e) => { if (n === this.inN) this.setState({ insE: e || {} }); });
  },
  insPut(x) { const s = this.state.ins; if (s) this.setState({ ins: Object.assign({}, s, { instances: s.instances.map((y) => (y.id === x.id ? x : y)) }) }); },
  insStop(x) {
    const go = this.stopping = this.stopping || {}; if (go[x.id]) return; go[x.id] = 1; clearTimeout((this.iwT || {})[x.id]); this.iwPut(x.id, null); this.inN = (this.inN || 0) + 1; this.insPut(Object.assign({}, x, { status: 'stopping' }));
    return AdminData.instanceStop(x.id).then((y) => { if (y && y.status === 'stopped') { delete go[x.id]; this.insPut(y); this.toast(x.label + ' has stopped.'); } }, (e) => { delete go[x.id]; this.insPut(x); this.toast(oops(e)); }).then(() => this.loadIns());
  },
  // How many instances run on a server. Presses soon after each other go as one command, and what is typed waits a little longer.
  // A box that is being typed in isn't written to when the page is drawn, so iwBox does it when the number changes in another way.
  // t is what the box says, n the number in it (null while it is empty), and busy the one being sent
  iwPut(id, p) { const iw = Object.assign({}, this.state.iw); if (p) iw[id] = Object.assign({}, iw[id], p); else delete iw[id]; this.setState({ iw }); },
  iwBox(id) { const b = document.activeElement, x = this.state.ins && this.state.ins.instances.find((y) => y.id === id), p = this.state.iw[id]; if (x && b && b.dataset.iw === id) b.value = p ? p.t : goal(x); },
  iwSet(x, n, wait) {
    const at = this.iwT = this.iwT || {}, id = x.id, was = this.state.iw[id]; clearTimeout(at[id]); n = Math.max(0, Math.min(MOST, n));
    if (n === goal(x) && !(was && was.busy != null)) return this.iwPut(id, null);
    this.iwPut(id, { n, t: String(n) }); at[id] = setTimeout(() => this.iwSend(id), wait || 800);
  },
  iwType(x, box) { const t = box.value.replace(/\D/g, '').slice(0, 3); if (box.value !== t) box.value = t; if (t) return this.iwSet(x, +t, 1400); clearTimeout((this.iwT = this.iwT || {})[x.id]); this.iwPut(x.id, { n: null, t: '' }); },
  iwSend(id) {
    const p = this.state.iw[id]; if (!p || p.n == null || p.busy != null) return; clearTimeout(this.iwT[id]); const n = p.n; this.iwPut(id, { busy: n });
    return AdminData.instanceWorkers(id, n).then((y) => { this.inN = (this.inN || 0) + 1; this.insPut(y); const q = this.state.iw[id]; if (q && q.n !== n && q.n !== goal(y)) { this.iwPut(id, { busy: null }); if (q.n != null) this.iwT[id] = setTimeout(() => this.iwSend(id), 800); } else this.iwPut(id, null); },
      (e) => { clearTimeout(this.iwT[id]); this.iwPut(id, null); this.iwBox(id); this.toast(oops(e)); }).then(() => this.loadIns());
  },
  // ---- the windows
  vm(p) { this.setState({ vm: Object.assign({}, this.state.vm, p) }); },
  vmOpen(k, x) {
    this.vmFrom = document.activeElement; this.setState({ to: '', logs: null, pfo: false, pfq: '', vm: Object.assign({}, VWIN, { k, id: x ? x.id : '' }) });
    if (k === 'logs') this.loadLogs();
    setTimeout(() => { const h = document.getElementById(k === 'logs' ? 'hlg' : 'hvm'); if (h) h.focus({ preventScroll: true }); }, 40);
  },
  vmShut() { if (this.state.vm.wait) return; clearTimeout(this.lt); const b = this.vmFrom; this.setState({ vm: VWIN, logs: null, pfo: false }); setTimeout(() => { (b && b.isConnected && b.offsetParent ? b : document.getElementById('content')).focus({ preventScroll: true }); }, 30); },
  vmGo() {
    const v = this.state.vm; if (v.wait) return; if (!v.pf) return this.vm({ er: 'Pick a platform.' });
    this.vm({ wait: true, er: '' });
    return (v.k === 'new' ? AdminData.instanceStart({ platform: v.pf }) : AdminData.instancePlatform(v.id, v.pf)).then((x) => {
      const s = this.state.ins, have = s && s.instances.some((y) => y.id === x.id); this.vm({ wait: false }); this.vmShut();
      if (have) this.insPut(x); else if (s) this.setState({ ins: Object.assign({}, s, { instances: [x].concat(s.instances) }) });
      this.toast(v.k === 'new' ? 'Starting ' + x.label + ' for ' + PF[v.pf].name + '.' : x.label + ' is for ' + PF[v.pf].name + '.'); this.loadIns();
    }, (e) => this.vm({ wait: false, er: oops(e) }));
  },
  // The logs stay at the end while new lines come, unless somebody has scrolled up to read
  loadLogs() {
    const id = this.state.vm.id; clearTimeout(this.lt);
    return AdminData.instanceLogs(id).then((r) => ({ lines: r.lines }), (e) => ({ lines: null, er: oops(e) })).then((logs) => {
      const v = this.state.vm, x = this.state.ins && this.state.ins.instances.find((y) => y.id === id); if (v.k !== 'logs' || v.id !== id) return;
      const box = document.getElementById('lwl'), end = !this.state.logs || box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      if (logs.lines || !this.state.logs) this.setState({ logs }); if (end) setTimeout(() => { box.scrollTop = box.scrollHeight; }, 0);
      if (x && x.status !== 'stopped') this.lt = setTimeout(() => this.loadLogs(), 4000);
    });
  },
  logRows() { const { logs, vm } = this.state, q = vm.q.trim().toLowerCase(); return (logs && logs.lines || []).filter((l) => !q || l.text.toLowerCase().includes(q)).slice(-LOG_MOST); },
  logCopy() { const l = this.logRows(); if (!l.length) return; navigator.clipboard.writeText(l.map((x) => (x.at ? x.at + '  ' : '') + x.text).join('\n')).then(() => { this.vm({ cp: true }); setTimeout(() => { if (this.state.vm.cp) this.vm({ cp: false }); }, 1500); }, () => this.toast("Your browser didn't allow that.")); },
  // its JSON file, saved under the name the API gave it
  insFile(x) {
    if (this.state.insF) return; this.setState({ insF: x.id });
    return AdminData.instanceFile(x.id).then((b) => { const a = document.createElement('a'), u = URL.createObjectURL(b); a.href = u; a.download = x.file.name || x.id + '.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4); }, (e) => this.toast(oops(e))).then(() => this.setState({ insF: '' }));
  },
  // ---- money in
  cameSpan() { const m = this.state.cm; return m.k === 'own' ? { from: m.from, to: m.to } : { days: m.k }; },
  loadCame() {
    const n = (this.cmN = (this.cmN || 0) + 1); this.setState({ cmB: true });
    return AdminData.moneyIn(Object.assign(this.cameSpan(), { tz: Intl.DateTimeFormat().resolvedOptions().timeZone })).then((came) => { if (n === this.cmN) this.setState({ came, cmE: null, cmB: false }); }, (e) => { if (n === this.cmN) this.setState({ cmE: e || {}, cmB: false }); });
  },
  cm(p) { this.setState({ cm: Object.assign({}, this.state.cm, p) }); },
  cameGo(k) {
    const m = this.state.cm; if (m.k === k) return; const to = new Date(), from = new Date(to - 29 * DAY);
    this.cm(Object.assign({ k, at: -1 }, k === 'own' && !m.from ? { from: ymd(from), to: ymd(to) } : {})); this.loadCame();
  },
  // a date is only used once there are two, the first one first
  cameDate(p) { const m = Object.assign({}, this.state.cm, p, { at: -1 }); this.setState({ cm: m }); if (!m.from || !m.to || m.to > ymd(new Date())) return; if (m.from > m.to) this.cm({ from: m.to, to: m.from }); this.loadCame(); },
  // the chart, with the arrows
  cameKey(e) {
    const n = this.state.came ? this.state.came.bars.length : 0, at = this.state.cm.at, to = { ArrowLeft: at < 0 ? n - 1 : Math.max(0, at - 1), ArrowRight: at < 0 ? 0 : Math.min(n - 1, at + 1), Home: 0, End: n - 1, Escape: -1 }[e.key];
    if (to === undefined || !n) return; e.preventDefault(); this.cm({ at: to });
  },
  cameAt(e) { const r = e.currentTarget.getBoundingClientRect(), n = this.state.came ? this.state.came.bars.length : 0, at = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n))); if (at !== this.state.cm.at) this.cm({ at }); }
};

const homeVals = (c, o) => {
  // the balances and the servers are only there once the API has them
  const s = c.state, on = (v) => (v ? 'block' : 'none'), fx = (v) => (v ? 'flex' : 'none'), now = Date.now();
  // what is left, and how long that lasts at the rate it goes. A full bar is a month
  const V = s.svc, days = (x) => (x.day_cents > 0 && x.balance_cents != null ? x.balance_cents / x.day_cents : null), isLow = (x) => x.low || days(x) != null && days(x) < 3, left = (x) => { const d = days(x); return d == null ? '' : d < 1 ? 'Under a day left' : units(Math.round(d), 'day') + ' left'; };
  o.sv = { D: V && V.services.length ? 'flex' : 'none', on: V || s.svcE && !unmade(s.svcE) ? '' : 'none', er: s.svcE && !V ? oops(s.svcE) : '', erD: fx(s.svcE && !V), again: () => c.loadSvc(), noD: on(V && !V.services.length),
    rows: !V ? [] : V.services.map((x) => { const bad = x.balance_cents == null; return { n: x.name, i: x.name.charAt(0).toUpperCase(), t: x.about || '', href: x.url || '#', aD: x.url ? '' : 'none', b: bad ? '\u2014' : money(x.balance_cents), c: bad || isLow(x) ? 'low' : '', l: bad ? "Couldn't be checked" : left(x) || (x.low ? 'Running low' : ''), rD: bad || days(x) == null ? 'none' : '', w: Math.max(3, Math.min(100, (days(x) || 0) / 30 * 100)).toFixed(1) + '%' }; }) };
  o.hgC = o.sv.on ? 'solo' : '';
  // the servers: what is running first, then the ones that have stopped and what they made
  const I = s.ins, l = I ? I.instances : [], live = l.filter((x) => x.status !== 'stopped'), each = live.reduce((t, x) => t + (x.hour_cents || 0), 0), kind = (x) => (x.gpus > 1 ? x.gpus + '\u00d7 ' : '') + x.gpu;
  o.vi = { D: on(l.length), on: I || s.insE && !unmade(s.insE) ? '' : 'none', er: s.insE && !I ? oops(s.insE) : '', erD: fx(s.insE && !I), again: () => c.loadIns(), noD: fx(I && !l.length), add: () => c.vmOpen('new'),
    n: live.length ? f(live.length) + ' running, ' + money(each) + ' an hour' : '',
    rows: live.concat(l.filter((x) => x.status === 'stopped')).map((x) => {
      const st = x.status, off = st === 'stopped', from = x.started_at ? Date.parse(x.started_at) : null, ms = from == null ? 0 : (off && x.stopped_at ? Date.parse(x.stopped_at) : now) - from, cost = off && x.cost_cents != null ? x.cost_cents : (x.hour_cents || 0) * ms / HOUR, p = PF[x.platform], wait = s.insF === x.id;
      const iw = s.iw[x.id], to = goal(x), k = iw ? iw.n : to, more = k == null ? 0 : k - to, can = st === 'running' && x.workers != null, nm = x.label || 'Server ' + x.id;
      return { iD: can ? '' : 'none', iNo: can ? 'none' : '', iV: iw ? iw.t : String(to), iMin: String(!k), iMax: String(k >= MOST), iLb: 'Instances on ' + nm, id: x.id, iLess: () => { if (k) c.iwSet(x, k - 1); }, iMore: () => c.iwSet(x, (k || 0) + 1), iIn: (e) => c.iwType(x, e.target),
        iOut: () => { const q = c.state.iw[x.id]; if (q && q.n == null) c.iwPut(x.id, q.busy == null ? null : { n: q.busy, t: String(q.busy) }); else if (q) c.iwSend(x.id); }, iKey: (e) => { if (e.key === 'Enter') { e.preventDefault(); c.iwSend(x.id); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); c.iwSet(x, (k || 0) + (e.key === 'ArrowUp' ? 1 : -1)); c.iwBox(x.id); } },
        iSay: !can ? '' : more > 0 ? 'Sending command to add ' + f(more) + ' more' : more < 0 ? 'Sending command to remove ' + f(-more) : x.workers < to ? f(x.workers) + ' of ' + f(to) + ' running' : x.workers > to ? 'Removing ' + f(x.workers - to) : '',
        n: nm, sub: [kind(x), x.place].filter(Boolean).join(', '), c: off ? 'off' : can ? '' : 'idl', pf: x.platform || '', pfI: p ? '#i-' + x.platform : '', pfN: p ? p.name : '', pfD: p ? '' : 'none', noP: p || off ? 'none' : '', use: st !== 'running' || x.gpu_use == null ? '\u2014' : lazy(x) ? 'Idle' : Math.round(x.gpu_use) + '%', useD: st !== 'running' || x.gpu_use == null ? 'none' : '', useW: (x.gpu_use || 0) + '%', idle: st === 'running' && lazy(x) ? 'low' : '', set: () => c.vmOpen('set', x),
        t: st === 'starting' || from == null ? '\u2014' : lasted(ms), w: { starting: 'Starting', stopping: 'Stopping' }[st] || (off ? 'Stopped' + (x.stopped_at ? ' ' + ago(x.stopped_at) : '') : 'Running'), cost: money(cost), rate: x.hour_cents ? money(x.hour_cents) + ' an hour' : '',
        stD: off ? 'none' : '', stX: String(st !== 'running'), stop: () => { if (st === 'running') c.insStop(x); }, lgD: st === 'starting' ? 'none' : '', logs: () => c.vmOpen('logs', x), dlD: off && x.file ? '' : 'none', dl: () => c.insFile(x), dlL: wait ? 'Getting it' : 'Download JSON', dis: String(wait) };
    }) };
  // starting one, or saying what one is for: the same window. Enter in the platforms' search picks the first one
  const W = s.vm, who = l.find((x) => x.id === W.id), nm = who ? who.label || 'Server ' + who.id : '', form = W.k === 'new' || W.k === 'set';
  o.vw = { D: on(form), sD: on(W.k), x: () => c.vmShut(), h: W.k === 'set' ? 'What is ' + nm + ' for?' : 'Start a server', er: W.er, erD: on(W.er), dis: String(W.wait), b: W.wait ? 'One moment\u2026' : W.k === 'set' ? 'Set platform' : 'Start server', go: (e) => { e.preventDefault(); const p = o.vp.rows[0]; if (!c.state.pfo) c.vmGo(); else if (p) p.go(); } };
  // what one has written
  const lg = s.logs, lr = W.k === 'logs' ? c.logRows() : [], live1 = who && who.status !== 'stopped';
  o.lw = { D: W.k === 'logs' ? 'grid' : 'none', h: nm, s: !who ? '' : [who.platform && PF[who.platform] ? PF[who.platform].name : '', kind(who)].filter(Boolean).join(', ') + (live1 ? '. New lines come in by themselves.' : '. It has stopped.'), x: () => c.vmShut(), q: W.q, onQ: (e) => c.vm({ q: e.target.value }), cp: () => c.logCopy(), cpL: W.cp ? 'Copied' : 'Copy', cpX: String(!lr.length),
    rows: lr.map((r) => ({ t: r.at ? new Date(r.at).toLocaleTimeString('en-GB') : '', x: r.text })), nD: on(!lr.length), no: !lg ? 'Loading\u2026' : lg.er ? lg.er : W.q.trim() ? 'No lines have \u201c' + W.q.trim() + '\u201d.' : 'Nothing has been written yet.' };
  // money in
  const M = s.came, m = s.cm, bars = M ? M.bars : [], top = roof(Math.max(0, ...bars.map((b) => b.cents))), n = bars.length, at = m.at >= 0 && m.at < n ? m.at : -1, B = bars[at], by = M ? M.by : 'day', slim = matchMedia('(max-width:760px)').matches, gap = slim ? Math.ceil(n / 4) : n <= 7 ? 1 : n <= 14 ? 2 : n <= 24 ? 4 : n <= 31 ? 5 : Math.ceil(n / 6);
  const when = (b, long) => { const d = new Date(by === 'hour' ? b.at : b.at.slice(0, 10) + 'T12:00'); return by === 'hour' ? d.toLocaleTimeString('en-US', { hour: 'numeric' }) + (long ? ', ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '') : by === 'month' ? d.toLocaleDateString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined }) : (long && by === 'week' ? 'Week of ' : '') + d.toLocaleDateString('en-GB', { weekday: long && by === 'day' ? 'short' : undefined, day: 'numeric', month: 'short' }); };
  const paid = (k) => units(k, 'payment'), was = M ? M.before_cents : null, diff = M ? M.total_cents - was : 0, span = m.k === '1' ? 'the day before' : m.k === 'own' ? 'the same time before' : 'the ' + m.k + ' days before';
  o.mi = { D: fx(M), ld: fx(!M && !s.cmE), er: s.cmE && !M ? oops(s.cmE) : '', erD: fx(s.cmE && !M), again: () => c.loadCame(), busy: String(!!s.cmB && !!M),
    spans: SPANS.map(([k, t]) => ({ t, on: String(m.k === k), go: () => c.cameGo(k) })), ownD: fx(m.k === 'own'), from: m.from, to: m.to, max: ymd(new Date()), onFrom: (e) => c.cameDate({ from: e.target.value }), onTo: (e) => c.cameDate({ to: e.target.value }),
    tot: M ? money(M.total_cents) : '', cmp: !M ? '' : [paid(M.payments), was == null ? '' : !was && !diff ? '' : !diff ? 'the same as ' + span : money(Math.abs(diff)) + (diff > 0 ? ' more' : ' less') + ' than ' + span].filter(Boolean).join(', '),
    top: short(top), half: short(top / 2), n: String(n), chD: fx(M && M.total_cents), noD: on(M && !M.total_cents), say: M ? 'Money in, ' + money(M.total_cents) + ' in all. Use the arrow keys to go through it.' : '',
    bars: bars.map((b, i) => ({ h: (b.cents / top * 100).toFixed(2) + '%', c: (b.cents ? '' : 'nil ') + (at < 0 ? '' : i === at ? 'at' : 'dim'), l: (n - 1 - i) % gap ? '' : when(b), k: when(b, true), v: money(b.cents) })),
    key: (e) => c.cameKey(e), over: (e) => c.cameAt(e), out: () => c.cm({ at: -1 }), tD: B ? 'block' : 'none', tx: n ? ((at + 0.5) / n * 100).toFixed(2) + '%' : '0', ts: at < n * 0.12 ? '0%' : at > n * 0.86 ? '-100%' : '-50%', tk: B ? when(B, true) : '', tv: B ? money(B.cents) : '', tn: B ? paid(B.payments) : '',
    // who took it, the most first, and in what
    ways: !M ? [] : M.providers.slice().sort((a, b) => b.cents - a.cents).map((p) => ({ n: p.name, s: (p.methods || []).slice().sort((a, b) => b.cents - a.cents).map((k) => k.name + ' ' + short(k.cents)).join(', '), v: money(p.cents), t: paid(p.payments), w: (M.total_cents ? p.cents / M.total_cents * 100 : 0).toFixed(1) + '%' })) };
  // the greeting, and in a line, how things are
  const d0 = new Date(), low = (V ? V.services : []).filter(isLow);
  o.hi = { day: d0.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), h: hello(d0.getHours()) + (s.me ? ', ' + s.me.username : ''),
    p: [!I ? '' : live.length ? (live.length === 1 ? 'One server is' : f(live.length) + ' servers are') + ' running at ' + money(each) + ' an hour.' : 'No servers are running.', low.length ? (low.length > 2 ? f(low.length) + ' balances are' : low.map((x) => x.name).join(' and ') + (low.length > 1 ? ' are' : ' is')) + ' running low.' : V && V.services.length ? 'Every balance is fine.' : ''].filter(Boolean).join(' ') || (M && M.total_cents ? money(M.total_cents) + ' came in over ' + (m.k === '1' ? 'the last day.' : m.k === 'own' ? 'those days.' : 'the last ' + m.k + ' days.') : '') };
};
