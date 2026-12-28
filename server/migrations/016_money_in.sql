-- What came in, by the day it was paid, for the admin panel's Overview: only the payments of those days are read.
CREATE INDEX payments_paid ON payments (paid_at) WHERE status = 'paid';
