import type { Instrument, Score } from "@orchestration-city/schema";
import type { Region, Samples } from "./sfz.ts";

/**
 * Score -> sample triggers. The browser and the offline renderer both play exactly this
 * list, so a listening clip sounds like the site.
 */

/** Every instrument's recordings, the violas' short bow strokes, and what the beat strikes. */
export type Orchestra = Record<Instrument, Samples> & { violaShort: Samples; beat: Samples };

/** Viola notes this many ticks long or shorter are played off the string (an ostinato). */
const SHORT_TICKS = 2;
/** The longest a note rings after it ends, in seconds. */
const LONGEST_RELEASE = 1.4;
/** How far to the sides the sections sit, where 1 is all the way. */
const WIDTH = 0.62;

export interface Trigger {
  /** Seconds from the start of the score. */
  time: number;
  /** Seconds the note is held before its release. */
  hold: number;
  /** Seconds the release fades over. */
  release: number;
  /** The name of a recording (sounds.json). */
  sample: string;
  /** Playback rate: 1 plays the sample at its recorded pitch. */
  rate: number;
  /** Linear gain from the region volume and the note velocity. */
  gain: number;
  /** Where it sounds from: -1 is all the way left, 1 all the way right. */
  pan: number;
  /** Index into score.players, so the stage can show who plays. */
  player: number;
}

export const secondsPerTick = (score: Pick<Score, "bpm">): number => 60 / score.bpm / 4;

export function plan(score: Score, orchestra: Orchestra): Trigger[] {
  const tick = secondsPerTick(score);
  const rounds = new Map<string, number>();
  const pans = placesOf(score);
  return score.notes.map((n) => {
    const player = score.players[n.player];
    const plays = player === undefined || player.kind === "beat" ? "beat" : player.instrument;
    const name = plays === "viola" && n.length <= SHORT_TICKS ? "violaShort" : plays;
    const samples = orchestra[name];
    // Recordings of one note take turns. Everything the beat strikes has turns of its own.
    const turns = plays === "beat" ? `beat ${String(n.pitch)}` : name;
    const round = rounds.get(turns) ?? 0;
    rounds.set(turns, round + 1);
    const region = pick(samples, n.pitch, n.velocity, (round % samples.seqLength) + 1);
    return {
      time: n.start * tick,
      hold: n.length * tick,
      release: Math.min(samples.release, LONGEST_RELEASE),
      sample: region.sample,
      rate: 2 ** ((n.pitch - region.keycenter - (region.cents ?? 0) / 100) / 12),
      // SFZ's default velocity curve: amplitude follows velocity squared.
      gain: 10 ** (region.volumeDb / 20) * (n.velocity / 127) ** 2,
      pan: pans[n.player] ?? 0,
      player: n.player,
    };
  });
}

/** Sections sound from where they sit, left to right; the harp left of them, the bass right,
 * and the beat behind the bass. */
function placesOf(score: Score): number[] {
  const sections = score.players.filter((p) => p.kind === "section").length;
  let k = 0;
  return score.players.map((p) => {
    if (p.kind === "beat") return 0.25;
    if (p.kind === "continuo") return p.instrument === "harp" ? -0.45 : 0.4;
    return sections < 2 ? 0 : WIDTH * ((2 * k++) / (sections - 1) - 1);
  });
}

/** The region for a key and velocity; outside every key range, the nearest root key. */
export function pick(samples: Samples, key: number, velocity: number, seq: number): Region {
  const layer = samples.regions.filter(
    (r) => r.lovel <= velocity && velocity <= r.hivel && (r.seq === 0 || r.seq === seq),
  );
  const inRange = layer.find((r) => r.lokey <= key && key <= r.hikey);
  if (inRange !== undefined) return inRange;
  const nearest = [...layer].sort(
    (a, b) =>
      Math.abs(a.keycenter - key) - Math.abs(b.keycenter - key) || a.keycenter - b.keycenter,
  )[0];
  if (nearest === undefined) throw new Error("instrument has no regions for this velocity");
  return nearest;
}
