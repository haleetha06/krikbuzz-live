import jwt from 'jsonwebtoken';

const ALGORITHM = 'HS256';
const SHORTEST_SECRET = 32;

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

  /** Returns the user's id, or null if the token is fake, changed or expired. */
  read(token: string): string | null {
    try {
      const { sub } = jwt.verify(token, this.secret, { algorithms: [ALGORITHM] });
      return typeof sub === 'string' ? sub : null;
    } catch {
      return null;
    }
  }
}
