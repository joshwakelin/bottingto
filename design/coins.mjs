// Draws the coins people can pay with: node design/coins.mjs -> add-funds/coins/btc.svg, ltc.svg and xmr.svg
//
// Each is the coin's own logo, in its own shape and colours (brand/icons-license.txt), and nothing about those is changed. Ours is only the
// light on it, which is the one on the platforms' tiles: from above, with a soft gloss over the top half and a little darker at the foot. White stays white.
// To take another coin: add it here, to LOGOS in add-funds/add-funds.js and to TAKEN in server/accounts/coins.js.
import { writeFileSync } from 'node:fs';

// what is painted, from the back to the front, on a disc 24 wide. The first is the disc itself
const DISC = 'M12 0a12 12 0 1 0 0 24 12 12 0 0 0 0-24z';
const COINS = {
  btc: [['#f7931a', DISC], ['#fff', 'M17.392 10.515c.236-1.572-.962-2.417-2.599-2.981l.531-2.13-1.296-.323-.517 2.074c-.341-.085-.69-.165-1.039-.244l.521-2.087L11.697 4.5l-.531 2.129c-.282-.064-.56-.128-.828-.195l.002-.007-1.788-.446-.345 1.385s.962.22.942.234c.525.131.62.479.604.754l-.605 2.427c.036.009.083.022.135.043l-.137-.034-.848 3.399c-.064.159-.227.398-.594.307.013.019-.942-.235-.942-.235l-.644 1.484 1.688.421c.313.079.621.161.923.239l-.536 2.154 1.295.322.531-2.13c.354.096.698.184 1.034.268l-.53 2.121 1.296.323.537-2.15c2.211.419 3.873.25 4.573-1.75.564-1.61-.028-2.538-1.191-3.144.847-.195 1.485-.752 1.655-1.904zm-2.962 4.154c-.4 1.61-3.111.74-3.99.521l.712-2.854c.879.22 3.697.654 3.278 2.333zm.401-4.177c-.365 1.465-2.621.72-3.353.538l.645-2.588c.732.183 3.089.523 2.708 2.05z']],
  ltc: [['#345d9d', DISC], ['#fff', 'M11.738 3.678h2.584a.343.343 0 0 1 .33.435l-2.031 6.918 1.906-.582-.408 1.385-1.924.56-1.248 4.213h6.676a.343.343 0 0 1 .328.438l-.582 2a.459.459 0 0 1-.44.33H6.732l1.723-5.822-1.906.58.42-1.361 1.91-.58 2.422-8.18a.456.456 0 0 1 .437-.334z']],
  // the M is the white of the disc, showing between the two halves
  xmr: [['#fff', 'M12 .15a11.85 11.85 0 1 0 0 23.7 11.85 11.85 0 0 0 0-23.7z'], ['#f60', 'M12 0C5.365 0 0 5.373 0 12.015c0 1.335.228 2.607.618 3.81h3.577V5.729L12 13.545l7.805-7.815v10.095h3.577c.389-1.203.618-2.475.618-3.81C24 5.375 18.635 0 12 0z'], ['#4c4c4c', 'M10.212 15.307l-3.417-3.421v6.351H1.758C3.87 21.689 7.678 24 12 24s8.162-2.311 10.245-5.764h-5.04v-6.351l-3.386 3.421-1.788 1.79-1.814-1.79z']]
};

const draw = (parts) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
<defs>
<linearGradient id="gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset="1" stop-color="#fff" stop-opacity=".04"/></linearGradient>
<linearGradient id="foot" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="24"><stop offset=".5" stop-opacity="0"/><stop offset="1" stop-opacity=".2"/></linearGradient>
</defs>
${parts.map(([c, d]) => `<path fill="${c}" d="${d}"/>${c === '#fff' ? '' : `<path fill="url(#foot)" d="${d}"/>`}`).join('\n')}
<path fill="url(#gloss)" d="M12 .5c5.5 0 10.1 3.7 11.2 8.7-2.7 2.1-6.7 3.1-11.2 3.1S3.500 11.300.8 9.200C1.900 4.200 6.500.5 12 .5z"/>
<circle cx="12" cy="12" r="11.75" fill="none" stroke="#000" stroke-opacity=".14" stroke-width=".5"/>
</svg>
`;
for (const [id, parts] of Object.entries(COINS)) writeFileSync(new URL(`../add-funds/coins/${id}.svg`, import.meta.url), draw(parts));
