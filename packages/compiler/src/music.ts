/**
 * Keys, chords, bars and figures (docs/score-rules.md sections 2, 5 and 6). The tunes are
 * made from these in laws.ts.
 *
 * Music is worked out in steps of the scale and turned into pitches at the very end, so
 * every note is in the key by construction. Step 0 is the key note in the lowest octave,
 * step 7 the key note an octave up.
 */
import type { Mode, Piece, Tonic } from "@orchestration-city/schema";
import { noteOf } from "./names.ts";

// ---------------------------------------------------------------- keys

/** Semitones above the key note. Each mode is the one before with one more note lowered. */
export const SCALES: Record<Mode, readonly number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11],
  major: [0, 2, 4, 5, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};
const SEMITONES: Record<Tonic, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface Key {
  mode: Mode;
  /** The key note's pitch class, 0 for C. */
  root: number;
  /** The key note's letter, 0 for A. */
  letter: number;
}

export const keyOf = (tonic: Tonic, mode: Mode): Key => ({
  mode,
  root: SEMITONES[tonic],
  letter: tonic.charCodeAt(0) - 65,
});

/** The key a fourth up, where the middle of the piece goes (the trio). */
export const trioOf = (key: Key): Key => ({
  mode: key.mode,
  root: (key.root + 5) % 12,
  letter: (key.letter + 3) % 7,
});

export const mod7 = (n: number) => ((n % 7) + 7) % 7;

/**
 * The pitch of a step. Under the dominant (`leads`) the seventh note is a semitone below the
 * key note in every mode, so that it leads home, and the second is a whole tone above it:
 * singers have raised these at a close since the Middle Ages, whatever the mode.
 */
export function pitchOf(step: number, key: Key, leads = false): number {
  const degree = mod7(step);
  const raised = degree === 6 ? 11 : degree === 1 ? 2 : undefined;
  const semitones = (leads ? raised : undefined) ?? SCALES[key.mode][degree] ?? 0;
  return 12 * Math.floor(step / 7) + key.root + semitones;
}

/** The highest step at or under a pitch. */
export function stepUnder(pitch: number, key: Key): number {
  let step = Math.floor(((pitch - key.root) * 7) / 12) + 2;
  while (pitchOf(step, key) > pitch) step--;
  return step;
}

/** The degree of the scale that a letter names: every key has each letter once. */
export const degreeOf = (letter: string, key: Key): number => mod7(noteOf(letter) - key.letter);

/** The nearest step with the given degree; a tie goes down. */
export function nearest(step: number, degree: number): number {
  const up = mod7(degree - step);
  return up <= 3 ? step + up : step + up - 7;
}

// ---------------------------------------------------------------- chords

/** What a chord does: home, away from it, the turn back (the dominant), a change of colour, far. */
export type Move = "home" | "away" | "turn" | "colour" | "far";

export interface Chord {
  key: Key;
  /** The degree it is built on. */
  root: number;
  /** The degree in the bass: the root, or the third. */
  bass: number;
  /** Whether it is the dominant, whose seventh note leads home. */
  leads: boolean;
}

/** The degree each move's chord is built on: the first, fourth, fifth, sixth and second. */
const DEGREE: Record<Move, number> = { home: 0, away: 3, turn: 4, colour: 5, far: 1 };
/** Two modes have a diminished chord on one of these, and take its neighbour in meaning. */
const INSTEAD: Partial<Record<Mode, Partial<Record<Move, number>>>> = {
  lydian: { away: 1 },
  dorian: { colour: 2 },
};
/** In the two darkest modes the chord on the second note stands on its third, as a rule. */
const ON_ITS_THIRD: ReadonlySet<Mode> = new Set(["minor", "phrygian"]);

export function chordFor(move: Move, key: Key): Chord {
  const root = INSTEAD[key.mode]?.[move] ?? DEGREE[move];
  const third = move === "far" && ON_ITS_THIRD.has(key.mode);
  return { key, root, bass: third ? root + 2 : root, leads: move === "turn" };
}

/** Whether a step is a note of a chord: its root, third or fifth. */
export const inChord = (step: number, chord: Chord) => [0, 2, 4].includes(mod7(step - chord.root));

/** The chord's notes from its bass note up: 0 is the bass, 1 the next one, -1 the one below. */
export function tone(chord: Chord, bass: number, i: number): number {
  const up = [0, 2, 4].map((s) => mod7(chord.root + s - chord.bass)).sort((a, b) => a - b);
  return bass + 7 * Math.floor(i / 3) + (up[((i % 3) + 3) % 3] ?? 0);
}

/**
 * Four bars of chords, by how many other functions the code calls. A repo's simplest code
 * knows home and the dominant; each level adds one more chord, further away. The first of
 * each pair ends open, on the dominant, like a question; the second ends at home, the answer.
 */
const TRAVELS: readonly (readonly [open: readonly Move[], closed: readonly Move[]])[] = [
  [
    ["home", "turn", "home", "turn"],
    ["home", "home", "turn", "home"],
  ],
  [
    ["home", "home", "away", "turn"],
    ["home", "away", "turn", "home"],
  ],
  [
    ["home", "colour", "away", "turn"],
    ["home", "away", "turn", "home"],
  ],
  [
    ["colour", "far", "away", "turn"],
    ["home", "far", "turn", "home"],
  ],
];
/** 0 calls, 1 or 2, 3 to 5, 6 or more. */
export const travel = (calls: number) => (calls === 0 ? 0 : calls <= 2 ? 1 : calls <= 5 ? 2 : 3);

export const chordsFor = (key: Key, calls: number, closed: boolean): Chord[] =>
  (TRAVELS[travel(calls)]?.[closed ? 1 : 0] ?? []).map((move) => chordFor(move, key));

/** The chords the theme can have: it leaves home by one of three ways, and comes back. */
export const themeChords = (key: Key): Chord[][] =>
  (["away", "far", "home"] as const).map((second) =>
    (["home", second, "turn", "home"] as const).map((move) => chordFor(move, key)),
  );

// ---------------------------------------------------------------- rhythm

/** A one-bar rhythm: [onset, length] pairs in ticks, in order, never overlapping. */
export type Cell = readonly (readonly [on: number, length: number])[];

/** How a bar divides: its strong beats, and where its first part ends. */
export interface Metre {
  ticks: 16 | 12;
  strong: readonly number[];
  /** One beat, in ticks. */
  beat: number;
  part: number;
  /** The figure that goes round and round under a loop: which note of the chord, each eighth. */
  round: readonly number[];
  /** Hand-written cells by syncopation: on the beat, then livelier, then across it. */
  cells: readonly (readonly Cell[])[];
}

const FOUR: Metre = {
  ticks: 16,
  strong: [0, 8],
  beat: 4,
  part: 8,
  round: [0, 2, 1, 2], // the broken chords of Mozart's time
  cells: [
    [cell("0+8 8+4 12+4"), cell("0+4 4+4 8+8"), cell("0+4 4+4 8+4 12+4"), cell("0+12 12+4")],
    [
      cell("0+4 4+2 6+2 8+8"),
      cell("0+2 2+2 4+4 8+4 12+4"),
      cell("0+6 6+2 8+8"),
      cell("0+4 4+4 8+2 10+2 12+4"),
    ],
    [
      cell("0+3 3+3 6+2 8+8"),
      cell("0+2 2+4 6+2 8+4 12+4"),
      cell("0+4 4+1 5+3 8+6 14+2"),
      cell("0+6 6+4 10+6"),
    ],
    [
      cell("0+3 3+5 8+3 11+5"),
      cell("0+2 2+4 6+4 10+6"),
      cell("2+4 6+2 8+2 10+6"),
      cell("0+5 5+5 10+6"),
    ],
  ],
};
const THREE: Metre = {
  ticks: 12,
  strong: [0],
  beat: 4,
  part: 4,
  round: [0, 2, 1, 2, 1, 2],
  cells: [
    [cell("0+8 8+4"), cell("0+4 4+4 8+4"), cell("0+4 4+8"), cell("0+6 6+2 8+4")],
    [
      cell("0+4 4+2 6+2 8+4"),
      cell("0+2 2+2 4+4 8+4"),
      cell("0+4 4+4 8+2 10+2"),
      cell("0+6 6+2 8+2 10+2"),
    ],
    [cell("0+6 6+6"), cell("0+2 2+4 6+2 8+4"), cell("0+3 3+1 4+4 8+4"), cell("0+4 4+6 10+2")],
    [
      cell("0+2 2+4 6+4 10+2"),
      cell("2+2 4+4 8+4"),
      cell("0+3 3+3 6+3 9+3"),
      cell("0+1 1+3 4+2 6+6"),
    ],
  ],
};
const SWAYING: Metre = {
  ticks: 12,
  strong: [0, 6],
  beat: 6,
  part: 6,
  round: [0, 1, 2],
  cells: [
    [cell("0+6 6+6"), cell("0+4 4+2 6+6"), cell("0+4 4+2 6+4 10+2"), cell("0+6 6+4 10+2")],
    [
      cell("0+2 2+2 4+2 6+6"),
      cell("0+3 3+1 4+2 6+6"),
      cell("0+6 6+2 8+2 10+2"),
      cell("0+4 4+2 6+2 8+2 10+2"),
    ],
    [
      cell("0+3 3+1 4+2 6+3 9+1 10+2"),
      cell("0+2 2+4 6+4 10+2"),
      cell("0+4 4+4 8+4"),
      cell("0+2 2+2 4+4 8+4"),
    ],
    [
      cell("0+2 2+4 6+2 8+4"),
      cell("0+3 3+3 6+3 9+3"),
      cell("2+2 4+4 8+4"),
      cell("0+4 4+4 8+2 10+2"),
    ],
  ],
};

/** "0+8 8+4" is a note of 8 ticks, then one of 4. */
function cell(text: string): Cell {
  return text.split(" ").map((n) => {
    const [on = 0, length = 1] = n.split("+").map(Number);
    return [on, length] as const;
  });
}

/** Branches to syncopation level: 0, 1 to 2, 3 to 5, 6 or more. */
export const syncopation = (branches: number): number =>
  branches === 0 ? 0 : branches <= 2 ? 1 : branches <= 5 ? 2 : 3;

/**
 * The bass's and the harp's figure for one bar: when, how long, and which notes of the chord.
 * For the bass, 0 is its own note, 1 the next one up in the chord and -1 the next one down.
 * For the harp, 0 to 2 are its three voices from the lowest up, and 3 the first an octave up.
 */
export type Figure = readonly (readonly [on: number, length: number, notes: readonly number[]])[];
const ALL = [0, 1, 2];

/** What makes each piece itself: its metre, the rhythm of its theme, its bass and its harp. */
export const STYLES: Record<Piece, { metre: Metre; theme: Cell; bass: Figure; harp: Figure }> = {
  // One, two, one, two.
  march: {
    metre: FOUR,
    theme: cell("0+3 3+1 4+4 8+8"),
    bass: [
      [0, 4, [0]],
      [8, 4, [-1]],
    ],
    harp: [
      [4, 3, ALL],
      [12, 3, ALL],
    ],
  },
  // One and turn, one and turn.
  waltz: {
    metre: THREE,
    theme: cell("0+8 8+4"),
    bass: [[0, 6, [0]]],
    harp: [
      [4, 3, ALL],
      [8, 3, ALL],
    ],
  },
  // A boat rocking.
  barcarolle: {
    metre: SWAYING,
    theme: cell("0+4 4+2 6+6"),
    bass: [
      [0, 6, [0]],
      [6, 6, [2]],
    ],
    harp: [0, 1, 2, 3, 2, 1].map((n, i) => [2 * i, i < 4 ? 4 : 12 - 2 * i, [n]] as const),
  },
  // A walking bass under an idea passed around.
  invention: {
    metre: FOUR,
    theme: cell("0+2 2+2 4+4 8+4 12+4"),
    // It never ends a bar on the third: the harp's leading note needs that way home for itself.
    bass: [0, 2, 1, 2].map((n, i) => [4 * i, 4, [n]] as const),
    harp: [[0, 12, ALL]],
  },
  // Broken chords, over and over, for practice.
  etude: {
    metre: FOUR,
    theme: cell("0+4 4+4 8+4 12+4"),
    bass: [[0, 16, [0]]],
    harp: [0, 1, 2, 1, 3, 1, 2, 1].map((n, i) => [2 * i, 2, [n]] as const),
  },
  // Slow wide chords, left to ring.
  nocturne: {
    metre: FOUR,
    theme: cell("0+6 6+2 8+8"),
    bass: [[0, 16, [0]]],
    harp: [0, 1, 2, 3, 2, 1].map((n, i) => [2 + 2 * i, i < 4 ? 8 : 14 - 2 * i, [n]] as const),
  },
};
/** A bar that rests: the bass on its own note, the harp's chord left to ring. */
export const HELD = (ticks: number): Figure => [[0, ticks, [0]]];
export const RUNG = (ticks: number): Figure => [[0, ticks, ALL]];
