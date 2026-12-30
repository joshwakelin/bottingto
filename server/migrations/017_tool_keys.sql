-- The farm's own keys. The controller and the Vast boxes reach the tool API (/api/v1/tool/*) with one of these as a
-- bearer token: never a session, never the database. Each is one row, scoped to exactly what it may do (ingest mints,
-- claim or report jobs, sync instance state). A box key belongs to one box and is revoked when that box is torn down.
--
-- The plaintext is shown once, at minting, and never kept: only a keyed hash (HMAC under TOKEN_KEY) is stored, so a
-- stolen database can neither use nor reveal a key. A key is revoked, not deleted, so its past is still auditable.
CREATE TABLE tool_keys (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key_hash   bytea NOT NULL UNIQUE,
  kind       text NOT NULL CHECK (kind IN ('box', 'service')),
  box_id     text,                                  -- the Vast instance a 'box' key belongs to
  scopes     text[] NOT NULL,                       -- ingest, jobs_claim, jobs_report, instances_sync, instances_desired, accounts_asset, accounts_retire
  label      text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
-- the only lookup on the hot path: a live key by its hash
CREATE INDEX tool_keys_live ON tool_keys (key_hash) WHERE revoked_at IS NULL;

-- The API mints keys, looks them up, and revokes them. It never deletes one.
GRANT SELECT, INSERT, UPDATE ON tool_keys TO :"app";
