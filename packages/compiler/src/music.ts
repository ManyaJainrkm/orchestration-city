/**
 * Pitch, harmony and motifs (docs/score-rules.md sections 2, 4 and 5).
 *
 * Pitches are diatonic steps in E natural minor until the very end: step 35 is E4 (MIDI 64),
 * step 36 is F#4, step 42 is E5. Working in steps keeps every note in the key by construction.
 */

/** E natural minor, as semitones above E. */
const SCALE = [0, 2, 3, 5, 7, 8, 10];

export function midiOf(step: number): number {
  const octave = Math.floor(step / 7);
  return 4 + 12 * octave + (SCALE[step - 7 * octave] ?? 0);
}

/** Scale degree 0 to 6 (0 is E). */
const degreeOf = (step: number) => ((step % 7) + 7) % 7;

/** A chord is the scale degree of its root: i, iv, v, VI. */
export type Chord = 0 | 3 | 4 | 5;
/** Period A ends open (a question), period B ends closed (the answer). */
export const PERIOD_A: readonly Chord[] = [0, 5, 3, 4];
export const PERIOD_B: readonly Chord[] = [0, 3, 4, 0];

function isChordTone(step: number, chord: Chord): boolean {
  const above = (degreeOf(step) - chord + 7) % 7;
  return above === 0 || above === 2 || above === 4;
}

/** The nearest chord tone; a tie goes down. */
export function snap(step: number, chord: Chord): number {
  for (const d of [0, -1, 1, -2, 2]) if (isChordTone(step + d, chord)) return step + d;
  return step;
}

/** The nearest step with the given degree; a tie goes down. */
export function nearest(step: number, degree: number): number {
  const up = (degree - degreeOf(step) + 7) % 7;
  return up <= 3 ? step + up : step + up - 7;
}

/** Keeps a melody within a window around its centre, moving it by octaves. */
export function fold(step: number, center: number): number {
  let s = step;
  while (s < center - 4) s += 7;
  while (s > center + 7) s -= 7;
  return s;
}

// ---------------------------------------------------------------- motif libraries

/** A one-bar rhythm: [onset, length] pairs in ticks, in order, never overlapping. */
export type Cell = readonly (readonly [number, number])[];

/**
 * Hand-written cells by syncopation level. Half-time feel: the strong beats are ticks 0 and 8.
 * Level 0 stays on the beat; level 3 ties across it.
 */
export const RHYTHMS: readonly (readonly Cell[])[] = [
  [
    [
      [0, 8],
      [8, 4],
      [12, 4],
    ],
    [
      [0, 4],
      [4, 4],
      [8, 8],
    ],
    [
      [0, 4],
      [4, 4],
      [8, 4],
      [12, 4],
    ],
    [
      [0, 12],
      [12, 4],
    ],
  ],
  [
    [
      [0, 4],
      [4, 2],
      [6, 2],
      [8, 8],
    ],
    [
      [0, 2],
      [2, 2],
      [4, 4],
      [8, 4],
      [12, 4],
    ],
    [
      [0, 6],
      [6, 2],
      [8, 8],
    ],
    [
      [0, 4],
      [4, 4],
      [8, 2],
      [10, 2],
      [12, 4],
    ],
  ],
  [
    [
      [0, 3],
      [3, 3],
      [6, 2],
      [8, 8],
    ],
    [
      [0, 2],
      [2, 4],
      [6, 2],
      [8, 4],
      [12, 4],
    ],
    [
      [0, 4],
      [4, 1],
      [5, 3],
      [8, 6],
      [14, 2],
    ],
    [
      [0, 6],
      [6, 4],
      [10, 6],
    ],
  ],
  [
    [
      [0, 3],
      [3, 5],
      [8, 3],
      [11, 5],
    ],
    [
      [0, 2],
      [2, 4],
      [6, 4],
      [10, 6],
    ],
    [
      [2, 4],
      [6, 2],
      [8, 2],
      [10, 6],
    ],
    [
      [0, 5],
      [5, 5],
      [10, 6],
    ],
  ],
];

/** Hand-written contours: scale steps from each note to the next. */
export const CONTOURS: readonly (readonly number[])[] = [
  [1, 1, -2, 1],
  [-1, -1, 3, -1],
  [2, -1, -1, 2],
  [1, 2, -1, -2],
  [-2, 1, 2, -1],
  [3, -1, -1, -1],
  [-1, 2, -2, 1],
  [2, 2, -3, -1],
];

/** Branch count to syncopation level: 0, 1 to 2, 3 to 5, 6 or more. */
export function syncopation(branches: number): number {
  return branches === 0 ? 0 : branches <= 2 ? 1 : branches <= 5 ? 2 : 3;
}

/** Register centre by nesting depth: E4, G4, B4, E5. */
export function centerFor(maxNesting: number): number {
  return [35, 37, 39, 42][Math.min(maxNesting, 3)] ?? 35;
}

// ---------------------------------------------------------------- phrases

export interface Motif {
  cell: Cell;
  contour: readonly number[];
  /** Which chord tone the motif starts on: 0 root, 1 third, 2 fifth. */
  tone: number;
}

/** A melody note before it gets a voice, player and loudness. start is from the phrase start. */
export interface StepNote {
  start: number;
  length: number;
  step: number;
  bar: number;
}

/**
 * One phrase of 2 or 4 bars, one chord per bar. Bar 1 states the motif; in 4 bars, bar 2
 * repeats it on the new chord and bar 3 repeats its first half-bar twice; the last bar plays
 * the first half-bar and holds the chord root.
 */
export function realize(motif: Motif, chords: readonly Chord[], center: number): StepNote[] {
  const notes: StepNote[] = [];
  const half = motif.cell
    .filter(([on]) => on < 8)
    .map(([on, len]) => [on, Math.min(len, 8 - on)] as const);
  chords.forEach((chord, bar) => {
    const last = bar === chords.length - 1;
    const rhythm: Cell = last
      ? half
      : chords.length === 4 && bar === 2
        ? [...half, ...half.map(([on, len]) => [on + 8, len] as const)]
        : motif.cell;
    let step = fold(nearest(center, chord + 2 * motif.tone), center);
    rhythm.forEach(([on, len], i) => {
      if (i > 0) step = fold(step + (motif.contour[(i - 1) % motif.contour.length] ?? 0), center);
      if (on % 8 === 0) step = snap(step, chord);
      notes.push({ start: 16 * bar + on, length: len, step, bar });
    });
    if (last) notes.push({ start: 16 * bar + 8, length: 8, step: nearest(step, chord), bar });
  });
  return notes;
}
