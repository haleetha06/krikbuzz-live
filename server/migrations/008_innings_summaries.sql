-- One AI summary for each innings of each simulated match, reused every time it is replayed.
-- An innings with no row here uses a summary put together by code.
CREATE TABLE innings_summaries (
  script_id  integer NOT NULL,
  -- The ball that ends the innings.
  ball_no    integer NOT NULL,
  -- The sentence about the score. Who won is always added by code, so it is not kept here.
  score      text NOT NULL,
  highlights text[] NOT NULL CHECK (cardinality(highlights) = 3),
  model      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (script_id, ball_no),
  FOREIGN KEY (script_id, ball_no) REFERENCES script_balls (script_id, ball_no)
);
