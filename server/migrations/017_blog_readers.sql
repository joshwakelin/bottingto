-- People who get new blog posts by email. They need no account, and nothing is kept of them but the address.
-- :"app" is the role the API connects as.
CREATE TABLE blog_readers (
  id           text PRIMARY KEY,
  email        text NOT NULL,             -- as they typed it, which is how it is written to
  email_key    text NOT NULL UNIQUE,      -- in lower case, so an address is there once
  asked_at     timestamptz NOT NULL,      -- one that is not confirmed goes after three days
  confirmed_at timestamptz                -- only then is anything but the question itself ever sent
);
CREATE INDEX blog_readers_waiting ON blog_readers (asked_at) WHERE confirmed_at IS NULL;

-- A post that has been announced. A post is announced once, however often it is published again.
CREATE TABLE blog_posts_told (
  post_id     text PRIMARY KEY,
  title       text NOT NULL,
  description text NOT NULL,
  url         text NOT NULL,
  at          timestamptz NOT NULL
);
-- One row for each email still to go, or gone. Kept for a month, to see that it went.
CREATE TABLE blog_letters (
  post_id   text NOT NULL REFERENCES blog_posts_told (post_id) ON DELETE CASCADE,
  reader_id text NOT NULL REFERENCES blog_readers (id) ON DELETE CASCADE,
  tries     smallint NOT NULL DEFAULT 0,
  tried_at  timestamptz,
  sent_at   timestamptz,
  PRIMARY KEY (post_id, reader_id)
);
CREATE INDEX blog_letters_waiting ON blog_letters (tried_at) WHERE sent_at IS NULL;
CREATE INDEX blog_letters_reader ON blog_letters (reader_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON blog_readers, blog_letters TO :"app";
GRANT SELECT, INSERT, DELETE ON blog_posts_told TO :"app";
