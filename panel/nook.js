// The small scene in the free corner of a page: <canvas class="nook" data-nook="followers"> inside the part that scrolls. It stands in the bottom
// right corner, only where nothing else is, and breaks up into cells before it reaches anything, the way the homepage's hero ends.
// When the page needs the room, or the subject would not fit whole, there is no scene. The pictures come from art/nook.mjs.
(() => {
  const HERE = document.currentScript.src, CELL = 3, GAP = 5, FADE = 13, BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  // how much of a picture has to be free, in cells from the right and from the bottom: its subject
  const NEED = { home: [76, 70], followers: [128, 52], friends: [112, 52], likes: [116, 54], watch: [66, 90] }, TALL = { followers: 1, friends: 1, likes: 1 };
  // the palm needs the corner free this far in and up, in cells. With less there is a picture without it
  const PALM = [46, 88];
  const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const sys = matchMedia('(prefers-color-scheme:dark)'), small = matchMedia('(max-width:760px)'), pics = {}, watched = new Set(); let cv, was = '', asked = 0, turn = 0;
  const night = () => (document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : sys.matches);
  const load = (n) => (pics[n] = pics[n] || new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { delete pics[n]; no(); }; i.src = new URL(`assets/nook-${n}.png`, HERE); }));
  const off = () => { was = ''; turn++; cv.classList.remove('on'); };
  async function lay() {
    asked = 0; cv = cv && cv.isConnected ? cv : document.querySelector('canvas.nook'); if (!cv) return; const name = cv.dataset.nook, need = NEED[name]; if (!need || small.matches) return off();
    // where everything on the page is, seen from the panel's bottom right corner, with the page scrolled to its top
    const main = cv.parentElement, room = main.getBoundingClientRect(), up = main.scrollTop, all = [...main.querySelectorAll('.card, .tbl, .ph, .aph, .bk, .msg, .mbar')].filter((e) => e.offsetParent);
    for (const e of [main, ...all]) if (!watched.has(e)) { watched.add(e); size.observe(e); }
    const R = room.left + main.clientLeft + main.clientWidth, D = room.top + main.clientTop + main.clientHeight, taken = all.map((e) => { const r = e.getBoundingClientRect(); return { l: (R - r.left) / CELL, r: (R - r.right) / CELL, t: (D - r.top - up) / CELL, b: (D - r.bottom - up) / CELL }; });
    if (!taken.length || taken.some((t) => t.r < need[0] + GAP + 2 && t.b < need[1] + GAP)) return off();
    const low = TALL[name] && taken.some((t) => t.r < PALM[0] && t.b < PALM[1] + GAP) ? '-low' : '', time = night() ? 'night' : 'day', key = [name, low, time, R - room.left, ...taken.map((t) => [t.l, t.r, t.t, t.b].map(Math.round))].join(); if (key === was) return; was = key; const me = ++turn;
    let pic; try { pic = await load(`${name}${low}-${time}`); } catch { return; } if (me !== turn) return;
    const W = Math.min(pic.width, Math.floor((R - room.left) / CELL)), H = pic.height, one = document.createElement('canvas'), q = one.getContext('2d', { willReadFrequently: true }); one.width = W; one.height = H; q.drawImage(pic, W - pic.width, 0);
    const src = q.getImageData(0, 0, W, H).data, out = new ImageData(W * CELL, H * CELL), o = new Uint32Array(out.data.buffer);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; if (!src[i + 3]) continue; const cx = W - x - 0.5, cy = H - y - 0.5; let far = (x + 0.5) / 3.4;
      for (const t of taken) { const dx = Math.max(t.r - cx, cx - t.l, 0), dy = Math.max(t.b - cy, cy - t.t, 0), d = Math.sqrt(dx * dx + dy * dy) - GAP; if (d < far) far = d; }
      if (far < FADE && far / FADE < (BY[(y & 3) * 4 + (x & 3)] + 0.5) / 16 * 0.72 + hash(x, y) * 0.28) continue;
      for (let b = 0; b < CELL; b++) for (let a = 0; a < CELL; a++) { const k = (a ? 1 : 0.62) * (b ? 1 : 0.62), p = (v, z) => Math.round(v * k + z * (1 - k)); o[(y * CELL + b) * W * CELL + x * CELL + a] = (255 << 24 | p(src[i + 2], 10) << 16 | p(src[i + 1], 3) << 8 | p(src[i], 2)) >>> 0; }
    }
    cv.width = W * CELL; cv.height = H * CELL; cv.style.width = W * CELL + 'px'; cv.style.height = H * CELL + 'px'; cv.getContext('2d').putImageData(out, 0, 0); cv.classList.add('on');
  }
  const ask = () => { asked = asked || requestAnimationFrame(lay); }, size = new ResizeObserver(ask);
  const start = () => { cv = document.querySelector('canvas.nook'); if (!cv) return requestAnimationFrame(start); new MutationObserver(() => { off(); ask(); }).observe(cv, { attributeFilter: ['data-nook'] }); new MutationObserver(ask).observe(cv.parentElement, { childList: true, subtree: true }); ask(); };
  new MutationObserver(ask).observe(document.documentElement, { attributeFilter: ['data-theme'] }); sys.addEventListener('change', ask); small.addEventListener('change', ask); start();
})();
