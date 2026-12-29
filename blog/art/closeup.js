// Chooses which place a cover shows. closeUp(title, { seed, avoid, details }) gives a small scene for studio.js to paint:
// { studio: 'exchange', rig: 'steel', seed, flip, mark: 'exchange/steel/right', idea, alt }
import { PROPS } from './places.js';
export const THINGS = Object.keys(PROPS), LIGHTS = { steel: 'one hard white lamp on dark riveted steel', lamp: 'a warm lamp', night: 'cold blue night light', mat: 'white light on a black floor ruled in fine lines', neon: 'blue and pink light on a polished floor' };
const AFTER = { steel: ', lit by one hard lamp', lamp: ', in warm lamplight', night: '', mat: ', on a black floor', neon: ', in blue and pink light' };
const SAID = { lamp: 'warm lamplight amber cosy orange evening', night: 'night blue cold moonlight midnight', neon: 'neon purple violet pink magenta', steel: 'steel metal dark grey gray white bright', mat: 'black floor' };
const words = (t) => String(t || '').toLowerCase().replace(/[’']/g, '').split(/[^a-z0-9-]+/).filter(Boolean), sets = new Map(), list = (s) => { let m = sets.get(s); if (!m) sets.set(s, (m = new Map(s.split(' ').map((w, i) => [w, i])))); return m; };
// a word that could mean several things counts for less of each, and one that is in half of all titles for very little
const PLAIN = new Set('new how guide first getting get started start what where which way move moves next time today day days year years hour under look see say tell tips plan plans page view app open learned learn free ask keep kept big large together between find field setup set custom next future support better bring basics now use using update updates we our us who why try again make made making better improve behind without every each more most'.split(' '));
const shared = new Map(); for (const k of THINGS) for (const w of new Set(PROPS[k].words.split(' '))) shared.set(w, (shared.get(w) || 0) + 1);
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822519); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
export const rankThings = (title) => { const W = words(title), R = {}; for (const k of THINGS) { const L = list(PROPS[k].words); let n = 0; W.forEach((w, i) => { const at = L.get(w); if (at !== undefined) n += ((at < 12 ? 1.5 : 1) + 0.04 * Math.max(0, 5 - i)) / Math.sqrt(shared.get(w)) * (PLAIN.has(w) ? 0.3 : 1); }); R[k] = n; } return R; };
// what a writer's own words name: a place and a light. `known` are the words this understood
export function asked(details) {
  const W = words(details), known = new Set(), hit = (w, s) => { const L = list(s), one = w.replace(/s$/, ''); return L.has(w) || L.has(one); }; let thing = null, light = null;
  for (const w of W) { const k = THINGS.find((q) => hit(w, PROPS[q].names)); if (k) { known.add(w); thing = thing || k; } const l = Object.keys(SAID).find((q) => hit(w, SAID[q])); if (l) { known.add(w); light = light || l; } } return { thing, light, known };
}
export function closeUp(title, { seed = 1, avoid = [], details = '' } = {}) {
  const say = asked(details), rank = rankThings(title), used = avoid.map((m) => String(m).split('/')), best = Math.max(...Object.values(rank)); let top = null, most = -1e9;
  for (const k of THINGS) {
    if (say.thing && k !== say.thing) continue; const p = PROPS[k], rigs = say.light && p.rigs.includes(say.light) ? [say.light] : p.rigs;
    rigs.forEach((rig, i) => { for (const side of p.look.turn ? ['right', 'left'] : ['right']) {
      // what the title says comes first; then not what the last covers were, neither the thing nor its light
      let v = (say.light && rig !== say.light ? -3 : 0) + rank[k] * 1.6 - i * 0.16 - (side === 'left' ? 0.12 : 0) + 0.3 * hash(`${title}|${k}|${rig}|${side}|${seed}`) + (best ? 0 : 0.9 * hash(`${title}|${k}`)); used.forEach(([t, r, s], n) => { if (t === k) v -= (r !== rig ? 1.5 : s === side ? 2.6 : 2.2) * (n < 9 ? 1 : 0.6); if (r === rig) v -= 0.62 * Math.max(0, 1 - n / 3.5); }); if (v > most) { most = v; top = [k, rig, side]; } } });
  }
  return scene(...top, { title, seed });
}
export function scene(thing, rig, side, { title = '', seed = 1, idea = '' } = {}) {
  const p = PROPS[thing], say = p.say[0].toUpperCase() + p.say.slice(1); if (!p.rigs.includes(rig)) rig = p.rigs[0];
  return { studio: thing, rig, seed: 1 + Math.floor(hash(`${title}#${seed}`) * 997), ...(side === 'left' && p.look.turn ? { flip: true } : {}), mark: `${thing}/${rig}/${side === 'left' && p.look.turn ? 'left' : 'right'}`, idea: idea || say, alt: `Pixel art of ${p.say}${AFTER[rig]}` };
}
