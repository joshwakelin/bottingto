-- Which of our accounts did each action of an order, as the tool says it, for the newest actions on a customer's Overview.
-- What a customer is told of them is in accounts/actions.js: for most of these who it was is never sent.
CREATE TABLE sent_by (
  num      bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  account  bigint NOT NULL REFERENCES accounts (num) ON DELETE CASCADE,
  at       timestamptz NOT NULL,
  UNIQUE (order_id, account)              -- each account does it once, however often it is reported
);
CREATE INDEX sent_by_newest ON sent_by (order_id, at DESC, num DESC);
CREATE INDEX sent_by_account ON sent_by (account);
GRANT SELECT, INSERT ON sent_by TO :"app";
