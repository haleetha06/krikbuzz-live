-- Chat rooms. Only new tables, so nothing that is already stored changes.
-- (007 and 008 belong to the innings summary. The files run once each, in any order.)
CREATE TABLE rooms (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
  -- A fan's own room has a code to share. A team's room has the team instead.
  code       text UNIQUE,
  team       text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((code IS NULL) <> (team IS NULL))
);

INSERT INTO rooms (name, team) VALUES
  ('Monsoon XI fans', 'Monsoon XI'),
  ('Banyan Tigers fans', 'Banyan Tigers'),
  ('Desert Comets fans', 'Desert Comets'),
  ('Harbour Kites fans', 'Harbour Kites');

CREATE TABLE room_members (
  room_id   uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  user_id   uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, user_id) -- Joining twice still makes one member.
);

-- Makes "my rooms" quick.
CREATE INDEX room_members_by_user ON room_members (user_id);

-- Apart from chat_messages, so a room's message can never show up in the public chat.
-- Only messages that passed moderation are stored.
CREATE TABLE room_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  room_id    uuid NOT NULL REFERENCES rooms (id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX room_messages_newest ON room_messages (room_id, id DESC);

-- Supabase can offer tables through a web API of its own. With this on and no rules added, that
-- API shows nothing. Our server owns the tables, so it is not affected.
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_messages ENABLE ROW LEVEL SECURITY;
