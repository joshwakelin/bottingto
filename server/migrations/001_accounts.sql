-- Accounts, logins and sessions.
--
-- Run by `npm run migrate` as the role that owns the database. :"app" is the role the API connects as
-- (the user in DATABASE_URL). It is given rows to read and write and nothing else: it cannot make, change
-- or drop a table. To run this file by hand: psql -v app=bots_app -f 001_accounts.sql

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app";

-- A person. `id` is for support and never changes; the username can.
CREATE TABLE users (
  id                     text PRIMARY KEY CHECK (id ~ '^usr_[A-Za-z0-9]{6,12}$'),
  username               text NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,20}$'),
  username_key           text NOT NULL UNIQUE CHECK (username_key = lower(username)),
  username_changed_at    timestamptz,
  email                  text CHECK (char_length(email) <= 254),
  email_key              text UNIQUE,
  password_hash          text,                 -- argon2id, in PHC form
  password_pepper        text,                 -- the name of the pepper it was made with, never the pepper
  password_changed_at    timestamptz,
  picture                text NOT NULL CHECK (picture IN ('tortoise', 'sailboat', 'palm', 'lighthouse', 'balloon', 'tent', 'windmill', 'iceberg')),
  two_step_secret        text,                 -- encrypted. Set means two-step login is on
  two_step_setup         text,                 -- encrypted. A secret that was shown but not yet proved
  two_step_setup_at      timestamptz,
  two_step_last          bigint NOT NULL DEFAULT 0, -- the newest time step a code was accepted for
  recovery_salt          bytea,                -- one salt for this person's set of recovery codes
  mail_orders            boolean NOT NULL DEFAULT true,
  mail_waitlist          boolean NOT NULL DEFAULT true,
  mail_low_balance       boolean NOT NULL DEFAULT true,
  mail_low_balance_cents integer NOT NULL DEFAULT 1000 CHECK (mail_low_balance_cents BETWEEN 100 AND 1000000),
  mail_news              boolean NOT NULL DEFAULT false,
  deletes_at             timestamptz,
  created_at             timestamptz NOT NULL,
  CHECK ((email IS NULL) = (email_key IS NULL)),
  CHECK ((password_hash IS NULL) = (password_pepper IS NULL))
);

-- Every username in use, and every one that was let go in the last 30 days. One row per name is what stops
-- two people taking the same one, and stops a stranger taking a name its owner has just left.
CREATE TABLE usernames (
  name_key   text PRIMARY KEY,
  user_id    text REFERENCES users (id) ON DELETE SET NULL,
  held_until timestamptz,                      -- null while in use. Otherwise the day it is free again
  CHECK (user_id IS NOT NULL OR held_until IS NOT NULL)
);
CREATE INDEX usernames_user ON usernames (user_id);

-- Discord and Google. `subject` is their own id for the person: that, never the email, is who they are.
CREATE TABLE logins (
  provider   text NOT NULL CHECK (provider IN ('discord', 'google')),
  subject    text NOT NULL,
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name       text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (provider, subject),
  UNIQUE (user_id, provider)
);

-- Where someone is logged in. Only a hash of the cookie is kept.
CREATE TABLE sessions (
  id                 text PRIMARY KEY CHECK (id ~ '^ses_[A-Za-z0-9]{8,20}$'),
  user_id            text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash         bytea NOT NULL UNIQUE,
  old_token_hash     bytea UNIQUE,             -- the cookie it had before, good for a few seconds after a change
  old_token_until    timestamptz,
  created_at         timestamptz NOT NULL,
  last_active_at     timestamptz NOT NULL,
  expires_at         timestamptz NOT NULL,     -- total age, whatever the use
  confirmed_at       timestamptz,              -- "Confirm it's you"
  confirm_once_until timestamptz,              -- the same, for one request
  confirm_misses     integer NOT NULL DEFAULT 0, -- wrong passwords and codes typed inside this session
  method             text NOT NULL,
  ip                 inet,
  user_agent         text,
  kind               text NOT NULL CHECK (kind IN ('computer', 'phone', 'tablet')),
  browser            text NOT NULL,
  os                 text NOT NULL,
  location           jsonb
);
CREATE INDEX sessions_user ON sessions (user_id);

-- Browsers that have logged in to an account before. A known browser keeps its own count of wrong
-- passwords, so a stranger hammering an account cannot lock its owner out.
CREATE TABLE devices (
  token_hash bytea NOT NULL,
  user_id    text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seen_at    timestamptz NOT NULL,
  PRIMARY KEY (token_hash, user_id)
);
CREATE INDEX devices_user ON devices (user_id);

-- Codes and links sent by email. `slot` says what one is for and whose it is, so a newer one replaces the older.
CREATE TABLE email_codes (
  slot        text PRIMARY KEY,
  purpose     text NOT NULL CHECK (purpose IN ('signup', 'login', 'reset', 'email', 'confirm', 'none')),
  user_id     text REFERENCES users (id) ON DELETE CASCADE,
  email       text NOT NULL,
  email_key   text NOT NULL,
  code_hash   bytea NOT NULL,
  bound_hash  bytea NOT NULL,                  -- the browser or session that asked: a code only works there
  token_hash  bytea UNIQUE,                    -- the link, which works anywhere
  tries       integer NOT NULL DEFAULT 0,
  code_until  timestamptz NOT NULL,
  token_until timestamptz,
  sent_at     timestamptz NOT NULL
);
CREATE INDEX email_codes_user ON email_codes (user_id);

-- Someone who has proved an email, or come back from Discord or Google, and has not picked a username yet.
CREATE TABLE pending_signups (
  token_hash         bytea PRIMARY KEY,
  method             text NOT NULL CHECK (method IN ('email', 'discord', 'google')),
  email              text,
  email_key          text,
  subject            text,
  provider_name      text,
  suggested_username text,
  expires_at         timestamptz NOT NULL,
  CHECK ((method = 'email') = (subject IS NULL))
);

-- A login that is half done: a new password still to choose, or the second step still to pass.
CREATE TABLE pending_logins (
  token_hash          bytea PRIMARY KEY,
  user_id             text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  stage               text NOT NULL CHECK (stage IN ('password', 'two_step')),
  via                 text NOT NULL,
  new_password_hash   text,                    -- a reset waits here until the second step is passed
  new_password_pepper text,
  tries               integer NOT NULL DEFAULT 0,
  expires_at          timestamptz NOT NULL
);
CREATE INDEX pending_logins_user ON pending_logins (user_id);

-- A trip to Discord or Google that has not come back yet. Only the hash of its `state` is kept: the PKCE verifier
-- and the nonce are worked out from the state itself when it comes back, with a key that is not in the database.
CREATE TABLE oauth_states (
  state_hash   bytea PRIMARY KEY,
  browser_hash bytea NOT NULL,
  provider     text NOT NULL CHECK (provider IN ('discord', 'google')),
  intent       text NOT NULL CHECK (intent IN ('signup', 'login', 'connect')),
  user_id      text REFERENCES users (id) ON DELETE CASCADE,
  session_id   text REFERENCES sessions (id) ON DELETE CASCADE,
  next         text NOT NULL,
  expires_at   timestamptz NOT NULL,
  CHECK ((intent = 'connect') = (user_id IS NOT NULL))
);

CREATE TABLE recovery_codes (
  user_id   text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  code_hash bytea NOT NULL,
  PRIMARY KEY (user_id, code_hash)
);

-- How often something has been tried.
CREATE TABLE limits (
  key           bytea PRIMARY KEY,
  used          integer NOT NULL,
  resets_at     timestamptz NOT NULL,
  strikes       integer NOT NULL DEFAULT 0,
  blocked_until timestamptz,
  touched_at    timestamptz NOT NULL
);

-- Takes one try from a limit. 0 means go ahead. Otherwise the answer is how many seconds to wait: above zero when
-- this try is the one that went over, below zero when the key was already blocked. `most` tries are allowed in
-- each `per`. Going over blocks the key for `wait`, and each time that happens the block doubles, up to `longest`.
-- A block does not hand the tries back: when it ends there is one more try, and the next block if that one is
-- wasted too, until the `per` that was running (or the block, if it is longer) is over. So the most that ever gets
-- through is `most` in each `per`, plus one after each wait. A day without use, counted from the end of the last
-- block, forgives the doubling: a block that lasts a day does not forgive itself.
-- The row is locked while this runs, so tries made at the same moment are counted one after another and none slips past.
CREATE FUNCTION take_limit(k bytea, most integer, per interval, wait interval, longest interval, at timestamptz)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE
  l limits%ROWTYPE;
  w interval;
BEGIN
  -- the row is made if it is not there, then held. Clearing out old rows can take it away in between: then again.
  LOOP
    INSERT INTO limits (key, used, resets_at, touched_at) VALUES (k, 0, at + per, at) ON CONFLICT (key) DO NOTHING;
    SELECT * INTO l FROM limits WHERE key = k FOR UPDATE;
    EXIT WHEN FOUND;
  END LOOP;
  IF l.blocked_until IS NOT NULL AND l.blocked_until > at THEN
    RETURN -greatest(1, ceil(extract(epoch FROM l.blocked_until - at)));
  END IF;
  IF greatest(l.touched_at, coalesce(l.blocked_until, l.touched_at)) <= at - interval '1 day' THEN l.strikes := 0; END IF;
  IF l.resets_at <= at THEN l.used := 0; l.resets_at := at + per; END IF;
  IF l.used >= most THEN
    l.strikes := l.strikes + 1;
    w := least(longest, wait * power(2, least(l.strikes, 20) - 1));
    UPDATE limits SET used = greatest(most - 1, 0), resets_at = greatest(l.resets_at, at + w), strikes = l.strikes, blocked_until = at + w, touched_at = at WHERE key = k;
    RETURN greatest(1, ceil(extract(epoch FROM w)));
  END IF;
  UPDATE limits SET used = l.used + 1, resets_at = l.resets_at, strikes = l.strikes, blocked_until = NULL, touched_at = at WHERE key = k;
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION take_limit(bytea, integer, interval, interval, interval, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION take_limit(bytea, integer, interval, interval, interval, timestamptz) TO :"app";

-- What happened to each account's security, and when. Rows are added and never changed: the API's role may only
-- add and read, and these triggers refuse a change from anyone else too.
CREATE SEQUENCE audit_log_ids;
CREATE TABLE audit_log (
  id         bigint PRIMARY KEY,               -- given by the trigger below, never by whoever adds the row
  recorded   timestamptz NOT NULL,             -- the database's own clock, given by the trigger too
  at         timestamptz NOT NULL,             -- when the API says it happened
  event      text NOT NULL,
  user_id    text,                             -- no foreign key: the record outlives the account
  session_id text,
  ip         inet,
  detail     jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_user ON audit_log (user_id, id);

CREATE FUNCTION audit_log_only_grows() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_log only grows' USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION audit_log_only_grows() FROM PUBLIC;
CREATE TRIGGER audit_log_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_only_grows();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_only_grows();

-- A new line takes the next number and the time on the database's clock, whatever the one adding it asked for. So a
-- line cannot be slipped in among older ones or dated in the past, and nobody can use up the numbers ahead. The
-- function runs as its owner because the API's role has no right to the sequence.
CREATE FUNCTION audit_log_stamp() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  NEW.id := nextval('public.audit_log_ids');
  NEW.recorded := clock_timestamp();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION audit_log_stamp() FROM PUBLIC;
CREATE TRIGGER audit_log_stamp BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_log_stamp();

GRANT SELECT, INSERT, UPDATE, DELETE ON users, usernames, logins, sessions, devices, email_codes, pending_signups, pending_logins, oauth_states, recovery_codes, limits TO :"app";
GRANT SELECT, INSERT ON audit_log TO :"app";
