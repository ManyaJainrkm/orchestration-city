/**
 * What La Diva sings (docs/la-diva.md): her own tune, the same every time she comes, so the
 * city knows her by it, not quite in tune because the build is failing. Its last couplet is
 * for the failing hall; then one very long high note. She takes no more than the key from the
 * repo and never quotes its music, which is the orchestra's alone (D68). Pure.
 *
 * Her tune is the owner's, hummed into a phone in eight phrases, one for each of her lines:
 * here it is put on the band's beat and into the repo's own key turned minor. It leans on the
 * fifth and the flat sixth over it, climbs to the tonic, and comes down 8, flat 7, flat 6, 5:
 * the lament, which her guitarist takes up in his solo (sound/solo.ts). She sings without
 * words, on open vowels, as the recording does; the words are what an opera house would show
 * over the stage, and are original.
 */
import type { Incident, Score } from "@orchestration-city/schema";

/** The five vowels, as her mouth shapes them. */
export type Vowel = "a" | "e" | "i" | "o" | "u";

export interface Sung {
  /** Seconds. */
  at: number;
  lasts: number;
  /** MIDI number. */
  pitch: number;
  /** How far off that pitch she is, in hundredths of a semitone. */
  cents: number;
  vowel: Vowel;
}

/** A line of a verse: its words, its notes, and how long it takes with its rest. */
export interface Line {
  words: string;
  notes: Sung[];
  lasts: number;
}

export interface Song {
  /** Seconds a beat; she walks on every second one. */
  beat: number;
  /** The tonic under her tune, as a MIDI number. */
  tonic: number;
  /** By the memorial and on the way: as many of these as the way is long. */
  verse: Line[];
  /** The end of her tune, at the failing hall. */
  hall: Line[];
  /** The couplet that ends the evening, in tune. */
  reprise: Line[];
  high: Sung;
}

export const BEAT = 0.6;
/** Four beats. */
export const BAR = 4 * BEAT;
/** How far off each note is, in turn, in hundredths of a semitone, before it is scaled. */
const OFF = [-28, 22, -46, 34, -18, 52, -38, 26, -56, 16, 44, -30] as const;
/** The worse the failure, the further off she is. */
const OFF_BY: Record<Incident["severity"], number> = { brief: 0.45, serious: 1, severe: 1.5 };
const LOWEST = 64;
const HIGHEST = 81;

/** Semitones above C. */
const TONIC: Record<Score["key"]["tonic"], number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** One note: semitones above the tonic, beats, and the vowel her mouth makes. */
type Note = readonly [up: number, beats: number, vowel: Vowel];
type Words = readonly [words: string, notes: readonly Note[]];

// The eight phrases, two bars each. Every one ends with time to breathe.
const LEAN: readonly Note[] = [[5, 0.5, "u"], [7, 2.5, "a"], [5, 0.5, "o"], [3, 0.5, "o"], [2, 0.5, "o"], [0, 2.5, "u"]]; // prettier-ignore
const SIGH: readonly Note[] = [
  [7, 0.5, "u"],
  [8, 3, "a"],
  [7, 3.5, "o"],
];
const CLIMB: readonly Note[] = [[5, 0.5, "u"], [7, 0.5, "o"], [8, 0.5, "o"], [10, 1.5, "a"], [8, 0.5, "o"], [7, 0.5, "o"], [8, 0.5, "o"], [5, 0.5, "u"], [7, 2.5, "a"]]; // prettier-ignore
const ASK: readonly Note[] = [[5, 0.5, "u"], [8, 1.5, "a"], [7, 1, "o"], [5, 0.5, "o"], [3, 0.5, "o"], [2, 3, "u"]]; // prettier-ignore
const LOWER: readonly Note[] = [
  [5, 2, "o"],
  [3, 2, "o"],
  [3, 0.5, "u"],
  [2, 2.5, "u"],
];
const AGAIN: readonly Note[] = [
  [8, 0.5, "o"],
  [10, 2.5, "a"],
  [8, 1, "o"],
  [7, 3, "o"],
];
const CRY: readonly Note[] = [
  [10, 0.5, "o"],
  [12, 2.5, "a"],
  [10, 1, "a"],
  [8, 3, "o"],
];
const HOME: readonly Note[] = [[7, 1.5, "o"], [8, 0.5, "o"], [5, 0.5, "o"], [3, 0.5, "u"], [2, 1, "u"], [0, 3, "a"]]; // prettier-ignore

/** Her words. Original, and meant. */
const VERSE: readonly Words[] = [
  ["The light was green, the light was green,", LEAN],
  ["and now the light is red.", SIGH],
  ["I came to sing, I came to see", CLIMB],
  ["whoever went to bed.", ASK],
  ["Do not get up, do not explain,", LOWER],
  ["I know which test it was.", AGAIN],
];
const AT_THE_HALL: readonly Words[] = [
  ["I always come, I always sing,", CRY],
  ["I never ask the cause.", HOME],
];
const REPRISE: readonly Words[] = [
  ["The light is green, the light is green,", CRY],
  ["and I was never here.", HOME],
];

function linesOf(lines: readonly Words[], tonic: number, off: number): Line[] {
  let n = 0;
  return lines.map(([words, notes]) => {
    let beat = 0;
    const sung = notes.map(([up, beats, vowel]): Sung => {
      const note = {
        at: beat * BEAT,
        lasts: beats * BEAT * 0.97,
        pitch: tonic + up,
        cents: Math.round((OFF[n++ % OFF.length] ?? 0) * off * 0.1),
        vowel,
      };
      beat += beats;
      return note;
    });
    return { words, notes: sung, lasts: 8 * BEAT };
  });
}

export function songOf(score: Score | null, severity: Incident["severity"] = "serious"): Song {
  const off = OFF_BY[severity];
  const key = TONIC[score?.key.tonic ?? "A"];
  // Never further than a tritone from where the recording has it, so it is the same voice.
  const tonic = 58 + ((((key - 58) % 12) + 12) % 12);
  // The first tonic at or above the A over the treble staff: high, and she knows it.
  const top = 81 + ((((key - 81) % 12) + 12) % 12);
  return {
    beat: BEAT,
    tonic,
    verse: linesOf(VERSE, tonic, off),
    hall: linesOf(AT_THE_HALL, tonic, off),
    reprise: linesOf(REPRISE, tonic, 0),
    high: { at: 0, lasts: 3 * BAR - BEAT, pitch: top > 86 ? top - 12 : top, cents: 0, vowel: "a" }, // prettier-ignore
  };
}

/** How open each vowel is. */
const OPEN: Record<Vowel, number> = { a: 1, e: 0.72, i: 0.45, o: 0.8, u: 0.42 };

/** How open her mouth is (0 to 1) and how high she is (0 to 1) at a moment. */
export function voiceAt(notes: readonly Sung[], t: number): { open: number; height: number } {
  for (const n of notes) {
    if (t < n.at || t > n.at + n.lasts) continue;
    const height = Math.max(0, Math.min(1, (n.pitch - LOWEST) / (HIGHEST - LOWEST)));
    // It opens on the note and is nearly shut again before the next.
    const swell = Math.min(1, (t - n.at) / 0.1, (n.at + n.lasts - t) / 0.12);
    return { open: Math.max(0, swell) * (0.45 + 0.45 * height) * OPEN[n.vowel], height };
  }
  return { open: 0, height: 0.4 };
}
