// Members of a customer's Discord servers: the list of them under My accounts, and the presence manager, which changes what they show.
// They are ours and not the customer's, so there is no login here. The page (index.html) gives its class everything in PresenceWork, and
// calls presenceVals from renderVals. What it asks the API for is in API.md, "Server members".
//
// SLOT is one line of the hours: days (1 is Monday), from and to. PRESENCE is the form: which orders are ticked, and what they'll show.
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'], SLOT = { d: [1, 2, 3, 4, 5], f: '09:00', t: '17:00' };
const PRESENCE = { ids: {}, show: 'online', of: ['online', 'idle', 'dnd'], lo: '1', hi: '4', u: '60', // whole hours or days: nobody's status changes more than once an hour
  hrs: false, zone: 'own', slots: [SLOT], tx: false, own: '' };
const showsAs = (p) => !p ? '' : p.show === 'dynamic' ? 'Dynamic' : STATUS[p.show] || '';
const mins = (t) => { const m = /^(\d\d):(\d\d)/.exec(t || ''); return m ? m[1] * 60 + +m[2] : null; };
// What a month of it is priced as: nothing for offline, which nobody has to be signed in for
const monthAs = (show) => show === 'offline' ? null : show === 'dynamic' ? 'dynamic_members_cents_per_100' : 'online_members_cents_per_100';
// The form from what the API has, and back
const presenceForm = (p, ids) => {
  const F = Object.assign({}, PRESENCE, { ids }); if (!p) return F; F.show = p.show;
  if (p.between) F.of = p.between; if (p.every) { const u = p.every.every((n) => n % 1440 === 0) ? 1440 : 60; Object.assign(F, { u: String(u), lo: String(p.every[0] / u), hi: String(p.every[1] / u) }); }
  if (p.hours) Object.assign(F, { hrs: true, zone: p.hours.zone, slots: p.hours.slots.map((s) => ({ d: s.days, f: s.from, t: s.to })) });
  if (p.text) Object.assign(F, { tx: true, own: (p.text.lines || []).join('\n') }); return F;
};
const everyOf = (F) => [F.lo, F.hi].map((x) => /^\d{1,4}$/.test(String(x).trim()) ? +x * +F.u : NaN);
const presenceBody = (F) => {
  if (F.show === 'offline') return { show: 'offline' }; const own = linesOf(F.own);
  return Object.assign({ show: F.show }, F.show === 'dynamic' ? { between: Object.keys(STATUS).filter((k) => F.of.indexOf(k) >= 0), every: everyOf(F) } : {},
    { hours: F.hrs ? { zone: F.zone, slots: F.slots.map((s) => ({ days: s.d.slice().sort(), from: s.f, to: s.t })) } : null, text: !F.tx ? null : own.length ? { mode: 'own', lines: own } : { mode: 'ours' } });
};
// What is wrong with the hours: [which line, what to say]. A time that ends before it starts goes on into the next day, and Sunday's into
// Monday; one that ends when it starts is a whole day. Coming online and going offline are changes too, so there is an hour between any two
const lasts = (s) => (mins(s.t) - mins(s.f) + 1440) % 1440 || 1440;
const slotsWrong = (l) => {
  const WEEK = 10080, used = [], on = (m) => DAYS[Math.floor((m % WEEK) / 1440)];
  for (let i = 0; i < l.length; i++) {
    const s = l[i], a = mins(s.f), b = mins(s.t); if (!s.d.length) return [i, 'Pick at least one day.']; if (a == null || b == null) return [i, 'Set when it starts and ends.']; if (lasts(s) < 60) return [i, 'A time is at least an hour long.'];
    for (const d of s.d) { const x = (d - 1) * 1440 + a, y = x + lasts(s); for (const [p, q] of y > WEEK ? [[x, WEEK], [0, y - WEEK]] : [[x, y]]) { const hit = used.find((u) => p < u[1] && u[0] < q); if (hit) return [i, on(Math.max(p, hit[0])) + ' has two times at once.']; used.push([p, q, i]); } }
  }
  used.sort((x, y) => x[0] - y[0]);
  for (let k = 0; k < used.length; k++) { const end = used[k][1], n = used[(k + 1) % used.length], gap = n[0] + (k + 1 < used.length ? 0 : WEEK) - end; if (gap > 0 && gap < 60) return [n[2], 'Leave at least an hour between times on ' + on(end) + '.']; }
  return null;
};
const hoursIn = (l) => l.reduce((n, s) => n + s.d.length * lasts(s), 0) / 60;
const ZONES = (() => { let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch (e) { /* an older browser: just theirs and UTC */ } const mine = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return ''; } })(); return [...new Set([mine, 'UTC', ...all])].filter(Boolean).map((v) => ({ v, t: v.replace(/_/g, ' ') + (v === mine && v !== 'UTC' ? ' (yours)' : '') })); })();

const PresenceWork = {
  loadGrp() { return this.get('grp', this.at('/members/orders'), (j) => { const F = this.state.pz, ok = {}; j.orders.forEach((x) => { if (F.ids[x.order] && !x.changing && !x.joining) ok[x.order] = 1; }); if (Object.keys(ok).length !== Object.keys(F.ids).length) this.pz({ ids: ok }); this.pzFill(j.orders); return j.orders; }); },
  loadMem() { const s = this.state; return this.get('mem', this.at('/members?q=') + encodeURIComponent(s.mq.trim()) + '&page=' + s.mpg + '&per_page=' + PER, (j) => Object.assign({ q: s.mq.trim() }, j)); },
  pz(p) { this.setState({ pz: Object.assign({}, this.state.pz, p), pzw: '' }); },
  // one order alone brings what its members show now, to change from there. With more, what is in the form is for all of them
  pzFill(l) { const id = this.pzNew; if (!id || !l) return; const x = l.find((g) => g.order === id); this.pzNew = ''; if (x && !x.changing && !x.joining) this.setState({ pz: presenceForm(x.presence, { [id]: 1 }) }); },
  pzTick(x) { const ids = Object.assign({}, this.state.pz.ids); if (ids[x.order]) delete ids[x.order]; else ids[x.order] = 1; const l = Object.keys(ids); if (l.length === 1 && ids[x.order]) this.setState({ pz: presenceForm(x.presence, ids), pzw: '' }); else this.pz({ ids }); },
  // the presence manager, with one order ticked already
  pzOpen(show, id, e) { this.pzNew = id || ''; show('pz', { grp: null, pz: Object.assign({}, PRESENCE, { ids: {} }), pzw: '', toast: '' }, e); delete this.keys.grp; },
  slot(i, p) { this.pz({ slots: this.state.pz.slots.map((s, k) => k === i ? Object.assign({}, s, p) : s) }); }
};

// `ask`: their balance, whether it is off sale, and the way to Add funds
const presenceVals = (c, o, P, ask) => {
  const s = c.state, F = s.pz, all = s.grp || [], can = all.filter((x) => !x.changing && !x.joining), on = can.filter((x) => F.ids[x.order]), n = on.reduce((a, x) => a + x.members, 0), seen = (v) => v ? '' : 'none', many = (k) => f(k) + ' member' + (k === 1 ? '' : 's'), busy = s.busy === 'pz';
  const as = monthAs(F.show), rate = as && P[as], cost = (x) => Math.max(1, Math.round(rate * x.members / 100)), fresh = as ? on.filter((x) => x.presence && x.presence.show === 'offline') : [], paid = as ? on.filter((x) => x.month || fresh.indexOf(x) >= 0) : [];
  // what a change costs for each member: the change, and what goes with it. An admin sets each, and one that is off isn't offered
  const M1 = P.presence_cents_per_member || {}, txt = as && F.tx && M1.text != null, hrs = as && F.hrs && M1.hours != null, fee = M1.change == null ? null : M1.change + (txt ? M1.text : 0) + (hrs ? M1.hours : 0), plus = (c) => c ? '+' + rateOf(c) : '', first = rate == null ? 0 : fresh.reduce((a, x) => a + cost(x), 0), tot = fee == null ? null : forAll(fee, n) + first, month = rate == null ? 0 : paid.reduce((a, x) => a + cost(x), 0), low = tot != null && ask.bal != null && tot > ask.bal;
  const txt_ = as && F.tx && (P.presence_cents_per_member || {}).text != null, live = Object.keys(STATUS).filter((k) => F.of.indexOf(k) >= 0), dyn = F.show === 'dynamic', ev = everyOf(F), lines = linesOf(F.own), long = lines.findIndex((x) => x.length > TEXT), bad = F.hrs && as && (P.presence_cents_per_member || {}).hours != null ? slotsWrong(F.slots) : null;
  const wrong = { every: dyn && !(ev[0] >= 60 && ev[1] <= 10080 && ev[0] <= ev[1]) ? ev[0] > ev[1] ? 'The first number is the smaller one.' : 'Between 1 hour and 7 days, in whole numbers.' : '', text: txt_ ? lines.length > TEXTS ? 'That is ' + lines.length + ' lines. The most is ' + TEXTS + '.' : long >= 0 ? 'Line ' + (long + 1) + ' has ' + lines[long].length + ' characters. The most is ' + TEXT + '.' : '' : '', hours: bad ? bad[1] : '' };
  const h = hrs && !bad ? hoursIn(F.slots) : 0, open = s.vw === 'pz', wait = busy || !s.grp || tot == null;
  o.pz = {
    sh: ask.off, gD: seen(!s.grp || all.length), zD: s.grp && !all.length && !ask.off ? 'flex' : 'none', L: s.grp ? 'none' : 'block', rate: M1.change == null ? '' : M1.change ? rateOf(M1.change) + ' per member' : 'Free', txP: plus(M1.text), txD: seen(as && M1.text != null), hrP: M1.hours ? rateOf(M1.hours) + ' more per member' : '', hrsD: seen(as && M1.hours != null),
    rows: all.map((x) => { const no = x.changing || x.joining; return { on: String(!no && !!F.ids[x.order]), off: String(no), n: x.server, s: many(x.members) + ', ' + day(x.created_at).replace(/^[TY]/, (k) => k.toLowerCase()), now: x.joining ? 'Joining' : x.changing ? 'Changing' : showsAs(x.presence), go: () => { if (!no) c.pzTick(x); } }; }),
    all: String(on.length && on.length === can.length ? true : on.length ? 'mixed' : false), allG: () => c.pz({ ids: on.length === can.length ? {} : Object.assign({}, ...can.map((x) => ({ [x.order]: 1 }))) }), allT: on.length ? many(n) + ' selected' : 'Select all', allD: can.length > 1 ? '' : 'none',
    show: ['online', 'idle', 'dnd', 'offline', 'dynamic'].filter((k) => k === 'offline' || P[monthAs(k)] != null).map((k) => ({ t: k === 'dynamic' ? 'Dynamic' : STATUS[k], on: String(F.show === k), go: () => c.pz({ show: k }) })),
    say: dyn ? 'Each one moves between these at random, at its own times.' : !as ? 'They stay in your server and show as offline.' : 'They always show this.', dynD: seen(dyn), asD: seen(as),
    of: Object.keys(STATUS).map((k) => { const y = F.of.indexOf(k) >= 0, stuck = y && live.length < 3; return { t: STATUS[k], on: String(y), off: String(stuck), go: () => { if (!stuck) c.pz({ of: y ? live.filter((x) => x !== k) : live.concat(k) }); } }; }),
    lo: F.lo, hi: F.hi, u: F.u, onLo: (e) => c.pz({ lo: e.target.value }), onHi: (e) => c.pz({ hi: e.target.value }), onU: (e) => c.pz({ u: e.target.value }), evT: s.pzw ? wrong.every : '',
    tx: String(F.tx), txG: () => c.pz({ tx: !F.tx }), ownD: seen(F.tx), own: F.own, onOwn: (e) => c.pz({ own: e.target.value }), ownT: s.pzw && wrong.text || 'One on each line. Leave it empty and we write them.', ownC: s.pzw && wrong.text ? 'bad' : '',
    h0: String(!F.hrs), h1: String(F.hrs), h0G: () => c.pz({ hrs: false }), h1G: () => c.pz({ hrs: true }), hD: seen(F.hrs), zone: F.zone, zones: ZONES, onZ: (e) => c.pz({ zone: e.target.value }),
    slots: F.slots.map((x, i) => { const a = mins(x.f), b = mins(x.t); return { days: DAYS.map((t, k) => ({ t: t.charAt(0), full: t, on: String(x.d.indexOf(k + 1) >= 0), go: () => c.slot(i, { d: x.d.indexOf(k + 1) >= 0 ? x.d.filter((d) => d !== k + 1) : x.d.concat(k + 1) }) })), f: x.f, to: x.t, onF: (e) => c.slot(i, { f: e.target.value }), onT: (e) => c.slot(i, { t: e.target.value }), next: a == null || b == null ? '' : b === a ? '24 hours' : b < a ? 'next day' : '', c: s.pzw && bad && bad[0] === i ? 'bad' : '', x: () => c.pz({ slots: F.slots.filter((_, k) => k !== i) }), xD: F.slots.length > 1 ? '' : 'hidden', n: 'Time ' + (i + 1) }; }),
    add: () => { const l = F.slots[F.slots.length - 1], a = mins(l.t), t = (m) => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); c.pz({ slots: F.slots.concat(a == null ? SLOT : { d: l.d, f: t(a + 60), t: t(a + 180) }) }); }, addD: seen(F.slots.length < 20),
    hT: F.hrs ? s.pzw && wrong.hours ? wrong.hours : bad ? 'Offline outside these times.' : 'Offline outside these times. ' + f(Math.round(h * 10) / 10) + ' hour' + (h === 1 ? '' : 's') + ' a week.' : '', hC: s.pzw && wrong.hours ? 'bad' : '',
    // the summary
    n: n ? many(n) : 'No members picked', nS: on.length > 1 ? on.length + ' orders' : on.length ? on[0].server : '', fee: fee == null ? '\u2014' : n ? money(forAll(fee, n)) : '$0.00', st: (dyn ? 'Dynamic' : STATUS[F.show]) + (txt ? ', with text' : ''), hr: !as ? '' : hrs ? bad ? 'Set hours' : f(Math.round(h * 10) / 10) + ' hours a week' : 'All the time', hrD: seen(as),
    fD: seen(first), fT: money(first), fS: many(fresh.reduce((a, x) => a + x.members, 0)) + ' come online', mD: seen(month), mT: money(month), mS: 'Until you stop it', tot: tot == null ? '\u2014' : money(tot), pay: low ? 'Your balance is ' + money(ask.bal) + '. You need ' + money(tot - ask.bal) + ' more.' : 'Paid from your balance.', on: String(!!all.length && !ask.off), dis: String(wait), idle: busy ? 'idle' : '',
    L2: busy ? 'Saving' : low ? 'Add funds' : n ? 'Change ' + many(n) : 'Change members', S: busy ? 'Saving' : low ? 'Add funds' : 'Change',
    go: () => {
      if (busy || !s.grp || tot == null) return; if (!n) return c.toast('Tick at least one order first.', {}, true);
      const w = wrong.every ? 'pzlo' : wrong.text ? 'pzown' : wrong.hours ? 'pzh' : ''; if (w) { c.setState({ pzw: w }); const el = document.getElementById(w); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); } return; }
      if (low) return ask.pay();
      c.send('pz', c.at('/orders/presence'), once({ orders: on.map((x) => x.order), presence: presenceBody(Object.assign({}, F, { tx: !!txt, hrs: !!hrs })), total_cents: tot }), (r) => { once.sent(); c.setState({ pz: Object.assign({}, PRESENCE), pzw: '' }); c.loadGrp(); c.toast('Changing ' + many(n) + '.', {}, r && r.id ? r : true); });
    }
  };
  // ---- the list, under My accounts
  const M = s.mem, rows = M ? M.members : [], total = M ? M.total : 0, from = M ? (M.page - 1) * M.per_page : 0;
  o.mb = {
    L: M ? 'none' : 'block', D: rows.length ? 'block' : 'none', q: s.mq, onQ: (e) => c.setState({ mq: e.target.value, mpg: 1 }), zD: M && !rows.length && !M.q ? 'flex' : 'none', nD: M && !rows.length && M.q ? 'flex' : 'none', clr: () => c.setState({ mq: '', mpg: 1 }), none: 'No members match \u201c' + (M ? M.q : '') + '\u201d',
    rows: rows.map((a) => ({ av: a.avatar_url || BotsAccount.face(s.plat), dn: a.display_name, un: a.username, sv: a.server, st: showsAs({ show: a.show }), at: day(a.joined_at) })),
    pgT: M && M.q ? f(total) + (total === 1 ? ' match' : ' matches') : f(from + 1) + '\u2013' + f(from + rows.length) + ' of ' + f(total), p0: String(!M || M.page <= 1), p1: String(!M || M.page * M.per_page >= total), prev: () => { if (M && M.page > 1) c.setState({ mpg: M.page - 1 }); }, next: () => { if (M && M.page * M.per_page < total) c.setState({ mpg: M.page + 1 }); }
  };
  return open;
};
