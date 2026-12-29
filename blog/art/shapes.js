// The pictures a scene is drawn in. One cell is 3 screen pixels, as on the homepage. All of them come from the
// same scene: only the crop moves, so the subject stands clear of the title in each.
// `frame` is for scenes with a landscape, in metres; `near` for built places: where the middle is, how many cells half its height is (small
// pictures step closer, so that what is in them stays crisp, except where a place has to be seen `whole`), which cells on the left stay dark for the title, and how dark a night scene gets under the menu. `stage`: the part of the picture that a staged scene (stage.js) fills: from the left, to
// the right, from the top, to the bottom.
export const CELL = 3, frameOf = (scene, s) => (scene.studio ? s.near : s.frame);
export const SHAPES = {
  hero: { w: 640, h: 220, frame: { x: 0.64, y: 0.655, unit: 216 }, near: { x: 0.6375, y: 0.53, half: 102, whole: 102, quiet: [90, 290], menu: 0.35, stage: [0.43, 0.86, 0.13, 0.86] } },  // top of the post and the lead story: subject right, title left
  tall: { w: 240, h: 210, frame: { x: 0.5, y: 0.735, unit: 142 }, near: { x: 0.56, y: 0.6, half: 84, whole: 66, stage: [0.08, 0.95, 0.42, 0.9] } },   // the same on a phone: subject low, title in the sky above it
  card: { w: 200, h: 105, frame: { x: 0.70, y: 0.655, unit: 106 }, near: { x: 0.725, y: 0.56, half: 76, whole: 50, quiet: [20, 95], stage: [0.44, 0.98, 0.12, 0.93] } },    // the smaller stories
  share: { w: 400, h: 210, frame: { x: 0.70, y: 0.655, unit: 208 }, near: { x: 0.72, y: 0.54, half: 116, whole: 104, quiet: [50, 210], stage: [0.44, 0.97, 0.1, 0.93] } },   // 1200 x 630, for links shared elsewhere, title drawn in
  inline: { w: 240, h: 124, frame: { x: 0.5, y: 0.655, unit: 124 }, near: { x: 0.56, y: 0.52, half: 80, whole: 58, stage: [0.06, 0.94, 0.1, 0.92] } },  // a scene inside a post
};
// A phone shows a little over half of a card's width. That is the middle, where nearly every place already fills it. These have what they
// are about further right, so their right side is shown instead.
const FAR = new Set(['world', 'stage']); export const far = (scene) => !!scene && FAR.has(scene.studio);
// where the title sits in each shape, as fractions: used to measure what is behind it
const BEHIND = { hero: [0.16, 0.2, 0.52, 0.52], card: [0.05, 0.05, 0.6, 0.5], share: [0.04, 0.08, 0.62, 0.6] };

// White letters go over the picture, on open sky. Where a sky is too bright for them, `shade` is how much dark they need behind them
// on the left, and `top` the same for phones, where the title sits above the subject. Both are measured from the picture itself: 4.5 to
// 1 where small print goes over it too, 3 to 1 on a card, which only has its large title there.
// `small` is for a card on a phone, which shows a part of its picture (the middle, or the right for `far` ones) with the title across the top. Over the map's
// small lamps the letters need them dimmer still: bright dots behind words are hard to read past, whatever the contrast.
// On a phone the words lie over the busiest part, so both ask for more than the least that can be read.
const OVER = [0.1, 0.14, 0.9, 0.46], NARROW = [0.3, 0.07, 0.68, 0.36], RIGHT = [0.42, 0.07, 0.92, 0.36];
export function tone(pics, scene) {
  const need = (r, b, lim = 0.183) => { const P = r.palette.map((c) => { const f = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }), A = []; for (let y = (b[1] * r.h) | 0; y < b[3] * r.h; y += 2) for (let x = (b[0] * r.w) | 0; x < b[2] * r.w; x += 2) A.push(P[r.index[y * r.w + x]]); A.sort((p, q) => p - q); const t = A[(A.length * 0.9) | 0]; return t <= lim ? 0 : Math.min(0.62, 1 - (lim / t) ** (1 / 2.2)); };
  const two = (v) => Math.round(v * 100) / 100, sides = Object.keys(BEHIND).filter((k) => pics[k]).map((k) => need(pics[k], BEHIND[k], k === 'card' ? 0.3 : undefined)), out = { shade: two(Math.max(0, ...sides)) };
  if (pics.tall) out.top = two(need(pics.tall, OVER, 0.13)); if (pics.card) out.small = two(need(pics.card, ...(far(scene) ? [RIGHT, 0.055] : [NARROW, 0.13]))); return out;
}
