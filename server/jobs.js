// The work people have paid for, out to the tool that does it, and what came of it back in. See NOTES.md, "Work".
//
//   npm run --silent jobs -- out > jobs.json     the next 5,000 jobs. They are yours for an hour
//   npm run --silent jobs -- in results.json     what came of them: [{ "job": 12, "ok": true }, { "job": 13, "ok": false, "why": "..." }],
//                                                or how far followers and the like have got: [{ "job": 14, "sent": 180 }]
//
// It uses server/.env, as the server does.
import fs from 'node:fs/promises';
import { accounts, readConfig } from './accounts.js';

const [what, file] = process.argv.slice(2);
if (what !== 'out' && !(what === 'in' && file)) { console.error('Usage: npm run --silent jobs -- out > jobs.json\n       npm run --silent jobs -- in results.json'); process.exit(1); }
const api = await accounts({ config: readConfig(process.env), mail: async () => {} }).catch((e) => { console.error(e.message); process.exit(1); });
try {
  if (what === 'out') console.log(JSON.stringify(await api.app.jobsOut(new Date()), null, 1));
  else { const r = await api.app.jobsIn(JSON.parse(await fs.readFile(file, 'utf8')), new Date()); console.log(`${r.done} done, ${r.failed} failed and refunded, ${r.going} still going, ${r.already} already reported, ${r.unknown} not ours.`); }
} catch (e) { console.error(`That did not work: ${e.message}`); process.exitCode = 1; } finally { await api.close(); }
