-- One AI commentary line for each ball of each simulated match. The demo replays the same
-- balls, so a line is written once and reused. A ball with no row here uses a template line.
CREATE TABLE commentary (
  script_id  integer NOT NULL,
  ball_no    integer NOT NULL,
  line       text NOT NULL,
  model      text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (script_id, ball_no),
  FOREIGN KEY (script_id, ball_no) REFERENCES script_balls (script_id, ball_no)
);
