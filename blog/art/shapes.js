// The pictures a scene is drawn in. One cell is 3 screen pixels, as on the homepage. All of them come from the
// same scene: only the crop moves, so the subject stands clear of the title in each.
export const CELL = 3;
export const SHAPES = {
  hero: { w: 640, h: 190, frame: { x: 0.6375, y: 0.62, unit: 158 } },  // top of the post and the lead story: subject right, title left
  tall: { w: 240, h: 190, frame: { x: 0.5, y: 0.70, unit: 104 } },   // the same on a phone: subject low, title in the sky above it
  card: { w: 200, h: 105, frame: { x: 0.70, y: 0.62, unit: 88 } },    // the smaller stories
  share: { w: 400, h: 210, frame: { x: 0.72, y: 0.62, unit: 172 } },   // 1200 x 630, for links shared elsewhere, title drawn in
  inline: { w: 240, h: 124, frame: { x: 0.5, y: 0.62, unit: 98 } },  // a scene inside a post
};
// where the title sits in each shape, as fractions: used to measure what is behind it
const BEHIND = { hero: [0.19, 0.1, 0.56, 0.86], card: [0.02, 0.06, 0.56, 0.7], share: [0.03, 0.08, 0.6, 0.8] };

// White letters go over the picture. `shade` is how much dark they need behind them on the left to read at 4.5 to 1, and
// `top` the same for phones, where the title sits above the subject. Both are measured from the picture itself.
const OVER = [0.2, 0.1, 0.8, 0.5];
export function tone(pics) {
  const need = (r, b) => { const P = r.palette.map((c) => { const f = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }), A = []; for (let y = (b[1] * r.h) | 0; y < b[3] * r.h; y += 2) for (let x = (b[0] * r.w) | 0; x < b[2] * r.w; x += 2) A.push(P[r.index[y * r.w + x]]); A.sort((p, q) => p - q); const t = A[(A.length * 0.9) | 0]; return t <= 0.183 ? 0 : Math.min(0.62, 1 - (0.183 / t) ** (1 / 2.2)); };
  const two = (v) => Math.round(v * 100) / 100, sides = Object.keys(BEHIND).filter((k) => pics[k]).map((k) => need(pics[k], BEHIND[k])), out = { shade: two(Math.max(0, ...sides)) };
  if (pics.tall) out.top = two(need(pics.tall, OVER)); return out;
}
