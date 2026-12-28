/**
 * The one audio context and what everything goes through: the music and the city's own
 * sounds each have their own fader, then the volume, then a gentle limiter. Browsers only
 * start sound after a key or a click, so nothing is made before `unlock`.
 */
import { Tape } from "./tape.ts";

export interface Mixer {
  ctx: AudioContext;
  /** What the orchestra plays into. */
  music: GainNode;
  /** The street: fountain, birds, steps. */
  city: GainNode;
  /** What La Diva does to the city's own music: the orchestras and the street musicians. */
  tape: Tape;
}

export interface Loudness {
  muted: boolean;
  /** 0 to 1. */
  volume: number;
}

const SAVED = "sound";
const DEFAULT: Loudness = { muted: false, volume: 0.8 };

function remembered(): Loudness {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED) ?? "null") as Partial<Loudness> | null;
    const volume = Number(value?.volume ?? DEFAULT.volume);
    return {
      muted: value?.muted === true,
      volume: volume >= 0 && volume <= 1 ? volume : DEFAULT.volume,
    };
  } catch {
    return DEFAULT; // storage is switched off, or holds something else
  }
}

let state: Loudness | null = null;
let mixer: (Mixer & { out: GainNode }) | null = null;
const listeners = new Set<() => void>();

export const loudness = (): Loudness => (state ??= remembered());

export function onLoudness(heard: () => void): () => void {
  listeners.add(heard);
  return () => listeners.delete(heard);
}

/** Ears hear loudness by ratios, so the slider is squared. */
const gainOf = ({ muted, volume }: Loudness) => (muted ? 0 : volume ** 2);

export function setLoudness(change: Partial<Loudness>) {
  state = { ...loudness(), ...change };
  if (mixer) mixer.out.gain.setTargetAtTime(gainOf(state), mixer.ctx.currentTime, 0.04);
  try {
    localStorage.setItem(SAVED, JSON.stringify(state));
  } catch {
    // Not remembered, then.
  }
  for (const l of listeners) l();
}

/** The mixer, made the first time. Call it from a key or a click, or it stays silent. */
export function unlock(): Mixer {
  if (!mixer) {
    const ctx = new AudioContext({ latencyHint: "playback" });
    const limit = new DynamicsCompressorNode(ctx, {
      threshold: -8,
      knee: 6,
      ratio: 8,
      attack: 0.004,
      release: 0.2,
    });
    const out = new GainNode(ctx, { gain: gainOf(loudness()) });
    const music = new GainNode(ctx);
    const city = new GainNode(ctx);
    const tape = new Tape(ctx, out);
    music.connect(tape.in);
    city.connect(out);
    out.connect(limit).connect(ctx.destination);
    mixer = { ctx, music, city, tape, out };
  }
  if (mixer.ctx.state !== "running") void mixer.ctx.resume();
  return mixer;
}

/** The mixer if sound has been started, without starting it. */
export const started = (): Mixer | null => mixer;

/** Calls back at the first key or click, which is when a browser lets sound start. */
export function onFirstTouch(start: () => void): () => void {
  const events = ["pointerdown", "keydown"] as const;
  const once = () => {
    off();
    start();
  };
  const off = () => {
    for (const e of events) removeEventListener(e, once, true);
  };
  for (const e of events) addEventListener(e, once, true);
  return off;
}
