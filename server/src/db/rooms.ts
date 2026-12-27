// Saves and reads chat rooms, who is in them, and their messages.
import pg from 'pg';
import type { Room } from '../../../shared/api.ts';
import type { RoomMessage } from '../../../shared/messages.ts';
import { newRoomCode } from '../chat/roomCode.ts';

const UNIQUE_VIOLATION = '23505';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const ROOM = `r.id, r.name, r.code, r.team,
  (SELECT count(*)::int FROM room_members m WHERE m.room_id = r.id) AS members`;

interface MessageRow {
  id: string;
  room_id: string;
  user_id: string;
  user_name: string;
  text: string;
  kind: 'message' | 'left';
  created_at: Date;
}

/** Postgres refuses to compare anything else with an id, so check it before asking. */
export function isRoomId(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export class RoomStore {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /** The rooms a fan is in, in the order they joined. */
  async forUser(userId: string): Promise<Room[]> {
    const { rows } = await this.pool.query<Room>(
      `SELECT ${ROOM} FROM rooms r JOIN room_members mine ON mine.room_id = r.id
       WHERE mine.user_id = $1 ORDER BY mine.joined_at, r.id`,
      [userId],
    );
    return rows;
  }

  /** Makes a room with a new code. Whoever makes it is its first member. */
  async create(name: string, userId: string): Promise<Room> {
    for (;;) {
      const code = newRoomCode();
      try {
        // One statement, so there is never a room without its first member.
        const { rows } = await this.pool.query<Room>(
          `WITH room AS (INSERT INTO rooms (name, code) VALUES ($1, $2) RETURNING *),
                member AS (INSERT INTO room_members (room_id, user_id) SELECT id, $3 FROM room)
           SELECT id, name, code, team, 1 AS members FROM room`,
          [name, code, userId],
        );
        return rows[0];
      } catch (error) {
        // Two rooms drew the same code, which is very rare. Draw again.
        if (!(error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION)) throw error;
      }
    }
  }

  /** Returns null when no room has this code or team. Joining again changes nothing. */
  async join(by: { code: string } | { team: string }, userId: string): Promise<Room | null> {
    const [column, value] = 'code' in by ? ['code', by.code] : ['team', by.team];
    const { rows: found } = await this.pool.query<{ id: string }>(
      `SELECT id FROM rooms WHERE ${column} = $1`,
      [value],
    );
    if (!found[0]) return null;
    await this.pool.query(
      'INSERT INTO room_members (room_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [found[0].id, userId],
    );
    const { rows } = await this.pool.query<Room>(`SELECT ${ROOM} FROM rooms r WHERE r.id = $1`, [
      found[0].id,
    ]);
    return rows[0];
  }

  /**
   * Returns the note about it for the room, and how many members are left. Returns null when the
   * fan was not a member, so leaving twice makes one note.
   */
  async leave(
    roomId: string,
    user: { id: string; name: string },
  ): Promise<{ note: RoomMessage; members: number } | null> {
    // One statement, so nobody leaves without a note. Its count still sees the one who leaves.
    const { rows } = await this.pool.query<MessageRow & { members: number }>(
      `WITH gone AS (DELETE FROM room_members WHERE room_id = $1 AND user_id = $2
                     RETURNING room_id, user_id)
       INSERT INTO room_messages (room_id, user_id, text, kind)
       SELECT room_id, user_id, 'left the room', 'left' FROM gone
       RETURNING id, room_id, user_id, $3::text AS user_name, text, kind, created_at,
         (SELECT count(*)::int - 1 FROM room_members WHERE room_id = $1) AS members`,
      [roomId, user.id, user.name],
    );
    return rows[0] ? { note: toMessage(rows[0]), members: rows[0].members } : null;
  }

  async isMember(roomId: string, userId: string): Promise<boolean> {
    const { rows } = await this.pool.query(
      'SELECT 1 FROM room_members WHERE room_id = $1 AND user_id = $2',
      [roomId, userId],
    );
    return rows.length > 0;
  }

  /** Returns null when the fan is not a member, for example because they have just left. */
  async addMessage(
    roomId: string,
    user: { id: string; name: string },
    text: string,
  ): Promise<RoomMessage | null> {
    const { rows } = await this.pool.query<MessageRow>(
      `INSERT INTO room_messages (room_id, user_id, text)
       SELECT room_id, user_id, $3 FROM room_members WHERE room_id = $1 AND user_id = $2
       RETURNING id, room_id, user_id, $4::text AS user_name, text, kind, created_at`,
      [roomId, user.id, text, user.name],
    );
    return rows[0] ? toMessage(rows[0]) : null;
  }

  /** Deletes a fan's own message for good. Returns false if they have no such message here. */
  async deleteMessage(roomId: string, userId: string, id: number): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      `DELETE FROM room_messages
       WHERE room_id = $1 AND user_id = $2 AND id = $3 AND kind = 'message'`,
      [roomId, userId, id],
    );
    return rowCount === 1;
  }

  /** The newest messages of a room, oldest first. */
  async newest(roomId: string, limit: number): Promise<RoomMessage[]> {
    const { rows } = await this.pool.query<MessageRow>(
      `SELECT c.id, c.room_id, c.user_id, u.name AS user_name, c.text, c.kind, c.created_at
       FROM room_messages c JOIN users u ON u.id = c.user_id
       WHERE c.room_id = $1 ORDER BY c.id DESC LIMIT $2`,
      [roomId, limit],
    );
    return rows.map(toMessage).reverse();
  }
}

function toMessage(row: MessageRow): RoomMessage {
  return {
    id: Number(row.id),
    roomId: row.room_id,
    user: { id: row.user_id, name: row.user_name },
    text: row.text,
    ...(row.kind === 'left' && { kind: row.kind }),
    createdAt: row.created_at.toISOString(),
  };
}
