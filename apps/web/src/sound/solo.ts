/**
 * The guitar solo of La Diva's evening (docs/la-diva.md section 5): eight bars while she says
 * nothing, and then a second voice under her longest note. Pure.
 *
 * It is made out of her own tune. The end of her song comes down 8, flat 7, flat 6, 5, and so
 * does the figure the solo is built on: a long bent note, two quick ones, a lower long one.
 *
 *   1  i     the figure as she sings it
 *   2  VII   a fourth higher
 *   3  VI    a step lower
 *   4  V     another, with the leading note; up the harmonic minor and down a diminished chord
 *   5  i     sweeps over two octaves and a half, a tapped note on top of the second
 *   6  iv    the same on the fourth
 *   7  VI bII  the figure again, at its highest and on the darkest chord of the key
 *   8  V     fours up the harmonic minor, thirteen notes a second, to the leading note
 *
 * The leading note wants the tonic. The guitar does not play it: she sings it, an instant
 * later, and the guitar goes to the fifth under her.
 */
import { BEAT } from "../city/diva/song.ts";

export const SOLO_BARS = 8;

/** One note of the solo. */
export interface LeadNote {
  /** Seconds from its beginning. */
  at: number;
  lasts: number;
  /** MIDI number. */
  pitch: number;
  /** Semitones under its pitch at which it begins, to be bent up. */
  bend?: number;
  /** Shaken by the finger once it stands. */
  shake?: boolean;
  /** How it is made to sound: with the pick, by a finger of the left hand, or by the right. */
  by: "pick" | "hammer" | "tap";
}

/** Under the solo, the root of every half bar's chord as steps above the tonic. */
export const UNDER_SOLO = [0, 0, 10, 10, 8, 8, 7, 7, 0, 0, 5, 5, 8, 1, 7, 7] as const;

/** Beats, then steps above the low tonic: a long note, with where it is bent from. */
type Long = readonly [beats: number, up: number, how?: { bend?: number; shake?: true }];
/** So many to the beat, picked. After a T or an H the rest are hammered, and the T is a tap. */
type Run = readonly [many: 4 | 6 | 8, how: "" | "T" | "H", ups: readonly number[]];
const isRun = (x: Long | Run): x is Run => typeof x[1] === "string";

/** Her figure: long, two quick ones, long. */
const figure = (top: number, a: number, b: number, low: number, bend: number): (Long | Run)[] => [
  [1.5, top, { bend, shake: true }],
  [0.25, a],
  [0.25, b],
  [1, low, { shake: true }],
];

const SOLO: readonly (Long | Run)[] = [
  ...figure(12, 10, 8, 7, 2),
  [4, "", [3, 7, 12, 15]],

  ...figure(17, 15, 14, 10, 2),
  [6, "", [5, 10, 14, 17, 15, 14]],

  ...figure(15, 14, 12, 8, 1),
  [8, "", [3, 8, 12, 15, 17, 15, 14, 12]],

  [0.75, 14, { bend: 2 }],
  [0.125, 12],
  [0.125, 11],
  [1, 7, { shake: true }],
  [6, "", [2, 5, 7, 8, 11, 12]],
  [6, "", [14, 11, 8, 5, 2, -1]],

  [6, "", [0, 3, 7, 12, 15, 19]],
  [6, "T", [20, 19, 15, 12, 7, 3]],
  [6, "", [0, 3, 7, 12, 15, 19]],
  [6, "T", [22, 19, 15, 12, 10, 7]],

  [6, "", [8, 5, 8, 12, 17, 20]],
  [6, "T", [22, 20, 17, 12, 8, 5]],
  [6, "", [0, 5, 8, 12, 17, 20]],
  [6, "H", [19, 17, 15, 14, 12, 8]],

  ...figure(20, 19, 17, 13, 1),
  [6, "", [1, 5, 8, 13, 17, 20]],

  [8, "", [19, 17, 15, 14, 12, 11, 8, 7]],
  [8, "", [11, 12, 14, 15, 12, 14, 15, 17]],
  [8, "", [14, 15, 17, 19, 15, 17, 19, 20]],
  [0.125, 17],
  [0.125, 19],
  [0.125, 20],
  [0.625, 23, { shake: true }],
];

/** Under her long note, on the chords of the top: the fifth, and what leads back to it. */
const DUET: readonly Long[] = [
  [2, 19, { shake: true }],
  [2, 20, { bend: 1, shake: true }],
  [2, 17, { shake: true }],
  [2, 19, { bend: 2, shake: true }],
  [2, 20, { bend: 1, shake: true }],
  [2, 17, { shake: true }],
  [3, 15, { shake: true }],
];

function written(part: readonly (Long | Run)[], low: number): LeadNote[] {
  let beat = 0;
  const out: LeadNote[] = [];
  for (const x of part) {
    if (isRun(x)) {
      const [many, how, ups] = x;
      ups.forEach((up, i) => {
        const by = how === "T" && i === 0 ? "tap" : how && i ? "hammer" : "pick";
        out.push({ at: (beat + i / many) * BEAT, lasts: BEAT / many, pitch: low + up, by });
      });
      beat += ups.length / many;
    } else {
      const [beats, up, how] = x;
      out.push({ at: beat * BEAT, lasts: beats * BEAT, pitch: low + up, by: "pick", ...how });
      beat += beats;
    }
  }
  return out;
}

/** The tonic it is counted from: two octaves under her longest note. */
const lowTonic = (high: number) => high - 24;

/** The solo, for the note it has to lead to: she sings it as the solo ends. */
export const soloTo = (high: number): LeadNote[] => written(SOLO, lowTonic(high));
/** What the guitar plays under that note. */
export const under = (high: number): LeadNote[] => written(DUET, lowTonic(high));
