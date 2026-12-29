// The body of a post. Every block is shown finished, the way readers see it; click one and it becomes the markdown behind
// it, in the same type, and goes back when you leave it. Blocks with parts (charts, steps, code) show both at once.
import { split, block, esc, MENU as ALL } from '../markdown.js'; import { COVERS } from '../pages.js';
const MENU = COVERS ? ALL : ALL.filter((m) => !m.src.includes('](scene')); // scenes are not offered while pictures are off
import { charts } from '../page.js';
import { icon } from './icons.js';

const TYPES = { text: 'Text', head: 'Heading', list: 'List', quote: 'Quote', code: 'Code', box: 'Block', table: 'Table', pic: 'Picture', rule: 'Line across' }, BOXES = { steps: 'Steps', tabs: 'Code tabs', figures: 'Figures', compare: 'Compare', toggle: 'Toggle', buttons: 'Buttons', chart: 'Chart', map: 'Map' };
const kindOf = (src) => { const s = split(src); if (s.length !== 1) return 'text'; const k = s[0].type; return k === 'quote' && /^\s*>\s*\[!/.test(src) ? 'call' : k; };
const WORDS = new Set(['text', 'head', 'list', 'quote']), MARK = /^(\s*)(?:([-*+])|(\d+)([.)]))(\s+)/;
const label = (src, k) => { if (k === 'call') return 'Callout'; if (k === 'box') return BOXES[(/^:::+\s*([a-z]+)/i.exec(src) || [])[1]] || 'Block'; if (k === 'pic' && /\]\(scene/.test(src)) return 'Pixel scene'; return TYPES[k] || 'Text'; };
const phone = () => matchMedia('(max-width:720px)').matches;
let serial = 0;

// root: where the blocks go. say(what) tells the page that something changed. scene(text) and file(name) give a picture's
// address, or null while it is on its way. addFile(file) keeps a picture and gives back its name. leave(-1) goes up to the title.
export function blocks(root, { say, scene, file, addFile, leave, tell }) {
  let B = [], on = null, ta = null, H = [], at = -1, group = '', when = 0, shift = false, bar = null, menu = null, drag = null;
  const els = new Map(), ctx = { scene, file }, make = (src) => ({ id: ++serial, src }), idx = (b) => B.indexOf(b), md = () => B.map((b) => b.src).filter((s) => s.trim()).join('\n\n');

  // ---------- drawing ----------
  const view = (b) => {
    const el = els.get(b.id); el.shown = b.src; const P = split(b.src); el.className = 'bk'; if (!P.length) { el.classList.add('empty'); el.body.innerHTML = `<p class="ghost">${B.length === 1 ? 'Write, or press / for a block' : '&nbsp;'}</p>`; return; }
    el.body.className = 'vw'; el.body.innerHTML = P.map((p) => block(p, ctx)).join('\n'); el.dataset.kind = kindOf(b.src); charts(el.body);
  };
  const place = () => { // the page follows B: only what changed is touched
    let prev = null; const seen = new Set(B.map((b) => b.id)); for (const [id, el] of els) if (!seen.has(id)) { el.remove(); els.delete(id); }
    for (const b of B) { let el = els.get(b.id); if (!el) { el = document.createElement('div'); el.b = b; el.innerHTML = '<button type="button" class="hd" aria-label="Block options" title="Drag to move, press for options"><svg class="hi" width="20" height="20" viewBox="0 0 24 24" stroke-width="2.2" aria-hidden="true"><path d="M16 6a1 1 0 1 1-2 0a1 1 0 0 1 2 0m-6 0a1 1 0 1 1-2 0a1 1 0 0 1 2 0m6 12a1 1 0 1 1-2 0a1 1 0 0 1 2 0m0-6a1 1 0 1 1-2 0a1 1 0 0 1 2 0m-6 6a1 1 0 1 1-2 0a1 1 0 0 1 2 0m0-6a1 1 0 1 1-2 0a1 1 0 0 1 2 0"/></svg></button><div class="vw"></div>'; el.body = el.lastChild; els.set(b.id, el); } el.b = b; if (b !== on && el.shown !== b.src) view(b); const want = prev ? prev.nextSibling : root.firstChild; if (want !== el) root.insertBefore(el, want); prev = el; }
  };
  const again = (text) => { for (const b of B) if (b.src.includes(text)) { const el = els.get(b.id); if (b === on) preview(); else if (el) view(b); } };

  // ---------- writing in a block ----------
  const grow = () => { if (!ta || CSS.supports('field-sizing', 'content')) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  let late = 0; const preview = () => { if (!on) return; const el = els.get(on.id), p = el.querySelector('.live'); if (!p) return; const P = split(on.src); p.innerHTML = P.map((q) => block(q, ctx)).join('\n'); charts(p); };
  const dress = () => { // the box looks like what it will become
    const k = kindOf(on.src), el = els.get(on.id), m = /^(#{1,4})\s/.exec(on.src), rich = !WORDS.has(k); el.className = 'bk on' + (rich ? ' rich' : '') + (m ? ' h' + Math.max(2, Math.min(4, m[1].length)) : '') + (k === 'quote' ? ' q' : '') + (k === 'list' ? ' l' : ''); el.querySelector('.nm').textContent = label(on.src, k); el.dataset.kind = k; ta.placeholder = B.length === 1 ? 'Write, or press / for a block' : 'Press / for a block'; if (rich) { clearTimeout(late); if (el.querySelector('.live').childNodes.length) late = setTimeout(preview, 140); else preview(); } grow();
  };
  const settle = () => { // leave the block: what was typed becomes as many blocks as it holds
    if (!on) return; const b = on, el = els.get(b.id), i = idx(b), P = split(b.src.trim() === '/' ? '' : b.src); shut(); hideBar(); on = null; ta = null; clearTimeout(late); if (el) { el.innerHTML = ''; el.remove(); els.delete(b.id); }
    if (!P.length) { if (B.length > 1) B.splice(i, 1); else b.src = ''; } else { b.src = P[0].src; B.splice(i + 1, 0, ...P.slice(1).map((p) => make(p.src))); }
  };
  function focus(b, a = 'end', z) {
    if (on !== b) {
      settle(); if (!B.includes(b)) b = B[0]; if (!b) B.push((b = make(''))); on = b; place(); const el = els.get(b.id);
      el.body.className = 'ed'; el.body.innerHTML = '<div class="eh"><span class="nm"></span><button type="button" class="dn">Done</button></div><textarea rows="1" spellcheck="true" autocapitalize="sentences" aria-label="Markdown of this block"></textarea><div class="live"></div>'; ta = el.querySelector('textarea'); ta.value = b.src; el.shown = null; dress();
    }
    const n = ta.value.length; a = a === 'end' ? n : Math.min(a, n); ta.focus({ preventScroll: true }); ta.setSelectionRange(a, z === undefined ? a : Math.min(z, n)); const r = ta.getBoundingClientRect(); if (r.top < 90 || r.top > innerHeight - 120) ta.scrollIntoView({ block: r.height > innerHeight * 0.6 ? 'start' : 'center' }); note();
  }
  const blur = () => { if (!on) return; settle(); place(); };
  const put = (text, a = ta.selectionStart, z = ta.selectionEnd, how = 'end') => { ta.setRangeText(text, a, z, how); typed('edit'); };
  function typed(g = 'type') { on.src = ta.value; dress(); slash(); changed(g + on.id); }

  // ---------- undo ----------
  const snap = () => ({ S: B.map((b) => b.src), i: on ? idx(on) : -1, a: ta ? ta.selectionStart : 0 });
  function changed(g = '') { const t = Date.now(); if (g && g === group && t - when < 900 && at >= 0) H[at] = snap(); else { H.length = at + 1; H.push(snap()); if (H.length > 300) H.shift(); at = H.length - 1; } group = g; when = t; say(); }
  const go = (d) => { const s = H[at + d]; if (!s) return; at += d; group = ''; const old = B; shut(); hideBar(); if (on) { const el = els.get(on.id); if (el) { el.remove(); els.delete(on.id); } on = null; ta = null; } B = s.S.map((src, i) => (old[i] && old[i].src === src && els.has(old[i].id) ? old[i] : make(src))); place(); if (s.i >= 0 && B[s.i]) focus(B[s.i], s.a); say(); };

  // ---------- moving through and changing the list ----------
  const mirror = document.createElement('div'); mirror.className = 'mirror'; mirror.setAttribute('aria-hidden', 'true');
  const caret = (pos = ta.selectionStart) => { const s = getComputedStyle(ta); for (const k of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'tabSize', 'textTransform', 'wordSpacing']) mirror.style[k] = s[k]; mirror.style.width = ta.offsetWidth + 'px'; mirror.style.whiteSpace = s.whiteSpace; mirror.textContent = ta.value.slice(0, pos); const m = document.createElement('span'); m.textContent = ta.value.slice(pos) || '.'; mirror.append(m); root.append(mirror); const o = { x: m.offsetLeft, y: m.offsetTop, h: parseFloat(s.lineHeight) || 26, full: mirror.scrollHeight }; mirror.remove(); return o; };
  const step = (d, a) => { const b = B[idx(on) + d]; if (b) { focus(b, a); return true; } if (d < 0) { blur(); leave(-1); return true; } return false; };
  const after = (b, src = '', a = 'end', z) => { const n = make(src); B.splice(idx(b) + 1, 0, n); focus(n, a, z); changed(); return n; };
  const drop = (b) => { const i = idx(b), next = B[i + 1] || B[i - 1]; if (on === b) { settle(); } const j = idx(b); if (j >= 0) B.splice(j, 1); if (!B.length) B.push(make('')); place(); changed(); if (next && B.includes(next) && !phone()) focus(next, i ? 'end' : 0); };
  const move = (b, d) => { const was = on === b ? ta.selectionStart : -1; if (on) settle(); const i = idx(b), j = i + d; if (i < 0 || j < 0 || j >= B.length) { place(); if (was >= 0) focus(b, was); return; } B.splice(i, 1); B.splice(j, 0, b); place(); if (was >= 0) focus(b, was); changed(); };
  // a template: | is where the writing starts, and the sample words after it are selected so typing replaces them
  const fill = (src) => { const i = src.indexOf('|'); if (i < 0) return [src, src.length, src.length]; if (src.startsWith('| ')) return [src, 2, 2]; const s = src.slice(0, i) + src.slice(i + 1), m = /^[^\]"\n|]*/.exec(s.slice(i))[0].trimEnd(); return [s, i, i + m.length]; };
  const pickBlock = (it, b, keep) => { const [s, a, z] = fill(it.src); if (it.name === 'Image or video') { choose(b, keep); return; } if (keep) { after(b, s, a, z); } else { ta.value = s; b.src = s; dress(); focus(b, a, z); changed(); } if (it.name === 'Line across') after(b === on ? b : on, ''); };

  function enter(sh) {
    const v = ta.value, a = ta.selectionStart, z = ta.selectionEnd, k = kindOf(v), b = on;
    if (k === 'code' || k === 'box') { // the closing line is written for you
      if (!v.includes('\n')) { const n = (/^:::+\s*([a-z]+)/i.exec(v) || [])[1], t = n && MENU.find((m) => m.src.toLowerCase().startsWith(':::' + n.toLowerCase())); if (t && /^:::+\s*[a-z]+\s*$/i.test(v)) { const [s, p, q] = fill(t.src); ta.value = s; typed('edit'); focus(b, p, q); return true; } put(k === 'code' ? '\n\n```' : '\n\n:::', v.length, v.length, 'preserve'); ta.setSelectionRange(v.length + 1, v.length + 1); return true; } return false;
    }
    if (k === 'table') { if (a !== v.length) return false; const last = v.slice(v.lastIndexOf('\n') + 1); if (/^[\s|]*$/.test(last)) { b.src = v.slice(0, v.lastIndexOf('\n')); ta.value = b.src; after(b); return true; } const n = (last.match(/\|/g) || []).length; put('\n' + '| '.repeat(Math.max(2, n)).trim()); ta.setSelectionRange(v.length + 3, v.length + 3); return true; }
    if (k === 'pic' || k === 'rule') { after(b); return true; }
    if (k === 'list' || k === 'quote' || k === 'call') {
      const s = v.lastIndexOf('\n', a - 1) + 1, e = v.indexOf('\n', z) < 0 ? v.length : v.indexOf('\n', z), line = v.slice(s, a), m = k === 'list' ? MARK.exec(line) : /^(\s*>\s?)/.exec(line);
      if (sh && k === 'list') { put('\n' + ' '.repeat(m ? m[0].length : 2)); return true; }
      if (m && !line.slice(m[0].length).trim() && !v.slice(a, e).trim()) { // an empty line ends it
        const before = v.slice(0, Math.max(0, s - 1)), rest = v.slice(e + 1); b.src = ta.value = before; const n = make(''), i = idx(b); B.splice(i + 1, 0, n, ...(rest.trim() ? [make(rest)] : [])); focus(n); changed(); return true;
      }
      put('\n' + (k !== 'list' ? '> ' : m ? m[1] + (m[2] || +m[3] + 1 + m[4]) + m[5] : '')); return true;
    }
    if (sh) { put('  \n'); return true; }
    const one = make(v.slice(0, a).trimEnd()), two = make(v.slice(z).trimStart()), i = idx(b); els.get(b.id).remove(); els.delete(b.id); on = null; ta = null; B.splice(i, 1, one, two); focus(two, 0); changed(); return true;
  }
  const join = (d) => { // pull this block and the one beside it together
    const b = on, o = B[idx(b) + d]; if (!o) { if (d < 0 && !b.src && B.length > 1) { drop(b); return true; } return false; } if (!ta.value) { const i = idx(b); B.splice(i, 1); els.get(b.id).remove(); els.delete(b.id); on = null; ta = null; focus(o, d < 0 ? 'end' : 0); changed(); return true; }
    const [p, q] = d < 0 ? [o, b] : [b, o]; if (!o.src.trim()) { B.splice(idx(o), 1); place(); changed(); return true; } if (!WORDS.has(kindOf(p.src)) || !['text', 'head', 'list'].includes(kindOf(q.src))) { focus(o, d < 0 ? 'end' : 0); return true; }
    const cut = p.src.length, src = p.src + q.src.replace(/^(#{1,4}\s+|\s*(?:[-*+]|\d+[.)])\s+)/, ''), i = idx(p), n = make(src); for (const x of [p, q]) { const el = els.get(x.id); if (el) { el.remove(); els.delete(x.id); } } B.splice(i, 2, n); on = null; ta = null; focus(n, cut); changed(); return true;
  };
  const wrap = (m, end = m) => { const a = ta.selectionStart, z = ta.selectionEnd, v = ta.value, s = v.slice(a, z); if (s && v.slice(a - m.length, a) === m && v.slice(z, z + end.length) === end) { ta.setRangeText(s, a - m.length, z + end.length, 'select'); } else { ta.setRangeText(m + s + end, a, z, 'end'); ta.setSelectionRange(a + m.length, a + m.length + s.length); } typed('edit'); note(); };
  const linkUp = () => { const a = ta.selectionStart, z = ta.selectionEnd, s = ta.value.slice(a, z); ta.setRangeText(`[${s}]()`, a, z, 'end'); const p = s ? a + s.length + 3 : a + 1; ta.setSelectionRange(p, p); typed('edit'); };
  const DO = { bold: () => wrap('**'), italic: () => wrap('*'), code: () => wrap('`'), light: () => wrap('=='), link: linkUp };

  // ---------- the / menu ----------
  function shut() { if (menu) { menu.el.remove(); menu = null; if (ta) { ta.removeAttribute('aria-activedescendant'); ta.removeAttribute('aria-controls'); } } }
  // the menu on an empty block: whoever picks nothing leaves nothing behind, and whoever just writes gets words
  const offer = () => { ta.value = ''; typed(); list(on, false); };
  const slash = () => { const m = /^\/([\w ]{0,20})$/.exec(ta.value); if (m) list(on, false, m[1].trim().toLowerCase()); else if (menu && !menu.keep) shut(); };
  function list(b, keep, q = '') {
    const w = q.split(' ').filter(Boolean), found = MENU.filter((m) => w.every((x) => (m.name + ' ' + m.words).toLowerCase().includes(x))).sort((p, r) => r.name.toLowerCase().startsWith(q) - p.name.toLowerCase().startsWith(q)); shut(); if (!found.length) return;
    const el = document.createElement('div'); el.className = 'menu'; el.id = 'blockmenu'; el.setAttribute('role', 'listbox'); el.setAttribute('aria-label', 'Blocks'); el.innerHTML = found.map((m, i) => `<div role="option" id="bm${i}" data-i="${i}" aria-selected="${!i}">${icon(m.name)}<span><b>${esc(m.name)}</b><small>${esc(m.hint)}</small></span></div>`).join(''); root.append(el);
    const host = els.get(b.id), r = root.getBoundingClientRect(), h = host.getBoundingClientRect(); menu = { el, found, i: 0, b, keep }; el.style.top = h.bottom - r.top - 12 + 'px';
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); }); el.addEventListener('click', (e) => { const o = e.target.closest('[data-i]'); if (o) take(+o.dataset.i); }); el.addEventListener('pointermove', (e) => { const o = e.target.closest('[data-i]'); if (o) light(+o.dataset.i, false); });
    if (ta) { ta.setAttribute('aria-controls', 'blockmenu'); ta.setAttribute('aria-activedescendant', 'bm0'); }
    const bot = el.getBoundingClientRect().bottom; if (bot > innerHeight && !phone()) scrollBy({ top: Math.min(bot - innerHeight + 16, h.top - 100), behavior: 'smooth' });
  }
  const light = (i, scroll = true) => { const n = menu.found.length; i = (i + n) % n; menu.el.children[menu.i].setAttribute('aria-selected', 'false'); menu.i = i; const o = menu.el.children[i]; o.setAttribute('aria-selected', 'true'); if (scroll) o.scrollIntoView({ block: 'nearest' }); if (ta) ta.setAttribute('aria-activedescendant', o.id); };
  const take = (i) => { const { found, b, keep } = menu, it = found[i]; shut(); pickBlock(it, b, keep); };

  // ---------- a block's own menu, and dragging it ----------
  const options = (b) => {
    shut(); const el = document.createElement('div'), i = idx(b), row = (k, t, off, cls = '') => `<button type="button" role="menuitem" data-k="${k}"${off ? ' disabled' : ''}${cls}>${t}</button>`; el.className = 'menu opts'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Block options');
    el.innerHTML = row('add', 'Add a block below') + row('up', 'Move up <kbd>Alt</kbd> <kbd>↑</kbd>', !i) + row('down', 'Move down <kbd>Alt</kbd> <kbd>↓</kbd>', i === B.length - 1) + row('copy', 'Duplicate') + row('cut', 'Delete'); root.append(el); const h = els.get(b.id).getBoundingClientRect(), r = root.getBoundingClientRect(); el.style.top = Math.max(0, h.top - r.top) + 'px'; menu = { el, found: [], keep: true, b }; const hd = els.get(b.id).querySelector('.hd');
    el.addEventListener('click', (e) => { const k = (e.target.closest('[data-k]') || {}).dataset; if (!k) return; shut(); if (k.k === 'add') { after(b); offer(); } if (k.k === 'up') move(b, -1); if (k.k === 'down') move(b, 1); if (k.k === 'copy') { if (on) settle(); B.splice(idx(b) + 1, 0, make(b.src)); place(); changed(); } if (k.k === 'cut') drop(b); });
    el.addEventListener('keydown', (e) => { const I = [...el.querySelectorAll('button:not(:disabled)')], j = I.indexOf(document.activeElement); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); I[(j + (e.key === 'ArrowDown' ? 1 : -1) + I.length) % I.length].focus(); } if (e.key === 'Escape') { e.stopPropagation(); shut(); if (hd.isConnected) hd.focus(); } if (e.key === 'Tab') shut(); }); el.querySelector('button').focus({ preventScroll: true });
  };
  const line = document.createElement('div'); line.className = 'dropline';
  root.addEventListener('pointerdown', (e) => { const hd = e.target.closest('.hd'); if (!hd || e.button) return; drag = { b: hd.parentNode.b, y: e.clientY, on: false, hd, id: e.pointerId }; });
  const moved = (e) => { if (!drag || e.pointerId !== drag.id) return; if (!drag.on) { if (Math.abs(e.clientY - drag.y) < 6) return; drag.on = true; shut(); if (on) { settle(); place(); if (!B.includes(drag.b)) { drag = null; return; } } els.get(drag.b.id).classList.add('drag'); root.append(line); document.body.classList.add('dragging'); } e.preventDefault(); drag.now = e.clientY; aim(); if (!drag.roll) roll(); };
  const aim = () => { const r = root.getBoundingClientRect(); let to = B.length, y = 0; for (let i = 0; i < B.length; i++) { const c = els.get(B[i].id).getBoundingClientRect(); if (drag.now < c.top + c.height / 2) { to = i; y = c.top - r.top - 11; break; } y = c.bottom - r.top + 9; } drag.to = to; line.style.top = y + 'px'; };
  // held near an edge, the page keeps moving, but only the way the block is going
  const roll = () => { if (!drag || !drag.on) return; const v = drag.now < 110 && drag.now < drag.y ? -9 : drag.now > innerHeight - 60 && drag.now > drag.y ? 9 : 0; if (v) { scrollBy({ top: v, behavior: 'instant' }); aim(); } drag.roll = v ? requestAnimationFrame(roll) : 0; };
  const dropped = () => { if (!drag) return; const d = drag; drag = null; document.body.classList.remove('dragging'); line.remove(); if (!d.on) return; const el = els.get(d.b.id); if (el) el.classList.remove('drag'); root.quiet = Date.now(); const i = idx(d.b), to = d.to > i ? d.to - 1 : d.to; if (i < 0 || to === i || d.to === undefined) return; B.splice(i, 1); B.splice(to, 0, d.b); place(); changed(); };

  // ---------- the bar over selected words ----------
  function hideBar() { if (bar) { bar.remove(); bar = null; } }
  function note() { if (!ta || document.activeElement !== ta || phone()) return hideBar(); const a = ta.selectionStart, z = ta.selectionEnd, k = kindOf(on.src); if (a === z || k === 'code' || (menu && !menu.keep) || !ta.value.slice(a, z).trim() || drag) return hideBar(); if (k !== 'text' && k !== 'head' && k !== 'list' && k !== 'quote' && k !== 'call') return hideBar(); if (!bar) { bar = document.createElement('div'); bar.className = 'fmt'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'Format'); bar.innerHTML = '<button type="button" data-f="bold" title="Bold, Ctrl B"><b>B</b></button><button type="button" data-f="italic" title="Italic, Ctrl I"><i>I</i></button><button type="button" data-f="link" title="Link, Ctrl K">Link</button><button type="button" data-f="code" title="Code, Ctrl E">Code</button><button type="button" data-f="light" title="Highlight, Ctrl Shift H">Highlight</button>'; root.append(bar); } const c = caret(a), t = ta.getBoundingClientRect(), r = root.getBoundingClientRect(); bar.style.left = Math.max(0, Math.min(r.width - bar.offsetWidth, t.left - r.left + c.x - 12)) + 'px'; bar.style.top = t.top - r.top + c.y - 52 + 'px'; }

  // ---------- pictures ----------
  const kinds = 'image/png,image/jpeg,image/webp,image/gif,image/avif,video/mp4,video/webm', pic = (n) => `![${n.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')}](${n})`;
  const addFiles = async (F, b) => { let last = b; for (const f of F) { if (!kinds.includes(f.type) || !f.type) { tell('That kind of file cannot go in a post'); continue; } if (f.size > 12e6) { tell('Pictures can be up to 12 MB'); continue; } try { const n = await addFile(f), x = make(pic(n)); if (last && B.includes(last) && !last.src.trim() && last !== on) last.src = x.src; else { const i = last && B.includes(last) ? idx(last) : B.length - 1; B.splice(i + 1, 0, x); last = x; } place(); changed(); } catch (e) { tell(e.message); } } };
  const choose = (b, keep) => { const i = Object.assign(document.createElement('input'), { type: 'file', accept: kinds, multiple: true }); if (!keep) { ta.value = ''; b.src = ''; dress(); changed(); } i.onchange = async () => { const F = [...i.files]; if (on) { const e = on; settle(); if (!B.includes(e)) { B.push(e); } place(); b = B.includes(b) ? b : e; } await addFiles(F, b); }; i.click(); };

  // ---------- what the page hears ----------
  // the place in the source that a click on the finished words points at
  const spot = (e, b) => { let n, o; if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(e.clientX, e.clientY); if (p) [n, o] = [p.offsetNode, p.offset]; } else if (document.caretRangeFromPoint) { const p = document.caretRangeFromPoint(e.clientX, e.clientY); if (p) [n, o] = [p.startContainer, p.startOffset]; } const v = els.get(b.id).body; if (!n || n.nodeType !== 3 || !v.contains(n)) return 'end'; const r = document.createRange(); r.setStart(v, 0); r.setEnd(n, o); const t = r.toString().replace(/\s+/g, ''); let j = 0, s = b.src; const h = /^\s*(#{1,4}\s+|>\s*)/.exec(s); if (h) j = h[0].length; for (const c of t) { const k = s.indexOf(c, j); if (k < 0 || k - j > 400) return 'end'; j = k + 1; } if (o < n.length && s[j] && /\s/.test(s[j]) && /\s/.test(n.data[o - 1] || '')) j++; return j; };
  root.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]'); if (f && ta) { DO[f.dataset.f](); ta.focus(); return note(); } const hd = e.target.closest('.hd'); if (hd) { if (Date.now() - (root.quiet || 0) < 300) return; const b = hd.parentNode.b; return menu && menu.b === b && menu.el.classList.contains('opts') ? shut() : options(b); } if (e.target.closest('.menu,.fmt')) return; if (e.target.closest('.dn')) return blur();
    const el = e.target.closest('.bk'); if (!el || el.b === on) return; if (String(getSelection()).trim()) return; const a = e.target.closest('a'); if (a) { e.preventDefault(); if (e.ctrlKey || e.metaKey) { open(a.href, '_blank', 'noopener'); return; } } if (e.target.closest('[data-copy],.tab')) return; if (e.target.closest('summary')) e.preventDefault(); focus(el.b, spot(e, el.b));
  });
  root.addEventListener('mousedown', (e) => { if (e.target.closest('.fmt,.dn')) e.preventDefault(); });
  root.addEventListener('input', (e) => { if (e.target === ta) typed(); }); root.addEventListener('compositionstart', () => { root.ime = true; }); root.addEventListener('compositionend', () => { root.ime = false; });
  root.addEventListener('beforeinput', (e) => { if (e.target !== ta || root.ime) return; if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') { e.preventDefault(); return go(e.inputType === 'historyUndo' ? -1 : 1); } if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { if (menu && !menu.keep) { e.preventDefault(); return take(menu.i); } if (enter(shift)) e.preventDefault(); } });
  root.addEventListener('keydown', (e) => {
    shift = e.shiftKey; if (e.target !== ta || e.isComposing) return; const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase(), a = ta.selectionStart, z = ta.selectionEnd, none = a === z, n = ta.value.length, no = () => e.preventDefault();
    if (menu && !menu.keep) { if (k === 'arrowdown' || k === 'arrowup') { no(); return light(menu.i + (k === 'arrowdown' ? 1 : -1)); } if (k === 'tab') { no(); return take(menu.i); } if (k === 'escape') { no(); e.stopPropagation(); return shut(); } }
    if (mod && k === 'z') { no(); return go(e.shiftKey ? 1 : -1); } if (mod && k === 'y') { no(); return go(1); } if (mod && !e.altKey) { const f = { b: 'bold', i: 'italic', e: 'code', k: 'link' }[k] || (k === 'h' && e.shiftKey && 'light'); if (f) { no(); return DO[f](); } if (k === 'enter') { no(); return after(on); } }
    if (e.altKey && (k === 'arrowup' || k === 'arrowdown')) { no(); return move(on, k === 'arrowup' ? -1 : 1); } if (k === 'escape') { no(); const h = els.get(on.id).querySelector('.hd'); blur(); h.isConnected && h.focus(); return; }
    if (k === 'backspace' && none && !a && !mod) { if (join(-1)) no(); return; } if (k === 'delete' && none && a === n && !mod) { if (join(1)) no(); return; }
    if (k === 'tab') { const kd = kindOf(on.src); if (kd === 'list') { no(); const s = ta.value.lastIndexOf('\n', a - 1) + 1; if (e.shiftKey) { const m = /^ {1,2}/.exec(ta.value.slice(s)); if (m) { ta.setRangeText('', s, s + m[0].length, 'preserve'); typed('edit'); } } else if (s) { ta.setRangeText('  ', s, s, 'preserve'); ta.setSelectionRange(a + 2, a + 2); typed('edit'); } } else if (kd === 'code' && !e.shiftKey) { no(); put('  '); } return; }
    if (e.shiftKey || mod || e.altKey || !none) return; if (k === 'arrowleft' && !a) { no(); return void step(-1, 'end'); } if (k === 'arrowright' && a === n) { if (step(1, 0)) no(); return; }
    if (k === 'arrowup' || k === 'arrowdown') { const c = caret(); if (k === 'arrowup' && c.y < c.h * 0.9 + 14) { no(); step(-1, 'end'); } if (k === 'arrowdown' && c.y + c.h * 1.5 > c.full - 14 && !ta.value.slice(a).includes('\n')) { if (step(1, 0)) no(); } }
  });
  root.addEventListener('paste', (e) => {
    if (e.target !== ta) return; const F = [...e.clipboardData.files]; if (F.length) { e.preventDefault(); const b = on; blur(); return void addFiles(F, B.includes(b) ? b : B.at(-1)); } const t = e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'), k = kindOf(on.src), a = ta.selectionStart, z = ta.selectionEnd;
    if (a !== z && /^https?:\/\/\S+$/.test(t.trim()) && k !== 'code') { e.preventDefault(); return put(`[${ta.value.slice(a, z)}](${t.trim()})`); } if (!WORDS.has(k)) return; const P = split(t); if (P.length < 2 && !(P.length && P[0].type !== 'text' && !ta.value.trim())) return; e.preventDefault();
    const b = on, one = ta.value.slice(0, a).trimEnd(), two = ta.value.slice(z).trimStart(), N = [...(one ? [one] : []), ...P.map((p) => p.src)].map(make), end = N.at(-1), last = end.src.length; const i = idx(b); els.get(b.id).remove(); els.delete(b.id); on = null; ta = null; B.splice(i, 1, ...N, ...(two ? [make(two)] : [])); focus(end, last); changed();
  });
  const over = (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); root.classList.add('files'); } }, off = () => root.classList.remove('files'), land = (e) => { off(); if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); const el = e.target.closest && e.target.closest('.bk'); let b = el && el.b; const F = [...e.dataTransfer.files]; blur(); addFiles(F, b && B.includes(b) ? b : B.at(-1)); };
  const away = (e) => { if (menu && !menu.el.contains(e.target) && !(e.target.closest && e.target.closest('.hd'))) shut(); if (on && !root.contains(e.target) && !(e.target.closest && e.target.closest('[data-keep]'))) blur(); }, sel = () => { if (ta && document.activeElement === ta) note(); }, keys = (e) => { shift = e.shiftKey; if (!e.defaultPrevented && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && !document.querySelector('dialog[open]')) { e.preventDefault(); go(e.shiftKey ? 1 : -1); } };
  const L = [[document, 'pointermove', moved, { passive: false }], [document, 'pointerup', dropped], [document, 'pointercancel', dropped], [document, 'pointerdown', away], [document, 'selectionchange', sel], [document, 'keydown', keys], [root, 'dragover', over], [root, 'dragleave', off], [root, 'drop', land]]; for (const [t, n, f, o] of L) t.addEventListener(n, f, o);

  const load = (src) => { on = null; ta = null; els.forEach((el) => el.remove()); els.clear(); B = split(src).map((p) => make(p.src)); if (!B.length) B.push(make('')); place(); };
  return {
    set(src) { load(src); H = [snap()]; at = 0; group = ''; }, swap(src) { if (src === md()) return; load(src); changed(); }, get: md, blur, again, get active() { return !!on; },
    start() { focus(B[0], 0); }, end() { const l = B.at(-1); if (l.src.trim()) after(l); else focus(l); }, add() { const b = on || B.at(-1); if (on && !on.src.trim()) { offer(); ta.focus(); } else if (!on && !b.src.trim()) { focus(b); offer(); } else { after(b); offer(); } },
    do(k) { if (!on) return; if (k === 'up' || k === 'down') return move(on, k === 'up' ? -1 : 1); if (k === 'cut') return drop(on); if (DO[k]) { DO[k](); ta.focus(); } }, stop() { L.forEach(([t, n, f, o]) => t.removeEventListener(n, f, o)); on = null; },
  };
}
