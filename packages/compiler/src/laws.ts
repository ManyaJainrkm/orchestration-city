/**
 * The laws of tunes and voices (docs/score-rules.md section 5).
 *
 * A name's letters say which notes a tune would like. The laws of tonal music say which notes
 * can follow each other over the chords below. `cheapest` weighs every way through: of all
 * the tunes that break no law it finds the one that keeps the most letters. The harp's
 * chords are led from bar to bar in the same way.
 */
import {
  degreeOf,
  inChord,
  mod7,
  nearest,
  pitchOf,
  stepUnder,
  themeChords,
  type Cell,
  type Chord,
  type Key,
  type Metre,
} from "./music.ts";

/** What breaking a law costs: more than any number of letters. */
const NEVER = 10_000;

/**
 * The cheapest way through a row of choices, one from each, where what a choice costs can
 * depend on the two before it. This is Viterbi's method (1967): it keeps, for every pair of
 * neighbours, only the best way that leads there. Of two equal ways it always takes the same one.
 */
export function cheapest<T>(
  row: readonly (readonly T[])[],
  cost: (at: number, now: T, last?: T, before?: T) => number,
): { way: T[]; cost: number } {
  type Way = { cost: number; way: T[] };
  // The best way to each pair (last, now), by their places in the two latest choices.
  let ways: Way[][] = [(row[0] ?? []).map((now) => ({ cost: cost(0, now), way: [now] }))];
  for (let i = 1; i < row.length; i++) {
    const [from = [], to = []] = [row[i - 1], row[i]];
    ways = from.map((last, l) =>
      to.map((now) => {
        let best: Way = { cost: Infinity, way: [] };
        for (const earlier of ways) {
          const w = earlier[l];
          if (!w) continue;
          const c = w.cost + cost(i, now, last, w.way.at(-2));
          if (c < best.cost) best = { cost: c, way: w.way };
        }
        return { cost: best.cost, way: [...best.way, now] };
      }),
    );
  }
  return ways.flat().reduce((a, b) => (b.cost < a.cost ? b : a), { cost: Infinity, way: [] });
}

// ---------------------------------------------------------------- tunes

/** A place in a tune before its note is chosen. */
export interface Place {
  /** From the start of the piece, in ticks. */
  start: number;
  length: number;
  chord: Chord;
  /** The step it would like, or null for a short note that only leads to the next one. */
  wish: number | null;
  /** How exactly: that step, that letter in any octave, or nothing else will do. */
  how: "step" | "letter" | "settled" | "root";
  /** Whether a player starts or stops here, and so has to be on a note of the chord. */
  stops?: boolean;
}
export interface TuneNote extends Pick<Place, "start" | "length" | "chord"> {
  step: number;
}

/** How far under and over its centre a tune goes, in steps. */
const WINDOW = { under: 4, over: 7 };

/** Whether a place needs a note of its chord: it is on a strong beat, or longer than a beat. */
function isFirm({ start, length }: Place, metre: Metre): boolean {
  const on = start % metre.ticks;
  return length > metre.beat || metre.strong.some((s) => on <= s && s < on + length);
}

/**
 * The tune that comes nearest to what its places wish for and breaks no law. `bassAt` is the
 * pitch in the bass at every tick, so that the two never run together in fifths or octaves.
 * `may` says which notes another line leaves free.
 */
export function tuneOver(
  places: readonly Place[],
  center: number,
  metre: Metre,
  bassAt: readonly number[],
  may: (place: Place, pitch: number) => boolean = () => true,
): { notes: TuneNote[]; cost: number } {
  const window = Array.from(
    { length: WINDOW.under + WINDOW.over + 1 },
    (_, i) => center - WINDOW.under + i,
  );
  const firm = places.map((p) => isFirm(p, metre));
  const row = places.map(({ how, wish, chord, length, stops }, i) => {
    if (how === "settled") return [wish ?? center];
    if (how === "root") return window.filter((s) => mod7(s - chord.root) === 0);
    // A long note is in the chord, and so is the last. One on a strong beat may lean on it.
    const inside = length > metre.beat || stops || i === places.length - 1;
    return window.filter((s) => inChord(s, chord) || (!inside && !(length >= metre.beat && rubs(s, chord)))); // prettier-ignore
  });
  const pitch = (step: number, { chord }: Place) => pitchOf(step, chord.key, chord.leads);

  const { way, cost } = cheapest<number>(row, (i, now, last, before) => {
    const p = places[i];
    const q = places[i - 1];
    if (!p || p.how === "settled") return 0;
    let c = may(p, pitch(now, p)) ? 0 : NEVER;
    if (p.wish !== null)
      c += 8 * Math.abs((p.how === "step" ? now : nearest(p.wish, now)) - p.wish);
    if (!inChord(now, p.chord)) c += firm[i] ? 3 : 1;
    if (last === undefined || !q) return c + Math.abs(now - center);

    const [here, there] = [pitch(now, p), pitch(last, q)];
    const [size, leap] = [Math.abs(here - there), Math.abs(now - last)];
    // Some leaps are hard to sing; so is a step of three semitones.
    if (awkward(size) || (leap === 1 && size === 3)) c += NEVER;
    // A note outside the chord is on its way somewhere: it moves on by a step. One that came
    // by a step can also go on by a third to a note of the chord (the escape note and the
    // cambiata). On a strong beat it leans on the note below it, and falls to it.
    if (!inChord(last, q.chord)) {
      const home = inChord(now, p.chord);
      const third = leap === 2 && home && Math.abs(last - (before ?? last)) === 1;
      if (firm[i - 1] ? now !== last - 1 || !home : leap !== 1 && !third) c += NEVER;
      if (third) c += 2;
    }
    // The leading note goes home, unless its own chord goes on.
    const leading = q.chord.leads && mod7(last) === 6;
    if (leading && now !== last + 1 && !(p.chord === q.chord && inChord(now, p.chord))) c += NEVER;
    // The same fifth or octave over the bass twice running, both moving the same way.
    if (runTogether(there, here, bassAt[p.start - 1] ?? 0, bassAt[p.start] ?? 0)) c += NEVER;

    // And what is only a matter of taste: small steps, few repeats, no two leaps one way.
    const [a, b] = [last - (before ?? last), now - last];
    if (leap === 0) c += before === last ? 30 : 5;
    else if (leap > 1) c += (p.wish === null || p.how === "root" ? 3 : 1) * leap;
    if (Math.abs(a) > 2 && a * b > 0) c += 4 * leap;
    return c;
  });
  return {
    notes: places.map(({ start, length, chord }, i) => ({
      start,
      length,
      chord,
      step: way[i] ?? 0,
    })),
    cost,
  };
}

/** Whether a step is a semitone from a note of the chord, which grates when it is held. */
const rubs = (step: number, chord: Chord) =>
  [step - 1, step + 1].some((s) => {
    const [a, b] = [s, step].map((n) => pitchOf(n, chord.key, chord.leads));
    return inChord(s, chord) && Math.abs((a ?? 0) - (b ?? 0)) === 1;
  });

/** Whether a note carries a letter: those on a beat do, and long ones. The rest lead on. */
export const carries = ([on, length]: Cell[number], metre: Metre) =>
  on % metre.beat === 0 || length >= 4;

/** One bar that spells letters, starting with the given one, over one chord. */
function spelled(
  letters: string,
  from: number,
  cell: Cell,
  chord: Chord,
  start: number,
  metre: Metre,
): Place[] {
  let k = from;
  return cell.map(([on, length]) => ({
    ...{ start: start + on, length, chord, how: "letter" },
    wish: carries([on, length], metre)
      ? degreeOf(letters[k++ % letters.length] ?? "a", chord.key)
      : null,
  }));
}

/**
 * A function's phrase of 2 or 4 bars, one chord to a bar. Bar 1 spells its name. In 4 bars,
 * bar 2 repeats that tune from the same place in the new chord and bar 3 repeats its first
 * part; the last bar plays the first part once more and holds the chord's root.
 */
export function phraseOf(
  letters: string,
  rhythm: Cell,
  metre: Metre,
  chords: readonly Chord[],
  center: number,
  start: number,
  bassAt: readonly number[],
  trade: boolean,
): TuneNote[] {
  const [opening, ...later] = chords;
  if (!opening) return [];
  /** When two sections trade bars, each begins and ends its bar on a note of the chord. */
  const stops = (p: Place): Place => {
    const begins = p.start % metre.ticks === rhythm[0]?.[0];
    const ends = (p.start + p.length) % metre.ticks === 0;
    return trade && (begins || ends) ? { ...p, stops: true } : p;
  };
  const named = spelled(letters, 0, rhythm, opening, start, metre).map(stops);
  // It is found with the first note after it, so that it never ends where nothing can follow.
  const after = later.slice(0, 1).map((chord): Place => ({
    ...{ start: start + metre.ticks, length: metre.part, chord, wish: null, how: "step" },
  }));
  const first = tuneOver([...named, ...after], center, metre, bassAt).notes.slice(0, named.length);
  const lead = first[0]?.step ?? center;
  const part = rhythm
    .filter(([on]) => on < metre.part)
    .map(([on, len]) => [on, Math.min(len, metre.part - on)] as const);

  const places = later.flatMap((chord, i): Place[] => {
    const at = start + (i + 1) * metre.ticks;
    // The same place in this bar's chord: from its root to its root, its third to its third.
    const up = nearest(lead, chord.root + lead - opening.root) - lead;
    const same = (cell: Cell, from: number): Place[] =>
      cell.map(([on, length], n) => ({
        ...{ start: at + from + on, length, chord, how: "step" },
        wish: (first[n]?.step ?? center) + up,
      }));
    if (i === later.length - 1) {
      const last = { start: at + metre.part, length: metre.ticks - metre.part };
      return [...same(part, 0), { ...last, chord, wish: null, how: "root" }];
    }
    if (i === 0) return same(rhythm, 0);
    return Array.from({ length: metre.ticks / metre.part }, (_, k) =>
      same(part, k * metre.part),
    ).flat();
  });
  // The laws look back at the two notes before, which are settled.
  const settled = first.slice(-2).map(({ step, ...n }): Place => ({ ...n, wish: step, how: "settled" })); // prettier-ignore
  const { notes } = tuneOver([...settled, ...places.map(stops)], center, metre, bassAt);
  return [...first, ...notes.slice(settled.length)];
}

/**
 * The theme: three bars that spell the repo's name, and a fourth that rests on the key note.
 * Of the three ways to put chords under it, the one that lets the most letters stand.
 */
export function themeOf(
  letters: string,
  rhythm: Cell,
  metre: Metre,
  center: number,
  key: Key,
  bassUnder: (chords: readonly Chord[]) => readonly number[],
): { notes: TuneNote[]; chords: Chord[] } {
  const perBar = rhythm.filter((n) => carries(n, metre)).length;
  const ways = themeChords(key).map((chords) => {
    const places = chords.flatMap((chord, bar): Place[] => {
      const start = bar * metre.ticks;
      if (bar < 3) return spelled(letters, bar * perBar, rhythm, chord, start, metre);
      return [{ start, length: metre.ticks, chord, wish: null, how: "root" }];
    });
    return { chords, ...tuneOver(places, center, metre, bassUnder(chords)) };
  });
  return ways.reduce((a, b) => (b.cost < a.cost ? b : a));
}

// ---------------------------------------------------------------- the harp's voices

/** Where the harp's three voices stay, as pitches: over the bass, under most tunes. */
const HARP = { low: 50, high: 72, middle: 60 };

/** A bar of harmony: its chord, and the pitches that the bass begins and ends it with. */
export interface Bar {
  chord: Chord;
  first: number;
  last: number;
}

/**
 * Three voices for each bar's chord, over its bass. Each voice goes to the nearest note of
 * the next chord, as singers in a choir do: no two move together in fifths or octaves, and
 * the leading note goes up to the key note.
 */
export function voicesOver(bars: readonly Bar[]): number[][] {
  const row = bars.map(({ chord, first }) => {
    const steps = Array.from({ length: 16 }, (_, i) => stepUnder(HARP.low, chord.key) + 1 + i);
    const notes = steps
      .filter((s) => inChord(s, chord))
      .map((s) => pitchOf(s, chord.key, chord.leads))
      .filter((pitch) => pitch <= HARP.high);
    // Three neighbouring notes of a chord are the whole chord. A note and its octave with one
    // between them are too, when the bass has the third; but the leading note is never doubled.
    return notes.flatMap((a, i) =>
      [2, 3].flatMap((far) => {
        const [b, c] = [notes[i + 1], notes[i + far]];
        if (b === undefined || c === undefined) return [];
        if (far === 2) return [[a, b, c]];
        const leading = chord.leads && (a - chord.key.root) % 12 === 11;
        return [b, notes[i + 2] ?? b]
          .filter((m) => !leading && new Set([a % 12, m % 12, first % 12]).size === 3)
          .map((m) => [a, m, c]);
      }),
    );
  });
  return cheapest(row, (i, now, before) => {
    const mean = now.reduce((n, p) => n + p, 0) / 3;
    let c = Math.round(Math.abs(mean - HARP.middle));
    const [here, there] = [bars[i], bars[i - 1]];
    if (!before || !here || !there) return c;
    now.forEach((to, j) => {
      const from = before[j] ?? to;
      c += 2 * Math.abs(to - from);
      const leading = there.chord.leads && (from - there.chord.key.root) % 12 === 11;
      if (leading && !here.chord.leads && to !== from + 1) c += NEVER / 10;
      if (awkward(Math.abs(to - from))) c += NEVER / 10;
      for (const under of [there.first, there.last])
        if (runTogether(from, to, under, here.first)) c += NEVER;
      for (let k = 0; k < j; k++)
        if (runTogether(from, to, before[k] ?? 0, now[k] ?? 0)) c += NEVER;
    });
    return c;
  }).way;
}

/** Tritones, sevenths and more than an octave, in semitones. */
const awkward = (size: number) => [6, 10, 11].includes(size) || size > 12;

/** Whether two voices move the same way from one fifth or octave to the next. */
function runTogether(from: number, to: number, low: number, lowTo: number): boolean {
  const apart = (to - lowTo) % 12;
  return (to - from) * (lowTo - low) > 0 && apart === (from - low) % 12 && [0, 7].includes(apart);
}
