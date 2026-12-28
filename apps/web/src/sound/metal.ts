/**
 * Plays what La Diva's band has (band.ts) on real strings and drums, and her own voice over it
 * (voice.ts), in time with the evening: its clock is the evening's own (city/diva/drama.ts), so
 * the heel and the drum come down together, and a pause pauses it. It is played once: while she
 * waits at the hall afterwards nobody plays. Whenever she sings, the band makes room for her.
 *
 * Two guitarists play the same thing on either side, never with the same recording and never
 * at quite the same moment, which is what makes a metal band wide.
 */
import type { Programme } from "../city/diva/show.ts";
import { BEAT, type Sung } from "../city/diva/song.ts";
import type { Walker } from "../city/walk.ts";
import { type Amp, bassAmp, guitarAmp, leadAmp, microphone } from "./amp.ts";
import { bandOf, type Part, type Strike } from "./band.ts";
import list from "./band.json";
import type { Mixer } from "./mixer.ts";
import { heardAt, roomOf } from "./performance.ts";
import { soundIn } from "./samples.ts";
import { heardFrom } from "./street.ts";
import hers from "./voice.json";
import { type Phrase, phrasesOf, type Recording, recordingOf, sing } from "./voice.ts";
import voiceUrl from "./voice.m4a?url";

/** One recording. MIDI note 0 is a drum, `cents` how sharp it is, `db` what levels it. */
export interface Take {
  part: string;
  file: string;
  key: number;
  cents: number;
  db: number;
}
const takes: readonly Take[] = list;
const files = import.meta.glob<string>("./band/*.m4a", {
  query: "?url",
  import: "default",
  eager: true,
});

/** How loud each part is in the mix, in decibels. */
const MIX: Record<Part, number> = {
  chug: 3, power: 1, bass: 0, pluck: 0,
  kick: -2, snare: 2, highTom: 0, lowTom: 1, crash: 1, hat: -5, lead: 2,
}; // prettier-ignore
const STRINGS = ["chug", "power", "bass", "pluck", "lead"] as const satisfies readonly Part[];
const isString = (part: Part): part is (typeof STRINGS)[number] =>
  (STRINGS as readonly Part[]).includes(part);

/** Of the whole band, so that it is beside the orchestras what a rock band would be. */
const LEVEL = 0.5;

/** Sound is put in this many seconds before it is heard, or a slow frame leaves a hole. */
const AHEAD = 0.28;
/** Further out of step with the evening than this, and the band finds its place again. */
const SLIP = 0.07;
/** How long after a string is let go it can still be heard. */
const LETS_GO = 0.07;

const amount = (db: number) => 10 ** (db / 20);

/**
 * The recording for a note: of those nearest to it, another one each time round, so the same
 * stroke never sounds twice in a row like a machine.
 */
export function takeFor(all: readonly Take[], part: Part, key: number, turn: number): Take | null {
  // The solo's low notes are the same strings the others play.
  const mine = all.filter((t) => t.part === part || (part === "lead" && t.part === "power"));
  const near = mine.reduce((d, t) => Math.min(d, Math.abs(t.key - key)), Infinity);
  const best = mine.filter((t) => Math.abs(t.key - key) === near);
  return best[((turn % best.length) + best.length) % best.length] ?? null;
}

/** How fast a recording has to run to sound this note, in tune. */
export const rateFor = (take: Take, key: number) =>
  key ? 2 ** ((key - take.key - take.cents / 100) / 12) : 1;

/** What is struck between two moments, the last not included. */
export const due = <T extends { at: number }>(all: readonly T[], after: number, before: number) =>
  all.filter((s) => s.at >= after && s.at < before);

/** How many times a second a bent or shaken note is put where it belongs. */
const FINE = 200;
/**
 * What the left hand does to a note of the solo while it sounds, in semitones from its pitch:
 * pushed up to it from under it, held, and then shaken, a little wider all the time.
 */
export function handOn(
  { bend = 0, shake = false }: NonNullable<Strike["how"]>,
  lasts: number,
): Float32Array<ArrayBuffer> {
  // prettier-ignore
  const up = Math.min(0.17, lasts * 0.4);
  const stands = bend ? up + 0.1 : Math.min(0.16, lasts * 0.25);
  return Float32Array.from({ length: Math.max(2, Math.ceil(lasts * FINE)) }, (_, i) => {
    const t = i / FINE;
    const u = Math.min(1, t / up);
    const under = bend * (1 - u * u * (3 - 2 * u));
    const wide = shake ? 0.42 * Math.min(1, Math.max(0, (t - stands) / 0.45)) ** 0.7 : 0;
    // A finger only ever pulls a string sharp, so it is shaken from the note upwards.
    return -under + (wide * (1 - Math.cos(2 * Math.PI * 5.8 * Math.max(0, t - stands)))) / 2;
  });
}

/** Whether she is singing at a moment, or about to: then the band plays softer. */
export const singsAt = (sung: readonly Sung[], t: number) =>
  sung.some((n) => t > n.at - 0.12 && t < n.at + n.lasts + 0.05);

/** How hard the amplifiers are driven: more the worse it is, and the nearer she gets. */
export function driveAt(p: Pick<Programme, "from" | "severity">, t: number): number {
  const most = { brief: 5, serious: 9, severe: 15 }[p.severity];
  const { singing, holding, mending, bowing } = p.from;
  if (t < singing) return most * 0.65;
  if (t < holding) return most * (0.65 + (0.35 * (t - singing)) / (holding - singing));
  // It is fixed, and the noise goes out of the strings.
  if (t >= mending) return most + (2.2 - most) * Math.min(1, (t - mending) / (bowing - mending));
  return most;
}

/** How loud they play, as a story: a threat, a blow, room for her voice, everything, relief. */
export function loudAt({ from, breaks }: Pick<Programme, "from" | "breaks">, t: number): number {
  if (t < breaks) return 0.62;
  if (t < from.singing) return 1;
  if (t < from.serenade) return 0.84;
  if (t < from.solo) return 0.86;
  if (t < from.holding) return 0.92;
  if (t < from.mending) return 1;
  return t < from.bowing ? 0.5 : 0.38;
}

/** How loud and how clear she and her band are, by how far away: she fills the whole city. */
export function reach(metres: number): { gain: number; bright: number } {
  const open = 1 / (1 + (Math.max(0, metres - 12) / 85) ** 2);
  return { gain: Math.max(0.55, open), bright: 20000 * (0.1 + 0.9 * open) };
}

/** How much of itself the band keeps while she sings. */
const ROOM_FOR_HER = 0.62;
/** Her own level, beside theirs. */
const HER_LEVEL = 0.9;

export class Metal {
  readonly #mixer: Mixer;
  readonly #amps: { left: Amp; right: Amp; bass: Amp; lead: Amp };
  readonly #lips: AudioNode;
  readonly #drums: GainNode;
  readonly #all: GainNode;
  readonly #far: BiquadFilterNode;
  readonly #near: GainNode;
  readonly #pan: StereoPannerNode;
  readonly #sounds = new Map<string, AudioBuffer>();
  readonly #ringing = new Set<AudioBufferSourceNode>();
  #p: Programme | null = null;
  #strikes: Strike[] = [];
  /** What she sings, breath by breath, each made into sound before she gets to it. */
  #phrases: (Phrase & { sound: AudioBuffer | null })[] = [];
  #voice: Recording | null = null;
  /** Frames until the next breath is made. */
  #rests = 0;
  /** The audio clock's time at the evening's second 0; null while nothing plays. */
  #from: number | null = null;
  /** What was put in up to this second of the evening. */
  #done = 0;
  /** How often each part has played: another recording every time. */
  readonly #turns = new Map<Part, number>();

  constructor(mixer: Mixer) {
    const { ctx } = mixer;
    this.#mixer = mixer;
    this.#near = new GainNode(ctx, { gain: 0 });
    this.#pan = new StereoPannerNode(ctx);
    this.#far = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 20000, Q: 0.4 });
    // Everybody ducks a little under the drum, as on a record.
    const glue = new DynamicsCompressorNode(ctx, { threshold: -16, knee: 8, ratio: 3, attack: 0.012, release: 0.16 }); // prettier-ignore
    this.#all = new GainNode(ctx);
    const room = new ConvolverNode(ctx, { buffer: roomOf(ctx, 0.9) });
    const wet = new GainNode(ctx, { gain: 0.16 });
    this.#all.connect(glue);
    this.#all.connect(room).connect(wet).connect(glue);
    glue.connect(this.#far).connect(this.#near).connect(this.#pan).connect(mixer.city);

    // She is not squeezed together with the drums: beside them, and in a larger room.
    const her = new GainNode(ctx, { gain: HER_LEVEL });
    her.connect(this.#far);
    her
      .connect(new ConvolverNode(ctx, { buffer: roomOf(ctx, 2.4) }))
      .connect(new GainNode(ctx, { gain: 0.3 }))
      .connect(this.#far);
    this.#lips = microphone(ctx, her);

    const side = (pan: number) => {
      const to = new StereoPannerNode(ctx, { pan });
      to.connect(new GainNode(ctx, { gain: 0.34 })).connect(this.#all);
      return guitarAmp(ctx, to);
    };
    const low = new GainNode(ctx, { gain: 0.75 });
    low.connect(this.#all);
    // The solo in the middle, with an echo three sixteenths behind it.
    const solo = new GainNode(ctx, { gain: 0.42 });
    solo.connect(this.#all);
    const echo = new DelayNode(ctx, { delayTime: 0.75 * BEAT, maxDelayTime: 1 });
    const again = new GainNode(ctx, { gain: 0.28 });
    solo.connect(echo).connect(again).connect(echo);
    echo.connect(new GainNode(ctx, { gain: 0.24 })).connect(this.#all);
    this.#amps = { left: side(-0.8), right: side(0.8), bass: bassAmp(ctx, low), lead: leadAmp(ctx, solo) }; // prettier-ignore
    this.#drums = new GainNode(ctx, { gain: 0.9 });
    // Not one bright cymbal: what is up there is hers.
    this.#drums
      .connect(new BiquadFilterNode(ctx, { type: "highshelf", frequency: 6000, gain: -9 }))
      .connect(this.#all);
  }

  /** Called every frame with where the listener is and the evening's clock. */
  follow(
    ears: Pick<Walker, "x" | "z" | "heading">,
    p: Programme | null,
    { t, runs, at }: { t: number; runs: boolean; at: readonly [number, number] },
  ) {
    const { ctx } = this.#mixer;
    if (p !== this.#p) {
      this.#p = p;
      this.#strikes = p ? bandOf(p) : [];
      this.#phrases = p ? phrasesOf(p.sung).map((s) => ({ ...s, sound: null })) : [];
      this.#hush(0.4);
      if (p) this.#load();
    }
    this.#practise(t);
    if (!p || !runs) {
      this.#hush(0.15);
      return;
    }
    const now = ctx.currentTime;
    const from = heardAt(ctx, performance.now()) - t;
    if (this.#from === null) this.#start(from, t);
    else if (Math.abs(from - this.#from) > SLIP) {
      this.#hush(0.05);
      this.#start(from, t);
    }
    if (this.#from === null) return;

    const upTo = now + AHEAD - this.#from;
    for (const s of due(this.#strikes, this.#done, upTo)) this.#strike(s, this.#from + s.at);
    for (const s of due(this.#phrases, this.#done, upTo)) this.#sing(s, this.#from + s.at);
    this.#done = Math.max(this.#done, upTo);

    const drive = driveAt(p, t);
    for (const amp of [this.#amps.left, this.#amps.right])
      amp.gain.setTargetAtTime(drive, now, 0.2);
    this.#amps.bass.gain.setTargetAtTime(0.4 * drive, now, 0.2);
    // A solo is played with everything turned up, whatever has happened.
    this.#amps.lead.gain.setTargetAtTime(10 + 0.3 * drive, now, 0.2);
    const { gain, bright } = reach(Math.hypot(at[0] - ears.x, at[1] - ears.z));
    this.#near.gain.setTargetAtTime(LEVEL * gain, now, 0.12);
    // A little early, so that a loud part is loud from its first stroke.
    const room = singsAt(p.sung, t + 0.05) ? ROOM_FOR_HER : 1;
    this.#all.gain.setTargetAtTime(loudAt(p, t + 0.05) * room, now, room < 1 ? 0.05 : 0.02);
    this.#far.frequency.setTargetAtTime(bright, now, 0.12);
    const { pan } = heardFrom(ears, { x: at[0], z: at[1], loud: 1, half: 60 });
    this.#pan.pan.setTargetAtTime(pan * 0.5, now, 0.12);
  }

  #start(from: number, t: number) {
    this.#from = from;
    this.#done = t;
    // In the middle of a breath: from there on.
    const on = this.#phrases.find((s) => t > s.at && t < s.at + s.lasts - 0.3);
    if (on) this.#sing(on, from + on.at, t - on.at + 0.05);
  }

  /** Lets everything die away within some seconds. */
  #hush(seconds: number) {
    if (this.#from === null && this.#ringing.size === 0) return;
    this.#from = null;
    const now = this.#mixer.ctx.currentTime;
    this.#near.gain.setTargetAtTime(0, now, seconds / 4);
    for (const source of this.#ringing) source.stop(now + seconds);
    this.#ringing.clear();
  }

  #load() {
    const { ctx } = this.#mixer;
    if (!this.#voice)
      soundIn(ctx, voiceUrl).then(
        (b) => (this.#voice ??= recordingOf(b.getChannelData(0), b.sampleRate, hers)),
        () => undefined,
      );
    for (const { file } of takes) {
      const url = files[`./band/${file}.m4a`];
      if (!url || this.#sounds.has(file)) continue;
      // One that cannot be had is left out: the others play on.
      soundIn(this.#mixer.ctx, url).then((b) => this.#sounds.set(file, b), () => undefined); // prettier-ignore
    }
  }

  /**
   * Makes one breath of her song into sound, the next one she needs. One in a while is enough,
   * unless she needs it now: no frame has to wait for two.
   */
  #practise(t: number) {
    const voice = this.#voice;
    if (!voice) return;
    const waiting = this.#phrases.filter((s) => !s.sound);
    const next = waiting.find((s) => s.at + s.lasts > t) ?? waiting[0];
    if (!next || (this.#rests-- > 0 && !(next.at > t && next.at < t + 1.5))) return;
    this.#rests = 12;
    const { rate } = voice.cycles;
    const made = sing(next, voice);
    next.sound = new AudioBuffer({ length: made.length, sampleRate: rate });
    next.sound.copyToChannel(new Float32Array(made), 0);
  }

  /** One breath, from its beginning or from some seconds into it. */
  #sing({ sound }: { sound: AudioBuffer | null }, at: number, into = 0) {
    if (!sound) return;
    const { ctx } = this.#mixer;
    const source = new AudioBufferSourceNode(ctx, { buffer: sound });
    const gain = new GainNode(ctx, { gain: into ? 0 : 1 });
    const late = Math.max(0, ctx.currentTime - at - into);
    const start = Math.max(ctx.currentTime, at + into);
    if (into) gain.gain.setTargetAtTime(1, start, 0.03);
    source.connect(gain).connect(this.#lips);
    source.start(start, into + late);
    this.#keep(source, gain);
  }

  #strike(s: Strike, at: number) {
    const turn = (this.#turns.get(s.part) ?? 0) + 1;
    this.#turns.set(s.part, turn);
    if (!isString(s.part)) return this.#sound(s, takeFor(takes, s.part, s.key, turn), at, this.#drums); // prettier-ignore
    if (s.part === "lead")
      return this.#sound(s, takeFor(takes, s.part, s.key, turn), at, this.#amps.lead.in);
    if (s.part === "bass" || s.part === "pluck")
      return this.#sound(s, takeFor(takes, s.part, s.key, turn), at, this.#amps.bass.in);
    this.#sound(s, takeFor(takes, s.part, s.key, turn), at, this.#amps.left.in);
    // The other guitarist: another recording, a few thousandths of a second later.
    const late = 0.004 + 0.009 * Math.random();
    this.#sound(s, takeFor(takes, s.part, s.key, turn + 1), at + late, this.#amps.right.in);
  }

  #sound(s: Strike, take: Take | null, at: number, to: AudioNode) {
    const buffer = take && this.#sounds.get(take.file);
    if (!take || !buffer) return;
    const { ctx } = this.#mixer;
    const start = Math.max(ctx.currentTime, at);
    const loud = amount(take.db + MIX[s.part]) * s.loud ** 1.5;
    const rate = rateFor(take, s.key);
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate });
    const gain = new GainNode(ctx, { gain: loud });
    const { how } = s;
    if (how?.bend || how?.shake)
      source.playbackRate.setValueCurveAtTime(handOn(how, s.lasts).map((v) => rate * 2 ** (v / 12)), start, s.lasts); // prettier-ignore
    // A note that a finger hammers has no stroke of the pick in it.
    const into = how && how.by !== "pick" ? (how.by === "tap" ? 0.012 : 0.028) : 0;
    if (into) {
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(loud, start + 0.005);
    }
    const letsGo = how ? 0.02 : LETS_GO;
    if (s.lasts) {
      gain.gain.setValueAtTime(loud, at + s.lasts);
      gain.gain.linearRampToValueAtTime(0, at + s.lasts + letsGo);
    }
    source.connect(gain).connect(to);
    source.start(start, into);
    if (s.lasts) source.stop(Math.max(start, at + s.lasts + letsGo));
    this.#keep(source, gain);
  }

  /** Holds on to what sounds, to be able to stop it. */
  #keep(source: AudioBufferSourceNode, gain: GainNode) {
    this.#ringing.add(source);
    source.onended = () => {
      this.#ringing.delete(source);
      gain.disconnect();
    };
  }

  close() {
    this.#hush(0.4);
    window.setTimeout(() => this.#pan.disconnect(), 700);
  }
}
