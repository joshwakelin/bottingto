// The landscape painter with the same five functions studio.js has.
import { prepare as ready, view } from './engine.js'; import { buffers, trace, develop } from './painter.js'; import { build } from './things.js'; import { reel as roll } from './motion.js';
export { view, buffers, trace, develop }; export const prepare = (scene) => ready(scene, build), reel = (W, V, B, palette) => roll(W, V, B, palette, build);
