// PostgreSQL. Every query here sends its values apart from its text, so nothing a person types is ever read as SQL.
import fs from 'node:fs/promises'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import pg from 'pg';

const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'migrations');
const ROLE = /^[a-z_][a-z0-9_]{0,62}$/;

// `q(text, values)` gives the rows. `tx(fn)` runs fn inside one transaction: all of it happens, or none of it.
const asker = (c) => { const q = async (text, values = []) => (await c.query(text, values)).rows; q.one = async (text, values) => (await q(text, values))[0] || null; return q; };

// Every connection starts from settings chosen here, whatever has been stored on the role or the database: they are
// sent with the connection itself, and PostgreSQL ranks a setting that arrives that way above a stored one.
// Each is [name, the value sent, how PostgreSQL shows it back]. They are the settings this code leans on: where
// names are looked up, that writes are allowed and seen as soon as they are made, and how dates, times and bytes are
// written out, which is what the driver reads them by. `inspect` checks at start-up that every one of them took.
const PINS = [['search_path', 'public'], ['default_transaction_read_only', 'off'], ['default_transaction_isolation', 'read\\ committed', 'read committed'], ['synchronous_commit', 'on'],
  ['DateStyle', 'ISO,MDY', 'ISO, MDY'], ['IntervalStyle', 'postgres'], ['TimeZone', 'UTC'], ['bytea_output', 'hex'], ['standard_conforming_strings', 'on']];
const PINNED = PINS.map(([name, value]) => `-c ${name}=${value}`).join(' ');
// Ours go last, so they win over any the address itself carries. Only the part after the "?" is taken apart: the
// rest is left exactly as it was written, whatever form of address it is (a socket folder has no host to parse).
export const pinned = (url) => {
  // a bare socket folder ("/var/run/postgresql bots") has no place for options of its own, so ours go beside it
  if (String(url).startsWith('/')) return { connectionString: String(url), options: PINNED };
  url = String(url).split('#')[0]; // what follows a "#" means nothing to a database, and would swallow what is added
  const at = url.indexOf('?'), base = at < 0 ? url : url.slice(0, at), p = new URLSearchParams(at < 0 ? '' : url.slice(at + 1));
  p.set('options', [p.get('options'), PINNED].filter(Boolean).join(' '));
  return { connectionString: `${base}?${p}` };
};

export function connect(url, { max = 10 } = {}) {
  const pool = new pg.Pool({ ...pinned(url), max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 5_000, statement_timeout: 10_000, lock_timeout: 5_000, idle_in_transaction_session_timeout: 15_000, application_name: 'bots.sc api' });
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
  // Everything a role could have been given beyond rows to read and write: attributes, membership of any other role
  // (the built-in ones read files and run programs), rights on the database, the schema, the tables and the sequences.
  const r = await db.q.one(`SELECT current_user AS me,
      (SELECT rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication FROM pg_roles WHERE rolname = current_user) AS strong,
      EXISTS (SELECT 1 FROM pg_roles g WHERE g.rolname <> current_user AND pg_has_role(current_user, g.oid, 'MEMBER')) AS member,
      has_database_privilege(current_user, current_database(), 'CREATE') OR has_database_privilege(current_user, current_database(), 'TEMPORARY') OR has_schema_privilege(current_user, 'public', 'CREATE') AS makes,
      EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND pg_get_userbyid(c.relowner) = current_user)
        OR EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND pg_get_userbyid(p.proowner) = current_user) AS owns,
      EXISTS (SELECT 1 FROM pg_tables t WHERE t.schemaname = 'public' AND (has_table_privilege(current_user, format('%I.%I', t.schemaname, t.tablename), 'TRUNCATE')
        OR has_table_privilege(current_user, format('%I.%I', t.schemaname, t.tablename), 'TRIGGER') OR has_table_privilege(current_user, format('%I.%I', t.schemaname, t.tablename), 'REFERENCES'))) AS alters,
      EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'S' AND has_sequence_privilege(current_user, c.oid, 'USAGE, SELECT, UPDATE')) AS counts,
      has_table_privilege(current_user, 'audit_log', 'UPDATE') OR has_table_privilege(current_user, 'audit_log', 'DELETE') OR has_table_privilege(current_user, 'migrations', 'INSERT, UPDATE, DELETE') AS edits,
      current_setting('session_replication_role') <> 'origin' AS muted`);
  // only a superuser can have set this, and with it set the rules that keep the audit log whole do not run
  if (r.muted) throw new Error(`The database user "${r.me}" has session_replication_role set, which switches triggers off. Take the setting off the role and the database`);
  const off = (await db.q('SELECT name, setting FROM unnest($1::text[], $2::text[]) AS want(name, setting) WHERE lower(current_setting(name)) <> lower(setting)', [PINS.map((p) => p[0]), PINS.map((p) => p[2] || p[1])])).map((x) => x.name);
  if (off.length) throw new Error(`The database connection did not take the settings this server sends with it (${off.join(', ')}). Something between here and PostgreSQL, such as a pooler, is dropping them: see server/README.md`);
  if (r.strong || r.member || r.makes || r.owns || r.alters || r.counts || r.edits) throw new Error(`The database user "${r.me}" can do more than the API needs (it can change tables or the audit log). Use the plain role from server/README.md in DATABASE_URL`);
}
