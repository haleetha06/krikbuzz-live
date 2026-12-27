-- "Ravi left the room" is kept with the room's messages, so members who were away see it too.
-- Adding a column with a fixed default does not rewrite the table, so this is quick.
ALTER TABLE room_messages
  ADD COLUMN kind text NOT NULL DEFAULT 'message' CHECK (kind IN ('message', 'left'));
