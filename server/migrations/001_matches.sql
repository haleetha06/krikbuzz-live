-- One row per match, holding its current position.
CREATE TABLE matches (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  last_seq   bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- The always-live match that the brief asks for.
INSERT INTO matches (id, name) VALUES ('demo', 'Krikbuzz demo match');
