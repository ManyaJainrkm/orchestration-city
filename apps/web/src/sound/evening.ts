/**
 * What is heard of La Diva's evening besides its music: heels, breaking stone and wood, water,
 * thunder. Each comes from where it happens, at the moment it happens in the programme, so the
 * sound can never drift from the picture. Follows the evening's clock (city/diva/drama.ts).
 */
import type { Happening, Programme } from "../city/diva/show.ts";
import type { Walker } from "../city/walk.ts";
import type { Mixer } from "./mixer.ts";
import { heel, shatter, splash, thunder } from "./noises.ts";
import { heardFrom } from "./street.ts";
import { RATE } from "./textures.ts";

/** How loud each is beside it, and the metres at which it is half as loud. She is large. */
const CARRIES: Record<Happening["kind"], { loud: number; half: number }> = {
  foot: { loud: 0.42, half: 24 },
  stomp: { loud: 1, half: 60 },
  crash: { loud: 0.6, half: 26 },
  splash: { loud: 0.4, half: 26 },
  plant: { loud: 0.3, half: 24 },
  // Only for whoever stands beside her: it goes on for as long as the build fails.
  tap: { loud: 0.12, half: 9 },
};
/** Anything older than this when it is noticed is left out: the clock was moved, not played. */
const LATE = 0.25;

/**
 * What falls between two moments of the evening, the first not included. Nothing, when the
 * clock was set back or jumped ahead (a flashback skipped, a replay stepped).
 */
export const between = (all: readonly Happening[], before: number, now: number): Happening[] =>
  now <= before || now - before > LATE ? [] : all.filter((h) => h.at > before && h.at <= now);

type Sound = "heel" | "stone" | "wood" | "splash" | "thunder";
const SOUNDS: Record<Sound, () => Float32Array<ArrayBuffer>> = {
  heel: () => heel(Math.random),
  stone: () => shatter({ seconds: 2.4, pieces: 150, hard: 1 }, Math.random),
  wood: () => shatter({ seconds: 1.5, pieces: 60, hard: 0.15 }, Math.random),
  splash: () => splash(Math.random),
  thunder: () => thunder(Math.random),
};
const OF: Record<Happening["kind"], readonly Sound[]> = {
  foot: ["heel"],
  stomp: ["heel", "stone"],
  crash: ["wood"],
  splash: ["splash"],
  plant: ["heel"],
  tap: ["heel"],
};

export class Commotion {
  readonly #mixer: Mixer;
  readonly #out: GainNode;
  readonly #made = new Map<Sound, AudioBuffer>();
  #t = 0;
  #flash = 0;

  constructor(mixer: Mixer) {
    this.#mixer = mixer;
    this.#out = new GainNode(mixer.ctx);
    this.#out.connect(mixer.city);
  }

  /** Called every frame with where the listener is, the evening's clock and its lightning. */
  follow(ears: Pick<Walker, "x" | "z" | "heading">, p: Programme | null, t: number, flash: number) {
    // What is played now comes out of the speakers a moment later, so it is played that early.
    const early = t + (this.#mixer.ctx.outputLatency || 0);
    const now = Math.abs(early - this.#t) < 0.05 ? Math.max(this.#t, early) : early;
    if (p) {
      // Made while the hall only glitches, so nothing is worked out in the middle of a stomp.
      if (this.#made.size === 0)
        for (const name of Object.keys(SOUNDS) as Sound[])
          window.setTimeout(() => this.#buffer(name), 60 * this.#made.size);
      for (const h of between(p.happenings, this.#t, now)) {
        const { gain, pan } = heardFrom(ears, { ...CARRIES[h.kind], x: h.x, z: h.z });
        const much = h.kind === "crash" || h.kind === "splash" ? 0.4 + 0.6 * h.size : 1;
        for (const s of OF[h.kind]) this.#play(s, gain * much, pan, h.size);
      }
      // Thunder follows its lightning; the flash of the breaking memorial has its own sound.
      if (flash > 0.4 && this.#flash <= 0.4 && Math.abs(t - p.breaks) > 0.5)
        this.#play("thunder", 0.34, Math.random() * 1.2 - 0.6, 0.5, 0.35 + Math.random() * 0.5);
    }
    this.#t = now;
    this.#flash = flash;
  }

  #buffer(name: Sound): AudioBuffer {
    const have = this.#made.get(name);
    if (have) return have;
    const data = SOUNDS[name]();
    const next = this.#mixer.ctx.createBuffer(1, data.length, RATE);
    next.copyToChannel(data, 0);
    this.#made.set(name, next);
    return next;
  }

  /** Bigger things sound lower. */
  #play(name: Sound, loud: number, side: number, size: number, wait = 0) {
    if (loud < 0.004) return;
    const { ctx } = this.#mixer;
    const source = new AudioBufferSourceNode(ctx, {
      buffer: this.#buffer(name),
      playbackRate: (1.15 - 0.3 * Math.min(1, size)) * (0.94 + 0.12 * Math.random()),
    });
    const pan = new StereoPannerNode(ctx, { pan: side });
    source
      .connect(new GainNode(ctx, { gain: loud }))
      .connect(pan)
      .connect(this.#out);
    source.onended = () => pan.disconnect();
    source.start(ctx.currentTime + wait);
  }

  close() {
    this.#out.gain.setTargetAtTime(0, this.#mixer.ctx.currentTime, 0.1);
    window.setTimeout(() => this.#out.disconnect(), 700);
  }
}
