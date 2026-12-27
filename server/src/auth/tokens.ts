import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const SHORTEST_SECRET = 32;

/** Who a token belongs to, and when it stops working, in milliseconds like Date.now(). */
export interface Login {
  userId: string;
  /** The account's login_version when the token was made. A new password ends older logins. */
  version: number;
  expiresAt: number;
}

/** Makes and checks login tokens. A token holds the user's id and login version, never their role. */
export class Tokens {
  private readonly secret: string;

  constructor(secret: string) {
    if (secret.length < SHORTEST_SECRET) {
      throw new Error(`JWT_SECRET must have at least ${SHORTEST_SECRET} characters. See .env.example.`);
    }
    this.secret = secret;
  }

  create(userId: string, version = 0): string {
    return jwt.sign({ version }, this.secret, { algorithm: ALGORITHM, subject: userId, expiresIn: '7d' });
  }

  /** Returns whose token it is, or null if the token is fake, changed or expired. */
  read(token: string): Login | null {
    try {
      const { sub, exp, version = 0 } = jwt.verify(token, this.secret, { algorithms: [ALGORITHM] }) as jwt.JwtPayload;
      return typeof sub === 'string' && exp ? { userId: sub, version, expiresAt: exp * 1_000 } : null;
    } catch {
      return null;
    }
  }
}
