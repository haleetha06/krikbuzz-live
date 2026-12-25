import pg from 'pg';
import type { Role, User } from '../../../shared/api.ts';

const UNIQUE_VIOLATION = '23505';

interface UserRow extends User {
  password_hash: string;
}

export class UserStore {
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  /** Returns null when the email is already taken. The database decides, so it is never a race. */
  async create(input: {
    email: string;
    name: string;
    passwordHash: string;
    role: Role;
  }): Promise<User | null> {
    try {
      const { rows } = await this.pool.query<User>(
        `INSERT INTO users (email, name, password_hash, role) VALUES ($1, $2, $3, $4)
         RETURNING id, email, name, role`,
        [input.email, input.name, input.passwordHash, input.role],
      );
      return rows[0];
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === UNIQUE_VIOLATION) return null;
      throw error;
    }
  }

  async findById(id: string): Promise<User | null> {
    const { rows } = await this.pool.query<User>(
      'SELECT id, email, name, role FROM users WHERE id = $1',
      [id],
    );
    return rows[0] ?? null;
  }

  async findByEmail(email: string): Promise<{ user: User; passwordHash: string } | null> {
    const { rows } = await this.pool.query<UserRow>(
      'SELECT id, email, name, role, password_hash FROM users WHERE email = $1',
      [email],
    );
    if (!rows[0]) return null;
    const { password_hash: passwordHash, ...user } = rows[0];
    return { user, passwordHash };
  }

  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
  }
}
