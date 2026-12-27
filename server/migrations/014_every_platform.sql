-- Every platform sells what its prices say, and not only Roblox: orders for Discord's and Instagram's own actions.
ALTER TABLE orders DROP CONSTRAINT orders_type_check, DROP CONSTRAINT orders_target,
  ADD CONSTRAINT orders_type_check CHECK (type IN ('accounts', 'customize', 'followers', 'friend_requests', 'game_likes', 'online_members', 'offline_members', 'likes', 'comments', 'views')),
  ADD CONSTRAINT orders_target CHECK ((type NOT IN ('accounts', 'customize')) = (target IS NOT NULL AND days IS NOT NULL));
-- A first guess, as Roblox's were, so that switching one on is all it takes. They stay off
UPDATE prices SET cents = 100 WHERE cents IS NULL AND id LIKE 'instagram.%';
