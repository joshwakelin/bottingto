// The mountains behind the greeting on the admin panel's Overview: the northern lights hero botting.to had, before the beach
// (heroes/aurora.js), framed for a wide strip. At night it is that scene, in its own colors. The same mountains and lake are lit for
// the morning, the day, sunset and dusk too, and which one shows goes by the clock of whoever is looking.
//
// AdminSky(el) draws in `el` and gives back { set(name), hold(yes) }. One cell is 3 pixels, as everywhere. It moves 15 times a
// second while it can be seen: the lights at night, clouds by day, and the water always. With less motion asked for, it stands still.
const AdminSky = (() => {
  const TAU = Math.PI * 2, CELL = 3, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const cl = (t) => (t < 0 ? 0 : t > 1 ? 1 : t), mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const BY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vn = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const fbm = (x, y, o) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += a * vn(x * f, y * f); n += a; f *= 2; a *= 0.5; } return s / n; };
  const ridged = (x, s) => { let v = 0, a = 0.55, f = 1; for (let i = 0; i < 5; i++) { v += a * (1 - Math.abs(2 * vn(x * f, s + i * 7.1) - 1)) ** 2; f *= 2.03; a *= 0.48; } return v; };
  const ramp = (n, ...c) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)); return [0, 1, 2].map((j) => Math.round(mix(c[k][j], c[k + 1][j], t - k))); });

  // ---- the times of day. sky: from the top down to the horizon. snow: in shade, in light. rock, mist: at their feet. ice: how bright the
  // frozen part is, and under it. deep: how much of what is above the water comes back in it. glow: [x, strength, color] low in the sky.
  // cloud: [how much, streaks (0) or heaps (1), lit, shaded]. sun: [x, how far down, itself, the light round it]. colors: the only ones it is drawn in
  const NIGHT = [[3, 4, 12], [7, 10, 28], [12, 18, 46], [20, 28, 70], [34, 40, 96], [52, 46, 118], [92, 52, 124], [150, 72, 140], [40, 60, 100], [70, 100, 150], [120, 150, 190], [180, 205, 230], [235, 242, 250], [6, 40, 36], [10, 80, 60], [16, 130, 90], [30, 190, 120], [70, 240, 150], [150, 255, 195], [220, 255, 235], [20, 120, 130], [60, 180, 170], [230, 225, 130], [240, 120, 150], [8, 60, 48], [12, 105, 75], [22, 160, 105], [45, 215, 135], [110, 250, 175], [120, 30, 70], [190, 50, 95], [255, 90, 170], [100, 120, 165], [150, 175, 210]];
  const SKIES = {
    night: { sky: [[4, 6, 18], [24, 30, 76]], stars: 1, lights: 1, glow: [0.12, 1, [46, 14, 52]], snow: [[80, 100, 150], [175, 198, 228]], rock: [8, 12, 26], mist: [22, 30, 64], far: [[16, 22, 48], [110, 132, 178]], ice: [[78, 96, 140], [12, 16, 26]], deep: [0.5, 0.52, 0.6], colors: NIGHT },
    morning: { sky: [[74, 112, 186], [255, 214, 178]], glow: [0.66, 1, [60, 14, -34]], sun: [0.655, 0.35, [255, 246, 214], [255, 224, 186]], cloud: [0.5, 0, [255, 226, 200], [214, 158, 176]], snow: [[134, 148, 202], [255, 236, 220]], rock: [66, 66, 104], mist: [214, 176, 186], far: [[128, 134, 184], [240, 206, 204]], ice: [[150, 158, 196], [40, 40, 52]], deep: [0.8, 0.8, 0.86],
      colors: [...ramp(9, [66, 100, 176], [138, 158, 204], [240, 200, 184], [255, 224, 186]), ...ramp(6, [44, 44, 80], [104, 112, 164], [176, 178, 214]), ...ramp(5, [196, 182, 206], [255, 226, 210], [255, 248, 238]), [255, 196, 140], [228, 160, 164], [255, 250, 224]] },
    day: { sky: [[30, 88, 176], [156, 206, 240]], cloud: [0.62, 1, [255, 255, 255], [186, 210, 238]], snow: [[136, 172, 220], [250, 252, 255]], rock: [70, 82, 112], mist: [150, 188, 226], far: [[112, 152, 204], [224, 236, 250]], ice: [[160, 188, 218], [36, 46, 56]], deep: [0.62, 0.72, 0.84],
      colors: [...ramp(9, [24, 78, 164], [70, 136, 210], [160, 208, 240]), ...ramp(6, [48, 58, 86], [92, 112, 150], [136, 168, 212]), ...ramp(6, [160, 190, 228], [222, 234, 250], [255, 255, 255])] },
    sunset: { sky: [[54, 36, 112], [255, 140, 92]], glow: [0.6, 1, [70, 26, -40]], sun: [0.6, 0.27, [255, 226, 150], [255, 142, 92]], cloud: [0.6, 0, [255, 150, 116], [152, 66, 128]], snow: [[116, 88, 156], [255, 188, 160]], rock: [46, 32, 78], mist: [168, 92, 126], far: [[108, 62, 124], [238, 150, 142]], ice: [[142, 104, 146], [30, 18, 40]], deep: [0.72, 0.66, 0.78],
      colors: [...ramp(10, [44, 30, 98], [110, 52, 130], [214, 88, 116], [255, 146, 94], [255, 206, 128]), ...ramp(5, [30, 22, 58], [84, 62, 124], [132, 104, 168]), ...ramp(4, [182, 128, 162], [255, 190, 160], [255, 222, 196]), [255, 238, 176], [240, 110, 104]] },
    dusk: { sky: [[16, 22, 66], [110, 104, 178]], stars: 0.6, glow: [0.62, 1, [96, 34, -30]], cloud: [0.34, 0, [150, 112, 170], [64, 60, 122]], snow: [[64, 76, 138], [160, 174, 224]], rock: [18, 22, 54], mist: [66, 66, 128], far: [[44, 48, 104], [118, 124, 184]], ice: [[84, 92, 146], [16, 18, 34]], deep: [0.62, 0.62, 0.7],
      colors: [...ramp(9, [12, 16, 52], [44, 48, 116], [104, 98, 172], [196, 132, 160]), ...ramp(5, [10, 12, 34], [36, 42, 88], [78, 90, 150]), ...ramp(4, [104, 118, 176], [164, 178, 226], [214, 222, 246]), [240, 158, 130], [250, 250, 255]] }
  };
  const inks = {}; // each set of colors, and the nearest of them to any color there is
  const ink = (k) => {
    if (inks[k]) return inks[k]; const P = SKIES[k].colors, U = P.map(([r, g, b]) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0), L = (inks[k] = new Uint32Array(32768));
    for (let i = 0; i < 32768; i++) { const r = ((i >> 10) << 3) + 4, g = (((i >> 5) & 31) << 3) + 4, b = ((i & 31) << 3) + 4; let bi = 0, bd = 1e12; for (let j = 0; j < P.length; j++) { const p = P[j], d = 2 * (r - p[0]) ** 2 + 4 * (g - p[1]) ** 2 + 3 * (b - p[2]) ** 2; if (d < bd) { bd = d; bi = j; } } L[i] = U[bi]; } return L;
  };
  const q = (x) => (x < 0 ? 0 : x > 255 ? 31 : x >> 3);

  // one strand of the lights: a sharp bright lower edge, a long fade, purple at the top
  const SW = 8, SH = 160; let spr = null;
  const strand = () => {
    if (spr) return spr; spr = Object.assign(document.createElement('canvas'), { width: SW, height: SH }); const s = spr.getContext('2d'), g = s.createLinearGradient(0, SH, 0, 0), h = s.createLinearGradient(0, 0, SW, 0);
    [[0, 'rgba(255,70,160,0)'], [0.012, 'rgba(255,85,170,.5)'], [0.03, 'rgba(215,255,200,.95)'], [0.07, 'rgba(120,255,175,.85)'], [0.22, 'rgba(50,235,145,.55)'], [0.45, 'rgba(30,190,140,.26)'], [0.62, 'rgba(60,100,170,.12)'], [0.78, 'rgba(190,50,120,.12)'], [0.92, 'rgba(210,40,80,.07)'], [1, 'rgba(200,30,70,0)']].forEach(([o, c]) => g.addColorStop(o, c));
    s.fillStyle = g; s.fillRect(0, 0, SW, SH); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.5, '#000'); h.addColorStop(1, 'rgba(0,0,0,0)'); s.globalCompositeOperation = 'destination-in'; s.fillStyle = h; s.fillRect(0, 0, SW, SH); return spr;
  };
  // the ribbons they hang from: their lower edges, from 0 to 1 across the picture
  const RIBBONS = [
    { p: (s, t) => [-0.1 + 1.2 * s + 0.07 * Math.sin(TAU * s * 1.6 + t * 0.07 + 0.5), 0.74 - 0.56 * s + 0.09 * Math.sin(TAU * s * 1.05 + t * 0.09 + 1) + 0.03 * Math.sin(TAU * s * 3.1 - t * 0.2)], len: 0.32, a: 0.22, w: 2.4, k: 1, env: (s) => sm(0, 0.1, s) * (1 - 0.4 * sm(0.7, 1, s)) },
    { p: (s, t) => [-0.05 + 1.1 * s, 0.62 + 0.03 * Math.sin(TAU * s * 2 + t * 0.1) + 0.014 * Math.sin(TAU * s * 5 - t * 0.22)], len: 0.1, a: 0.15, w: 2, k: 2, env: (s) => 0.45 + 0.55 * sm(0.3, 0.7, s) },
    { p: (s, t) => [0.2 + 0.9 * s + 0.03 * Math.sin(TAU * s * 2.3 - t * 0.06), 0.3 - 0.12 * s + 0.05 * Math.sin(TAU * s * 1.4 - t * 0.08 + 2)], len: 0.16, a: 0.09, w: 2.6, k: 3, env: (s) => sm(0, 0.25, s) * (1 - sm(0.8, 1, s)) }
  ];

  return (el) => {
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d'), pane = () => { const c = document.createElement('canvas'); return [c, c.getContext('2d', { willReadFrequently: true })]; }, [A, ax] = pane(), [Bc, bx] = pane(), [Cc, cx] = pane(); el.append(cv);
    const SHORE = 0.77, ROWS = 178, UNIT = ROWS * CELL / 0.833; // the whole picture is this many rows tall, and the strip shows its middle
    let name = '', S = null, L = null, cols = 0, rows = 0, r0 = 0, u0 = 0, img, out, thr, base, kind, snow, mi, ridge, shore, tint, us;
    const ridgeAt = (x) => ridged(x * 1.05 + 2.3, 9);
    function build() {
      const W = el.clientWidth, H = el.clientHeight; if (!W || !H || !S) return false;
      cols = Math.ceil(W / CELL); rows = Math.ceil(H / CELL); cv.width = A.width = cols; cv.height = A.height = rows; cv.style.width = cols * CELL + 'px'; cv.style.height = rows * CELL + 'px';
      Bc.width = Math.max(2, Math.ceil(cols / 3)); Bc.height = Math.max(2, Math.ceil(rows / 3)); Cc.width = Math.max(2, Math.ceil(cols / 9)); Cc.height = Math.max(2, Math.ceil(rows / 9));
      img = ctx.createImageData(cols, rows); out = new Uint32Array(img.data.buffer); const n = cols * rows; thr = new Float32Array(n); base = new Float32Array(n * 3); kind = new Uint8Array(n); snow = new Float32Array(n); mi = new Int32Array(n); ridge = new Int32Array(cols); tint = new Float32Array(cols * 3); us = new Float32Array(cols);
      // the water takes the bottom of the strip, and the highest peak stands right of the middle, clear of the words
      shore = Math.round(rows * 0.84); r0 = Math.round(SHORE * ROWS) - shore; u0 = 0.44 - (W > 640 ? 0.7 : 0.5) * W / UNIT;
      const hN = new Float32Array(cols), hF = new Float32Array(cols), sN = new Float32Array(cols), e = 0.004, [T0, T1] = S.sky, [s0, s1] = S.snow, [f0, f1] = S.far, [i1, i0] = S.ice, K0 = S.rock, M = S.mist, G0 = S.glow, SUN = S.sun;
      for (let c = 0; c < cols; c++) { const u = u0 + c * CELL / UNIT; us[c] = u; hN[c] = SHORE - 0.24 * ridgeAt(u); hF[c] = SHORE - 0.035 - 0.12 * ridged(u * 1.7 + 11, 3); sN[c] = (ridgeAt(u + e) - ridgeAt(u - e)) / (2 * e); ridge[c] = Math.max(0, Math.min(rows - 1, Math.floor(Math.min(hN[c], hF[c]) * ROWS) - r0 - 3)); }
      for (let r = 0; r < rows; r++) {
        const v = (r + r0 + 0.5) / ROWS;
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c, u = us[c], x = c / cols; thr[i] = (BY[(r & 3) * 4 + (c & 3)] / 16 - 0.47) * 0.6 + (hash(c, r) - 0.5) * 0.4; let R, G, B, K = 0, Z = 0;
          if (r < shore) {
            const k = cl(r / shore) ** 1.25, tx = (fbm(u * 3, v * 5, 3) - 0.5) * 8; R = mix(T0[0], T1[0], k) + tx * 0.4; G = mix(T0[1], T1[1], k) + tx * 0.5; B = mix(T0[2], T1[2], k) + tx;
            if (G0) { const g = Math.exp(-((x - G0[0]) ** 2) / 0.08 - ((v - SHORE) ** 2) / 0.018) * G0[1]; R += G0[2][0] * g; G += G0[2][1] * g; B += G0[2][2] * g; }
            if (SUN) { const dx = (c - SUN[0] * cols), dy = r - SUN[1] * rows, d = Math.hypot(dx, dy), h = Math.exp(-d / 17) * 0.75; R = mix(R, SUN[3][0], h); G = mix(G, SUN[3][1], h); B = mix(B, SUN[3][2], h); if (d < 6.2) [R, G, B] = SUN[2]; }
            if (S.stars) { const st = hash(c * 13 + 5, r * 7 + 3), w = S.stars; if (st > 1 - 0.0045 * w) { const m = (140 + 115 * hash(c, r * 5)) * w; R += m; G += m; B += m * 1.05; } else if (st > 1 - 0.012 * w) { R += 40; G += 46; B += 70; } }
            if (v > hN[c]) {
              // the face's slope is read off the skyline over a window that widens with depth, so a sharp crest stays a crisp ridge line up top
              // and blends into the broad face lower down, instead of the whole column flipping light and texture at once
              const d = v - hN[c], ew = e + d * 0.5, s = d < 0.002 ? sN[c] : (ridgeAt(u + ew) - ridgeAt(u - ew)) / (2 * ew), wR = sm(-0.3, 0.3, s), lit = s / (Math.abs(s) + 2.5);
              const a = wR < 0.999 ? fbm((u - d * 1.2) * 15, d * 4 + 3, 4) : 0, b = wR > 0.001 ? fbm((u + d * 1.2) * 15, d * 4 + 3, 4) : 0, g = mix(a, b, wR), l = 0.5 + 0.28 * lit + (g - 0.5) * 1.5 + (vn(u * 60, v * 90) - 0.5) * 0.3 - d * 2.2, sn = sm(0.42, 0.62, l + (d < 0.02 + 0.03 * vn(u * 9, 2) ? 0.3 : 0)), q1 = cl(l);
              R = mix(K0[0], mix(s0[0], s1[0], q1), sn); G = mix(K0[1], mix(s0[1], s1[1], q1), sn); B = mix(K0[2], mix(s0[2], s1[2], q1), sn); const m = sm(SHORE - 0.07, SHORE, v) * 0.55; R = mix(R, M[0], m); G = mix(G, M[1], m); B = mix(B, M[2], m); K = 1; Z = sn * 0.9 + 0.2;
            } else if (v > hF[c]) { const d = v - hF[c], g = fbm(u * 22, d * 6 + 9, 3), l = 0.55 + (g - 0.5) * 1.1 - d * 1.5, sn = sm(0.45, 0.65, l + (d < 0.015 ? 0.25 : 0)); R = mix(R, mix(f0[0], f1[0], sn), 0.75); G = mix(G, mix(f0[1], f1[1], sn), 0.75); B = mix(B, mix(f0[2], f1[2], sn), 0.75); K = 1; Z = sn * 0.6 + 0.1; }
          } else if (r < shore + 1) { const sn = 0.7 + 0.3 * vn(u * 30, v * 40); R = (i1[0] - 8) * sn; G = (i1[1] - 12) * sn; B = (i1[2] - 22) * sn; K = 3; Z = 1; }
          else {
            const d = (v - SHORE) / (1 - SHORE), X = (u - 0.8) / (d + 0.06), Y = 1 / (d + 0.06);
            if (fbm(X * 0.35, Y * 0.9, 4) > 0.62 - 0.26 * d) {
              const g = fbm(X * 1.4, Y * 3, 3), w = Math.sin(X * 1.6 + fbm(X * 0.5, Y * 0.7, 3) * 9 + Y * 0.4), rd = Math.abs(fbm(X * 0.25 + 7, Y * 0.5, 3) - 0.5), ck = Math.abs(fbm(X * 1.1, Y * 2.2, 3) - 0.5); let b = 0.42 + 0.38 * d + 0.22 * (g - 0.5) + 0.16 * w * d + (S.lights ? 0 : 0.3); if (rd < 0.03) b += 0.35 * (1 - rd / 0.03);
              R = i1[0] * b + i0[0]; G = i1[1] * b + i0[1]; B = i1[2] * b + i0[2]; if (ck < 0.014) { R *= 0.45; G *= 0.52; B *= 0.7; } else if (ck < 0.024) { R *= 1.25; G *= 1.22; B *= 1.15; } K = 3; Z = 0.8;
            } else { mi[i] = r; K = 2; }
          }
          base[i * 3] = R; base[i * 3 + 1] = G; base[i * 3 + 2] = B; kind[i] = K; snow[i] = Z;
        }
      }
      return true;
    }
    function lights(t) {
      ax.setTransform(1, 0, 0, 1, 0, 0); ax.globalCompositeOperation = 'source-over'; ax.globalAlpha = 1; ax.fillStyle = '#000'; ax.fillRect(0, 0, cols, rows); ax.globalCompositeOperation = 'lighter';
      const zx = cols * 0.5, zy = -rows * 2.6, len0 = Math.max(rows, Math.min(cols * 0.55, rows * 2.4)), pulse = 0.85 + 0.15 * Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1), pic = strand();
      for (const rb of RIBBONS) {
        let len = 0, prev = rb.p(0, t); for (let j = 1; j <= 48; j++) { const p = rb.p(j / 48, t); len += Math.hypot((p[0] - prev[0]) * cols, (p[1] - prev[1]) * rows); prev = p; }
        const n = Math.ceil(len * 1.2);
        for (let j = 0; j < n; j++) {
          const s = j / n, p = rb.p(s, t), x = p[0] * cols, y = p[1] * rows; if (x < -20 || x > cols + 20) continue;
          const ray = vn(s * 85 + t * 0.5, rb.k * 10 + t * 0.25), br = rb.env(s) * (0.55 + 0.45 * vn(s * 4 + t * 0.05, rb.k * 3)) * (0.35 + 0.65 * ray * ray) * pulse; if (br < 0.02) continue;
          const sl = rb.len * len0 * (0.6 + 0.6 * vn(s * 32 - t * 0.3, rb.k * 20 + t * 0.15)), dl = Math.hypot(zx - x, zy - y), dx = (zx - x) / dl, dy = (zy - y) / dl, px = -dy, py = dx, w = rb.w;
          ax.globalAlpha = Math.min(1, rb.a * br * 3.75); ax.setTransform(px * w / SW, py * w / SW, -dx * sl / SH, -dy * sl / SH, x + dx * sl - px * w / 2, y + dy * sl - py * w / 2); ax.drawImage(pic, 0, 0);
        }
      }
      ax.setTransform(1, 0, 0, 1, 0, 0); for (const [c, x, from] of [[Bc, bx, A], [Cc, cx, Bc]]) { x.globalCompositeOperation = 'copy'; x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(from, 0, 0, c.width, c.height); }
      ax.imageSmoothingEnabled = true; ax.imageSmoothingQuality = 'high'; ax.globalAlpha = 0.5; ax.drawImage(Bc, 0, 0, cols, rows); ax.globalAlpha = 0.85; ax.drawImage(Cc, 0, 0, cols, rows); ax.globalAlpha = 1; ax.globalCompositeOperation = 'source-over'; return ax.getImageData(0, 0, cols, rows).data;
    }
    const now = new Float32Array(3), over = (i, c, r, t) => { // what is above the water, at a moment: the sky with its clouds, or a mountain
      const b = i * 3; now[0] = base[b]; now[1] = base[b + 1]; now[2] = base[b + 2]; const C = S.cloud; if (kind[i] || !C) return;
      const u = us[c], y = r / shore, heap = C[1], n = heap ? fbm(u * 4.2 + t * 0.012, y * 3.4 + 5, 4) : fbm(u * 1.5 + t * 0.008, y * 7.5 + 2, 4), at = heap ? sm(0.02, 0.3, y) * (1 - 0.5 * sm(0.75, 1, y)) : sm(0, 0.25, y), k = sm(0.6 - C[0] * 0.16, 0.74 - C[0] * 0.16, n) * at; if (k < 0.03) return;
      const lit = cl(heap ? (n - 0.5) * 5 + 0.75 - y * 0.35 : 0.35 + (n - 0.45) * 4), a = C[3], z = C[2]; for (let j = 0; j < 3; j++) now[j] = mix(now[j], mix(a[j], z[j], lit), k * 0.92);
    };
    let sky = null, lit = null, nth = 0;
    function frame(t) {
      if (!cols) return; if (S.lights && (!lit || lit.length !== cols * rows * 4 || !(nth++ % 3))) lit = lights(t); // they drift, so five times a second is plenty
      const d = S.lights ? lit : null, D = S.deep; sky = sky && sky.length === shore * cols * 3 ? sky : new Float32Array(shore * cols * 3);
      if (d) for (let c = 0; c < cols; c++) { const j = (ridge[c] * cols + c) * 4; for (let k = 0; k < 3; k++) tint[c * 3 + k] = d[j + k] * 0.32; }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, K = kind[i], b = i * 3; let R, G, B;
        if (K === 2) { // the water: what is above it, upside down and rippling
          const dd = (r - shore) / (rows - shore), rip = Math.round(Math.sin(r * 0.9 + us[c] * 7 + t * 0.9) * 1.4 * (1 + dd * 2) + Math.sin(r * 2.1 - t * 1.3) * 0.6), rr = Math.max(0, 2 * shore - r - Math.round(dd * rows * 0.45) - 1), cc = c + rip < 0 ? 0 : c + rip >= cols ? cols - 1 : c + rip, j = rr * cols + cc; R = sky[j * 3] * D[0] + 2; G = sky[j * 3 + 1] * D[1] + 3; B = sky[j * 3 + 2] * D[2] + 6;
          if (S.sun && Math.abs(c - S.sun[0] * cols) < 3 + dd * 12 && hash(c + Math.floor(t * 5) * 7, r * 3) > 0.72) { R = mix(R, 255, 0.6); G = mix(G, S.sun[2][1], 0.6); B = mix(B, S.sun[2][2], 0.6); }
        } else {
          if (r < shore) { over(i, c, r, t); R = now[0]; G = now[1]; B = now[2]; } else { R = base[b]; G = base[b + 1]; B = base[b + 2]; }
          if (d) if (K) { const s = K === 3 ? 0.9 : snow[i], k = c * 3; R += tint[k] * s; G += tint[k + 1] * s; B += tint[k + 2] * s; } else { const j = i * 4; R += d[j]; G += d[j + 1]; B += d[j + 2]; }
          if (r < shore) { sky[b] = R; sky[b + 1] = G; sky[b + 2] = B; }
        }
        const th = thr[i] * (K === 0 ? 40 : 30); out[i] = L[(q(R + th) << 10) | (q(G + th) << 5) | q(B + th)];
      }
      ctx.putImageData(img, 0, 0);
    }
    let raf = 0, last = 0, seen = true, held = false; const t0 = performance.now(), at = () => (calm.matches ? 40 : (performance.now() - t0) / 1000 + 40);
    const loop = (n) => { raf = 0; if (document.hidden || calm.matches || !seen || held) return; if (n - last >= 66) { last = n; frame(at()); } raf = requestAnimationFrame(loop); }, go = () => { if (!raf && !calm.matches && cols) raf = requestAnimationFrame(loop); };
    const redraw = () => { if (build()) { frame(at()); go(); } }; let rt = 0, was = ''; new ResizeObserver(() => { const k = el.clientWidth + ' ' + el.clientHeight; if (k === was) return; const first = !was; was = k; clearTimeout(rt); rt = setTimeout(redraw, first ? 0 : 120); }).observe(el);
    new IntersectionObserver((l) => { seen = l[0].isIntersecting; if (seen) go(); }).observe(el); document.addEventListener('visibilitychange', go); calm.addEventListener('change', redraw);
    return { set: (k) => { if (k === name) return; name = k; S = SKIES[k]; L = ink(k); redraw(); }, hold: (yes) => { held = yes; if (!yes) go(); } };
  };
})();
