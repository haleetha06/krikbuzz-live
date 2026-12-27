import { isMuted } from '../sound/muted.ts';

/** A sound that starts later than this after the tap no longer fits the crack. */
const LATEST_MS = 300;

/**
 * The app's own sound: the ball cracks the glass. It plays only for a fan who taps during the
 * opening. Most browsers block sound until then, and starting the sound engine can hold the page
 * up for 0.2 s on a first visit, which would delay the score. Until the tap this only downloads.
 */
export class Signature {
  private readonly file: Promise<ArrayBuffer | null> = isMuted() ? Promise.resolve(null) : download();
  private context: AudioContext | null = null;
  private isPlaying = false;

  /** Call this from the tap, or the browser keeps the sound blocked. */
  play(): void {
    if (isMuted()) return;
    this.start().catch(console.warn); // No sound on this phone. The match goes on.
  }

  /** Lets a sound that is playing end by itself. One that is not ready by now would be late. */
  close(): void {
    if (!this.isPlaying) void this.context?.close();
  }

  private async start(): Promise<void> {
    const tappedAt = performance.now();
    const context = new AudioContext();
    this.context = context;
    const [file] = await Promise.all([this.file, context.resume()]);
    if (!file) return;
    const buffer = await context.decodeAudioData(file);
    if (context.state !== 'running' || performance.now() - tappedAt > LATEST_MS) return;
    const source = new AudioBufferSourceNode(context, { buffer });
    source.connect(context.destination);
    source.onended = () => void context.close();
    source.start();
    this.isPlaying = true;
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
