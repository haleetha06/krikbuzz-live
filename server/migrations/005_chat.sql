-- Only messages that passed moderation are stored. A blocked message is never saved.
CREATE TABLE chat_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Not a foreign key on purpose. Checking one would lock the match row, which is the row
  -- the next ball needs, so chat and balls could wait for each other. The API checks the match.
  match_id   text NOT NULL,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  text       text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Makes "the newest 50 messages of this match" quick.
CREATE INDEX chat_messages_newest ON chat_messages (match_id, id DESC);
