// The pictures a scene is drawn in. One cell is 3 screen pixels, as on the homepage. All of them come from the
// same scene: only the crop moves, so the subject stands clear of the title in each.
export const CELL = 3;
export const SHAPES = {
  hero: { w: 640, h: 220, frame: { x: 0.64, y: 0.655, unit: 216 } },  // top of the post and the lead story: subject right, title left
  tall: { w: 240, h: 210, frame: { x: 0.5, y: 0.735, unit: 142 } },   // the same on a phone: subject low, title in the sky above it
  card: { w: 200, h: 105, frame: { x: 0.70, y: 0.655, unit: 106 } },    // the smaller stories
  share: { w: 400, h: 210, frame: { x: 0.70, y: 0.655, unit: 208 } },   // 1200 x 630, for links shared elsewhere, title drawn in
  inline: { w: 240, h: 124, frame: { x: 0.5, y: 0.655, unit: 124 } },  // a scene inside a post
};
// where the title sits in each shape, as fractions: used to measure what is behind it
const BEHIND = { hero: [0.16, 0.2, 0.52, 0.52], card: [0.05, 0.05, 0.6, 0.5], share: [0.04, 0.08, 0.62, 0.6] };

// White letters go over the picture, on open sky. Where a sky is too bright for them, `shade` is how much dark they need behind them
// on the left, and `top` the same for phones, where the title sits above the subject. Both are measured from the picture itself: 4.5 to
// 1 where small print goes over it too, 3 to 1 on a card, which only has its large title there.
const OVER = [0.1, 0.14, 0.9, 0.46];
export function tone(pics) {
  const need = (r, b, lim = 0.183) => { const P = r.palette.map((c) => { const f = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }), A = []; for (let y = (b[1] * r.h) | 0; y < b[3] * r.h; y += 2) for (let x = (b[0] * r.w) | 0; x < b[2] * r.w; x += 2) A.push(P[r.index[y * r.w + x]]); A.sort((p, q) => p - q); const t = A[(A.length * 0.9) | 0]; return t <= lim ? 0 : Math.min(0.62, 1 - (lim / t) ** (1 / 2.2)); };
  const two = (v) => Math.round(v * 100) / 100, sides = Object.keys(BEHIND).filter((k) => pics[k]).map((k) => need(pics[k], BEHIND[k], k === 'card' ? 0.3 : undefined)), out = { shade: two(Math.max(0, ...sides)) };
  if (pics.tall) out.top = two(need(pics.tall, OVER)); return out;
}
