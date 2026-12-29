// Builds /blog/mail/, the page the links in our emails open, and draws its picture while covers are on:   node blog/mail/make.mjs
import { writeFileSync } from 'node:fs'; import { mailPage, MAIL, COVERS } from '../pages.js';
const at = (f) => new URL(f, import.meta.url); writeFileSync(at('index.html'), mailPage()); console.log('blog/mail/index.html');
if (COVERS) { const { files } = await (await import('../art/node.mjs')).pictures(MAIL, ['hero', 'tall']); for (const n in files) writeFileSync(at(`${n}.png`), files[n]); }
