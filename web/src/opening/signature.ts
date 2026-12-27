import { isMuted } from '../sound/muted.ts';

/** In signature.mp3 the ball hits the glass this long after it leaves the bat. */
export const FLIGHT_SECONDS = 0.4;

/**
 * The app's own sound: the bat, then the glass. A browser may keep a page silent until the first
 * tap, so this only plays if it can do so at that moment. It never plays late.
 */
export class Signature {
  private readonly context: AudioContext | null = null;
  private clip: AudioBuffer | null = null;
  private playing: AudioBufferSourceNode | null = null;

  constructor() {
    if (isMuted()) return;
    try {
      this.context = new AudioContext();
      this.load(this.context).catch(console.warn);
    } catch (error) {
      console.warn(error); // No sound on this phone. The match goes on.
    }
  }

  /** Call this when the bat hits the ball. */
  playAll(): void {
    this.play(0);
  }

  /** Call this from the tap that skips to the glass. A tap also lets the browser play sound. */
  playGlass(): void {
    this.context?.resume().then(() => this.play(FLIGHT_SECONDS)).catch(console.warn);
  }

  /** Lets the last sound end by itself, and then frees the phone's speaker. */
  close(): void {
    if (this.playing) this.playing.onended = () => this.shut();
    else this.shut();
  }

  private shut(): void {
    if (this.context && this.context.state !== 'closed') void this.context.close();
  }

  private async load(context: AudioContext): Promise<void> {
    // Low priority, so the score comes first on a slow network.
    const response = await fetch('/sounds/signature.mp3', { priority: 'low' });
    if (!response.ok) throw new Error('No signature sound');
    const file = await response.arrayBuffer();
    if (context.state !== 'closed') this.clip = await context.decodeAudioData(file);
  }

  private play(from: number): void {
    if (!this.context || !this.clip || this.context.state !== 'running') return;
    this.playing?.stop();
    this.playing = new AudioBufferSourceNode(this.context, { buffer: this.clip });
    this.playing.connect(this.context.destination);
    this.playing.onended = null;
    this.playing.start(0, from);
  }
}
