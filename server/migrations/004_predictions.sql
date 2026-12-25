-- One row per fan per over. The primary key is what stops a second prediction.
CREATE TABLE predictions (
  match_id   text NOT NULL REFERENCES matches (id),
  -- Which of the demo's matches, so a fan can predict the same over again in the next one.
  run        integer NOT NULL,
  innings    integer NOT NULL CHECK (innings IN (1, 2)),
  over_no    integer NOT NULL CHECK (over_no BETWEEN 1 AND 20),
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  bucket     text NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
  created_at timestamptz NOT NULL DEFAULT now(),
  -- void: the innings ended before this over began.
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored', 'void')),
  over_runs  integer,
  points     integer CHECK (points IN (0, 3, 10)),
  -- The ball that ended the over. The leaderboard uses it to see who reached a score first.
  scored_seq bigint,
  PRIMARY KEY (match_id, run, innings, over_no, user_id),
  CHECK ((status = 'scored') = (points IS NOT NULL)),
  CHECK ((points IS NULL) = (over_runs IS NULL)),
  CHECK ((points IS NULL) = (scored_seq IS NULL))
);

-- For a fan's own predictions.
CREATE INDEX predictions_by_user ON predictions (user_id, match_id);

-- Everyone can read the leaderboard, so it never shows an email.
CREATE VIEW leaderboard AS
SELECT
  totals.match_id,
  -- A tie goes to the fan who got there first, which is the one whose last points are older.
  rank() OVER (
    PARTITION BY totals.match_id ORDER BY totals.points DESC, totals.reached_at
  )::integer AS rank,
  totals.user_id,
  users.name,
  totals.points
FROM (
  SELECT match_id, user_id, sum(points)::integer AS points,
         max(scored_seq) FILTER (WHERE points > 0) AS reached_at
  FROM predictions
  WHERE status = 'scored'
  GROUP BY match_id, user_id
) AS totals
JOIN users ON users.id = totals.user_id;
