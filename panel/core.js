// Shared by the dashboard, the settings page and Add funds. First, a small renderer: it fills {{holes}} in the markup from
// renderVals(), repeats <template data-for> lists, and wires data-on-* events.
// The page itself (class Component) is written React-style:
// this.state, this.setState(patch) and renderVals().
const HOLE = /\{\{\s*([\w$.]+)\s*\}\}/g;

class DCLogic {
  constructor(props) { this.props = props || {}; this.state = {}; }
  setState(patch) {
    Object.assign(this.state, typeof patch === 'function' ? patch(this.state, this.props) : patch);
    if (this._queue) this._queue();
  }
}

function lookup(scope, path) {
  const parts = path.split('.');
  let v = parts[0] === scope.alias ? scope.item : scope.vals[parts[0]];
  for (let i = 1; i < parts.length && v != null; i++) v = v[parts[i]];
  return v;
}

function fill(tpl, scope) {
  return tpl.replace(HOLE, (_, p) => { const v = lookup(scope, p); return v == null ? '' : String(v); });
}

function compile(root) {
  const g = { attrs: [], texts: [], evs: [], loops: [] };
  const walk = (node) => {
    if (node.nodeType === 3) { if (node.data.includes('{{')) g.texts.push({ node, tpl: node.data }); return; }
    if (node.nodeType === 1) {
      if (node.tagName === 'TEMPLATE' && node.dataset.for) {
        const end = document.createComment('/' + node.dataset.for);
        node.after(end);
        g.loops.push({ tpl: node, end, list: node.dataset.for, as: node.dataset.as, inst: [] });
        return;
      }
      let ev = false;
      for (const a of Array.from(node.attributes)) {
        if (a.name.startsWith('data-on-')) {
          const type = a.name.slice(8), expr = a.value, el = node;
          el.addEventListener(type, (e) => {
            if (type === 'change') el._commit = true;
            const fn = el._sc && lookup(el._sc, expr);
            if (typeof fn === 'function') fn(e);
          });
          ev = true;
        } else if (a.value.includes('{{')) {
          g.attrs.push({ el: node, name: a.name, tpl: a.value });
          if (a.name === 'value') node.removeAttribute('value');
        }
      }
      if (ev) g.evs.push(node);
    } else if (node.nodeType !== 11) return;
    for (const c of Array.from(node.childNodes)) walk(c);
  };
  walk(root);
  return g;
}

function update(g, scope) {
  for (const b of g.texts) { const s = fill(b.tpl, scope); if (b.node.data !== s) b.node.data = s; }
  for (const b of g.attrs) {
    const s = fill(b.tpl, scope), el = b.el;
    if (b.name === 'value' && 'value' in el) {
      // Leave a field alone while someone is typing in it, unless they just committed it.
      if (el.value !== s && (document.activeElement !== el || el._commit)) el.value = s;
      el._commit = false;
    } else if (el.getAttribute(b.name) !== s) el.setAttribute(b.name, s);
  }
  for (const el of g.evs) el._sc = scope;
  for (const L of g.loops) {
    const list = lookup(scope, L.list) || [];
    while (L.inst.length > list.length) L.inst.pop().nodes.forEach((n) => n.remove());
    list.forEach((item, i) => {
      const sc = { vals: scope.vals, alias: L.as, item };
      if (i < L.inst.length) { update(L.inst[i].sub, sc); return; }
      // Fill a new row before it joins the page, so no unfilled {{hole}} is ever fetched or shown.
      const frag = L.tpl.content.cloneNode(true), sub = compile(frag), nodes = Array.from(frag.childNodes);
      update(sub, sc);
      L.end.before(frag);
      L.inst.push({ sub, nodes });
    });
  }
}

function mount(Comp, tplEl, host, props) {
  const c = new Comp(props);
  const frag = tplEl.content.cloneNode(true), g = compile(frag);
  let queued = false, mounted = false;
  const render = () => {
    queued = false;
    update(g, { vals: c.renderVals(), alias: null, item: null });
    if (mounted && c.componentDidUpdate) c.componentDidUpdate();
    if (c._after) c._after();
  };
  c._queue = () => { if (!queued) { queued = true; queueMicrotask(render); } };
  render();
  host.appendChild(frag);
  mounted = true;
  if (c.componentDidMount) c.componentDidMount();
  return c;
}

// Next, the API (see API.md). Pages hold no data of their own.
const CONFIG = Object.assign({ api: '/api/v1', signIn: '/login/' }, window.BOTS_CONFIG || {});

class ApiError extends Error {
  constructor(status, code, message, method) { super(message || ''); this.status = status; this.code = code || ''; this.method = method || ''; }
}

// Where requests go: the API, or a stand-in that a preview of this page plugs in as window.BOTS_MOCK.
const NET = window.BOTS_MOCK || {
  request(method, path, body) {
    const init = { method, credentials: 'include', headers: { Accept: 'application/json' } };
    if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
    return fetch(CONFIG.api + path, init).then((r) => {
      if (r.status === 401) { location.href = CONFIG.signIn + '?next=' + encodeURIComponent(location.pathname + location.hash); throw new ApiError(401, 'signed_out', ''); }
      return r.json().catch(() => null).then((j) => {
        if (!r.ok) { const e = (j && j.error) || {}; throw new ApiError(r.status, e.code, e.message, e.method); }
        return j;
      });
    });
  },
  file(path) { return CONFIG.api + path; },
  opened() {}
};
const api = (method, path, body) => NET.request(method, path, body);

// A QR code as one SVG path, made on this page so nothing about a payment is sent to another site. Bytes, level M, up to 504 of them: a Lightning
// address is about 300.
const QR = {};
function qr(text) {
  if (QR.text === text) return QR.out;
  const B = new TextEncoder().encode(text), SIZE = [0, 16, 28, 44, 64, 86, 108, 124, 154, 182, 216, 254, 290, 334, 365, 415, 453, 507],
    FIX = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28], PARTS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11];
  let v = 1; while (v <= 17 && B.length + (v < 10 ? 2 : 3) > SIZE[v]) v++;
  if (v > 17) return null;
  // the text as bits, padded to fill the code
  const bits = [], put = (x, n) => { for (let i = n - 1; i >= 0; i--) bits.push(x >> i & 1); }, room = SIZE[v] * 8, D = [];
  put(4, 4); put(B.length, v < 10 ? 8 : 16); B.forEach((b) => put(b, 8)); put(0, Math.min(4, room - bits.length)); while (bits.length % 8) bits.push(0);
  for (let i = 0; i < bits.length; i += 8) D.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; D.length < SIZE[v]; p ^= 0xfd) D.push(p);
  // error correction, over the field QR codes use
  const E = [], L = []; for (let i = 0, x = 1; i < 255; i++) { E[i] = x; L[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
  const mul = (a, b) => a && b ? E[(L[a] + L[b]) % 255] : 0, ec = FIX[v], parts = PARTS[v];
  let G = [1]; for (let i = 0; i < ec; i++) { const g = G.concat(0); G.forEach((c, k) => { g[k + 1] ^= mul(c, E[i]); }); G = g; }
  const fix = (d) => { const r = d.concat(new Array(ec).fill(0)); for (let i = 0; i < d.length; i++) { const c = r[i]; if (c) G.forEach((q, k) => { r[i + k] ^= mul(q, c); }); } return r.slice(d.length); };
  const few = Math.floor(SIZE[v] / parts), more = SIZE[v] % parts, DP = [], EP = []; let at = 0;
  for (let i = 0; i < parts; i++) { const n = few + (i >= parts - more ? 1 : 0), d = D.slice(at, at + n); at += n; DP.push(d); EP.push(fix(d)); }
  const out = []; for (let i = 0; i <= few; i++) DP.forEach((d) => { if (i < d.length) out.push(d[i]); }); for (let i = 0; i < ec; i++) EP.forEach((d) => out.push(d[i]));
  // the fixed patterns
  const n = 17 + 4 * v, M = Array.from({ length: n }, () => new Array(n).fill(null)), set = (x, y, k) => { if (x >= 0 && y >= 0 && x < n && y < n) M[y][x] = k ? 3 : 2; };
  [[3, 3], [n - 4, 3], [3, n - 4]].forEach(([cx, cy]) => { for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const r = Math.max(Math.abs(x), Math.abs(y)); set(cx + x, cy + y, r !== 2 && r !== 4); } });
  const last = n - 7, gaps = Math.floor(v / 7) + 1, step = Math.ceil((last - 6) / gaps / 2) * 2, mid = v < 2 ? [] : [6].concat(Array.from({ length: gaps }, (_, i) => last - (gaps - 1 - i) * step));
  mid.forEach((cy) => mid.forEach((cx) => { if ((cx === 6 && cy === 6) || (cx === 6 && cy === last) || (cx === last && cy === 6)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  for (let i = 8; i < n - 8; i++) { if (M[6][i] == null) set(i, 6, i % 2 === 0); if (M[i][6] == null) set(6, i, i % 2 === 0); }
  const code = (x, g, w) => { let r = x << w; const len = (q) => 32 - Math.clz32(q); while (len(r) >= len(g)) r ^= g << (len(r) - len(g)); return x << w | r; };
  const info = (T, mask) => { const c = code(mask, 0x537, 10) ^ 0x5412, b = (i) => c >> i & 1, w = (x, y, k) => { T[y][x] = k ? 3 : 2; }; for (let i = 0; i < 15; i++) { if (i < 6) w(8, i, b(i)); else if (i < 8) w(8, i + 1, b(i)); else if (i === 8) w(7, 8, b(i)); else w(14 - i, 8, b(i)); if (i < 8) w(n - 1 - i, 8, b(i)); else w(8, n - 15 + i, b(i)); } w(8, n - 8, 1); };
  info(M, 0); if (v > 6) { const c = code(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = n - 11 + i % 3; set(b, a, c >> i & 1); set(a, b, c >> i & 1); } }
  // the data, zigzagging up and down, then the mask that reads best
  let k = 0; for (let x = n - 1, up = true; x > 0; x -= 2, up = !up) { if (x === 6) x--; for (let i = 0; i < n; i++) { const y = up ? n - 1 - i : i; for (const X of [x, x - 1]) if (M[y][X] == null) { M[y][X] = (out[k >> 3] || 0) >> (7 - (k & 7)) & 1; k++; } } }
  const MASK = [(x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2, (x, y) => x * y % 2 + x * y % 3, (x, y) => (x * y % 2 + x * y % 3) % 2, (x, y) => ((x + y) % 2 + x * y % 3) % 2];
  let best = null, low = Infinity;
  MASK.forEach((m, id) => {
    const T = M.map((r, y) => r.map((c, x) => c > 1 ? c : c ^ (m(x, y) === 0 ? 1 : 0))); info(T, id); const A = T.map((r) => r.map((c) => c & 1)); let bad = 0, dark = 0;
    for (const get of [(a, b) => A[a][b], (a, b) => A[b][a]]) for (let a = 0; a < n; a++) { let run = 0, line = ''; for (let b = 0; b < n; b++) { const c = get(a, b); line += c; run = b && c === get(a, b - 1) ? run + 1 : 1; if (run === 5) bad += 3; else if (run > 5) bad++; } for (const q of ['10111010000', '00001011101']) for (let i = line.indexOf(q); i >= 0; i = line.indexOf(q, i + 1)) bad += 40; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += A[y][x]; if (x && y && A[y][x] === A[y - 1][x] && A[y][x] === A[y][x - 1] && A[y][x] === A[y - 1][x - 1]) bad += 3; }
    bad += Math.floor(Math.abs(dark * 20 / n / n - 10)) * 10; if (bad < low) { low = bad; best = A; }
  });
  let d = ''; best.forEach((r, y) => { for (let x = 0; x < n; x++) if (r[x]) { let w = 1; while (r[x + w]) w++; d += 'M' + x + ' ' + y + 'h' + w + 'v1h-' + w + 'z'; x += w; } });
  QR.text = text; return (QR.out = { d, v: '0 0 ' + n + ' ' + n });
}

// Numbers, money, dates and places, the way every page writes them.
const OFFLINE = "Couldn't reach bots.sc. Check your connection, then try again.";
// What to say when something fails: the server's own words, or that it answered badly, or that nothing answered at all
const why = (e) => e && e.status ? e.message || 'Something went wrong on our side. Try again in a moment.' : OFFLINE;
const FLAGS = ['au', 'br', 'ca', 'de', 'es', 'fr', 'gb', 'in', 'jp', 'kr', 'mx', 'nl', 'pl', 'us'];
const f = (n) => Number(n || 0).toLocaleString('en-US');
const money = (c) => c == null || isNaN(c) ? '—' : (Math.round(c) < 0 ? '−$' : '$') + (Math.abs(Math.round(c)) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const per100 = (rate, n) => rate == null ? null : Math.round(rate * n / 100);
// What is priced for each account can have parts of a cent, down to a hundredth: $0.018. What so many come to is in whole cents
const rateOf = (c) => c == null || isNaN(c) ? '—' : '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const forAll = (rate, n) => rate == null ? null : Math.round(Math.round(rate * 100) * n / 100);
const flag = (code, sm) => code && FLAGS.indexOf(code) >= 0 ? 'bub ' + (sm ? 'sm ' : '') + 'f-' + code : 'gdot';
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
// account logs are in Eastern time, wherever they are read
const eastern = (x) => new Date(new Date(x).toLocaleString('en-US', { timeZone: 'America/New_York' }));
const day = (iso, read = (x) => new Date(x)) => {
  const d = read(iso), now = read(Date.now()), y = new Date(now.getTime() - 864e5);
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, y)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
};
// "3 – 20 Dec", or "28 Nov – 3 Dec"
const span = (a, b) => { const far = a.getFullYear() !== b.getFullYear(), o = (d, m, y) => d.toLocaleDateString('en-GB', Object.assign({ day: 'numeric' }, m ? { month: 'short' } : {}, y ? { year: 'numeric' } : {})).replace(/ /g, '\u00a0'); return o(a, far || a.getMonth() !== b.getMonth(), far) + '\u00a0\u2013 ' + o(b, true, far || b.getFullYear() !== new Date().getFullYear()); };
// this day next month, or the last one of it
const inMonth = () => { const d = new Date(), n = d.getDate(); d.setMonth(d.getMonth() + 1); if (d.getDate() !== n) d.setDate(0); return d; };
const date = (iso) => { const d = new Date(iso); return d.toLocaleDateString('en-GB', d.getFullYear() === new Date().getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }); };
const clock = (iso) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'America/New_York' });
const ago = (iso) => {
  const mi = Math.floor((Date.now() - new Date(iso).getTime()) / 6e4);
  return mi < 1 ? 'just now' : mi < 60 ? mi + ' min ago' : mi < 1440 ? Math.floor(mi / 60) + ' hr ago' : 'on ' + date(iso);
};
const place = (l) => !l ? 'Any location' : l.city ? l.city + ', ' + l.country : l.country;
// Choosing a place over a list of accounts, for the dashboard and the admin panel: anywhere, a country, or one of its cities.
// `s` is { open, q: what is typed, cc, cn: the country's name, ci }, `d` is what the API says there is, { total, places }, and
// `set` changes `s`. Picking a country shows its cities under it; a city, or anywhere, closes the list.
//
// The outlines of the countries (account/shapes.js) come the first time the list is opened.
const outlines = (then) => {
  const css = document.querySelector('link[href$="account/places.css"]'); if (window.BOTS_SHAPES || outlines.asked || !css) return; outlines.asked = true;
  const s = document.createElement('script'); s.src = new URL('shapes.js', css.href).href; s.onload = then; s.onerror = () => { outlines.asked = false; s.remove(); }; document.head.append(s);
};
// A drawing the lists use by its id: [[class, path], …], the first at the back
const shape = (id, paths) => {
  const el = (t, o, ...inner) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); Object.keys(o).forEach((k) => { if (o[k]) e.setAttribute(k, o[k]); }); e.append(...inner); return e; }; let box = document.getElementById('shapes');
  if (!box) { box = el('svg', { id: 'shapes', 'aria-hidden': 'true', style: 'position:absolute;width:0;height:0' }, el('defs', {})); document.body.append(box); }
  const g = el('g', { id }, ...paths.filter((p) => p[1]).map(([c, d]) => el('path', { class: c, d }))); box.firstChild.append(g); return g;
};
// The cities' own maps: their parks and streets, and the water over them, so that a street ends at the shore. Each is asked for once, when its row is in sight or nearly.
const cities = { id: {}, asked: {}, n: 0, look(then) {
  const l = [...document.querySelectorAll('.pll')].find((e) => e.offsetWidth); if (!l) return; const b = l.getBoundingClientRect();
  const want = [...new Set([...l.querySelectorAll('.pli')].filter((e) => { const r = e.getBoundingClientRect(); return r.height && r.bottom > b.top - 200 && r.top < b.bottom + 400; }).map((e) => e.dataset.c))].filter((k) => k && !cities.id[k] && !cities.asked[k]).slice(0, 60); if (!want.length) return;
  want.forEach((k) => { cities.asked[k] = 1; });
  api('GET', '/places/maps?' + want.map((k) => 'city=' + encodeURIComponent(k)).join('&')).then((j) => {
    (j.maps || []).forEach((x) => { const k = x.country + ':' + x.city, m = x.map; if (!m || cities.id[k]) return; const id = 'cty-' + ++cities.n; shape(id, [['cp', m.park], ['cr', m.road], ['cw', m.water]]); cities.id[k] = id; }); then();
  }).catch(() => { want.forEach((k) => { delete cities.asked[k]; }); });
} };
// Where a city is on its country's outline, in a box of 32: { id, x, y }, or null when that isn't known. A country can have a
// few outlines, like Hawaii's beside the rest of the United States: it is the first one the city is on.
const onMap = (cc, at) => {
  const S = window.BOTS_SHAPES && window.BOTS_SHAPES[cc], R = Math.PI / 180; if (!S || !at) return null;
  for (let i = 0; i < S.length; i++) {
    const [n, c, lon, k, tx, ty, w, h, d] = S[i], r = Math.sqrt(Math.max(0, c - 2 * n * Math.sin(at[0] * R))) / n, t = n * ((at[1] - lon + 540) % 360 - 180) * R, x = tx + k * r * Math.sin(t), y = ty + k * r * Math.cos(t);
    if (Math.abs(x - 16) > w + 1.5 || Math.abs(y - 16) > h + 1.5) continue;
    const id = 'shp-' + cc + i;
    if (!document.getElementById(id)) shape(id, [['', d]]).setAttribute('transform', 'scale(.1)');
    return { id, x, y };
  }
  return null;
};
const NOWHERE = { open: false, q: '', cc: '', cn: '', ci: '' };
const placePicker = (s, d, set) => {
  if (s.open) { clearTimeout(cities.t); cities.t = setTimeout(() => cities.look(() => set({})), 60); }
  const L = d ? d.places : [], words = s.q.toLowerCase().split(/[\s,]+/).filter(Boolean), hit = (t) => words.every((w) => (' ' + t.toLowerCase()).includes(' ' + w));
  const dot = (cc) => { const c = cc ? flag(cc, true) : 'gdot'; return cc && c === 'gdot' ? { c: 'lt', x: cc.toUpperCase() } : { c, x: '' }; };
  // a city has a small map in place of the flag: a dot lands where it is in its country, and from there it zooms in on the city
  const row = (t, n, cc, cn, ci, sub, at, i) => { const m = ci ? onMap(cc, at) : null, ck = ci && at ? cc + ':' + ci : '', id = cities.id[ck], pic = m || id; return Object.assign({ t, sub: sub || '', n: f(n), k: (ci ? sub ? '' : 'ci' : cc && s.cc === cc ? 'co' : '') + (pic ? ' mp' : ''), dD: pic || ci && !sub ? 'none' : '', on: String(s.cc === cc && s.ci === ci),
    ck, zk: (id ? 'in' : '') + (words.length ? '' : cities.turn ? ' za' : ' zb'), cs: id ? '#' + id : '', cx: m ? m.x.toFixed(1) + 'px' : '16px', cy: m ? m.y.toFixed(1) + 'px' : '16px', mD: pic ? '' : 'none', sh: m ? '#' + m.id : '', mx: m ? m.x.toFixed(1) + 'px' : '0px', my: m ? m.y.toFixed(1) + 'px' : '0px', i: Math.min(i || 0, 12),
    go: () => { const more = !ci && cc && !words.length && ((L.find((c) => c.code === cc) || {}).cities || []).length > 1; if (more) cities.turn = !cities.turn; set({ cc, cn, ci, q: '', open: !!more }); if (more) placePicker.show(true); else placePicker.back(); } }, dot(cc)); };
  const rows = !d ? [] : words.length ? L.flatMap((c) => (hit(c.name) ? [row(c.name, c.n, c.code, c.name, '')] : []).concat(c.cities.filter((k) => hit(k.name) || hit(k.name + ' ' + c.name) && !hit(c.name)).map((k, i) => row(k.name, k.n, c.code, c.name, k.name, c.name, k.at, i)))).slice(0, 60)
    : [row('Any location', d.total, '', '', '')].concat(...L.map((c) => { const l = [row(c.name, c.n, c.code, c.name, '')].concat(c.code === s.cc ? c.cities.map((k, i) => row(k.name, k.n, c.code, c.name, k.name, '', k.at, i)) : []); if (l.length > 1) { l[0].k += ' has'; l[l.length - 1].k += ' end'; } return l; }));
  return Object.assign({ l: s.ci || s.cn || 'Any location', say: 'Location: ' + (s.ci ? s.ci + ', ' + s.cn : s.cn || 'any'), open: String(s.open), D: s.open ? 'block' : 'none', q: s.q, onQ: (e) => { set({ q: e.target.value }); const l = document.querySelector('.plk:not(.pfk) .pll'); if (l) l.scrollTop = 0; }, rows, ldD: d ? 'none' : 'block', noD: d && !rows.length ? 'block' : 'none', no: 'No place called \u201c' + s.q.trim() + '\u201d here.',
    tgl: () => { if (!s.open) { cities.turn = !cities.turn; cities.asked = {}; } set({ open: !s.open, q: '' }); if (!s.open) { outlines(() => set({})); placePicker.show(); } if (!s.open) setTimeout(() => { placePicker.enter(); }, 30); } }, dot(s.cc));
};
// the country that was picked goes to the top of the list, with its cities under it
placePicker.show = (glide) => setTimeout(() => { const l = document.querySelector('.plk:not(.pfk) .pll'), b = l && l.querySelector('.pli.co'); if (b) l.scrollTo({ top: l.scrollTop + b.getBoundingClientRect().top - l.getBoundingClientRect().top, behavior: glide && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' }); }, 40);
// opened, the search has the cursor; on a touch screen it waits for a tap, so that the keyboard doesn't cover the list
placePicker.enter = () => { const m = [...document.querySelectorAll('.plm')].find((e) => e.offsetWidth), i = m && m.querySelector('input'); if (i) (matchMedia('(pointer: fine)').matches ? i : m).focus({ preventScroll: true }); };
placePicker.back = (box) => setTimeout(() => { const b = [...document.querySelectorAll((box || '.plk:not(.pfk)') + ' .plb')].find((e) => e.offsetWidth); if (b) b.focus({ preventScroll: true }); }, 30);
// pressing elsewhere or Escape closes it, and the arrows go through it. `box` is for a choice of something else (the admin's platforms)
placePicker.watch = (open, close, again, box) => {
  let t = 0; document.addEventListener('scroll', (e) => { if (open() && e.target.matches && e.target.matches('.pll')) { clearTimeout(t); t = setTimeout(() => cities.look(again), 80); } }, true);
  document.addEventListener('pointerdown', (e) => { if (open() && !e.target.closest(box || '.plk:not(.pfk)')) close(); }, true);
  document.addEventListener('keydown', (e) => {
    if (!open()) return; const l = [...document.querySelectorAll('.plm input, .plm .pli')].filter((x) => x.offsetWidth), i = l.indexOf(document.activeElement), to = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : -9;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); placePicker.back(box); } else if (l[to]) { e.preventDefault(); l[to].focus(); } else if (e.key === 'Tab' && (e.shiftKey ? i <= 0 : i === l.length - 1)) close();
  }, true);
};

// An account's log, newest first, by day, for the dashboard and the admin panel. The same thing three times or more in a
// row (kept warm, mostly) is one line, and `open` says which of those show each one. A long log starts with its first lines.
const logView = (logs, open, set, all, setAll) => {
  const spot = (p) => p ? [p.city, p.region, p.country].filter((x, i, l) => x && l.indexOf(x) === i).join(', ') : '', runs = [], rows = [], days = [], FIRST = 12, cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const line = (x) => {
    const w = spot(x.place), dev = x.device && x.message.indexOf(x.device.name) < 0 ? x.device.name : '', fp = x.device && x.device.fingerprint || '';
    const sub = [x.ip ? x.ip + (w ? ', ' + w : '') : x.new_ip ? 'New IP' + (w ? ' in ' + w : '') : [dev, w].filter(Boolean).join(', '), x.outcome && x.outcome !== 'success' ? cap(x.outcome) : '', x.note || ''].filter(Boolean).join('. ');
    return { at: x.at, tm: clock(x.at), msg: x.message, sub, subD: sub ? 'block' : 'none', id: fp, idD: fp ? 'block' : 'none', moD: 'none', moA: 'false', moT: '', mo: null };
  };
  (logs || []).forEach((x) => { const r = runs[runs.length - 1]; if (r && x.action && r[0].message === x.message && !x.note && !r[0].note) r.push(x); else runs.push([x]); });
  runs.forEach((r) => {
    const x = r[0], a = r[r.length - 1], to = day(x.at, eastern), on = !!open[x.id];
    if (r.length > 2) {
      const ips = new Set(r.map((y) => y.ip).filter(Boolean)).size || r.filter((y) => y.new_ip).length, at = new Set(r.map((y) => spot(y.place)).filter(Boolean));
      const sub = [at.size > 1 ? f(at.size) + ' places' : [...at][0], ips ? f(ips) + (x.ip ? ' IP' : ' new IP') + (ips > 1 ? 's' : '') : ''].filter(Boolean).join(', ');
      rows.push([day(a.at, eastern) === to ? to : span(eastern(a.at), eastern(x.at)), Object.assign(line(x), { tm: '', msg: x.message + ' ' + f(r.length) + ' times', sub, subD: sub ? 'block' : 'none', idD: 'none', moD: 'inline-block', moA: String(on), moT: on ? 'Hide' : 'Show each', mo: () => set(Object.assign({}, open, { [x.id]: !on })) })]);
    }
    if (r.length < 3 || on) r.forEach((y) => rows.push([day(y.at, eastern), line(y)]));
  });
  const long = rows.length >= FIRST + 4, every = all || runs.some((r) => open[r[0].id]);
  rows.slice(0, every || !long ? rows.length : FIRST).forEach(([d, r]) => { let g = days[days.length - 1]; if (!g || g.day !== d) { g = { day: d, ev: [] }; days.push(g); } g.ev.push(r); });
  return { days, moreD: long ? 'inline-flex' : 'none', moreA: String(every), moreT: every ? 'Show fewer' : 'Show all', more: () => { set({}); setAll(!every); } };
};
// what someone typed as dollars, in cents: "1,000", "12.50" and "12,50" all work
const cents = (t) => { if (/[^0-9.,$\s]/.test(t)) return 0; const v = String(t).replace(/[^0-9.,]/g, ''), n = parseFloat(/,\d{1,2}$/.test(v) && v.indexOf('.') < 0 ? v.replace(',', '.') : v.replace(/,/g, '')); return isNaN(n) ? 0 : Math.round(n * 100); };
const whole = (c) => c % 100 ? money(c) : '$' + f(c / 100);

// The four things that can go on an account, as the dashboard keeps them and as the API names them
const PK = { av: 'avatar', dn: 'display_name', bio: 'bio', rot: 'rotate' };
// What others see next to an account, where the platform shows it (Discord): none, one that stays, or one that changes by itself. This is
// the choice as the form keeps it, and presenceOf is the same as the API takes it: null for none, and nothing at all where it isn't sold.
const STATUS = { online: 'Online', idle: 'Idle', dnd: 'Do Not Disturb', offline: 'Offline' }, TEXTS = 50, TEXT = 128;
const statusForm = (p) => Object.assign({ m: 'none', one: 'online', of: ['online', 'idle', 'dnd'], tx: false, own: '' }, p && { m: p.mode, tx: !!p.text, own: ((p.text && p.text.lines) || []).join('\n') }, p && p.status && { one: p.status }, p && p.statuses && { of: p.statuses });
// what is paid again each month, until it is stopped: the catalog says which
const monthly = (P, k) => (P.monthly || []).indexOf(k) >= 0;
const linesOf = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);
const presenceOf = (s, R) => {
  if (!R) return undefined; if (!s || !s.m || s.m === 'none' || R[s.m] == null) return null;
  const own = linesOf(s.own).slice(0, TEXTS).map((x) => x.slice(0, TEXT)), text = R.text == null || !s.tx ? null : own.length ? { mode: 'own', lines: own } : { mode: 'ours' };
  return s.m === 'fixed' ? { mode: 'fixed', status: s.one, text } : { mode: 'dynamic', statuses: Object.keys(STATUS).filter((k) => s.of.indexOf(k) >= 0), text };
};
// What an accounts order comes to, and how many are ready for it. `q` holds the quantity (qa), the place (co and ci: a country code
// and a city name, '' for any) and what goes on each account (pf, and ps for its status), each of which costs the same as changing it later; what has no price isn't for sale, and is left out. Buy accounts shows it, and Add funds works out from it what a waiting order still needs.
function quote(cat, q) {
  const P = (cat && cat.pricing) || {}, L = (cat && cat.locations) || [], ready = (c) => c.cities.reduce((n, k) => n + (k.stock || 0), 0);
  const C = (P.country_cents != null && q.co && L.find((c) => c.code === q.co)) || null, K = (P.city_cents != null && C && q.ci && C.cities.find((k) => k.name === q.ci)) || null, tier = !C ? 0 : !K ? 1 : 2;
  const rate = tier === 1 ? P.country_cents : tier === 2 ? P.city_cents : 0, base = forAll(P.account_cents, q.qa), extra = tier ? forAll(rate, q.qa) : 0;
  const CZ = P.customize_cents_per_account || {}, on = Object.keys(PK).filter((k) => q.pf && q.pf[k] && CZ[PK[k]] != null), prof = forAll(on.reduce((n, k) => n + CZ[PK[k]], 0), q.qa);
  const R = P.presence_cents_per_account, presence = presenceOf(q.ps, R), pres = presence ? forAll(R[presence.mode] + (presence.text ? R.text : 0), q.qa) : 0;
  // what of it is paid again each month
  const again = forAll(on.reduce((n, k) => n + (monthly(P, PK[k]) ? CZ[PK[k]] : 0), 0), q.qa) + (presence && monthly(P, presence.mode) ? pres : 0);
  return { C, K, tier, rate, base, extra, prof, on, presence, pres, again, total: base == null || extra == null ? null : base + extra + prof + pres, stock: !C ? L.reduce((n, c) => n + ready(c), 0) : K ? K.stock || 0 : ready(C) };
}
// An order gets a key of its own, which stays the same for as long as the order does: if the answer never came and the button is
// pressed again, the API knows it for the one it has. `sent` forgets it.
const once = (b) => {
  const was = JSON.stringify(b); if (was !== once.was) { once.was = was; once.key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); }
  return Object.assign({}, b, { key: once.key });
};
once.sent = () => { once.was = ''; };
// The same order as the API takes it, with the total that was on the screen
const orderBody = (q, { C, K, on, total, presence }, waitlist) => {
  const b = { quantity: q.qa, location: C ? { country_code: C.code, city: K ? K.name : null } : null, profile: Object.fromEntries(Object.keys(PK).map((k) => [PK[k], on.indexOf(k) >= 0])), waitlist };
  if (presence !== undefined) b.presence = presence;
  if (total != null) b.total_cents = total;
  return once(b);
};

// What goes along to Add funds and back, in this tab only: the page someone came from, the accounts order that was waiting for money
// (pend), and whatever was filled in.
const bag = {
  key: 'bots.funds',
  put(o) { try { sessionStorage.setItem(this.key, JSON.stringify(o)); } catch (e) {} },
  get() { try { return JSON.parse(sessionStorage.getItem(this.key)) || {}; } catch (e) { return {}; } },
  drop() { try { sessionStorage.removeItem(this.key); } catch (e) {} }
};
