// Tags, for the dashboard: a customer's own words for their accounts, and the ban check that puts one on by itself. The page
// (index.html) gives its class everything in TagWork, and calls tagVals and banVals from renderVals. What they ask the API
// for is in API.md, "Tags" and "Ban check"; while the API has no tags, none of this is in the page.
const TAG_COLORS = ['gray', 'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown'];
// Deep red is kept for bots.sc's own tag, Moderated. It is never offered, and the API refuses it.
const TAG_LONGEST = 24, NOTAGS = { ids: [], all: false, none: false }, SHUT = { on: '', id: '', q: '', view: 'list', ed: null, col: '', first: [], err: '', busy: false };
// the order new tags take their colors in, so that the first few are easy to tell apart
const TAG_NEXT = ['blue', 'green', 'purple', 'orange', 'pink', 'teal', 'yellow', 'red', 'brown', 'gray'];
// what somebody with no tags of their own is offered
const TAG_IDEAS = [['Main', 'blue'], ['Backup', 'gray'], ['In use', 'green'], ['For a client', 'purple']];
const tagName = (v) => v.replace(/\s+/g, ' ').trim(), sameName = (a, b) => tagName(a).normalize('NFKC').toLowerCase() === tagName(b).normalize('NFKC').toLowerCase();
const nextColor = (tags) => { const n = (c) => tags.filter((t) => t.color === c).length; return TAG_NEXT.reduce((a, c) => (n(c) < n(a) ? c : a)); };
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
// the tags a list is narrowed to, for its address and in words
const inTags = (t) => (t.none ? '&tags=none' : t.ids.length ? '&tags=' + t.ids.join(',') + (t.all && t.ids.length > 1 ? '&match=all' : '') : '');
const tagPhone = () => window.matchMedia('(max-width: 760px)').matches;

const TagWork = {
  tag(id) { return (this.state.tags || []).find((t) => t.id === id) || null; },
  tagsSort(l) { return l.slice().sort(byName); },
  loadTags() { return this.get('tags', '/tags', (j) => { this.tagMost = j.most || 100; const l = this.tagsSort(j.tags || []), has = (id) => l.some((t) => t.id === id), tf = this.state.tf; if (tf.ids.some((id) => !has(id))) this.setState({ tf: Object.assign({}, tf, { ids: tf.ids.filter(has) }), pg: 1 }); return l; }); },
  tagWords() {
    const t = this.state.tf, n = t.ids.map((id) => (this.tag(id) || {}).name).filter(Boolean); if (t.none) return 'with no tags'; if (!n.length) return '';
    const and = t.all ? ' and ' : ' or '; return 'tagged ' + (n.length > 3 ? n.slice(0, 2).join(', ') + and + (n.length - 2) + ' more' : n.length > 1 ? n.slice(0, -1).join(', ') + and + n[n.length - 1] : n[0]);
  },

  // ---- opening and shutting the choice. `on` is what it is for: acc (one account), sel (the ones ticked), order (all of an
  // order's), filter (what the list shows) or ban (which tag the ban check puts on)
  tagsOpen(on, id, e) {
    const el = e.currentTarget, s = this.state; if (s.tg.on && this.tagAt === el) return this.tagsShut(true);
    if (s.tg.on) this.tagsShut(); this.tagAt = el; this.tagUp = null; this.tagDirty = false; delete this.keys.tn;
    const tg = Object.assign({}, SHUT, { on, id: id || '', col: nextColor(s.tags || []) }); this.setState({ tg, tn: null, toast: '', lc: Object.assign({}, s.lc, { open: false }) });
    // what is on already goes first, and stays where it is while things are ticked
    this.setState({ tg: Object.assign({}, tg, { first: (s.tags || []).filter((t) => this.tagOn(t, tg) !== 'false').map((t) => t.id) }) });
    setTimeout(() => this.tagsFocus(), 30);
  },
  tagsFocus(id) { const i = document.getElementById(id || 'tagq'), b = document.querySelector('.tagb'); if (i && i.offsetWidth && (id || window.matchMedia('(pointer: fine)').matches)) { i.focus({ preventScroll: true }); if (id) i.select(); } else if (b) b.focus({ preventScroll: true }); },
  tagsShut(back) {
    const el = this.tagAt, s = this.state; if (!s.tg.on) return; this.tagAt = null; this.setState({ tg: SHUT });
    // the list is put right once the choice is out of the way, so that no row goes from under the pointer
    if (this.tagDirty) this.tagsSettle(() => { if (this.state.vw === 'ac' && (inTags(this.state.tf) || this.state.sort === 'tags')) this.loadAccs(); });
    if (back && el && el.isConnected && el.offsetWidth) el.focus({ preventScroll: true });
  },
  tg(p) { this.setState({ tg: Object.assign({}, this.state.tg, { err: '' }, p) }); },
  // beside what opened it: under it, or over it when there is more room there. On a phone the stylesheet puts it at the bottom
  tagsPlace() {
    const w = document.querySelector('.tagw'), b = w && w.firstElementChild, el = this.tagAt; if (!this.state.tg.on || !w || !el) return;
    if (tagPhone()) { w.style.cssText = ''; return; }
    const r = el.getBoundingClientRect(), under = innerHeight - r.bottom - 16, over = r.top - 16; if (!el.isConnected || !r.width || r.bottom < 0 || r.top > innerHeight) return this.tagsShut();
    if (this.tagUp === null) this.tagUp = under < 380 && over > under;
    b.style.setProperty('--mh', Math.max(220, Math.min(480, this.tagUp ? over : under)) + 'px');
    w.style.left = Math.max(12, Math.min(r.left, innerWidth - w.offsetWidth - 12)) + 'px'; w.style.top = this.tagUp ? 'auto' : r.bottom + 6 + 'px'; w.style.bottom = this.tagUp ? innerHeight - r.top + 6 + 'px' : 'auto';
  },
  tagsWatch() {
    const open = () => this.state.tg.on, again = () => { if (open()) this.tagsPlace(); };
    document.addEventListener('scroll', again, true); window.addEventListener('resize', again);
    // over the keyboard of a phone, not under it
    const v = window.visualViewport; if (v) v.addEventListener('resize', () => document.documentElement.style.setProperty('--kb', Math.max(0, innerHeight - v.height - v.offsetTop) + 'px'));
    document.addEventListener('pointerdown', (e) => { if (open() && !e.target.closest('.tagw, .tagsc') && !(this.tagAt && this.tagAt.contains(e.target))) this.tagsShut(); }, true);
    document.addEventListener('keydown', (e) => {
      if (!open() || e.isComposing) return; const box = document.querySelector('.tagb'), a = document.activeElement, view = this.state.tg.view, stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.key === 'Escape') { stop(); return view === 'list' ? this.tagsShut(true) : this.tagsBack(); }
      if (e.key === 'Tab') { const l = [...box.querySelectorAll('input,button')].filter((x) => x.offsetWidth), i = l.indexOf(a); if (!l.length) return; if (i < 0 || (e.shiftKey ? i === 0 : i === l.length - 1)) { stop(); (e.shiftKey && i >= 0 ? l[l.length - 1] : l[0]).focus(); } return; }
      if (view === 'edit') { if (e.key === 'Enter' && a.matches('input')) { stop(); this.tagSave(); } return; }
      if (view !== 'list') return;
      const l = [...box.querySelectorAll('#tagq, .tago')].filter((x) => x.offsetWidth), i = l.indexOf(a), to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -9;
      if (l[to]) { stop(); l[to].focus(); return l[to].scrollIntoView({ block: 'nearest' }); }
      // Enter in the search takes the first thing under it: the tag that was typed, or making it
      if (e.key === 'Enter' && a.id === 'tagq') { stop(); if (tagName(this.state.tg.q) && l[1]) l[1].click(); return; }
      // and typing while on a row goes on in the search
      if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey && !e.altKey && a.id !== 'tagq') { const q = document.getElementById('tagq'); if (q) q.focus({ preventScroll: true }); }
    }, true);
  },

  // ---- what has a tag: 'true', 'false', or 'mixed' when some of them do
  // For everything a list shows, not only this page of it, the API counts (tn)
  tagsWide(tg) { const s = this.state; return tg.on === 'order' || (tg.on === 'sel' && s.allP); },
  tagsAbout(tg) { const s = this.state; return tg.on === 'order' ? 'order=' + encodeURIComponent(tg.id) : tg.on === 'sel' ? (inPlace(s.lc) + inTags(s.tf)).slice(1) : ('&q=' + encodeURIComponent(s.aq.trim().replace(/^@/, '')) + inPlace(s.lc)).slice(1); },
  tagsCounts(tg) { return tg.on === 'filter' || this.tagsWide(tg); },
  loadTn() { const k = this.tagsAbout(this.state.tg); return this.get('tn', this.at('/accounts/tags?') + k, (j) => ({ k, total: j.total, untagged: j.untagged, n: Object.assign({}, ...j.tags.map((t) => ({ [t.id]: t.n }))) })); },
  tagOn(t, tg) {
    const s = this.state, some = (n, all) => (!n ? 'false' : n >= all ? 'true' : 'mixed');
    if (tg.on === 'filter') return String(s.tf.ids.indexOf(t.id) >= 0); if (tg.on === 'ban') return String(!!s.chk && s.chk.tag === t.id);
    if (this.tagsWide(tg)) return s.tn ? some(s.tn.n[t.id] || 0, s.tn.total) : 'false';
    const l = tg.on === 'acc' ? [this.copies([tg.id])[0]].filter(Boolean) : Object.values(s.sel); return some(l.filter((a) => (a.tags || []).indexOf(t.id) >= 0).length, l.length);
  },
  // every copy the page holds of those accounts, so that all of them change at once. Without ids, all it has
  copies(ids) {
    const s = this.state, l = [s.acc, ...(s.accs ? s.accs.accounts : []), ...(s.oacc ? s.oacc.accounts : []), ...Object.values(s.sel), ...Object.values(this.known)].filter(Boolean);
    return [...new Set(ids ? l.filter((a) => ids.indexOf(a.id) >= 0) : l)];
  },

  // ---- changing things. It shows at once and is sent after; what is refused is put back
  // One request after the other, so that on and then off can't arrive as off and then on
  tagsSend(fn) { this.tagWait = (this.tagWait || 0) + 1; const p = (this.tagLine || Promise.resolve()).then(fn); this.tagLine = p.catch(() => {}).then(() => { if (!--this.tagWait) this.loadTags(); }); return p; },
  tagsSettle(fn) { (this.tagLine || Promise.resolve()).then(fn); },
  tagFail(e) { if (!(e && e.status === 401)) this.toast(e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE, {}, true); },
  tagPut(id, on) {
    const s = this.state, tg = s.tg, wide = this.tagsWide(tg), ids = wide ? [] : tg.on === 'acc' ? [tg.id] : Object.keys(s.sel), path = this.at('/accounts/tags') + (wide ? '?' + this.tagsAbout(tg) : '');
    const seen = !wide ? this.copies(ids) : tg.on === 'order' ? this.copies((s.oacc && s.oacc.id === tg.id ? s.oacc.accounts : []).map((a) => a.id)) : this.copies((s.accs ? s.accs.accounts : []).map((a) => a.id));
    const was = seen.map((a) => [a, a.tags || []]), tn = s.tn; this.tagDirty = true;
    seen.forEach((a) => { a.tags = (a.tags || []).filter((x) => x !== id).concat(on ? id : []); });
    this.setState(wide && tn ? { tn: Object.assign({}, tn, { n: Object.assign({}, tn.n, { [id]: on ? tn.total : 0 }) }) } : {});
    const body = (l) => ({ account_ids: l, all: wide, add: on ? [id] : [], remove: on ? [] : [id] });
    return this.tagsSend(async () => { if (wide) return api('POST', path, body([])); for (let i = 0; i < ids.length; i += 300) await api('POST', path, body(ids.slice(i, i + 300))); })
      .catch((e) => { was.forEach(([a, l]) => { a.tags = l; }); this.setState(wide ? { tn } : {}); this.tagFail(e); });
  },
  tagPick(t) {
    const s = this.state, tg = s.tg, on = this.tagOn(t, tg);
    if (tg.on === 'filter') { const ids = on === 'true' ? s.tf.ids.filter((x) => x !== t.id) : s.tf.ids.concat(t.id); return this.setState({ tf: { ids, all: s.tf.all && ids.length > 1, none: false }, pg: 1, allP: false }); }
    if (tg.on === 'ban') { this.banTag(t.id); return this.tagsShut(true); }
    if (this.tagsWide(tg) && !s.tn) return; return this.tagPut(t.id, on !== 'true');
  },
  tagMake(name, color) {
    name = tagName(name); if (!name || this.state.tg.busy) return; const on = this.state.tg.on; this.tg({ busy: true });
    api('POST', '/tags', { name, color }).then((t) => {
      const tags = this.tagsSort((this.state.tags || []).concat(t)), tg = this.state.tg; this.setState({ tags }); if (tg.on !== on) return;
      this.setState({ tg: Object.assign({}, tg, { busy: false, err: '', q: '', col: nextColor(tags), first: [t.id].concat(tg.first) }) }); this.tagPick(t); if (on !== 'ban') setTimeout(() => this.tagsFocus(), 0);
    }, (e) => { if (e && e.code === 'tag_exists') this.loadTags(); if (this.state.tg.on) this.tg({ busy: false, err: e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE }); });
  },
  tagsBack() { this.tg({ view: this.state.tg.view === 'del' ? 'edit' : 'list', busy: false }); setTimeout(() => this.tagsFocus(this.state.tg.view === 'edit' ? 'tagn' : ''), 0); },
  tagSave() {
    const { ed, busy } = this.state.tg, was = ed && this.tag(ed.id), name = ed && tagName(ed.name); if (!was || busy) return; if (!name) return this.tg({ err: 'Give the tag a name.' });
    if (name === was.name && ed.color === was.color) return this.tagsBack(); this.tg({ busy: true });
    api('PATCH', '/tags/' + encodeURIComponent(ed.id), { name, color: ed.color }).then((t) => { this.setState({ tags: this.tagsSort(this.state.tags.map((x) => (x.id === t.id ? t : x))) }); if (this.state.tg.on) this.tagsBack(); }, (e) => { if (this.state.tg.on) this.tg({ busy: false, err: e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE }); });
  },
  tagDrop() {
    const { ed, busy } = this.state.tg; if (!ed || busy) return; this.tg({ busy: true });
    api('POST', '/tags/' + encodeURIComponent(ed.id) + '/remove').then(() => {
      const s = this.state, off = (l) => (l || []).filter((x) => x !== ed.id); this.copies().forEach((a) => { a.tags = off(a.tags); }); this.tagDirty = true;
      this.setState({ tags: s.tags.filter((t) => t.id !== ed.id), tf: Object.assign({}, s.tf, { ids: off(s.tf.ids) }), pg: 1, tg: Object.assign({}, s.tg, { view: 'list', ed: null, err: '', busy: false }) });
      if (s.chk && s.chk.tag === ed.id) this.loadChk(); setTimeout(() => this.tagsFocus(), 0);
    }, (e) => { if (this.state.tg.on) this.tg({ busy: false, err: e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE }); });
  },

  // ---- the ban check
  loadChk() {
    const was = this.state.chk && this.state.chk.checks.find((x) => x.status === 'running');
    return this.get('chk', this.at('/ban-checks?per_page=4'), (j) => {
      const now = was && j.checks.find((x) => x.id === was.id);
      // a check is quick, so while one is running the page looks more often than it does for orders
      clearTimeout(this.bt); if (j.checks.some((x) => x.status === 'running')) this.bt = setTimeout(() => { if (this.state.vw === 'bc' && !document.hidden) this.loadChk(); }, 2000);
      if (now && now.status === 'done') { const n = now.moderated; this.loadTags(); this.toast(n ? f(n) + ' moderated account' + (n === 1 ? '' : 's') + ' found and tagged.' : 'None of your accounts are moderated.', {}, n ? { tag: now.tag } : true); }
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
    this.send('bc', this.at('/ban-checks'), once({ total_cents: total }), (x) => { once.sent(); const c = this.state.chk; if (x && x.id) this.setState({ toast: '', chk: Object.assign({}, c, { checks: [x].concat(c.checks.filter((z) => z.id !== x.id)).slice(0, 4) }) }); });
  }
};

// ---- what the page's markup is filled with
// the tags of one account, for its row or page: a few of them, how many more, and the +
const tagCell = (c, a, most) => {
  const l = (c.state.tags || []).filter((t) => (a && a.tags || []).indexOf(t.id) >= 0), tg = c.state.tg, more = Math.max(0, l.length - most), open = tg.on === 'acc' && a && tg.id === a.id;
  return { l: l.slice(0, most).map((t) => ({ n: t.name, c: 't-' + t.color })), m: more ? '+' + more : '', mD: more ? '' : 'none', nD: l.length ? 'none' : '', w: l.length ? '' : 'wide', x: String(open), full: l.map((t) => t.name).join(', '),
    say: a ? (l.length ? 'Tags of ' + a.display_name + ': ' + l.map((t) => t.name).join(', ') + '. Change' : 'Add a tag to ' + a.display_name) : '', go: (e) => { if (a) { c.known[a.id] = c.known[a.id] || a; c.tagsOpen('acc', a.id, e); } } };
};
const tagVals = (c, o) => {
  const s = c.state, tg = s.tg, all = s.tags || [], T = o.tg = {}, q = tagName(tg.q), low = q.toLowerCase(), on = tg.on, view = tg.view;
  o.tgD = s.noTags ? 'none' : ''; o.tagO = { sel: (e) => c.tagsOpen('sel', '', e), order: (e) => c.tagsOpen('order', s.oi, e), filter: (e) => c.tagsOpen('filter', '', e), ban: (e) => c.tagsOpen('ban', '', e) };
  o.tagX = { sel: String(on === 'sel'), order: String(on === 'order'), filter: String(on === 'filter'), ban: String(on === 'ban') };
  // over the list
  const F = s.tf, chosen = F.ids.map((id) => c.tag(id)).filter(Boolean);
  o.tf = { dots: chosen.slice(0, 3).map((t) => ({ c: 't-' + t.color })), dD: chosen.length ? '' : 'none', iD: chosen.length ? 'none' : '', l: F.none ? 'No tags' : chosen.length > 1 ? chosen.length + ' tags' : chosen.length ? chosen[0].name : 'Tags', say: 'Tags: ' + (c.tagWords().replace(/^tagged |^with /, '') || 'any') };
  // the choice
  T.D = on ? '' : 'none'; T.sD = on ? '' : 'none'; T.x = () => c.tagsShut(true); T.one = String(on === 'ban'); T.role = on === 'ban' ? 'radio' : 'checkbox'; T.gr = on === 'ban' ? 'radiogroup' : 'group';
  T.label = { acc: 'Tags of this account', sel: 'Tags of the selected accounts', order: 'Tags of the accounts in this order', filter: 'Show accounts by tag', ban: 'Tag for moderated accounts' }[on] || 'Tags';
  T.lD = view === 'list' ? 'contents' : 'none'; T.eD = view === 'edit' ? 'block' : 'none'; T.dD = view === 'del' ? 'block' : 'none';
  T.q = tg.q; T.onQ = (e) => { c.tg({ q: e.target.value }); const l = document.querySelector('.tagl'); if (l) l.scrollTop = 0; }; T.ph = on === 'filter' ? 'Search tags' : 'Search or make a tag';
  const words = low.split(' ').filter(Boolean), hit = (n) => words.every((w) => (' ' + n.toLowerCase()).includes(' ' + w)) || n.toLowerCase().includes(low), start = (n) => (n.toLowerCase().indexOf(low) === 0 ? 0 : 1);
  const rank = (t) => (q ? start(t.name) : tg.first.indexOf(t.id) >= 0 ? 0 : 1), rows = !on ? [] : all.filter((t) => !q || hit(t.name)).map((t, i) => [t, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map((x) => x[0]), same = all.some((t) => sameName(t.name, q)), nof = c.tagsCounts(tg) && s.tn;
  T.rows = rows.map((t, i) => { const ck = c.tagOn(t, tg), n = on === 'filter' ? (nof ? nof.n[t.id] || 0 : null) : t.accounts; return { n: t.name, c: 't-' + t.color, k: q && !i ? 'top' : '', ck, x: n == null ? '' : f(n), eD: t.built_in ? 'none' : '', go: () => c.tagPick(t), ed: () => { c.tg({ view: 'edit', ed: { id: t.id, name: t.name, color: t.color } }); setTimeout(() => c.tagsFocus('tagn'), 0); } }; });
  if (on === 'filter' && !q) T.rows.push({ n: 'No tags', c: '', k: 'none', ck: String(F.none), x: nof ? f(nof.untagged) : '', eD: 'none', go: () => c.setState({ tf: F.none ? NOTAGS : { ids: [], all: false, none: true }, pg: 1, allP: false }), ed: null });
  // making one: what was typed, in a color that can be changed first
  const mine = all.filter((t) => !t.built_in), full = mine.length >= (c.tagMost || 100), make = on && on !== 'filter' && q && !same;
  T.nD = make && !full ? '' : 'none'; T.nn = q; T.nc = 't-' + (tg.col || 'blue'); T.nk = rows.length ? '' : 'top'; T.make = () => c.tagMake(q, c.state.tg.col); const sw = (now, set) => TAG_COLORS.map((k) => ({ c: 't-' + k, l: cap(k), on: String(now === k), go: () => set(k) }));
  T.sw = make ? sw(tg.col, (col) => { c.tg({ col }); if (!tagPhone()) c.tagsFocus(); }) : [];
  T.pD = on && !q && !mine.length ? 'block' : 'none'; T.p = on === 'filter' ? 'You have no tags of your own yet. Press + beside an account to make one.' : on === 'ban' ? 'Type a name to make your own, or start with one of these.' : 'Sort your accounts your own way. Only you see your tags. Type a name to make one, or start with one of these.';
  T.ideas = on && on !== 'filter' && !q && !mine.length ? TAG_IDEAS.map(([n, k]) => ({ n, c: 't-' + k, go: () => c.tagMake(n, k) })) : []; T.iD = T.ideas.length ? 'flex' : 'none';
  T.err = tg.err || (make && full ? 'You have ' + mine.length + ' tags, which is the most there can be. Delete one you don\'t use.' : q && !rows.length && on === 'filter' ? 'No tag called \u201c' + q + '\u201d.' : ''); T.errD = T.err ? 'block' : 'none'; T.errC = tg.err ? '' : 'color: var(--sub)';
  T.fD = on === 'filter' && (F.none || F.ids.length) && !q ? 'flex' : 'none'; T.mD = F.ids.length > 1 ? 'flex' : 'none'; T.any = String(!F.all); T.all = String(F.all); const match = (all_) => () => c.setState({ tf: Object.assign({}, F, { all: all_ }), pg: 1, allP: false }); T.goAny = match(false); T.goAll = match(true);
  T.clr = o.tf.clr = () => { c.setState({ tf: NOTAGS, pg: 1, allP: false }); if (c.state.tg.on) setTimeout(() => c.tagsFocus(), 0); };
  // changing one, and deleting it
  const E = tg.ed || { name: '', color: 'gray' }, had = tg.ed && c.tag(tg.ed.id), n = had ? had.accounts : 0; T.bk = () => c.tagsBack(); T.en = E.name; T.ec = 't-' + E.color; T.enP = tagName(E.name) || 'Tag'; T.onN = (e) => c.tg({ ed: Object.assign({}, E, { name: e.target.value }) });
  T.esw = view === 'edit' ? sw(E.color, (color) => c.tg({ ed: Object.assign({}, c.state.tg.ed, { color }) })) : []; T.save = () => c.tagSave(); T.saveL = tg.busy && view === 'edit' ? 'Saving' : 'Save'; T.ask = () => c.tg({ view: 'del' }); T.drop = () => c.tagDrop(); T.dropL = tg.busy && view === 'del' ? 'Deleting' : 'Delete tag';
  T.dn = had ? had.name : ''; T.dp = n ? 'It comes off ' + f(n) + ' account' + (n === 1 ? '' : 's') + '. The accounts themselves stay as they are.' : 'No account has it.';
};
// `ask`: what it costs for each account, their balance, and whether it is off sale
const banVals = (c, o, N, ask) => {
  const s = c.state, C = s.chk, l = C ? C.checks : [], live = l.find((x) => x.status === 'running'), own = (s.tags || []).find((t) => t.built_in), T = c.tag(C && C.tag) || own || { name: 'Moderated', color: 'deep_red' }, last = l.find((x) => x.status === 'done'), busy = s.busy === 'bc', tot = forAll(ask.rate, N), low = tot != null && ask.bal != null && tot > ask.bal, acc = (n) => f(n) + ' account' + (n === 1 ? '' : 's');
  const row = (x) => {
    const on = x.status === 'running', p = x.progress, k = c.tag(x.tag), bad = x.status === 'failed', n = x.moderated;
    return { t: (on ? 'Checking ' : '') + acc(p.total) + (on ? '' : ' checked'), sub: bad ? x.message || "Roblox couldn't be reached. Try again." : on ? 'Started ' + ago(x.created_at) : at(x.created_at) + (x.unknown ? '. ' + acc(x.unknown) + " couldn't be found" : ''), n: bad ? 'Failed' : f(n), st: bad ? '' : on ? 'moderated so far' : 'moderated', sD: bad ? 'fail' : '', of: on ? f(p.done) + ' of ' + f(p.total) : x.new && n > x.new ? f(x.new) + ' new' : '',
      bc: on ? 'on' : 'done', w: on ? pct(p) : '0%', vD: !on && n && k ? '' : 'none', see: k ? c.banSee(k.id) : null };
  };
  const stop = !N || !C || tot == null || !!live || !!s.busy;
  o.bc = { n: f(N), gD: N || !s.me ? '' : 'none', zD: N || !s.me || ask.off ? 'none' : 'flex', nT: 'account' + (N === 1 ? '' : 's'), sh: ask.off, tag: T.name, tc: 't-' + T.color, on: String(!!N && !ask.off), dis: String(stop), idle: live || busy ? 'idle' : '',
    rate: ask.rate == null ? '' : ask.rate ? rateOf(ask.rate) + ' per account. ' : 'Free. ', tot: tot === 0 ? 'Free' : money(tot), pay: live ? "You can start another when it's done." : !tot ? '\u00a0' : low ? 'Your balance is ' + money(ask.bal) + '. You need ' + money(tot - ask.bal) + ' more.' : 'Paid from your balance.',
    go: () => { if (stop) return; if (low) return ask.pay(); c.banGo(tot); }, L: live ? 'Checking' : busy ? 'Starting' : low ? 'Add funds' : 'Check ' + acc(N), S: live ? 'Checking' : low ? 'Add funds' : 'Check',
    last: live ? 'Running now' : last ? cap(ago(last.finished_at || last.created_at).replace(/^on /, '')) : 'Never', b2: live ? f(live.progress.done) + ' of ' + f(live.progress.total) + ' checked' : acc(N), rec: l.map(row), L0: C ? 'none' : 'block', E: C && !l.length ? 'block' : 'none' };
};
