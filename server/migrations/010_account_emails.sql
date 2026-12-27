-- Goes up when the password changes. A login token holds the number it was made with, so older
-- logins stop working. Tokens from before this column have no number, which counts as 0.
ALTER TABLE users ADD COLUMN login_version integer NOT NULL DEFAULT 0;

-- Null until the fan opens a link we sent to the address. Nothing is blocked while it is null.
ALTER TABLE users ADD COLUMN email_confirmed_at timestamptz;

-- The links in emails that have not been used yet.
CREATE TABLE email_links (
  -- Only a hash, so nobody who reads this table can use a link.
  token_hash bytea PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  purpose    text NOT NULL CHECK (purpose IN ('reset', 'confirm')),
  expires_at timestamptz NOT NULL
);

CREATE INDEX email_links_user ON email_links (user_id);
