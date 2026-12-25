-- The demo replays a fixed set of simulated matches in shuffled order.
-- Each simulated match is a "script", stored once, ball by ball.
CREATE TABLE script_balls (
  script_id     integer NOT NULL,
  ball_no       integer NOT NULL CHECK (ball_no >= 1),
  innings       integer NOT NULL CHECK (innings IN (1, 2)),
  over_no       integer NOT NULL CHECK (over_no BETWEEN 1 AND 20),
  ball_in_over  integer NOT NULL CHECK (ball_in_over BETWEEN 1 AND 6),
  batting_team  text NOT NULL,
  bowling_team  text NOT NULL,
  batter        text NOT NULL,
  non_striker   text NOT NULL,
  bowler        text NOT NULL,
  runs          integer NOT NULL CHECK (runs >= 0),
  extras        integer NOT NULL CHECK (extras >= 0),
  extra_type    text CHECK (extra_type IN ('wide', 'no-ball', 'bye', 'leg-bye')),
  wicket_kind   text CHECK (wicket_kind IN ('bowled', 'caught', 'lbw', 'run out', 'stumped')),
  wicket_player text,
  fielder       text,
  -- The score after this ball.
  total_runs    integer NOT NULL,
  total_wickets integer NOT NULL CHECK (total_wickets BETWEEN 0 AND 10),
  legal_balls   integer NOT NULL CHECK (legal_balls BETWEEN 0 AND 120),
  target        integer,
  PRIMARY KEY (script_id, ball_no),
  CHECK ((wicket_kind IS NULL) = (wicket_player IS NULL)),
  CHECK ((extra_type IS NULL) = (extras = 0))
);

-- Every ball played. Rows are short because they point to the script for the details,
-- so more than a month of balls fits in a free database.
CREATE TABLE balls (
  match_id   text NOT NULL REFERENCES matches (id),
  seq        bigint NOT NULL CHECK (seq >= 1),
  run        integer NOT NULL,
  script_id  integer NOT NULL,
  ball_no    integer NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (match_id, seq),
  FOREIGN KEY (script_id, ball_no) REFERENCES script_balls (script_id, ball_no)
);

-- Where each match has got to. run counts the simulated matches played, from 1.
ALTER TABLE matches
  ADD COLUMN run     integer NOT NULL DEFAULT 0,
  ADD COLUMN ball_no integer NOT NULL DEFAULT 0;
