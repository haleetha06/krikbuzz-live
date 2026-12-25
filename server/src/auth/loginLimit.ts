const MAX_WRONG = 10;
const WINDOW_MS = 15 * 60 * 1_000;

/** Slows down password guessing: 10 wrong passwords for one email, then a pause. */
export class LoginLimit {
  private readonly wrong = new Map<string, { count: number; endsAt: number }>();

  isBlocked(email: string, now = Date.now()): boolean {
    const entry = this.wrong.get(email);
    return entry !== undefined && entry.endsAt > now && entry.count >= MAX_WRONG;
  }

  recordWrong(email: string, now = Date.now()): void {
    // Forget old entries, so made-up emails cannot fill the memory for good.
    for (const [key, entry] of this.wrong) if (entry.endsAt <= now) this.wrong.delete(key);
    const entry = this.wrong.get(email) ?? { count: 0, endsAt: now + WINDOW_MS };
    entry.count += 1;
    this.wrong.set(email, entry);
  }

  /** Called after a correct password. */
  clear(email: string): void {
    this.wrong.delete(email);
  }
}
