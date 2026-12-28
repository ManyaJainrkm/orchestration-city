/**
 * The city as the visitor hears it: the fountain, the canal, rain over a hall whose CI fails,
 * the street musicians, birds in the evening trees and their own steps on the stones. Each
 * comes from where it is and fades with distance. The numbers are pure and tested; the audio
 * nodes only follow them.
 */
import { facing, type Walker } from "../city/walk.ts";
import type { Mixer } from "./mixer.ts";
import { accordion, bell, freewheel, guitar, RATE, step, water } from "./textures.ts";

type Spot = Pick<Walker, "x" | "z" | "heading">;

/** A place that sounds: how loud beside it, and the metres at which it is half as loud. */
export interface Source {
  x: number;
  z: number;
  loud: number;
  half: number;
}

/** Nothing is heard further away than this many times its `half`. */
const OUT_OF_EARSHOT = 7;

/** How loud a place is from where the visitor stands, and on which side, -1 left to 1 right. */
export function heardFrom(w: Spot, s: Source): { gain: number; pan: number } {
  const [dx, dz] = [s.x - w.x, s.z - w.z];
  const d = Math.hypot(dx, dz);
  const far = d / s.half;
  const edge = Math.max(0, Math.min(1, (OUT_OF_EARSHOT - far) / 2));
  const [fx, fz] = facing(w.heading);
  // Beside a wide thing like the fountain it is all round, not in one ear.
  const side = d > 0 ? (dx * -fz + dz * fx) / d : 0;
  return { gain: (s.loud / (1 + far * far)) * edge, pan: side * 0.75 * Math.min(1, d / 5) };
}

/** How many feet came down as the walk went from one phase to the next: one each half turn. */
export function footfalls(before: number, after: number): number {
  // The leg is furthest forward a quarter turn in; the foot lands just after.
  const count = (phase: number) => Math.floor((phase - Math.PI / 2 - 0.35) / Math.PI);
  return Math.abs(count(after) - count(before));
}

/** The nearest point of the water, as a place that sounds. */
export function nearestWater(
  w: Spot,
  line: readonly (readonly [number, number])[],
): { x: number; z: number } {
  let best = { x: 0, z: 0, d: Infinity };
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    if (!a || !b) continue;
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = ((w.x - a[0]) * dx + (w.z - a[1]) * dz) / (dx * dx + dz * dz);
    const k = Math.max(0, Math.min(1, t));
    const [x, z] = [a[0] + dx * k, a[1] + dz * k];
    const d = Math.hypot(x - w.x, z - w.z);
    if (d < best.d) best = { x, z, d };
  }
  return best;
}

export interface Musician {
  x: number;
  z: number;
  plays: "accordion" | "guitar";
}

export interface Places {
  canal: readonly (readonly [number, number])[];
  /** The halls with rain over them. */
  rain: readonly { x: number; z: number }[];
  musicians: readonly Musician[];
}

/** The sounds are kept while the page is open: a second visit to the plaza starts at once. */
const made = new Map<string, AudioBuffer>();
function buffer(ctx: BaseAudioContext, name: string, make: () => Float32Array<ArrayBuffer>) {
  const have = made.get(name);
  if (have) return have;
  const data = make();
  const next = ctx.createBuffer(1, data.length, RATE);
  next.copyToChannel(data, 0);
  made.set(name, next);
  return next;
}

/** How often the places are listened to again, in seconds. */
const LISTEN = 0.1;

export class Street {
  readonly #mixer: Mixer;
  readonly #places: Places;
  readonly #out: GainNode;
  /** The musicians: like the halls, they play into whatever La Diva does to music. */
  readonly #tunes: GainNode;
  /** How bad the weather is, 0 to 1 (La Diva's storm). */
  storm = 0;
  /** How hard a spring shower rains, 0 to 1 (city/season.ts): much softer than a storm. */
  shower = 0;
  readonly #playing: AudioBufferSourceNode[] = [];
  readonly #voices = new Map<
    string,
    { gain: GainNode; pan: StereoPannerNode; source?: AudioBufferSourceNode }
  >();
  #wait = 0;
  #phase: number | null = null;
  #bird = 2.5;
  #left = false;
  #closed = false;

  constructor(mixer: Mixer, places: Places) {
    const { ctx } = mixer;
    this.#mixer = mixer;
    this.#places = places;
    this.#out = new GainNode(ctx, { gain: 0 });
    this.#out.connect(mixer.city);
    this.#out.gain.setTargetAtTime(1, ctx.currentTime, 0.5);
    this.#tunes = new GainNode(ctx);
    this.#tunes.connect(mixer.tape.in);
    const { random } = Math;
    this.#loop("fountain", () => water({ seconds: 6, low: 500, high: 3800, drops: 260 }, random));
    this.#loop("canal", () => water({ seconds: 7, low: 120, high: 900, drops: 14 }, random));
    // The evening itself: air in the trees and a city far off, the same everywhere.
    this.#loop("air", () => water({ seconds: 8, low: 60, high: 420, drops: 0 }, random));
    this.#voices.get("air")?.gain.gain.setTargetAtTime(0.05, ctx.currentTime, 1);
    if (places.rain.length > 0)
      this.#loop("rain", () => water({ seconds: 5, low: 900, high: 7000, drops: 120 }, random));
    for (const plays of new Set(places.musicians.map((m) => m.plays)))
      this.#loop(plays, plays === "guitar" ? () => guitar(random) : accordion, this.#tunes);
    this.#loop("tyres", () => water({ seconds: 4, low: 180, high: 1500, drops: 0 }, random));
    this.#loop("freewheel", () => freewheel(random));
  }

  #loop(name: string, make: () => Float32Array<ArrayBuffer>, to = this.#out) {
    const { ctx } = this.#mixer;
    const gain = new GainNode(ctx, { gain: 0 });
    const pan = new StereoPannerNode(ctx);
    gain.connect(pan).connect(to);
    this.#voices.set(name, { gain, pan });
    // One after another, off to the side of the picture: none of them is needed at once.
    window.setTimeout(() => {
      if (this.#closed) return;
      const sound = buffer(ctx, name, make);
      const source = new AudioBufferSourceNode(ctx, { buffer: sound, loop: true });
      source.connect(gain);
      source.start(0, Math.random() * sound.duration);
      this.#playing.push(source);
      const voice = this.#voices.get(name);
      if (voice) voice.source = source;
    }, 150 * this.#voices.size);
  }

  /**
   * Called every frame with where the visitor is, how far their walk has turned, how fast
   * they go (0 to 1 and over), how loud a hall's music is, which the musicians give way to,
   * and how they ride, when they are on the bicycle.
   */
  follow(
    w: Spot,
    dt: number,
    phase: number,
    pace: number,
    music = 0,
    ride: { speed: number; pushing: boolean } | null = null,
  ) {
    if (this.#phase !== null && footfalls(this.#phase, phase) > 0 && pace > 0.08) this.#step(pace);
    this.#phase = phase;
    if ((this.#bird -= dt) < 0) {
      // No bird sings in a storm.
      if (this.storm < 0.2) this.#sing();
      this.#bird = 3.5 + Math.random() * 9;
    }
    if ((this.#wait -= dt) > 0) return;
    this.#wait = LISTEN;
    this.#roll(ride);
    this.#pour();
    const { canal, rain, musicians } = this.#places;
    this.#hear("fountain", w, [{ x: 0, z: 0, loud: 0.62, half: 6 }]);
    this.#hear("canal", w, [{ ...nearestWater(w, canal), loud: 0.32, half: 7 }]);
    this.#hear(
      "rain",
      w,
      rain.map((r) => ({ ...r, loud: 0.16, half: 9 })),
    );
    for (const plays of ["accordion", "guitar"] as const)
      this.#hear(
        plays,
        w,
        musicians
          .filter((m) => m.plays === plays)
          .map((m) => ({ ...m, loud: 0.2 * (1 - 0.85 * music), half: 4.5 })),
      );
  }

  /** Rain on every roof and stone, in a storm or a shower. Only made once there is one. */
  #pour() {
    const loud = Math.max(0.1 * this.storm, 0.028 * this.shower);
    if (loud < 0.001 && !this.#voices.has("downpour")) return;
    if (!this.#voices.has("downpour"))
      this.#loop("downpour", () => water({ seconds: 5, low: 700, high: 5200, drops: 90 }, Math.random)); // prettier-ignore
    const now = this.#mixer.ctx.currentTime;
    this.#voices.get("downpour")?.gain.gain.setTargetAtTime(loud, now, 0.5);
  }

  /** The bicycle: tyres on the stones, and the wheel ticking while the feet rest. */
  #roll(ride: { speed: number; pushing: boolean } | null) {
    const now = this.#mixer.ctx.currentTime;
    const speed = ride?.speed ?? 0;
    this.#voices.get("tyres")?.gain.gain.setTargetAtTime(Math.min(0.16, speed * 0.017), now, 0.15);
    const wheel = this.#voices.get("freewheel");
    if (!wheel) return;
    const ticks = ride && !ride.pushing && speed > 0.3;
    wheel.gain.gain.setTargetAtTime(ticks ? 0.05 : 0, now, 0.05);
    wheel.source?.playbackRate.setTargetAtTime(Math.max(0.15, speed / 5), now, 0.1);
  }

  /** Ding ding. */
  bell() {
    const { ctx } = this.#mixer;
    const sound = buffer(ctx, "bell", bell);
    const source = new AudioBufferSourceNode(ctx, { buffer: sound });
    source.connect(new GainNode(ctx, { gain: 0.16 })).connect(this.#out);
    source.start();
  }

  /** One sound from the nearest of its places: the loudest is the one that is heard. */
  #hear(name: string, w: Spot, sources: readonly Source[]) {
    const voice = this.#voices.get(name);
    if (!voice) return;
    let best = { gain: 0, pan: 0 };
    for (const s of sources) {
      const now = heardFrom(w, s);
      if (now.gain > best.gain) best = now;
    }
    const now = this.#mixer.ctx.currentTime;
    voice.gain.gain.setTargetAtTime(best.gain, now, 0.12);
    voice.pan.pan.setTargetAtTime(best.pan, now, 0.12);
  }

  #step(pace: number) {
    const { ctx } = this.#mixer;
    const n = Math.floor(Math.random() * 5);
    const source = new AudioBufferSourceNode(ctx, {
      buffer: buffer(ctx, `step ${String(n)}`, () => step(Math.random)),
      playbackRate: 0.92 + Math.random() * 0.16,
    });
    const gain = new GainNode(ctx, { gain: 0.04 + 0.055 * Math.min(1.3, pace) });
    this.#left = !this.#left;
    const pan = new StereoPannerNode(ctx, { pan: this.#left ? -0.1 : 0.1 });
    source.connect(gain).connect(pan).connect(this.#out);
    source.start();
  }

  /** A blackbird's phrase, as in Paris on a spring evening: a few fluted notes and a twitter. */
  #sing() {
    const { ctx } = this.#mixer;
    const { random } = Math;
    const near = random() ** 2;
    const out = new GainNode(ctx, { gain: 0.008 + 0.03 * near });
    const pan = new StereoPannerNode(ctx, { pan: random() * 1.6 - 0.8 });
    // Far birds are duller.
    const air = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 2200 + 5000 * near });
    out.connect(air).connect(pan).connect(this.#out);
    let at = ctx.currentTime + 0.05;
    const notes = 3 + Math.floor(random() * 4);
    for (let n = 0; n <= notes; n++) {
      const twitter = n === notes;
      const lasts = twitter ? 0.05 : 0.09 + random() * 0.17;
      for (let k = 0; k < (twitter ? 4 : 1); k++) {
        const voice = new OscillatorNode(ctx, { type: "sine" });
        const loud = new GainNode(ctx, { gain: 0 });
        const pitch = twitter ? 4200 + random() * 1600 : 1500 + random() * 1300;
        voice.frequency.setValueAtTime(pitch, at);
        voice.frequency.exponentialRampToValueAtTime(pitch * (0.8 + random() * 0.45), at + lasts);
        loud.gain.setValueAtTime(0, at);
        loud.gain.linearRampToValueAtTime(twitter ? 0.3 : 1, at + lasts * 0.25);
        loud.gain.linearRampToValueAtTime(0, at + lasts);
        voice.connect(loud).connect(out);
        voice.start(at);
        voice.stop(at + lasts + 0.02);
        at += lasts + (twitter ? 0.02 : 0.03 + random() * 0.09);
      }
    }
    window.setTimeout(() => pan.disconnect(), (at - ctx.currentTime + 1) * 1000);
  }

  close(seconds = 0.5) {
    this.#closed = true;
    const now = this.#mixer.ctx.currentTime;
    this.#out.gain.setTargetAtTime(0, now, seconds / 4);
    this.#tunes.gain.setTargetAtTime(0, now, seconds / 4);
    window.setTimeout(
      () => {
        for (const source of this.#playing) source.stop();
        this.#out.disconnect();
        this.#tunes.disconnect();
      },
      seconds * 1000 + 200,
    );
  }
}
