/**
 * One performance of a score (D43). The audio clock is the only clock: notes are handed to
 * it a little ahead of time, and the stage asks it, each frame, how far the music is. So a
 * dropped frame or a slow moment never puts the players out of step with the sound.
 */
import { plan, secondsPerTick, type Trigger } from "@orchestration-city/player";
import type { Score } from "@orchestration-city/schema";
import type { Mixer } from "./mixer.ts";
import { orchestra, soundsFor } from "./samples.ts";

export type Progress =
  | { kind: "loading"; ready: number; all: number }
  | { kind: "playing" }
  | { kind: "paused" }
  | { kind: "ended" }
  | { kind: "failed" };

/** Notes are scheduled this far ahead: hidden pages only wake up once a second. */
const AHEAD = 1.4;
const EVERY_MS = 150;
/** From pressing play to the first note: time for the conductor to raise the baton. */
const UPBEAT = 0.35;
const FADE = 0.08;
/** How soft the others are while one section is listened to, and how loud it is. */
const BEHIND = 0.3;
const FORWARD = 1.25;

/** The index of the first trigger at or after a time; triggers are in order of time. */
export function firstFrom(triggers: readonly Pick<Trigger, "time">[], time: number): number {
  let [low, high] = [0, triggers.length];
  while (low < high) {
    const mid = (low + high) >> 1;
    if ((triggers[mid]?.time ?? 0) < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

type Clock = Pick<
  AudioContext,
  "currentTime" | "outputLatency" | "baseLatency" | "getOutputTimestamp"
>;

/**
 * The audio time leaving the speakers at a moment of the page's clock. `currentTime` moves in
 * steps of up to 25 ms; the browser's output timestamp says which moment of sound went out
 * when, so between two steps the time runs on smoothly.
 */
export function heardAt(ctx: Clock, now: number): number {
  const late = ctx.outputLatency || ctx.baseLatency || 0;
  const { contextTime = 0, performanceTime = 0 } = ctx.getOutputTimestamp?.() ?? {};
  const smooth = contextTime + (now - performanceTime) / 1000;
  const stepped = ctx.currentTime - late;
  // Some browsers give a timestamp that is empty or stands still: then the steps will do.
  return contextTime > 0 && Math.abs(smooth - stepped) < 0.15 ? smooth : stepped;
}

/** A room's echo: noise that dies away, a little different in each ear. */
export function roomOf(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const length = Math.floor(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const out = buffer.getChannelData(c);
    let soft = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // High notes die first in a hall full of velvet.
      soft += (Math.random() * 2 - 1 - soft) * (0.5 - 0.38 * t);
      out[i] = soft * (1 - t) ** 3.2;
    }
  }
  return buffer;
}

export class Performance {
  readonly score: Score;
  readonly length: number;
  readonly #mixer: Mixer;
  readonly #triggers: Trigger[];
  readonly #sections: { bus: GainNode; pan: StereoPannerNode }[];
  readonly #out: GainNode;
  readonly #door: BiquadFilterNode;
  readonly #near: GainNode;
  /** What `door` and `near` were last set to, as the street asks every frame. */
  #open = 1;
  #loud = 1;
  #sounds = new Map<string, AudioBuffer>();
  #ringing = new Set<{ source: AudioBufferSourceNode; end: number }>();
  /** The audio clock's time at which the score's second 0 is; null when not playing. */
  #from: number | null = null;
  /** Seconds into the score while paused. */
  #held = 0;
  #next = 0;
  #timer = 0;
  #state: Progress = { kind: "loading", ready: 0, all: 0 };
  readonly #heard = new Set<() => void>();

  constructor(score: Score, mixer: Mixer) {
    const { ctx } = mixer;
    this.score = score;
    this.#mixer = mixer;
    this.#triggers = plan(score, orchestra);
    this.length = score.lengthTicks * secondsPerTick(score);
    this.#out = new GainNode(ctx);
    this.#door = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000, Q: 0.4 });
    const room = new ConvolverNode(ctx, { buffer: roomOf(ctx, 1.9) });
    const wet = new GainNode(ctx, { gain: 0.32 });
    this.#near = new GainNode(ctx);
    this.#out.connect(this.#door).connect(this.#near).connect(mixer.music);
    this.#out.connect(room).connect(wet).connect(this.#door);
    this.#sections = score.players.map((_, player) => {
      const pan = new StereoPannerNode(ctx, {
        pan: this.#triggers.find((t) => t.player === player)?.pan ?? 0,
      });
      const bus = new GainNode(ctx);
      bus.connect(pan).connect(this.#out);
      return { bus, pan };
    });
  }

  // ---------------------------------------------------------------- what it tells

  get state(): Progress {
    return this.#state;
  }

  subscribe = (heard: () => void): (() => void) => {
    this.#heard.add(heard);
    return () => this.#heard.delete(heard);
  };

  #set(state: Progress) {
    this.#state = state;
    for (const h of this.#heard) h();
  }

  /** Seconds into the score of what is coming out of the speakers now. */
  time(): number {
    if (this.#from === null) return this.#held;
    const heard = heardAt(this.#mixer.ctx, performance.now());
    return Math.max(0, Math.min(this.length, heard - this.#from));
  }

  /** Whether the players have something to move to. */
  get playing(): boolean {
    return this.#from !== null;
  }

  // ---------------------------------------------------------------- what it does

  /** Loads what the piece needs and starts, unless it was closed or paused meanwhile. */
  async begin() {
    try {
      this.#sounds = await soundsFor(
        this.#mixer.ctx,
        this.#triggers.map((t) => t.sample),
        (ready, all) => {
          if (this.#state.kind === "loading") this.#set({ kind: "loading", ready, all });
        },
      );
    } catch {
      if (this.#state.kind === "loading") this.#set({ kind: "failed" });
      return;
    }
    if (this.#state.kind === "loading") this.play();
  }

  play() {
    if (this.playing || this.#sounds.size === 0) return;
    const { ctx } = this.#mixer;
    if (ctx.state !== "running") void ctx.resume();
    if (this.#held >= this.length) this.#held = 0;
    this.#next = firstFrom(this.#triggers, this.#held);
    this.#from = ctx.currentTime + UPBEAT - this.#held;
    // After whatever was still fading has gone.
    this.#out.gain.setValueAtTime(1, ctx.currentTime + 2 * FADE);
    this.#timer = window.setInterval(() => this.#schedule(), EVERY_MS);
    this.#set({ kind: "playing" });
    this.#schedule();
  }

  pause() {
    if (!this.playing) {
      if (this.#state.kind === "loading") this.#set({ kind: "paused" });
      return;
    }
    this.#held = this.time();
    this.#stop();
    this.#set({ kind: "paused" });
  }

  /** Goes to a second of the score, playing on if it was playing. */
  seek(time: number) {
    const on = this.playing;
    if (on) this.#stop();
    this.#held = Math.min(this.length, Math.max(0, time));
    if (on) this.play();
    else this.#set({ kind: "paused" });
  }

  /** Brings one player forward and the others back, or everyone level again. */
  feature(player: number | null) {
    const now = this.#mixer.ctx.currentTime;
    this.#sections.forEach(({ bus }, i) => {
      const gain = player === null ? 1 : i === player ? FORWARD : BEHIND;
      bus.gain.setTargetAtTime(gain, now, 0.25);
    });
  }

  /** Behind a closed door (0) or in the hall (1), moving over some seconds. */
  door(open: number, seconds = 1.5) {
    if (Math.abs(open - this.#open) < 0.01) return;
    this.#open = open;
    const now = this.#mixer.ctx.currentTime;
    this.#door.frequency.setTargetAtTime(260 * (20000 / 260) ** open, now, seconds / 4);
  }

  /** How loud it is from where the visitor stands: 1 in the hall, 0 out of earshot. */
  near(loud: number, seconds = 0.8) {
    if (Math.abs(loud - this.#loud) < 0.01 && loud !== 0 && loud !== 1) return;
    if (loud === this.#loud) return;
    this.#loud = loud;
    this.#near.gain.setTargetAtTime(loud, this.#mixer.ctx.currentTime, seconds / 4);
  }

  /** Fades out and lets go of everything. */
  close(seconds = 0.6) {
    this.#set({ kind: "ended" });
    this.#heard.clear();
    this.#stop(seconds);
    window.setTimeout(() => this.#near.disconnect(), seconds * 1000 + 200);
  }

  #stop(fade = FADE) {
    window.clearInterval(this.#timer);
    this.#from = null;
    const now = this.#mixer.ctx.currentTime;
    this.#out.gain.cancelScheduledValues(now);
    this.#out.gain.setValueAtTime(this.#out.gain.value, now);
    this.#out.gain.linearRampToValueAtTime(0, now + fade);
    for (const { source } of this.#ringing) source.stop(now + fade + 0.02);
    this.#ringing.clear();
  }

  #schedule() {
    if (this.#from === null) return;
    const { ctx } = this.#mixer;
    const now = ctx.currentTime;
    for (; this.#next < this.#triggers.length; this.#next++) {
      const t = this.#triggers[this.#next];
      if (!t || this.#from + t.time > now + AHEAD) break;
      // A page that slept too long leaves out what it missed rather than playing it at once.
      if (this.#from + t.time < now - 0.05) continue;
      this.#sound(t, Math.max(now, this.#from + t.time));
    }
    for (const r of this.#ringing) if (r.end < now) this.#ringing.delete(r);
    if (now - this.#from > this.length + 1.5) {
      this.#held = this.length;
      this.#stop();
      this.#set({ kind: "ended" });
    }
  }

  #sound(t: Trigger, at: number) {
    const buffer = this.#sounds.get(t.sample);
    const to = this.#sections[t.player]?.bus;
    if (!buffer || !to) return;
    const { ctx } = this.#mixer;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: t.rate });
    const gain = new GainNode(ctx, { gain: t.gain });
    const end = at + t.hold + t.release;
    // Full while the note is held, then dying away as the bow leaves the string.
    gain.gain.setValueAtTime(t.gain, at + t.hold);
    gain.gain.linearRampToValueAtTime(0, end);
    source.connect(gain).connect(to);
    source.start(at);
    source.stop(end);
    const ring = { source, end };
    this.#ringing.add(ring);
    source.onended = () => {
      this.#ringing.delete(ring);
      gain.disconnect();
    };
  }
}
