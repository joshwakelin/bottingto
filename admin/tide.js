// The water in the upload box: the hero's lagoon, coming in from the bottom edge. One cell is 3 screen pixels, like everywhere else.
// Same colours and same waves as panel/art/lagoon.mjs, drawn live because the box can be any size and the water any height.
class Tide {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.level = 0; this.to = 0; this.at = 0; this.speed = 1; this.still = matchMedia('(prefers-reduced-motion: reduce)');
    const mix = (c, a) => c.map((v, i) => Math.round(v * (1 - a) + [2, 3, 10][i] * a)), abgr = (c) => (255 << 24 | c[2] << 16 | c[1] << 8 | c[0]) >>> 0;
    const sea = ['#1f5f93', '#2f74a8', '#3f83bb', '#4f92c9', '#4d9bb8', '#5cabc4', '#78bcd8', '#a3d3ea', '#d6eef5', '#ffffff'].map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
    // each colour, then the same under one line of the grid and under two; foam has no grid
    this.ink = sea.map((c, i) => i > 6 ? [abgr(c), abgr(c), abgr(c)] : [abgr(c), abgr(mix(c, 0.3)), abgr(mix(c, 0.51))]);
    new ResizeObserver(() => this.size()).observe(canvas.parentNode);
    new IntersectionObserver((e) => { this.seen = e[e.length - 1].isIntersecting; this.run(); }).observe(canvas.parentNode);
    canvas.parentNode.addEventListener('pointerenter', () => { this.near = true; this.run(); });
    canvas.parentNode.addEventListener('pointerleave', () => { this.near = false; });
    this.still.addEventListener('change', () => this.run());
    document.addEventListener('visibilitychange', () => this.run());
  }
  size() {
    const b = this.c.parentNode, w = Math.ceil(b.clientWidth / 3), h = Math.ceil(b.clientHeight / 3);
    if (!w || !h || (w === this.w && h === this.h)) return;
    this.w = w; this.h = h; this.c.width = w * 3; this.c.height = h * 3; this.c.style.width = w * 3 + 'px'; this.c.style.height = h * 3 + 'px';
    this.img = this.g.createImageData(w * 3, h * 3); this.px = new Uint32Array(this.img.data.buffer); this.was = 0;
    if (this.full) this.rise(this.full);
    this.draw(); this.run();
  }
  // how high the water should be: a height in pixels, or a share of the box when it ends in %
  rise(v) {
    this.full = v; if (!this.h) return;
    this.to = typeof v === 'string' ? 11 + parseFloat(v) / 100 * (this.h - 6) : v / 3;
    if (this.still.matches || !this.level) { this.level = this.to; this.draw(); }
    this.run();
  }
  // The water only moves for a reason: it is being filled or drained, something is over the box, or the page just opened. Then it settles.
  wake(on) { this.busy = on; this.run(); }
  run() {
    if (this.on || !this.seen || !this.h || document.hidden || this.still.matches) return;
    if (!this.first) this.first = performance.now();
    this.on = true; let last = 0;
    const step = (now) => {
      const gap = this.to - this.level, moving = Math.abs(gap) > 0.05, go = moving || this.busy || this.near || now - this.first < 3500;
      if (!this.seen || document.hidden || this.still.matches || !go && this.speed < 0.02) { this.on = false; return; }
      if (now - last >= (moving ? 45 : 70)) {
        const dt = Math.min(0.12, (now - last) / 1000); last = now;
        this.level = moving ? this.level + gap * (1 - Math.exp(-dt * 4.2)) : this.to;
        this.speed += ((go ? 1 : 0) - this.speed) * (1 - Math.exp(-dt * (go ? 4 : 1.6)));
        this.at += dt * this.speed / 6;
        this.draw();
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  draw() {
    if (!this.h) return;
    const { w, h, px, ink } = this, W = w * 3, TAU = Math.PI * 2, s = this.at % 1 * TAU, sin = Math.sin, top = Math.max(0, Math.floor(h - this.level - 4));
    px.fill(0, Math.min(this.was, top) * 3 * W); this.was = top;
    for (let x = 0; x < w; x++) {
      const u = x / 180 * TAU, a = x * TAU, shore = this.level + 1.5 * sin(a / 60 + s) + 0.9 * sin(a / 23 - 2 * s + 0.7) + 0.5 * sin(a / 9 + s);
      for (let y = top; y < h; y++) {
        const d = shore - (h - y); if (d < 0) continue;
        const n = sin(x * 127.1 + y * 311.7) * 43758.5453, grain = n - Math.floor(n); let c;
        if (d < 1) c = 9; else if (d < 2) c = 8; else if (d < 3) c = grain > 0.45 ? 7 : 6;
        else {
          const bend = 1.1 * sin(u * 2 - s + y * 0.3);
          const p = sin(u * 5 - y * 0.8 - s + 2.1 + bend) + sin(u * 2 + y * 0.35 - s + 5.2 + bend), q = sin(u * 3 + y * 0.55 + s + 0.4 + bend) + sin(u * 8 + y * 1.15 + s + 4.4 + bend) + sin(u * 13 - y * 0.6 + 2 * s + 1.3 + bend);
          const ridge = Math.max(0, 1 - Math.abs(p * 0.62 + q * 0.24)) ** 3, deep = Math.min(1, d / 34);
          c = Math.max(0, Math.min(6, Math.floor(2.9 - 2.5 * deep + (0.5 + 0.5 * sin(u * 3 - s + y * 0.5)) * 1.3 + ridge * (2.6 - 1.5 * deep) + grain * 0.9)));
        }
        const k = ink[c], o = (y * 3 * W) + x * 3;
        px[o] = k[2]; px[o + 1] = px[o + 2] = px[o + W] = px[o + 2 * W] = k[1]; px[o + W + 1] = px[o + W + 2] = px[o + 2 * W + 1] = px[o + 2 * W + 2] = k[0];
      }
    }
    this.g.putImageData(this.img, 0, 0);
    // words the water has reached turn white, exactly at the shore
    this.c.parentNode.style.setProperty('--lv', Math.max(0, Math.round(this.level) * 3) + 'px');
  }
}
