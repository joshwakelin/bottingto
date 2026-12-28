// Draws the coins people can pay with: node design/coins.mjs -> add-funds/coins/btc.svg, ltc.svg and xmr.svg
//
// The symbols are the coins' own (brand/icons-license.txt). The rest is the site's finish, the one on the platforms' tiles and the flags:
// light from above, a gloss over the top half, darker towards the edge. A coin also has a rim, and its symbol is a little plumper, with
// round corners, like the site's glyphs. To take another coin: add it here, to LOGOS in add-funds/add-funds.js and to TAKEN in
// server/accounts/coins.js.
import { writeFileSync } from 'node:fs';

const COINS = {
  btc: { top: '#ffb24d', at: '#f7931a', foot: '#d9730a', fat: 0.55, box: 32, d: 'M23.189 14.02c.314-2.096-1.283-3.223-3.465-3.975l.708-2.84-1.728-.43-.69 2.765c-.454-.114-.92-.22-1.385-.326l.695-2.783L15.596 6l-.708 2.839c-.376-.086-.746-.17-1.104-.26l.002-.009-2.384-.595-.46 1.846s1.283.294 1.256.312c.7.175.826.638.805 1.006l-.806 3.235c.048.012.11.03.18.057l-.183-.045-1.13 4.532c-.086.212-.303.531-.793.41.018.025-1.256-.313-1.256-.313l-.858 1.978 2.25.561c.418.105.828.215 1.231.318l-.715 2.872 1.727.43.708-2.84c.472.127.93.245 1.378.357l-.706 2.828 1.728.43.715-2.866c2.948.558 5.164.333 6.097-2.333.752-2.146-.037-3.385-1.588-4.192 1.13-.26 1.98-1.003 2.207-2.538zm-3.95 5.538c-.533 2.147-4.148.986-5.32.695l.95-3.805c1.172.293 4.929.872 4.37 3.11zm.535-5.569c-.487 1.953-3.495.96-4.47.717l.86-3.45c.975.243 4.118.696 3.61 2.733z' },
  ltc: { top: '#6f9ae0', at: '#345d9d', foot: '#1f3f75', fat: 0.7, box: 24, size: 0.86, d: 'M6.43 15.21 5 15.77 5.69 13l1.44-.58L9.21 4h5.13l-1.52 6.2 1.41-.57-.68 2.74-1.42.58-.85 3.621H19L18.13 20H5.25z' },
  xmr: { top: '#ff9547', at: '#ff6600', foot: '#d14a00', fat: 0.35, box: 32, size: 0.92, d: 'M15.97 5.235c5.985 0 10.825 4.84 10.825 10.824a11.07 11.07 0 01-.558 3.432h-3.226v-9.094l-7.04 7.04-7.04-7.04v9.094H5.704a11.07 11.07 0 01-.557-3.432c0-5.984 4.84-10.824 10.824-10.824zM14.358 19.02L16 20.635l1.613-1.614 3.051-3.08v5.72h4.547a10.806 10.806 0 01-9.24 5.192c-3.902 0-7.334-2.082-9.24-5.192h4.546v-5.72l3.08 3.08z' }
};

const draw = ({ top, at, foot, fat, box, size = 1, d }) => {
  const k = 64 / box * size, off = +(32 - 32 * size).toFixed(2), put = (y) => `transform="translate(${off} ${+(off + y).toFixed(2)}) scale(${+k.toFixed(4)})"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs>
<linearGradient id="face" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".5" stop-color="${at}"/><stop offset="1" stop-color="${foot}"/></linearGradient>
<radialGradient id="edge" cx=".5" cy=".38" r=".66"><stop offset=".62" stop-opacity="0"/><stop offset="1" stop-opacity=".3"/></radialGradient>
<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".62"/><stop offset=".8" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>
<circle cx="32" cy="32" r="32" fill="url(#face)"/><circle cx="32" cy="32" r="32" fill="url(#edge)"/>
<circle cx="32" cy="33" r="27.6" fill="none" stroke="#000" stroke-opacity=".16" stroke-width="2"/><circle cx="32" cy="32" r="27.6" fill="none" stroke="#fff" stroke-opacity=".34" stroke-width="2"/>
<path ${put(2)} fill="#000" fill-opacity=".26" stroke="#000" stroke-opacity=".26" stroke-width="${fat}" stroke-linejoin="round" d="${d}"/>
<path ${put(0)} fill="#fff" stroke="#fff" stroke-width="${fat}" stroke-linejoin="round" d="${d}"/>
<path d="M32 1.6c14.6 0 26.8 9.6 29 22.6-6.8 6.4-17.2 9.2-29 9.2S9.8 30.6 3 24.2C5.2 11.2 17.4 1.6 32 1.6z" fill="url(#gloss)"/>
<circle cx="32" cy="32" r="31.4" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1.2"/>
</svg>
`;
};
for (const [id, c] of Object.entries(COINS)) writeFileSync(new URL(`../add-funds/coins/${id}.svg`, import.meta.url), draw(c));
