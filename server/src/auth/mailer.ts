// Sends emails through a small script in our own Google account (server/email-script/Code.gs).
// Render's free plan blocks the usual email ports, and this goes over HTTPS like any request.

const TIMEOUT_MS = 20_000;
/** After a failure, such as the day's 100 emails being used up, wait before offering it again. */
const PAUSE_MS = 10 * 60_000;

export interface Email {
  to: string;
  subject: string;
  text: string;
}

export class Mailer {
  private readonly scriptUrl: string;
  private readonly secret: string;
  private readonly post: typeof fetch;
  private pausedUntil = 0;

  /** Tests pass their own `post`, so they never send anything. */
  constructor(scriptUrl: string, secret: string, post: typeof fetch = fetch) {
    this.scriptUrl = scriptUrl;
    this.secret = secret;
    this.post = post;
  }

  /** False for a while after a failure, so the app doesn't promise an email that won't come. */
  isWorking(now = Date.now()): boolean {
    return now >= this.pausedUntil;
  }

  async send(email: Email): Promise<void> {
    try {
      const response = await this.post(this.scriptUrl, {
        method: 'POST',
        body: JSON.stringify({ secret: this.secret, ...email }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // When the script breaks, Google answers 200 with a page that describes the error.
      const answer = await response.text();
      if (answer !== 'sent') {
        throw new Error(answer === 'refused' ? 'the secret is wrong' : `status ${response.status}`);
      }
    } catch (error) {
      this.pausedUntil = Date.now() + PAUSE_MS;
      throw new Error(`The email was not sent: ${(error as Error).message}`, { cause: error });
    }
  }
}
