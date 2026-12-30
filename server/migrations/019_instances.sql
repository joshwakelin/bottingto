-- Our Vast.ai servers, as the admin panel sees them (admin/FRONTEND.md "Instance"). The panel never calls Vast: it
-- reads this table, which the farm's reconciler keeps in step. Two directions meet here:
--   * the admin writes INTENT -- start one, stop one, how many workers it should have (`desired`, `workers_wanted`).
--   * the reconciler (which holds the Vast key, resi and ssh -- none of it here) writes what it OBSERVES: the real
--     Vast id, status, gpu use, workers running, cost, and the last mint. It never blocks a page; the panel is a read.
--
-- `id` is ours, made the moment the admin starts one, so the panel has something to show and poll before Vast has
-- rented anything. `vast_id` is filled in once the box exists. ssh_host/port are for the reconciler only and are never
-- sent to the panel.
CREATE TABLE instances (
  id             text PRIMARY KEY,                             -- 'inst_...'; ours, returned to the panel at once
  vast_id        text UNIQUE,                                  -- the Vast instance id, once rented (null before)
  label          text,
  platform       text CHECK (platform IN ('roblox', 'discord', 'instagram')),  -- null = started outside the panel
  type           text,                                         -- a hint for which server to rent (optional)
  gpu            text,
  gpus           int,
  gpu_use        int,                                          -- percent, or null
  place          text,                                         -- region / datacentre
  workers        int,                                          -- emulators running now (null = not known)
  workers_wanted int,
  status         text NOT NULL DEFAULT 'starting' CHECK (status IN ('starting', 'running', 'stopping', 'stopped')),
  desired        text CHECK (desired IN ('start', 'stop')),    -- the admin's intent, for the reconciler to enact
  started_at     timestamptz,
  stopped_at     timestamptz,
  hour_cents     int,
  cost_cents     int,                                          -- what it came to, once stopped
  file_name      text,                                         -- the JSON file it made, once stopped
  last_mint      jsonb,                                        -- { username, city, device, at } for the panel
  log_tail       jsonb,                                        -- recent lines [{ at, text }], synced for /logs
  ssh_host       text,                                         -- CONTROLLER-ONLY, never in the admin view
  ssh_port       int,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
-- what the panel lists: the live ones, and the stopped ones that still have a file, newest first
CREATE INDEX instances_shown ON instances (created_at DESC) WHERE status <> 'stopped' OR file_name IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON instances TO :"app";
