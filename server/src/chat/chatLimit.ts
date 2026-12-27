/** Lets each fan do something a few times in a while. For chat: 5 messages in any 10 seconds. */
export class ChatLimit {
  private readonly max: number;
  private readonly windowMs: number;
  /** When each fan did it recently, oldest first. */
  private readonly doneAt = new Map<string, number[]>();

  constructor(max = 5, windowMs = 10_000) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /**
   * Returns 0 and counts this one if it may go ahead, or how many milliseconds to wait.
   * Nothing here waits, so messages sent at the same moment cannot get around the limit.
   */
  waitMs(userId: string, now = Date.now()): number {
    // Forget fans who have been quiet, so the memory does not fill up.
    for (const [id, times] of this.doneAt) {
      if (times[times.length - 1] <= now - this.windowMs) this.doneAt.delete(id);
    }

    const recent = (this.doneAt.get(userId) ?? []).filter((time) => time > now - this.windowMs);
    if (recent.length >= this.max) return recent[0] + this.windowMs - now;
    this.doneAt.set(userId, [...recent, now]);
    return 0;
  }
}
