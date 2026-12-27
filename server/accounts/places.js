// Where accounts are: how many in each country and city, and lists in the order of the places' names.
import { CODES, nameOf } from './countries.js';

// Where cities are, for the small map beside each. A latitude and longitude to a tenth of a degree, which is the city and not
// anybody's street: { 'us\nAustin': [30.3, -97.7] }
export const pointsOf = async (q, rows) => { const cc = [...new Set(rows.map((r) => r.cc).filter(Boolean))], near = (x) => Math.round(x * 10) / 10; return Object.fromEntries((cc.length ? await q('SELECT country_code, city, lat, lon FROM city_points WHERE country_code = ANY($1)', [cc]) : []).map((r) => [r.country_code + '\n' + r.city, [near(r.lat), near(r.lon)]])); };
// The points in an uploaded file: the middle one of what it says of each city
export const pointsIn = (lines) => {
  const all = new Map(), mid = (l) => l.sort((a, b) => a - b)[Math.floor((l.length - 1) / 2)], num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && /^-?\d{1,3}(\.\d+)?$/.test(v.trim()) ? Number(v) : NaN);
  for (const { is } of lines) { const lat = num(is.extra?.lat), lon = num(is.extra?.lon); if (!is.country_code || !is.city || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || (!lat && !lon)) continue; const k = is.country_code + '\n' + is.city; if (!all.has(k)) all.set(k, { cc: is.country_code, city: is.city, lat: [], lon: [] }); all.get(k).lat.push(lat); all.get(k).lon.push(lon); }
  return [...all.values()].map((x) => ({ ...x, lat: mid(x.lat), lon: mid(x.lon) }));
};

// [{ cc, city, n }] as the pages show it, the places with the most first: [{ code, name, n, cities: [{ name, n, at }] }]. An
// account whose place isn't known is in the total and in no place, and a city we have no point for has no `at`.
export const tree = (rows, points = {}) => {
  const all = new Map();
  for (const { cc, city, n } of rows) {
    if (!cc) continue; if (!all.has(cc)) all.set(cc, { code: cc, name: nameOf(cc), n: 0, cities: new Map() });
    const c = all.get(cc); c.n += n; if (city) c.cities.set(city, (c.cities.get(city) || 0) + n);
  }
  const most = (a, b) => b.n - a.n || a.name.localeCompare(b.name);
  return [...all.values()].map((c) => ({ ...c, cities: [...c.cities].map(([name, n]) => ({ name, n, ...(Object.hasOwn(points, c.code + '\n' + name) ? { at: points[c.code + '\n' + name] } : {}) })).sort(most) })).sort(most);
};
// Which place an address asks for. No city without its country: there is a Paris in Texas
export const placeIn = (sp) => { const cc = (sp.get('country') || '').toLowerCase(), city = (sp.get('city') || '').slice(0, 80); return /^[a-z]{2}$/.test(cc) ? { cc, city: city || null } : { cc: null, city: null }; };
// For ORDER BY: countries by their names, then cities, and the ones with no place last. `p` is the parameter that holds CODES
export const byPlace = (p) => `array_position($${p}::text[], a.country_code::text) NULLS LAST, a.country_code NULLS LAST, a.city NULLS LAST, a.num DESC`;
export { CODES };

const at = (r) => [r.cc ? 0 : 1, r.cc ? nameOf(r.cc) : '', r.city ? 0 : 1, r.city || ''];
export const along = (a, b) => { const x = at(a), y = at(b); return x[0] - y[0] || x[1].localeCompare(y[1]) || x[2] - y[2] || x[3].localeCompare(y[3]) || a.purpose.localeCompare(b.purpose) || a.status.localeCompare(b.status); };

// One page of a pool of millions, for a place or in the order of places. Counting to the page would read everything before it,
// so it is worked out from how many there are in each place which places are on it, and each gives its own few.
export function pools(db) {
  const seen = new Map();
  // A count that took long is good for a minute; a quick one is made again each time
  const counts = async (platform, states, purposes) => {
    const key = [platform, states, purposes].join('|'), had = seen.get(key); if (had && had.until > Date.now()) return had.rows;
    const t = Date.now(), rows = await db.q('SELECT status, purpose, country_code AS cc, city, count(*)::int AS n FROM accounts WHERE platform = $1 AND status = ANY($2) AND purpose = ANY($3) GROUP BY 1, 2, 3, 4', [platform, states, purposes]);
    if (Date.now() - t > 150) seen.set(key, { rows, until: Date.now() + 60_000 }); else seen.delete(key);
    return rows;
  };
  // each part: { status, purpose, cc, city, skip, take }. `sort` is 'place', 'oldest' or anything else for the newest first; `after` is the number to go on from
  const page = (platform, parts, { sort, skip = 0, take, after = null }) => {
    const args = [platform], p = (v) => '$' + args.push(v), up = sort === 'oldest' ? 'ASC' : 'DESC';
    // a country of hundreds of cities is quicker read as one
    if (sort !== 'place' && parts.length > 200) return db.q(`SELECT a.num::text AS num FROM accounts a WHERE platform = $1 AND status = ANY(${p([...new Set(parts.map((x) => x.status))])}) AND purpose = ANY(${p([...new Set(parts.map((x) => x.purpose))])}) AND country_code = ${p(parts[0].cc)}${after ? ` AND num ${up === 'ASC' ? '>' : '<'} ${p(after)}` : ''} ORDER BY a.num ${up} LIMIT ${take} OFFSET ${skip}`, args).then((r) => r.map((x) => x.num));
    const sql = parts.map((x, i) => `(SELECT num, ${i} AS part FROM accounts WHERE platform = $1 AND status = '${x.status}' AND purpose = '${x.purpose}' AND country_code ${x.cc ? '= ' + p(x.cc) : 'IS NULL'} AND city ${x.city ? '= ' + p(x.city) : 'IS NULL'}${after ? ` AND num ${up === 'ASC' ? '>' : '<'} ${p(after)}` : ''} ORDER BY num ${up} LIMIT ${x.take ?? skip + take} OFFSET ${x.skip ?? 0})`).join(' UNION ALL ');
    return db.q(`SELECT x.num::text AS num FROM (${sql}) x ORDER BY ${sort === 'place' ? 'x.part, x.num DESC' : `x.num ${up}`} LIMIT ${take} OFFSET ${sort === 'place' ? 0 : skip}`, args).then((r) => r.map((x) => x.num));
  };
  // the places a page covers, when the list goes along them
  const covering = (rows, skip, take) => { const out = []; let from = 0; for (const r of [...rows].sort(along)) { const a = Math.max(skip, from), b = Math.min(skip + take, from + r.n); if (b > a) out.push({ ...r, skip: a - from, take: b - a }); from += r.n; if (from >= skip + take) break; } return out; };
  return { counts, page, covering };
}
