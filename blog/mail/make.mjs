// Builds /blog/mail/, the page the links in our emails open, and draws its picture:   node blog/mail/make.mjs
import { writeFileSync } from 'node:fs'; import { mailPage, MAIL } from '../pages.js'; import { pictures } from '../art/node.mjs';
const at = (f) => new URL(f, import.meta.url), { files } = await pictures(MAIL, ['hero', 'tall']);
writeFileSync(at('index.html'), mailPage()); for (const n in files) writeFileSync(at(`${n}.png`), files[n]); console.log('blog/mail/index.html');
