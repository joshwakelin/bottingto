-- Server members on Discord: what they show, changing it later, and paying each month for the ones that are kept signed in.
-- :"app" is the role the API connects as.
ALTER TABLE orders DROP CONSTRAINT orders_type_check, DROP CONSTRAINT orders_target,
  ADD CONSTRAINT orders_type_check CHECK (type IN ('accounts', 'customize', 'presence', 'followers', 'friend_requests', 'game_likes', 'online_members', 'offline_members', 'dynamic_members', 'likes', 'comments', 'views')),
  ADD CONSTRAINT orders_target CHECK (type = 'presence' OR (type NOT IN ('accounts', 'customize')) = (target IS NOT NULL AND days IS NOT NULL)),
  ADD COLUMN presence       jsonb,         -- members: what they show now. A change of presence: what it changes them to
  ADD COLUMN about          text[],        -- a change of presence: the orders whose members it is for
  ADD COLUMN month_to       timestamptz,   -- members that are kept signed in: paid up to. None for ones that are offline, or bought for good before this
  ADD COLUMN month_cents    bigint CHECK (month_cents >= 0),    -- what each month of them costs
  ADD COLUMN month_rate     bigint CHECK (month_rate >= 0),     -- a change of presence: what a month costs for 100 of them after it
  ADD COLUMN month_ends     boolean NOT NULL DEFAULT false,     -- stopped: they go offline at month_to, and it isn't paid for again
  ADD COLUMN month_asked_at timestamptz,   -- the balance was too low for the next month: when they were told
  ADD CONSTRAINT orders_presence CHECK (type <> 'presence' OR (presence IS NOT NULL AND cardinality(about) > 0)),
  ADD CONSTRAINT orders_month CHECK (month_to IS NULL OR month_cents IS NOT NULL);
CREATE INDEX orders_month_to ON orders (month_to) WHERE month_to IS NOT NULL;
UPDATE orders SET presence = CASE type WHEN 'online_members' THEN '{"show": "online"}'::jsonb ELSE '{"show": "offline"}'::jsonb END WHERE type IN ('online_members', 'offline_members');
-- A member can be in the servers of several customers, and be swapped for another in one of them (members.js)
GRANT DELETE ON sent_by TO :"app";
-- A price to start from, and off: an admin switches them on. The last three are for each member: a change, and with it text, or set hours
INSERT INTO prices (id, cents, selling) VALUES ('discord.dynamic_members', 100, false), ('discord.presence', 1, false), ('discord.presence_text', 0.5, false), ('discord.presence_hours', 0.5, false) ON CONFLICT (id) DO NOTHING;
