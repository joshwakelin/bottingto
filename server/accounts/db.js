// PostgreSQL. Every query here sends its values apart from its text, so nothing a person types is ever read as SQL.
import fs from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import pg from 'pg';

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

// `q(text, values)` gives the rows. `tx(fn)` runs fn inside one transaction: all of it happens, or none of it.
const asker = (c) => { const q = async (text, values = []) => (await c.query(text, values)).rows; q.one = async (text, values) => (await q(text, values))[0] || null; return q; };

export function connect(url, { max = 10 } = {}) {
  const pool = new pg.Pool({ connectionString: url, max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, statement_timeout: 10_000, lock_timeout: 5_000, idle_in_transaction_session_timeout: 15_000, application_name: 'bots.sc api' });
  pool.on('error', (e) => console.error('database:', e.code || e.message)); // a dropped idle connection must not take the server down
  const q = asker(pool);
  const tx = async (fn) => {
    const c = await pool.connect();
    try { await c.query('BEGIN'); const r = await fn(asker(c)); await c.query('COMMIT'); return r; }
    catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
    finally { c.release(); }
  };
  return { q, tx, end: () => pool.end() };
}

// The name of a rule in the database that a write ran into, such as a username someone else took first.
export const broke = (e) => (e && e.code === '23505' ? e.constraint || 'unique' : null);

const files = async () => (await fs.readdir(MIGRATIONS)).filter((f) => /^\d+_[a-z0-9_]+\.sql$/.test(f)).sort();

// Runs the .sql files in ../migrations that have not been run yet, each in its own transaction. `owner` is a
// connection as the role that owns the database; `app` is the role the API will connect as.
export async function migrate(ownerUrl, app, log = () => {}) {
  if (!ROLE.test(app)) throw new Error('The API role needs a plain name: lower-case letters, numbers and underscores');
  const c = new pg.Client({ connectionString: ownerUrl }); await c.connect();
  try {
    const role = (await c.query('SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls AS strong FROM pg_roles WHERE rolname = $1', [app])).rows[0];
    if (!role) throw new Error(`There is no role called ${app}. Make it first: see server/README.md`);
    if (role.strong) throw new Error(`${app} can do more than an API should. Give the API a role with no special rights`);
    if ((await c.query('SELECT current_user AS me')).rows[0].me === app) throw new Error('MIGRATE_DATABASE_URL must be the owner, not the role the API uses');
    await c.query('CREATE TABLE IF NOT EXISTS migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    await c.query(`GRANT SELECT ON migrations TO "${app}"`);
    await c.query(`DO $$ BEGIN EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database()); END $$`);
    const done = new Set((await c.query('SELECT name FROM migrations')).rows.map((r) => r.name));
    for (const f of await files()) {
      if (done.has(f)) continue;
      const sql = (await fs.readFile(path.join(MIGRATIONS, f), 'utf8')).replaceAll(':"app"', `"${app}"`);
      await c.query('BEGIN');
      try { await c.query(sql); await c.query('INSERT INTO migrations (name) VALUES ($1)', [f]); await c.query('COMMIT'); }
      catch (e) { await c.query('ROLLBACK'); throw new Error(`${f} did not run: ${e.message}`); }
      log(`ran ${f}`);
    }
  } finally { await c.end(); }
}

// Before the API takes a request: is the database up to date, and is the API's own role as small as it should be?
export async function inspect(db) {
  let rows;
  try { rows = await db.q('SELECT name FROM migrations'); } catch (e) { if (e.code === '42P01' || e.code === '42501') throw new Error('The database has not been set up. Run: npm run migrate'); throw e; }
  const have = new Set(rows.map((r) => r.name)), missing = (await files()).filter((f) => !have.has(f));
  if (missing.length) throw new Error(`The database is behind (${missing.join(', ')}). Run: npm run migrate`);
  const r = await db.q.one(`SELECT current_user AS me,
      (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls FROM pg_roles WHERE rolname = current_user) AS strong,
      has_schema_privilege(current_user, 'public', 'CREATE') AS makes,
      EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tableowner = current_user) AS owns,
      has_table_privilege(current_user, 'audit_log', 'UPDATE') OR has_table_privilege(current_user, 'audit_log', 'DELETE') OR has_table_privilege(current_user, 'audit_log', 'TRUNCATE') AS edits`);
  if (r.strong || r.makes || r.owns || r.edits) throw new Error(`The database user "${r.me}" can do more than the API needs (it can change tables or the audit log). Use the plain role from server/README.md in DATABASE_URL`);
}
