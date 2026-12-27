-- Accounts found by where they are and by name, and the ones that stopped working.
-- :"app" is the role the API connects as.

-- retired    ours, and it no longer works: a file said so. Never sold, given out or used for actions
ALTER TABLE accounts DROP CONSTRAINT accounts_status, DROP CONSTRAINT accounts_delivered;
ALTER TABLE accounts
  ADD COLUMN retired_at timestamptz, ADD COLUMN retired_why text,
  ADD CONSTRAINT accounts_status CHECK (status IN ('available', 'kept', 'delivered', 'held', 'retired')),
  ADD CONSTRAINT accounts_delivered CHECK ((delivered_at IS NULL) = (status IN ('available', 'kept', 'retired'))),
  ADD CONSTRAINT accounts_retired CHECK ((retired_at IS NOT NULL) = (status = 'retired'));

-- Every list by place reads this: how many there are in each, and the newest of any one of them
CREATE INDEX accounts_place ON accounts (platform, status, purpose, country_code, city, num);
CREATE INDEX accounts_owner_place ON accounts (owner_id, platform, country_code, city, num) WHERE owner_id IS NOT NULL;
CREATE INDEX accounts_username ON accounts (platform, lower(username) text_pattern_ops);
