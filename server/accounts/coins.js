// Amounts of a coin, as the text they arrive in. Numbers here have up to 18 places after the point, which a JavaScript
// number would round, so they are kept as whole numbers of the smallest part.
const PLACES = 18n, ONE = 10n ** PLACES;
export const coin = (s) => {
  const m = /^(-?)(\d{1,30})(?:\.(\d*))?$/.exec(String(s ?? '').trim()); if (!m) throw new Error('not an amount: ' + String(s).slice(0, 40));
  const v = BigInt(m[2]) * ONE + BigInt((m[3] || '').slice(0, 18).padEnd(18, '0')); return m[1] ? -v : v;
};
export const plain = (v) => { const s = (v < 0n ? -v : v).toString().padStart(19, '0'), t = `${s.slice(0, -18)}.${s.slice(-18)}`.replace(/\.?0+$/, ''); return (v < 0n ? '-' : '') + (t || '0'); };
// What so much of a coin is worth at a rate in dollars, in whole cents. What doesn't make a cent isn't counted.
export const worth = (v, rate) => Number((v * rate * 100n) / (ONE * ONE));

// The coins we take, in the order the page shows them. One that is on in BTCPay but not here isn't offered. Each has a logo on the page
// (design/coins.mjs), so a new one needs that too.
export const TAKEN = ['BTC', 'LTC', 'XMR'];
const NAMES = { BTC: 'Bitcoin', LTC: 'Litecoin', XMR: 'Monero', DOGE: 'Dogecoin', DASH: 'Dash', BCH: 'Bitcoin Cash', ETH: 'Ethereum', SOL: 'Solana', TRX: 'TRON', USDT: 'USDT', USDC: 'USDC' };
const NETS = { CHAIN: null, LN: 'Lightning', TRON: 'Tron', TRC20: 'Tron', ETH: 'Ethereum', ERC20: 'Ethereum', SOL: 'Solana', POLYGON: 'Polygon' };
export const coinName = (code) => NAMES[code] || code;
export const netName = (kind) => (Object.hasOwn(NETS, kind) ? NETS[kind] : kind);
// An address to open in a wallet. The page makes it a link, so nothing that a browser would run or fetch may pass.
export const wallet = (uri) => (typeof uri === 'string' && uri.length <= 2000 && /^[a-z][a-z0-9+.-]{1,20}:[\x21-\x7e]+$/i.test(uri) && !/^(javascript|data|vbscript|https?|file|blob|about|filesystem|view-source):/i.test(uri) ? uri : null);
