// Chooses what a cover shows close up. closeUp(title, { seed, avoid, details }) gives a small scene for studio.js to paint:
// { studio: 'bell', rig: 'sun', seed, flip, paint, mark: 'bell/sun/right', idea, alt }
import { PROPS } from './props.js';
export const THINGS = Object.keys(PROPS), LIGHTS = { steel: 'on dark riveted steel, one hard lamp', mat: 'on a black mat ruled in fine lines', neon: 'in blue and pink light', sun: 'on a painted wall, in low sun through a window', sky: 'against a deep blue sky with white clouds', dusk: 'against the sun going down over the sea', space: 'in orbit, among the stars' };
const AFTER = { steel: ' on dark steel', mat: ' on a black mat', neon: ' in blue and pink light', sun: ' in the sun from a window', sky: ' under a blue sky', dusk: ' at sunset', space: '' };
const SAID = { sun: 'sun sunny sunlit sunlight window morning bright wall', sky: 'sky day daytime clouds cloud blue-sky outside outdoors', dusk: 'sunset dusk evening sundown sea', neon: 'neon purple violet pink magenta night glow glowing discord', steel: 'steel metal dark industrial iron', mat: 'mat table black studio minimal', space: 'space stars orbit' };
const PAINT = { red: '#c5301f', blue: '#2f62a8', yellow: '#e2a92c', green: '#3d8a4f', teal: '#2c7d74', orange: '#d9702a', white: '#e7e2d6', black: '#22242c', pink: '#d9688f', purple: '#6a4aa8', grey: '#8d949c', gray: '#8d949c', gold: '#d8a12f', cream: '#efe5cf' };
const words = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/).filter(Boolean), sets = new Map(), list = (s) => { let m = sets.get(s); if (!m) sets.set(s, (m = new Map(s.split(' ').map((w, i) => [w, i])))); return m; };
// a word that could mean several things counts for less of each, and one that is in half of all titles for very little
const PLAIN = new Set('new how guide first getting get started start what where which way move moves next time today day days year years hour under look see say tell tips plan plans page view app open learned learn free ask keep kept big large together between find field setup set custom next future support better bring basics now use using update updates'.split(' '));
const shared = new Map(); for (const k of THINGS) for (const w of new Set(PROPS[k].words.split(' '))) shared.set(w, (shared.get(w) || 0) + 1);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
export const rankThings = (title) => { const W = words(title), R = {}; for (const k of THINGS) { const L = list(PROPS[k].words); let n = 0; W.forEach((w, i) => { const at = L.get(w); if (at !== undefined) n += ((at < 12 ? 1.5 : 1) + 0.04 * Math.max(0, 5 - i)) / Math.sqrt(shared.get(w)) * (PLAIN.has(w) ? 0.3 : 1); }); R[k] = n; } return R; };
// what a writer's own words name: a thing, a light, a colour. `known` are the words this understood
export function asked(details) {
  const W = words(details), known = new Set(), hit = (w, s) => { const L = list(s), one = w.replace(/s$/, ''); return L.has(w) || L.has(one); }; let thing = null, light = null, paint = null;
  for (const w of W) { const k = THINGS.find((q) => hit(w, PROPS[q].names)); if (k) { known.add(w); thing = thing || k; } const l = Object.keys(SAID).find((q) => hit(w, SAID[q])); if (l) { known.add(w); light = light || l; } if (PAINT[w]) { known.add(w); paint = paint || PAINT[w]; } } return { thing, light, paint, known };
}
export function closeUp(title, { seed = 1, avoid = [], details = '' } = {}) {
  const say = asked(details), rank = rankThings(title), used = avoid.map((m) => String(m).split('/')), best = Math.max(...Object.values(rank)); let top = null, most = -1e9;
  for (const k of THINGS) {
    if (say.thing && k !== say.thing) continue; const p = PROPS[k], rigs = say.light && p.rigs.includes(say.light) ? [say.light] : p.rigs;
    rigs.forEach((rig, i) => { for (const side of p.look.turn ? ['right', 'left'] : ['right']) {
      // what the title says comes first; then not what the last covers were, neither the thing nor its light
      let v = (say.light && rig !== say.light ? -3 : 0) + rank[k] * 1.6 - i * 0.16 - (side === 'left' ? 0.12 : 0) + 0.3 * hash(`${title}|${k}|${rig}|${side}|${seed}`) + (best ? 0 : 0.9 * hash(`${title}|${k}`)); used.forEach(([t, r, s], n) => { if (t === k) v -= (r !== rig ? 1.5 : s === side ? 2.6 : 2.2) * (n < 9 ? 1 : 0.6); if (r === rig) v -= 0.62 * Math.max(0, 1 - n / 3.5); }); if (v > most) { most = v; top = [k, rig, side]; } } });
  }
  return scene(...top, { title, seed, paint: say.paint });
}
export function scene(thing, rig, side, { title = '', seed = 1, paint = null, idea = '' } = {}) {
  const p = PROPS[thing], say = p.say[0].toUpperCase() + p.say.slice(1); if (!p.rigs.includes(rig)) rig = p.rigs[0];
  return { studio: thing, rig, seed: 1 + Math.floor(hash(`${title}#${seed}`) * 997), ...(side === 'left' && p.look.turn ? { flip: true } : {}), ...(paint ? { paint } : {}), mark: `${thing}/${rig}/${side === 'left' && p.look.turn ? 'left' : 'right'}`, idea: idea || say, alt: `Pixel art of ${p.say}${AFTER[rig]}` };
}
