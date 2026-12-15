import type { Note, Score } from "@orchestration-city/schema";
import type { Instrument, Region } from "./sfz.ts";

/**
 * Score -> sample triggers. The browser player and the offline renderer both play exactly
 * this list, so a listening clip sounds like the site.
 */

/** Which sampled instrument plays a voice. Short viola notes use the spiccato samples. */
export interface Orchestra {
  violin: Instrument;
  viola: Instrument;
  violaShort: Instrument;
  cello: Instrument;
  bass: Instrument;
}

/** Viola notes this many ticks long or shorter are played spiccato (the ostinato). */
const SHORT_TICKS = 2;

export interface Trigger {
  /** Seconds from the start of the score. */
  time: number;
  /** Seconds the note is held before its release. */
  hold: number;
  /** Seconds the release fades over. */
  release: number;
  /** Sample path relative to the library root. */
  sample: string;
  /** Playback rate: 1 plays the sample at its recorded pitch. */
  rate: number;
  /** Linear gain from the region volume and the note velocity. */
  gain: number;
  /** Index into score.players, so the stage can show who plays. */
  player: number;
  voice: Note["voice"];
}

export function plan(score: Score, orchestra: Orchestra): Trigger[] {
  const secondsPerTick = 60 / score.bpm / 4;
  const rounds = new Map<Instrument, number>();
  return score.notes.map((n) => {
    const instrument = instrumentFor(n, orchestra);
    const round = rounds.get(instrument) ?? 0;
    rounds.set(instrument, round + 1);
    const region = pick(instrument, n.pitch, n.velocity, (round % instrument.seqLength) + 1);
    const cents = score.players[n.player]?.detuneCents ?? 0;
    return {
      time: n.start * secondsPerTick,
      hold: n.length * secondsPerTick,
      release: Math.min(instrument.release, 1),
      sample: `${instrument.folder}/${region.sample}`,
      rate: 2 ** ((n.pitch + cents / 100 - region.keycenter) / 12),
      // SFZ's default velocity curve: amplitude follows velocity squared.
      gain: 10 ** (region.volumeDb / 20) * (n.velocity / 127) ** 2,
      player: n.player,
      voice: n.voice,
    };
  });
}

function instrumentFor(n: Note, o: Orchestra): Instrument {
  switch (n.voice) {
    case "violin1":
    case "violin2":
      return o.violin;
    case "viola":
      return n.length <= SHORT_TICKS ? o.violaShort : o.viola;
    case "cello":
      return o.cello;
    case "bass":
      return o.bass;
  }
}

/** The region for a key and velocity; outside every key range, the nearest root key. */
export function pick(instrument: Instrument, key: number, velocity: number, seq: number): Region {
  const layer = instrument.regions.filter(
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
