// Account settings: Profile, Login and security, Emails. Everything on the page comes from the API (Account settings in
// panel/API.md). The renderer, the API client and the QR maker are the dashboard's own, in panel/core.js.
const TABS = ['profile', 'security', 'emails'], TITLES = ['Profile', 'Login and security', 'Emails'];
const tabNow = () => { const h = location.hash.slice(1); return TABS.indexOf(h) >= 0 ? h : TABS[0]; };
// the pictures to pick from, and the rules a name and a password follow
const PICS = BotsAccount.PICS, NAME = /^[A-Za-z0-9_]{3,20}$/, MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, MINPW = 10, THEMES = ['light', 'dark', 'auto'];
const full = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), cap = (w) => w ? w.charAt(0).toUpperCase() + w.slice(1) : '';
const plural = (n, w) => f(n) + ' ' + w + (n === 1 ? '' : 's');

class Component extends DCLogic {
  constructor(p) {
    super(p);
    this.seq = {};
    // st the tab, me and set the account, ses its devices, un a username being typed and unR what we know about it, em the switch
    // just saved, lb the low balance being typed, sd the open dialog, cp what was just copied
    this.state = { st: tabNow(), me: null, set: null, ses: null, th: BotsAccount.theme() || 'light', un: null, unR: null, em: '', lb: null, lbE: '', say: '', sd: null, busy: '', toast: '', err: '', cp: '' };
  }
  componentDidMount() {
    this.boot();
    document.addEventListener('keydown', (e) => {
      if (!this.state.sd) return;
      if (e.key === 'Tab') this.trap(e);
      else if (e.key === 'Escape' && this.state.sd.k !== 'codes') this.shut();
    });
    // back from Discord or Google after connecting one
    const why = new URLSearchParams(location.search).get('error');
    if (why) {
      history.replaceState(history.state, '', location.pathname + location.hash);
      this.toast({ access_denied: 'That was cancelled. Nothing changed.', already_linked: 'That login already belongs to another bots.sc account.' }[why] || "That didn't connect. Try again.");
    }
  }
  boot() { this.setState({ err: '' }); this.loadMe(); this.loadSet(); this.loadSes(); }
  get(key, path, map) {
    const n = (this.seq[key] = (this.seq[key] || 0) + 1);
    return api('GET', path).then((j) => {
      if (n !== this.seq[key]) return;
      const v = map ? map(j) : j;
      if (key.indexOf('.') > 0) { const [a, b] = key.split('.'); this.setState({ [a]: Object.assign({}, this.state[a], { [b]: v }) }); }
      else this.setState({ [key]: v });
    }).catch((e) => { if (n === this.seq[key]) this.fail(e, key); });
  }
  fail(e) { if (e && e.status === 401) return; this.setState({ err: e && e.status && e.message ? e.message : OFFLINE }); }
  loadMe() { return this.get('me', '/me'); }
  loadSet() { return this.get('set', '/me/settings'); }
  loadSes() { return this.get('ses', '/me/sessions', (j) => j.sessions || []); }
  copyText(key, text) {
    navigator.clipboard.writeText(text).then(() => { this.setState({ cp: key }); clearTimeout(this.ct); this.ct = setTimeout(() => this.setState({ cp: '' }), 1500); })
      .catch(() => this.toast("Couldn't copy that. Select it and copy it by hand."));
  }
  // Send a change. When the API wants to know it's really you first, it answers confirm_first: ask in the dialog, then send it again.
  // `why` finishes the sentence "To ..., enter your password."; `no` gets first look at an error.
  act(key, method, path, body, why, done, no) {
    if (this.state.busy) return;
    this.setState({ busy: key });
    api(method, path, body).then((r) => { this.setState({ busy: '' }); done(r); }).catch((e) => {
      this.setState({ busy: '' });
      if (e && e.status === 401) return;
      if (e && e.code === 'confirm_first') {
        const back = this.state.sd;
        this.open('conf', { how: e.method || 'password', why, back, then: () => { this.setState({ sd: back }); this.act(key, method, path, body, why, done, no); } });
        if (e.method === 'email') this.mailCode('/me/confirm/code');
        return;
      }
      if (no && no(e)) return;
      this.toast(e && e.status ? e.message || "That didn't go through. Try again." : OFFLINE);
    });
  }
  // the dialog: k is what it's asking, v what has been typed, bad the field that needs another look
  open(k, more) {
    if (!this.state.sd) this.from = document.activeElement;
    clearInterval(this.rs);
    this.setState({ toast: '', sd: Object.assign({ k, v: { email: '', cur: '', pw: '', code: '', del: '' }, bad: '', msg: '', sh: false, wait: 0 }, more) });
    setTimeout(() => {
      const m = document.getElementById('sdm'); if (!m) return;
      const i = Array.from(m.querySelectorAll('.fg input')).find((x) => x.offsetParent), t = matchMedia('(pointer: fine)').matches && i ? i : document.getElementById('hsd');
      if (t) t.focus({ preventScroll: true });
    }, 40);
  }
  shut() { clearInterval(this.rs); this.setState({ sd: null }); const b = this.from; this.from = null; setTimeout(() => { if (b && b.isConnected && b.offsetParent) b.focus({ preventScroll: true }); }, 30); }
  trap(e) {
    const m = document.getElementById('sdm'), all = m ? Array.from(m.querySelectorAll('button, input, a[href]')).filter((x) => x.offsetParent && x.tabIndex >= 0) : [];
    if (!all.length) return;
    const a = document.activeElement, first = all[0], last = all[all.length - 1];
    if (!m.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && (a === first || a.id === 'hsd')) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
  sdSet(patch) { if (this.state.sd) this.setState({ sd: Object.assign({}, this.state.sd, patch) }); }
  wrong(field, msg) {
    const el = document.getElementById('d-' + field);
    if (field === 'code' && el) { el.value = ''; this.sdSet({ v: Object.assign({}, this.state.sd.v, { code: '' }) }); }
    this.sdSet({ bad: field, msg }); if (el) el.focus();
    return true;
  }
  // a code by email, and the wait before another one can be sent
  mailCode(path, body) {
    api('POST', path, body).then((r) => this.waitFor(r && r.resend_in)).catch((e) => { if (!(e && e.status === 401)) this.sdSet({ bad: 'code', msg: e && e.status && e.message ? e.message : OFFLINE }); });
  }
  waitFor(n) {
    clearInterval(this.rs); this.sdSet({ wait: n || 30 });
    this.rs = setInterval(() => { const d = this.state.sd; if (!d || d.wait <= 1) clearInterval(this.rs); if (d) this.sdSet({ wait: Math.max(0, d.wait - 1) }); }, 1000);
  }
  // what the dialog's button does
  sdGo() {
    const s = this.state, d = s.sd, v = d && d.v; if (!d || s.busy) return;
    const saved = (t) => (r) => { this.shut(); if (r && r.id) this.setState({ set: r }); else this.loadSet(); this.toast(t); };
    const at = (field) => (e) => e.status && e.status < 500 && e.status !== 429 ? this.wrong(field, e.message || 'Check that and try again.') : false;
    if (d.k === 'conf') {
      const code = d.how !== 'password', field = code ? 'code' : 'cur', val = v[field].trim();
      if (!val) return this.wrong(field, code ? 'Enter the code.' : 'Enter your password.');
      return this.act('sd', 'POST', '/me/confirm', code ? { code: val } : { password: v.cur }, '', () => { clearInterval(this.rs); const t = d.then; if (!d.back) { const b = this.from; this.setState({ sd: null }); setTimeout(() => { if (!this.state.sd && b && b.isConnected) b.focus({ preventScroll: true }); }, 60); } t(); }, at(field));
    }
    if (d.k === 'mail') {
      const m = v.email.trim();
      if (!MAIL.test(m)) return this.wrong('email', m ? "That doesn't look like an email address." : 'Enter your new email address.');
      if (s.set && m.toLowerCase() === String(s.set.email || '').toLowerCase()) return this.wrong('email', "That's the email you have now.");
      return this.act('sd', 'POST', '/me/email', { email: m }, 'change your email', (r) => { this.open('mailc', { to: m }); this.waitFor(r && r.resend_in); this.loadSet(); }, at('email'));
    }
    if (d.k === 'mailc') {
      if (v.code.trim().length < 6) return this.wrong('code', 'Enter the 6 numbers from the email.');
      return this.act('sd', 'POST', '/me/email/verify', { code: v.code.trim() }, '', saved('Your email is now ' + d.to + '.'), at('code'));
    }
    if (d.k === 'pw') {
      const has = s.set && s.set.has_password;
      if (has && !v.cur) return this.wrong('cur', 'Enter the password you use now.');
      if (v.pw.length < MINPW) return this.wrong('pw', v.pw ? plural(MINPW - v.pw.length, 'more character') + ' needed.' : 'Choose a new password.');
      return this.act('sd', 'POST', '/me/password', has ? { current: v.cur, password: v.pw } : { password: v.pw }, has ? 'change your password' : 'add a password',
        (r) => { saved(has ? 'Password changed. Your other devices are logged out.' : 'Password added.')(r); this.loadSes(); }, (e) => e.code === 'wrong_password' ? this.wrong('cur', e.message || "That isn't your current password.") : at('pw')(e));
    }
    if (d.k === 'two') {
      if (v.code.trim().length < 6) return this.wrong('code', 'Enter the 6 numbers from the app.');
      return this.act('sd', 'POST', '/me/two-step/verify', { code: v.code.trim() }, '', (r) => { this.open('codes', { codes: r.codes || [], fresh: true }); this.loadSet(); }, at('code'));
    }
    if (d.k === 'codes') { this.shut(); if (d.fresh) this.toast('Two-step login is on.'); return; }
    if (d.k === 'del') {
      if (v.del.trim().toLowerCase() !== String((s.me || {}).username).toLowerCase()) return this.wrong('del', 'Type your username to delete your account.');
      return this.act('sd', 'POST', '/me/deletion', { username: v.del.trim() }, 'delete your account', () => { this.shut(); this.loadMe(); this.top(); }, at('del'));
    }
  }
  // Settings that save as you change them. The page shows the change at once and puts it back if it didn't save.
  save(body, next, done) {
    const was = this.state.set, wasMe = this.state.me;
    this.setState(next);
    return api('PATCH', '/me/settings', body).then((r) => { this.setState({ set: r }); if (done) done(r); })
      .catch((e) => { if (e && e.status === 401) return; this.setState({ set: was, me: wasMe }); this.toast(e && e.status ? e.message || "That didn't save. Try again." : OFFLINE); });
  }
  // is this username free? asked a moment after typing stops
  checkName(v) {
    clearTimeout(this.ut); const n = this.unq = (this.unq || 0) + 1, mine = String((this.state.me || {}).username || '').toLowerCase();
    const say = (t, c, ok) => this.setState({ unR: t ? { t, c: c || '', ok: !!ok, v } : null });
    if (!v || v === (this.state.me || {}).username) return say('');
    if (/[^A-Za-z0-9_]/.test(v)) return say('Only letters, numbers and underscores.', 'bad');
    if (v.length < 3) return say('');
    if (v.toLowerCase() === mine) return say(v + ' is available', 'ok', true);
    say('Checking\u2026');
    this.ut = setTimeout(() => api('GET', '/auth/username?name=' + encodeURIComponent(v)).then((r) => { if (n === this.unq) say(r.available ? v + ' is available' : r.reason || v + ' is taken', r.available ? 'ok' : 'bad', r.available); })
      .catch(() => { if (n === this.unq) say("Couldn't check that name.", '', true); }), 280);
  }
  leave() { if (this.state.busy) return; this.setState({ busy: 'out' }); BotsAccount.leave().then(() => { location.href = CONFIG.signIn; }, () => { this.setState({ busy: '' }); this.toast("That didn't go through. Try again."); }); }
  download(url, name) { const a = document.createElement('a'); a.href = url; a.download = name || ''; document.body.appendChild(a); a.click(); a.remove(); }
  toast(t) { this.setState({ toast: t }); clearTimeout(this.tt); this.tt = setTimeout(() => this.setState({ toast: '' }), 6000); }
  top() { scrollTo(0, 0); const h = document.getElementById('hse'); if (h) h.focus({ preventScroll: true }); }

  renderVals() {
    const s = this.state, me = s.me, S = s.set, busy = (k) => s.busy === k, o = {}, pr = {}, pick = {};
    o.meN = me ? me.username : ''; o.pr = pr; o.pick = pick;
    o.erD = s.err ? 'flex' : 'none'; o.erT = s.err; o.again = () => this.boot();
    o.tsD = s.toast ? 'flex' : 'none'; o.tsT = s.toast; o.tsX = () => this.setState({ toast: '' });
    // leaving: a line at the top until the day comes
    o.dlD = me && me.deletes_at ? 'flex' : 'none'; o.dlT = me && me.deletes_at ? 'Your account will be deleted on ' + new Date(me.deletes_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : '';
    o.keep = () => this.act('keep', 'POST', '/me/deletion/cancel', undefined, '', () => { this.loadMe(); this.toast("Your account won't be deleted."); });
    this.seVals(o, pr, pick, busy);
    return o;
  }
  seVals(o, pr, pick, busy) {
    const s = this.state, me = s.me, S = s.set, st = TABS.indexOf(s.st);
    o.seSay = s.say; [0, 1, 2].forEach((i) => { o['se' + i] = st === i ? 'block' : 'none'; pr['se' + i] = st === i ? 'page' : 'false'; });
    o.seL = S ? 'none' : 'block'; o.seR = S ? 'block' : 'none';
    // profile
    const pic = me && PICS.indexOf(me.picture) >= 0 ? me.picture : '';
    o.pics = PICS.map((n) => ({ n: cap(n), on: String(n === pic), bg: BotsAccount.picture(n), pick: () => {
      if (n === pic || !me) return;
      this.save({ picture: n }, { me: Object.assign({}, me, { picture: n }), set: S && Object.assign({}, S, { picture: n }) }, () => { this.setState({ say: cap(n) + ' picture saved' }); });
    } }));
    const typed = s.un == null ? (me ? me.username : '') : s.un.trim(), R = s.unR && s.unR.v === typed ? s.unR : null, okN = !!(R && R.ok);
    o.unV = s.un == null ? (me ? me.username : '') : s.un; o.unN = R ? R.t : ''; o.unC = R ? R.c : ''; o.unBad = R && R.c === 'bad' ? 'true' : 'false';
    o.unDis = okN && !s.busy ? 'false' : 'true'; o.unB = busy('un') ? 'Saving\u2026' : 'Save';
    o.onUn = (e) => { const v = e.target.value; this.setState({ un: v }); this.checkName(v.trim()); };
    o.unGo = (e) => {
      e.preventDefault(); if (!okN) return;
      this.act('un', 'PATCH', '/me/settings', { username: typed }, 'change your username', (r) => { this.setState({ set: r, me: Object.assign({}, this.state.me, { username: r.username }), un: null, unR: null }); this.toast('Your username is now ' + r.username + '.'); },
        (x) => x.status && x.status < 500 && x.status !== 429 ? (this.setState({ unR: { v: typed, c: 'bad', t: x.message || typed + ' is taken' } }), true) : false);
    };
    THEMES.forEach((t, i) => { pr['th' + i] = String(s.th === t); pick['th' + i] = () => { BotsAccount.theme(t); this.setState({ th: t }); }; });
    o.expU = NET.file('/me/export');
    o.idT = S ? S.id + '. Support may ask for it.' : ''; o.idC = () => S && this.copyText('id', S.id); o.idB = s.cp === 'id' ? 'Copied' : 'Copy';
    // login and security
    const via = (S && S.logins) || [], has = (i) => via.find((x) => x.id === i), ways = (S && S.has_password ? 1 : 0) + via.length, lg = o.lg = {};
    lg.addr = S ? S.email || '' : '';
    lg.mail = !S ? '' : S.pending_email ? (S.email ? S.email + '. ' : '') + 'Waiting for the code sent to ' + S.pending_email + '.' : S.email || 'Not set'; lg.mailB = S && S.email ? 'Change' : 'Add';
    lg.pw = !S ? '' : S.has_password ? (S.password_changed_at ? 'Last changed ' + full(S.password_changed_at) : 'Set') : 'Not set'; lg.pwB = S && S.has_password ? 'Change' : 'Add';
    lg.via = [['discord', 'Discord', '#i-discord', '0 0 24 24'], ['google', 'Google', '#sx-google', '0 0 48 48']].map(([i, t, ic, vb]) => {
      const c = has(i), only = !!c && ways < 2;
      return { t, ic, vb, s: c ? c.name || 'Connected' : 'Not connected', b: c ? 'Disconnect' : 'Connect', x: String(only || busy(i)), go: () => {
        if (only) return this.toast('Add a password first. ' + t + ' is the only way into your account.');
        if (c) return this.act(i, 'POST', '/me/logins/' + i + '/disconnect', undefined, 'disconnect ' + t, (r) => { this.setState({ set: r }); this.toast(t + ' disconnected.'); });
        this.act(i, 'POST', '/me/logins/' + i + '/connect', { next: '/settings/#security' }, 'connect ' + t, (r) => { if (r && r.url) location.href = r.url; else { this.loadSet(); this.toast(t + ' connected.'); } });
      } };
    });
    const T = (S && S.two_step) || {}; o.two = { onD: T.on ? 'inline-flex' : 'none', offD: S && !T.on ? 'inline-flex' : 'none', s: !S ? '' : T.on ? 'On. ' + plural(T.codes_left || 0, 'recovery code') + ' left.' : 'Off' };
    // devices: one you log out stays in the list, faded, until you come back to the page
    const all = s.ses || [], others = all.filter((x) => !x.current && !x.gone), gone = (ids) => this.setState({ ses: (this.state.ses || []).map((x) => ids.indexOf(x.id) >= 0 ? Object.assign({}, x, { gone: true }) : x) });
    o.ses = { ld: s.ses ? 'none' : 'block', allD: others.length > 1 ? 'inline-flex' : 'none', x: String(busy('all')),
      all: () => this.act('all', 'POST', '/me/sessions/end-others', undefined, 'log out your other devices', () => { gone(others.map((x) => x.id)); this.toast('Logged out on ' + plural(others.length, 'other device') + '.'); }),
      list: all.map((x) => ({ c: x.gone ? 'out' : '', ic: '#sx-' + (['phone', 'tablet'].indexOf(x.kind) >= 0 ? x.kind : 'computer'), t: x.browser + ' on ' + x.os, fl: x.location ? flag(x.location.country_code) : '',
        pl: x.location ? x.location.city || x.location.country : 'Unknown place', co: x.location && x.location.city ? ', ' + x.location.country : '', wh: (x.current ? 'This device' : x.gone ? 'Logged out' : 'Active ' + ago(x.last_active_at)), b: x.gone ? 'Logged out' : busy(x.id) ? 'Logging out\u2026' : 'Log out', x: String(!!x.gone),
        go: () => x.gone ? null : x.current ? this.leave() : this.act(x.id, 'POST', '/me/sessions/' + encodeURIComponent(x.id) + '/end', undefined, 'log out that device', () => { gone([x.id]); this.setState({ say: x.browser + ' on ' + x.os + ' logged out' }); }) })) };
    // emails
    const E = (S && S.emails) || {}, em = o.em = {}, flash = (k) => { this.setState({ em: k, say: 'Saved' }); clearTimeout(this.et); this.et = setTimeout(() => this.setState({ em: '', say: '' }), 1800); };
    ['orders', 'waitlist', 'low_balance', 'news'].forEach((k) => { em[k] = String(!!E[k]); em[k + 'S'] = s.em === k ? 'inline' : 'none'; em[k + 'T'] = () => { if (S) this.save({ emails: { [k]: !E[k] } }, { set: Object.assign({}, S, { emails: Object.assign({}, E, { [k]: !E[k] }) }) }, () => flash(k)); }; });
    const lb = E.low_balance_cents;
    em.lbD = E.low_balance ? 'flex' : 'none'; em.lbV = s.lb == null ? (lb == null ? '' : lb % 100 ? (lb / 100).toFixed(2) : String(lb / 100)) : s.lb; em.lbE = s.lbE; em.lbC = s.lbE ? 'bad' : ''; em.lbBad = String(!!s.lbE);
    em.lbOn = (e) => this.setState({ lb: e.target.value, lbE: '' });
    em.lbCh = (e) => { const c = cents(e.target.value); if (c < 100 || c > 1000000) return this.setState({ lb: e.target.value, lbE: 'Between $1 and $10,000.' }); if (c === lb) return this.setState({ lb: null }); this.save({ emails: { low_balance_cents: c } }, { lb: null, lbE: '', set: Object.assign({}, S, { emails: Object.assign({}, E, { low_balance_cents: c }) }) }, () => flash('low_balance')); };
    // the dialog
    o.sd = {
      mail: () => S && this.open('mail'), pw: () => S && this.open('pw'),
      two: () => this.act('two', 'POST', '/me/two-step', undefined, 'turn on two-step login', (r) => this.open('two', { key: r.key, uri: r.uri })),
      codes: () => this.act('two', 'POST', '/me/two-step/codes', undefined, 'get new recovery codes', (r) => { this.open('codes', { codes: r.codes || [] }); this.loadSet(); }),
      off: () => this.act('two', 'POST', '/me/two-step/off', undefined, 'turn off two-step login', (r) => { if (r && r.id) this.setState({ set: r }); else this.loadSet(); this.toast('Two-step login is off.'); }),
      del: () => this.act('del', 'GET', '/me/deletion', undefined, '', (r) => this.open('del', { info: r }))
    };
    const D = s.sd, d = o.d = {}; o.sdD = D ? 'flex' : 'none';
    if (!D) { d.qv = '0 0 1 1'; d.uri = '#'; return; }
    const ph = window.matchMedia('(max-width: 760px)').matches, k = D.k, conf = k === 'conf', wait = busy('sd'), I = D.info || {}, was = !!(S && S.has_password), mail = k === 'mailc' || (conf && D.how === 'email');
    d.h = { conf: "Confirm it's you", mail: S && S.email ? 'Change your email' : 'Add an email', mailc: 'Check your email', pw: was ? 'Change your password' : 'Add a password', two: 'Set up two-step login', codes: 'Save your recovery codes', del: 'Delete your account?' }[k];
    d.p = conf ? 'To ' + (D.why || 'go on') + ', ' + (D.how === 'app' ? 'enter the code from your authenticator app, or a recovery code.' : D.how === 'email' ? 'enter the 6-digit code we sent to ' + lg.addr + '.' : 'enter your password.')
      : { mail: "We'll send a code to the new address to check it's yours.", mailc: 'We sent a 6-digit code to ' + D.to + '. Your email changes once you enter it.', pw: was ? 'This logs you out everywhere else.' : "Then you can log in with your email too.", two: (ph ? 'Add this key to an authenticator app' : 'Scan this with an authenticator app') + ', such as Google Authenticator or 1Password. Then enter the code it shows.',
        codes: 'Each one gets you in once if you lose your phone. Keep them somewhere safe: we only show them now.', del: 'You have ' + plural(I.grace_days || 0, 'day') + ' to change your mind. After that, all of this is gone for good.' }[k];
    const say = { email: '', cur: '', pw: k === 'pw' ? 'At least ' + MINPW + ' characters' : '', code: '', del: '' }, on = { email: k === 'mail', cur: (conf && D.how === 'password') || (k === 'pw' && was), pw: k === 'pw', code: mail || k === 'two' || (conf && D.how === 'app'), del: k === 'del' };
    Object.keys(on).forEach((n) => {
      const bad = D.bad === n; d[n + 'D'] = on[n] ? 'block' : 'none'; d[n + 'V'] = D.v[n]; d[n + 'C'] = bad ? 'bad' : ''; d[n + 'B'] = String(bad); d[n + 'N'] = bad ? D.msg : say[n];
      d[n + 'On'] = (e) => {
        let v = e.target.value; const digits = n === 'code' && !(conf && D.how === 'app');
        if (digits) { v = v.replace(/\D/g, '').slice(0, 6); if (v !== e.target.value) e.target.value = v; }
        this.sdSet({ v: Object.assign({}, this.state.sd.v, { [n]: v }), bad: '', msg: '' });
        if (n === 'code' && /^\d{6}$/.test(v)) setTimeout(() => this.sdGo(), 0);
      };
    });
    d.curL = conf ? 'Password' : 'Current password'; d.pwT = D.sh ? 'text' : 'password'; d.shA = String(D.sh); d.shT = D.sh ? 'Hide' : 'Show'; d.sh = () => this.sdSet({ sh: !D.sh });
    const app = conf && D.how === 'app'; d.codeL = app ? 'Code' : '6-digit code'; d.codeM = app ? 'text' : 'numeric'; d.codeX = app ? '11' : '7';
    d.delL = 'Type “' + (me ? me.username : '') + '” to confirm';
    d.reD = mail ? 'inline-block' : 'none'; d.reT = D.wait > 0 ? 'Resend code in ' + D.wait + 's' : 'Resend code'; d.re = () => { if (D.wait > 0) return; this.sdSet({ wait: 30, bad: '', msg: '' }); if (conf) this.mailCode('/me/confirm/code'); else this.mailCode('/me/email', { email: D.to }); };
    d.qrD = k === 'two' ? 'grid' : 'none'; const Q = k === 'two' && D.uri ? qr(D.uri) : null; d.qv = Q ? Q.v : '0 0 1 1'; d.qd = Q ? Q.d : ''; d.uri = D.uri || '#'; d.keyL = ph ? 'Key' : 'Or type this key'; d.key = (D.key || '').replace(/(.{4})(?=.)/g, '$1 ');
    d.cpK = () => this.copyText('key', D.key); d.cpKL = s.cp === 'key' ? 'Copied' : 'Copy';
    d.lsD = k === 'del' ? 'block' : 'none'; d.dwD = k === 'del' && I.accounts ? 'block' : 'none';
    d.exU = NET.file('/roblox/accounts/export?format=csv');
    d.ls = k !== 'del' ? [] : [['Balance', money(I.balance_cents)], ['Accounts', f(I.accounts)], ['Orders in progress', f(I.active_orders)]].map(([a, b]) => ({ k: a, v: b }));
    d.rcD = k === 'codes' ? 'grid' : 'none'; d.rc = D.codes || []; d.cpR = () => this.copyText('codes', d.rc.join('\n')); d.cpRL = s.cp === 'codes' ? 'Copied' : 'Copy all';
    d.dlR = () => { const u = URL.createObjectURL(new Blob(['bots.sc recovery codes for ' + (me ? me.username : '') + '\nEach one works once.\n\n' + d.rc.join('\n') + '\n'], { type: 'text/plain' })); this.download(u, 'bots-sc-recovery-codes.txt'); setTimeout(() => URL.revokeObjectURL(u), 4000); };
    d.noD = k === 'codes' ? 'none' : 'inline-flex'; d.x = () => this.shut(); d.out = () => { if (k !== 'codes') this.shut(); };
    const sure = k !== 'del' || D.v.del.trim().toLowerCase() === String(me && me.username).toLowerCase();
    d.dis = String(wait || !sure); d.b = wait ? 'One moment\u2026' : { conf: 'Continue', mail: 'Send code', mailc: 'Confirm email', pw: 'Save password', two: 'Turn on', codes: "I've saved them", del: 'Delete account' }[k];
    d.go = (e) => { e.preventDefault(); this.sdGo(); };
  }
}

// Start
const app = mount(Component, document.getElementById('app'), document.getElementById('main'));
const title = () => { document.title = TITLES[TABS.indexOf(app.state.st)] + ' · bots.sc'; };
let seen = null;
title();
// the header shows a new name or picture as soon as the page does
app._after = () => { if (app.state.me !== seen) { seen = app.state.me; BotsAccount.remember(seen); } };
window.addEventListener('hashchange', () => { app.setState({ st: tabNow(), sd: null, un: null, unR: null, lb: null, lbE: '' }); title(); if (scrollY > 120) scrollTo(0, 0); });
window.addEventListener('pageshow', (e) => { if (e.persisted) app.boot(); });
document.querySelector('.skip').addEventListener('click', (e) => { e.preventDefault(); app.top(); });
// the header's own menu on phones
{
  const site = document.getElementById('site'), menu = document.getElementById('menu'), links = document.getElementById('links');
  const set = (on) => { menu.setAttribute('aria-expanded', on); menu.setAttribute('aria-label', on ? 'Close menu' : 'Open menu'); links.classList.toggle('open', on); }, isOpen = () => links.classList.contains('open');
  menu.addEventListener('click', () => set(!isOpen()));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) { set(false); menu.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (isOpen() && !menu.contains(e.target) && !links.contains(e.target)) set(false); });
  site.querySelector('.am').addEventListener('click', () => set(false));
}
