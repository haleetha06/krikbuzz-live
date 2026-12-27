import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const SHORTEST_SECRET = 32;

/** Who a token belongs to, and when it stops working, in milliseconds like Date.now(). */
export interface Login {
  userId: string;
  expiresAt: number;
}

/** Makes and checks login tokens. A token holds only the user's id, never their role. */
export class Tokens {
  private readonly secret: string;

  constructor(secret: string) {
    if (secret.length < SHORTEST_SECRET) {
      throw new Error(`JWT_SECRET must have at least ${SHORTEST_SECRET} characters. See .env.example.`);
    }
    this.secret = secret;
  }

  create(userId: string): string {
    return jwt.sign({}, this.secret, { algorithm: ALGORITHM, subject: userId, expiresIn: '7d' });
  }

  /** Returns whose token it is, or null if the token is fake, changed or expired. */
  read(token: string): Login | null {
    try {
      const { sub, exp } = jwt.verify(token, this.secret, { algorithms: [ALGORITHM] }) as jwt.JwtPayload;
      return typeof sub === 'string' && exp ? { userId: sub, expiresAt: exp * 1_000 } : null;
    } catch {
      return null;
    }
  }
}
