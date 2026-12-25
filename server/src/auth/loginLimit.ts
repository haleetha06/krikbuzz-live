const MAX_ATTEMPTS = 10;
const WINDOW_MS = 15 * 60 * 1_000;

/** Slows down password guessing: 10 wrong passwords for one email, then a pause. */
export class LoginLimit {
  private readonly attempts = new Map<string, { count: number; endsAt: number }>();

  /**
   * Counts this attempt and says whether it may go ahead. It is counted before the password is
   * checked, so sending many guesses at the same moment does not get around the limit.
   */
  allows(email: string, now = Date.now()): boolean {
    // Forget old entries, so made-up emails cannot fill the memory for good.
    for (const [key, entry] of this.attempts) if (entry.endsAt <= now) this.attempts.delete(key);
    const entry = this.attempts.get(email) ?? { count: 0, endsAt: now + WINDOW_MS };
    entry.count += 1;
    this.attempts.set(email, entry);
    return entry.count <= MAX_ATTEMPTS;
  }

  /** Called after a correct password. */
  clear(email: string): void {
    this.attempts.delete(email);
  }
}
