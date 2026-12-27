import { isMuted } from '../sound/muted.ts';

/** How long after the fan's tap the bat meets the ball. The sound file starts with the bat. */
const HIT_AT = 0.3;

/**
 * The app's own sound: the bat, then the ball cracking the glass. Browsers block sound until the
 * first tap, and starting the sound engine can hold the page up for 0.2 s on a first visit, which
 * would delay the score. So until the tap this only downloads.
 */
export class Signature {
  private readonly file: Promise<ArrayBuffer | null> = isMuted() ? Promise.resolve(null) : download();
  private context: AudioContext | null = null;

  /** Call this from the tap, just before the animation starts. */
  play(): void {
    if (isMuted()) return;
    try {
      this.context = new AudioContext();
      this.start(this.context, performance.now()).catch(console.warn);
    } catch (error) {
      console.warn(error); // No sound on this phone. The match goes on.
    }
  }

  stop(): void {
    if (this.context && this.context.state !== 'closed') void this.context.close();
  }

  private async start(context: AudioContext, startedAt: number): Promise<void> {
    const [file] = await Promise.all([this.file, context.resume()]);
    if (!file) return;
    const buffer = await context.decodeAudioData(file);
    if (context.state !== 'running') return;
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(context.destination);
    source.onended = () => this.stop();
    // Always in step with the picture: a sound that is ready late starts part of the way in.
    const wait = HIT_AT - (performance.now() - startedAt) / 1000;
    source.start(context.currentTime + Math.max(0, wait), Math.max(0, -wait));
  }
}

async function download(): Promise<ArrayBuffer | null> {
  try {
    // Low priority, so the score comes first on a slow network.
    const response = await fetch('/sounds/signature.mp3', { priority: 'low' });
    return response.ok ? await response.arrayBuffer() : null;
  } catch {
    return null; // No network. The opening is silent.
  }
}
