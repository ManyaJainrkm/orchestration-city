/**
 * What the city's own music goes through: the street musicians and the halls play into it, and
 * it does nothing until La Diva comes (docs/la-diva.md). Then it behaves like a tape machine
 * somebody leans on: the pitch wanders, the sound goes dull, and when she rises the reels are
 * stopped, so the music sinks and is gone. After her bow it comes back as if nothing happened.
 *
 * All of it is one delay that changes its length: a delay that grows by a second a second has
 * stopped the music.
 */
import type { Programme } from "../city/diva/show.ts";

/** Seconds the music takes to sink to nothing, and to come back. */
export const STOPS = 0.95;
const RETURNS = 3.5;
/** The delay while nothing is wrong: room for the pitch to wander both ways. */
const REST = 0.02;
/** How the pitch wanders: times a second, and how far, in seconds of delay. */
const WOW = 0.6;
const DEPTH = 0.011;

export interface Tunes {
  /** Whether the city's musicians can be heard at all. */
  on: boolean;
  /** How far out of true they are, 0 to 1. */
  warp: number;
}

/**
 * The city's music at a moment of her evening: out of true while the hall glitches, gone from
 * the moment she rises, back once she has bowed, or once she has sung all she had to sing and
 * only waits (`settled`, in seconds): then the city is its own again, though she is still there.
 */
export function tunesAt(
  p: Pick<Programme, "from"> | null,
  { t, settled, warp }: { t: number; settled: number; warp: number },
): Tunes {
  if (!p) return { on: true, warp: 0 };
  if (t < p.from.rising || t >= p.from.homeward) return { on: true, warp };
  return { on: settled > 0, warp: 0 };
}

export class Tape {
  readonly #ctx: BaseAudioContext;
  readonly in: GainNode;
  readonly #delay: DelayNode;
  readonly #wow: GainNode;
  readonly #dull: BiquadFilterNode;
  readonly #out: GainNode;
  #on = true;
  #warp = 0;
  /** When the reels have come to rest, in the context's time. */
  #still = Infinity;

  constructor(ctx: BaseAudioContext, to: AudioNode) {
    this.#ctx = ctx;
    this.in = new GainNode(ctx);
    this.#delay = new DelayNode(ctx, { maxDelayTime: 2, delayTime: REST });
    this.#dull = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000, Q: 0.4 });
    this.#out = new GainNode(ctx);
    this.#wow = new GainNode(ctx, { gain: 0 });
    const turn = new OscillatorNode(ctx, { frequency: WOW });
    turn.connect(this.#wow).connect(this.#delay.delayTime);
    turn.start();
    this.in.connect(this.#delay).connect(this.#dull).connect(this.#out).connect(to);
  }

  /** Nothing comes out any more, so whoever plays into it may stop. */
  get silent(): boolean {
    return !this.#on && this.#ctx.currentTime > this.#still;
  }

  follow({ on, warp }: Tunes) {
    const now = this.#ctx.currentTime;
    if (on !== this.#on) {
      this.#on = on;
      if (on) this.#start(now, RETURNS);
      else this.#stop(now);
    }
    if (!on || Math.abs(warp - this.#warp) < 0.02) return;
    this.#warp = warp;
    this.#wow.gain.setTargetAtTime(DEPTH * warp, now, 0.2);
    this.#dull.frequency.setTargetAtTime(20000 * (1600 / 20000) ** warp, now, 0.2);
  }

  /** At once as it should be: the visitor has gone into a hall, or to another page. */
  reset() {
    this.#on = true;
    this.#warp = 0;
    this.#start(this.#ctx.currentTime, 0.1);
  }

  #stop(now: number) {
    const { delayTime } = this.#delay;
    this.#still = now + STOPS;
    this.#warp = 0;
    this.#wow.gain.setTargetAtTime(0, now, 0.05);
    // From full speed to none: the delay is the square of the time, so its slope runs 0 to 1.
    const curve = Float32Array.from({ length: 48 }, (_, i) => REST + (STOPS / 2) * (i / 47) ** 2);
    delayTime.cancelScheduledValues(now);
    delayTime.setValueCurveAtTime(curve, now, STOPS);
    this.#out.gain.cancelScheduledValues(now);
    this.#out.gain.setValueAtTime(this.#out.gain.value, now);
    this.#out.gain.setValueAtTime(this.#out.gain.value, now + STOPS * 0.6);
    this.#out.gain.linearRampToValueAtTime(0, now + STOPS);
  }

  #start(now: number, seconds: number) {
    const { delayTime } = this.#delay;
    this.#still = Infinity;
    delayTime.cancelScheduledValues(now);
    delayTime.setValueAtTime(REST, now);
    this.#wow.gain.cancelScheduledValues(now);
    this.#wow.gain.setValueAtTime(0, now);
    this.#dull.frequency.cancelScheduledValues(now);
    this.#dull.frequency.setValueAtTime(20000, now);
    this.#out.gain.cancelScheduledValues(now);
    this.#out.gain.setValueAtTime(this.#out.gain.value, now);
    this.#out.gain.linearRampToValueAtTime(1, now + seconds);
  }
}
