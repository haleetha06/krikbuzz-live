import { CLIPS, type BallSounds, type Clip } from './choose.ts';

/** When the drawn ball reaches the bat or the stumps (see .bowled-ball in index.css). */
const HIT_AT = 0.4;
/** A crowd needs a moment to see what happened. */
const CROWD_AT = 0.65;
/** The murmur under everything else. */
const MURMUR_VOLUME = 0.25;
/**
 * The murmur file is this long and then starts again for half a second. Looping between two
 * points inside it leaves out the short silence that an MP3 has at its ends.
 */
const MURMUR_SECONDS = 12;
const LOOP_FROM = 0.2;
const FADE_SECONDS = 0.3;

interface Playing {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** Plays the match sounds. Nothing is downloaded until a fan turns the sound on. */
export class SoundPlayer {
  private readonly context = new AudioContext();
  private readonly clips = new Map<Clip, AudioBuffer>();
  /** Every match sound goes through this, so an ad can silence them together. */
  private readonly match = new GainNode(this.context);
  private latest: Playing[] = [];
  /** What the ad is playing, or null. */
  private ad: Playing | null = null;
  private isAdOn = false;
  private isClosed = false;

  /** Call this from a tap, or the browser keeps the sound blocked. False if nothing would load. */
  async start(): Promise<boolean> {
    this.match.connect(this.context.destination);
    void this.context.resume();
    // One missing file must not silence the others.
    await Promise.allSettled(CLIPS.map((clip) => this.load(clip)));
    if (this.isClosed) return true;
    if (this.clips.size === 0) return false;
    this.play('crowd', 0, MURMUR_VOLUME, this.match, true);
    return true;
  }

  /** A ball's sounds take the place of the last ball's, so they never pile up. */
  playBall({ hit, crowd }: BallSounds): void {
    // A browser that holds the sound back would play it all later, at once.
    if (this.context.state !== 'running' || this.isAdOn) return;
    if (crowd) this.fadeOut();
    if (hit) this.play(hit, HIT_AT, hit === 'bat' && !crowd ? 0.5 : 1);
    if (crowd) {
      const playing = this.play(crowd.clip, CROWD_AT, crowd.volume);
      if (playing) this.latest = [playing];
    }
  }

  /** From now on only the ad is heard. The crowd goes on in silence, so it can come straight back. */
  startAd(): void {
    if (this.isClosed) return;
    this.isAdOn = true;
    this.fade(this.match.gain, 0);
    this.ad = this.play('tea', 0, 1, this.context.destination);
  }

  endAd(): void {
    if (this.isClosed) return;
    this.isAdOn = false;
    if (this.ad) this.fadeAway(this.ad);
    this.ad = null;
    this.fade(this.match.gain, 1);
  }

  /** A hidden page is silent. */
  setHidden(isHidden: boolean): void {
    if (this.isClosed) return;
    void (isHidden ? this.context.suspend() : this.context.resume());
  }

  stop(): void {
    this.isClosed = true;
    void this.context.close();
  }

  private async load(clip: Clip): Promise<void> {
    const response = await fetch(`/sounds/${clip}.mp3`);
    if (!response.ok) throw new Error(`No sound file for ${clip}`);
    this.clips.set(clip, await this.context.decodeAudioData(await response.arrayBuffer()));
  }

  private play(clip: Clip, delay: number, volume: number, to: AudioNode = this.match, loop = false): Playing | null {
    const buffer = this.clips.get(clip);
    if (!buffer) return null;
    const source = new AudioBufferSourceNode(this.context, {
      buffer, loop, loopStart: LOOP_FROM, loopEnd: LOOP_FROM + MURMUR_SECONDS,
    });
    const gain = new GainNode(this.context, { gain: volume });
    source.connect(gain).connect(to);
    source.start(this.context.currentTime + delay);
    return { source, gain };
  }

  private fadeOut(): void {
    this.latest.forEach((playing) => this.fadeAway(playing));
    this.latest = [];
  }

  private fadeAway({ source, gain }: Playing): void {
    this.fade(gain.gain, 0);
    source.stop(this.context.currentTime + FADE_SECONDS);
  }

  private fade(volume: AudioParam, to: number): void {
    const now = this.context.currentTime;
    const from = volume.value;
    volume.cancelScheduledValues(now); // An ad closed at once is still fading in.
    volume.setValueAtTime(from, now);
    volume.linearRampToValueAtTime(to, now + FADE_SECONDS);
  }
}
