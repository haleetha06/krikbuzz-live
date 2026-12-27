import pg from 'pg';
import type { Role, User } from '../../../shared/api.ts';
import type { Login } from '../auth/tokens.ts';

const UNIQUE_VIOLATION = '23505';

interface UserRow extends User {
  password_hash: string;
  login_version: number;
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

  /** Returns null when the account is gone, or its password has changed since they logged in. */
  async findByLogin({ userId, version }: Omit<Login, 'expiresAt'>): Promise<User | null> {
    const { rows } = await this.pool.query<User>(
      'SELECT id, email, name, role FROM users WHERE id = $1 AND login_version = $2',
      [userId, version],
    );
    return rows[0] ?? null;
  }

  async findByEmail(email: string): Promise<{ user: User; passwordHash: string; loginVersion: number } | null> {
    const { rows } = await this.pool.query<UserRow>(
      'SELECT id, email, name, role, password_hash, login_version FROM users WHERE email = $1',
      [email],
    );
    if (!rows[0]) return null;
    const { password_hash: passwordHash, login_version: loginVersion, ...user } = rows[0];
    return { user, passwordHash, loginVersion };
  }

  async isEmailConfirmed(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      'SELECT FROM users WHERE id = $1 AND email_confirmed_at IS NOT NULL',
      [id],
    );
    return rowCount === 1;
  }

  /** Also ends every login made with the old password. */
  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.pool.query(
      'UPDATE users SET password_hash = $2, login_version = login_version + 1 WHERE id = $1',
      [id, passwordHash],
    );
  }
}
