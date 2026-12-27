-- Where each city is, for the small map beside its name. One point for a city, from the files the accounts come in: never the
-- place of one account. Once it is known it stays. `map` is the city's own small map, drawn once by the server
-- (accounts/citymaps.js); until there is one, `map_next` says when to try again, and after `map_tries` in vain it is left.
-- :"app" is the role the API connects as.
CREATE TABLE city_points (
  country_code text NOT NULL CHECK (country_code ~ '^[a-z]{2}$'),
  city         text NOT NULL,
  lat          double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon          double precision NOT NULL CHECK (lon BETWEEN -180 AND 180),
  map          json,
  map_tries    smallint NOT NULL DEFAULT 0,
  map_next     timestamptz,
  PRIMARY KEY (country_code, city)
);
-- the accounts already here: the middle one of each city's
INSERT INTO city_points (country_code, city, lat, lon)
  SELECT cc, city, percentile_cont(0.5) WITHIN GROUP (ORDER BY lat), percentile_cont(0.5) WITHIN GROUP (ORDER BY lon) FROM (
    SELECT a.country_code AS cc, a.city, CASE WHEN v.extra->>'lat' ~ '^-?\d{1,2}(\.\d+)?$' THEN (v.extra->>'lat')::float8 END AS lat, CASE WHEN v.extra->>'lon' ~ '^-?\d{1,3}(\.\d+)?$' THEN (v.extra->>'lon')::float8 END AS lon
    FROM accounts a JOIN account_vault v USING (num) WHERE a.country_code IS NOT NULL AND a.city IS NOT NULL AND v.extra ? 'lat' AND v.extra ? 'lon') x
  WHERE lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180 AND NOT (lat = 0 AND lon = 0) GROUP BY 1, 2;
CREATE INDEX city_points_waiting ON city_points (map_next) WHERE map IS NULL;
GRANT SELECT, INSERT, UPDATE (map, map_tries, map_next) ON city_points TO :"app";
