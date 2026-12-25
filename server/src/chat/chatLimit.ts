const MAX_MESSAGES = 5;
const WINDOW_MS = 10_000;

/** Lets each fan send 5 messages in any 10 seconds. */
export class ChatLimit {
  /** When each fan sent their recent messages, oldest first. */
  private readonly sentAt = new Map<string, number[]>();

  /**
   * Returns 0 and counts the message if it may go ahead, or how many milliseconds to wait.
   * Nothing here waits, so messages sent at the same moment cannot get around the limit.
   */
  waitMs(userId: string, now = Date.now()): number {
    // Forget fans who have been quiet, so the memory does not fill up.
    for (const [id, times] of this.sentAt) {
      if (times[times.length - 1] <= now - WINDOW_MS) this.sentAt.delete(id);
    }

    const recent = (this.sentAt.get(userId) ?? []).filter((time) => time > now - WINDOW_MS);
    if (recent.length >= MAX_MESSAGES) return recent[0] + WINDOW_MS - now;
    this.sentAt.set(userId, [...recent, now]);
    return 0;
  }
}
