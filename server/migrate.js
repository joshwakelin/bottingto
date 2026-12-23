// Sets up the database, or brings it up to date: npm run migrate
//
// MIGRATE_DATABASE_URL is the role that owns the database. DATABASE_URL is the role the API uses, which is given
// rows to read and write and nothing more. README.md says how to make both.
import { migrate } from './accounts/db.js';

const owner = process.env.MIGRATE_DATABASE_URL, api = process.env.DATABASE_URL;
if (!owner || !api) { console.error('Set MIGRATE_DATABASE_URL (the owner) and DATABASE_URL (the API\'s own role) in server/.env first. See server/README.md.'); process.exit(1); }
try {
  const app = decodeURIComponent(new URL(api).username);
  if (!app) throw new Error('DATABASE_URL has no user name in it');
  let ran = 0; await migrate(owner, app, (m) => { ran++; console.log(m); });
  console.log(ran ? 'The database is up to date.' : 'Nothing to do: the database was already up to date.');
} catch (e) { console.error(`That did not work: ${e.message}`); process.exit(1); }
