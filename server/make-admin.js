// Make an account an admin, or take it back. The first admin is made this way, because the admin panel's "add
// admin" only promotes an account that already exists, and nobody can sign up as one (the staff names are reserved).
//
//   node make-admin.js <username-or-email>          turn it on
//   node make-admin.js <username-or-email> --off     turn it off
//
// It uses DATABASE_URL (the API's own role, which may set this flag). Set it in server/.env first — see README.md.
import { connect } from './accounts/db.js';

const who = process.argv[2];
const off = process.argv.includes('--off');
if (!who || who.startsWith('--')) { console.error('Usage: node make-admin.js <username-or-email> [--off]'); process.exit(1); }

const url = process.env.DATABASE_URL;
if (!url) { console.error('Set DATABASE_URL in server/.env first (the API role). See server/README.md.'); process.exit(1); }

const db = connect(url);
try {
  const column = who.includes('@') ? 'email_key' : 'username_key';
  const row = await db.q.one(`UPDATE users SET is_admin = $2 WHERE ${column} = $1 RETURNING username`, [who.toLowerCase(), !off]);
  if (!row) { console.error(`No account found for "${who}". Sign that account up first, then run this again.`); process.exit(1); }
  console.log(`${row.username} is ${off ? 'no longer an admin' : 'now an admin'}.`);
} catch (e) {
  console.error(`That did not work: ${e.message}`);
  process.exit(1);
} finally {
  await db.end();
}
