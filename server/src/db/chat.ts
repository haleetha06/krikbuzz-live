// Saves and reads chat messages.
import type pg from 'pg';
import type { ChatMessage } from '../../../shared/messages.ts';

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: Date;
}

export class ChatStore {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async add(
    matchId: string,
    user: { id: string; name: string },
    text: string,
  ): Promise<ChatMessage> {
    const { rows } = await this.pool.query<ChatRow>(
      `INSERT INTO chat_messages (match_id, user_id, text) VALUES ($1, $2, $3)
       RETURNING id, match_id, user_id, $4::text AS user_name, text, created_at`,
      [matchId, user.id, text, user.name],
    );
    return toMessage(rows[0]);
  }

  /** The id of the fan who wrote a message, or null if the match has no such message. */
  async writerOf(matchId: string, id: number): Promise<string | null> {
    const { rows } = await this.pool.query<{ user_id: string }>(
      'SELECT user_id FROM chat_messages WHERE match_id = $1 AND id = $2',
      [matchId, id],
    );
    return rows[0]?.user_id ?? null;
  }

  /** Deletes one message for good. Returns false if the match has no such message. */
  async delete(matchId: string, id: number): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'DELETE FROM chat_messages WHERE match_id = $1 AND id = $2',
      [matchId, id],
    );
    return rowCount === 1;
  }

  /** The newest messages of a match, oldest first. */
  async newest(matchId: string, limit: number): Promise<ChatMessage[]> {
    const { rows } = await this.pool.query<ChatRow>(
      `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, c.text, c.created_at
       FROM chat_messages c JOIN users u ON u.id = c.user_id
       WHERE c.match_id = $1 ORDER BY c.id DESC LIMIT $2`,
      [matchId, limit],
    );
    return rows.map(toMessage).reverse();
  }
}

function toMessage(row: ChatRow): ChatMessage {
  return {
    id: Number(row.id),
    matchId: row.match_id,
    user: { id: row.user_id, name: row.user_name },
    text: row.text,
    createdAt: row.created_at.toISOString(),
  };
}
