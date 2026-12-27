import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';

export type LinkPurpose = 'reset' | 'confirm';

export const MINUTES_VALID: Record<LinkPurpose, number> = { reset: 30, confirm: 24 * 60 };

/** The token is 32 random bytes, so unlike a password it needs no slow hash or salt. */
const hashOf = (token: string) => createHash('sha256').update(token).digest();

/** The one-time links that we email. */
export class EmailLinkStore {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /** Returns the token to put in the link. It is not kept anywhere. */
  async create(userId: string, purpose: LinkPurpose): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.pool.query('DELETE FROM email_links WHERE expires_at <= now()');
    await this.pool.query(
      `INSERT INTO email_links (token_hash, user_id, purpose, expires_at)
       VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
      [hashOf(token), userId, purpose, MINUTES_VALID[purpose]],
    );
    return token;
  }

  async isValid(token: string, purpose: LinkPurpose): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'SELECT FROM email_links WHERE token_hash = $1 AND purpose = $2 AND expires_at > now()',
      [hashOf(token), purpose],
    );
    return rowCount === 1;
  }

  /**
   * Uses up the link, sets the password and ends every earlier login, all or nothing. Opening the
   * link also proves that the address is theirs. Returns null if the link is old or was used.
   */
  async resetPassword(token: string, passwordHash: string): Promise<{ id: string; email: string } | null> {
    const { rows } = await this.pool.query<{ id: string; email: string }>(
      `WITH link AS (
         DELETE FROM email_links
         WHERE token_hash = $1 AND purpose = 'reset' AND expires_at > now()
         RETURNING user_id
       ), others AS (
         DELETE FROM email_links
         WHERE user_id = (SELECT user_id FROM link) AND purpose = 'reset' AND token_hash <> $1
       )
       UPDATE users
       SET password_hash = $2, login_version = login_version + 1,
           email_confirmed_at = coalesce(email_confirmed_at, now())
       FROM link WHERE users.id = link.user_id
       RETURNING users.id, users.email`,
      [hashOf(token), passwordHash],
    );
    return rows[0] ?? null;
  }

  /** Returns false if the link is old or was used. */
  async confirmEmail(token: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `WITH link AS (
         DELETE FROM email_links
         WHERE token_hash = $1 AND purpose = 'confirm' AND expires_at > now()
         RETURNING user_id
       )
       UPDATE users SET email_confirmed_at = coalesce(email_confirmed_at, now())
       FROM link WHERE users.id = link.user_id`,
      [hashOf(token)],
    );
    return rowCount === 1;
  }
}
