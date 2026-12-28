/**
 * A tune as it is written down: the clef its instrument reads, the key and time signatures,
 * and where each note stands on the five lines. Pure, so that the tests can read the page.
 */
import { carries, noteOf, SCALES, STYLES } from "@orchestration-city/compiler";
import type { Instrument, Note, Score } from "@orchestration-city/schema";

export type Clef = "treble" | "alto" | "tenor" | "bass";

/** What the bottom line of the staff is, as steps of the letters from C in the lowest octave. */
const BOTTOM: Record<Clef, number> = {
  treble: 7 * 5 + 2, // E above middle C
  alto: 7 * 4 + 3, // F below it
  tenor: 7 * 4 + 1, // D below that
  bass: 7 * 3 + 4, // G, an octave and a half under middle C
};
/** Where sharps and flats stand in a key signature, in steps over the bottom line. */
const SHARPS: Record<Clef, readonly number[]> = {
  treble: [8, 5, 9, 6, 3, 7, 4],
  alto: [7, 4, 8, 5, 2, 6, 3],
  tenor: [2, 6, 3, 7, 4, 8, 5],
  bass: [6, 3, 7, 4, 1, 5, 2],
};
const FLATS: Record<Clef, readonly number[]> = {
  treble: [4, 7, 3, 6, 2, 5, 1],
  alto: [3, 6, 2, 5, 1, 4, 0],
  tenor: [5, 8, 4, 7, 3, 6, 2],
  bass: [2, 5, 1, 4, 0, 3, -1],
};
/** The letters by the order that sharps come in; flats come the other way round. C is 0. */
const ORDER = [3, 0, 4, 1, 5, 2, 6];
/** Semitones of the letters C to B. */
const NATURAL = [0, 2, 4, 5, 7, 9, 11];
const NAMES = "CDEFGAB";
const TONIC = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 } as const;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** The key at a tick, as letters: how much each letter is raised or lowered. */
interface Spelling {
  tonic: number;
  /** Semitones that the key signature adds to each letter, C first. */
  signature: number[];
}
function spellingAt(score: Score, tick: number): Spelling {
  const { middle } = score;
  const trio = middle !== null && tick >= middle.start && tick < middle.start + middle.length;
  const home = TONIC[score.key.tonic];
  const letter = mod(home + (trio ? 3 : 0), 7);
  const pitch = (NATURAL[home] ?? 0) + (trio ? 5 : 0);
  const signature = [0, 0, 0, 0, 0, 0, 0];
  SCALES[score.key.mode].forEach((semitones, degree) => {
    const at = (letter + degree) % 7;
    signature[at] = mod(pitch + semitones - (NATURAL[at] ?? 0) + 6, 12) - 6;
  });
  return { tonic: letter, signature };
}

/** How a pitch is written: its letter with its octave, and how far from the letter it is. */
function written(pitch: number, { signature }: Spelling): { step: number; alter: number } {
  const ways = NATURAL.map((natural, letter) => {
    const alter = mod(pitch - natural + 6, 12) - 6;
    return { step: 7 * ((pitch - alter - natural) / 12) + letter, alter, letter };
  });
  // The key's own note of that pitch, or else the leading note: the letter raised by one.
  const own = ways.find((w) => w.alter === signature[w.letter]);
  const raised = ways.find((w) => w.alter === (signature[w.letter] ?? 0) + 1);
  return own ?? raised ?? { step: 0, alter: 0 };
}

/** The lengths that have a sign of their own: a dot makes one half as long again. */
const SIGNS = [16, 12, 8, 6, 4, 3, 2, 1] as const;
export type Length = (typeof SIGNS)[number];

export interface Sign {
  /** From the start of the phrase, in ticks. */
  at: number;
  length: Length;
  /** Steps over the bottom line; null for a rest. */
  place: number | null;
  /** The sign before it: 1 a sharp, -1 a flat, 0 a natural, null none. */
  accidental: number | null;
  /** Tied to the sign after it, as one longer note. */
  tied: boolean;
  /** The note's start in the phrase: what is lit as it sounds. */
  sounds: number;
  /** The letter of the name that it carries, and whether it kept that letter's own note. */
  letter: { text: string; kept: boolean } | null;
}
export interface Page {
  clef: Clef;
  /** The signs of the key signature: sharps or flats, and their places. */
  key: { sharp: boolean; places: number[] };
  time: string;
  ticks: number;
  bars: number;
  signs: Sign[];
  /** The notes by name, for those who cannot see the page. */
  spoken: string;
}

/** The clef each instrument reads. High cello tunes are in the tenor clef, as cellists have it. */
export function clefFor(instrument: Instrument, pitches: readonly number[]): Clef {
  const middle = [...pitches].sort((a, b) => a - b)[Math.floor(pitches.length / 2)] ?? 60;
  if (instrument === "viola") return "alto";
  if (instrument === "cello") return middle > 62 ? "tenor" : "bass";
  if (instrument === "bass") return "bass";
  return instrument === "harp" && middle < 58 ? "bass" : "treble";
}

/** A phrase's tune, one note at a time, without the figures and answers that go with it. */
export function tuneOf(score: Score, index: number): Note[] {
  const phrase = score.phrases[index];
  if (!phrase) return [];
  const all = score.notes.filter((n) => n.phrase === index);
  const loudest = Math.max(...all.filter((n) => n.player === phrase.player).map((n) => n.velocity));
  // Two sections that trade bars play one tune: what the other plays belongs to it.
  const trade = phrase.devices.includes("trade");
  const own = all.filter(
    (n) => (n.player === phrase.player || trade) && n.velocity > loudest - 25 && n.length > 0,
  );
  const line: Note[] = [];
  for (const n of own.sort((a, b) => a.start - b.start || b.velocity - a.velocity)) {
    const last = line.at(-1);
    if (last && last.start + last.length > n.start) continue;
    // The other section plays it in its own octave; on the page it stays in one place.
    const first = line[0]?.pitch ?? n.pitch;
    const octaves = n.player === phrase.player ? 0 : 12 * Math.round((first - n.pitch) / 12);
    line.push({ ...n, pitch: n.pitch + octaves });
  }
  return line;
}

/** Cuts a length into signs, so that the middle of a bar in four can always be seen. */
function signsFor(on: number, length: number, barTicks: number): Length[] {
  const half = barTicks === 16 ? 8 : 0;
  const to = half && on > 0 && on < half && on + length > half ? half - on : length;
  const first = SIGNS.find((s) => s <= to) ?? 1;
  return first === length ? [first] : [first, ...signsFor(on + first, length - first, barTicks)];
}

export function pageOf(score: Score, index: number): Page | null {
  const phrase = score.phrases[index];
  const player = score.players[phrase?.player ?? -1];
  const tune = tuneOf(score, index);
  if (!phrase || player?.kind !== "section" || tune.length === 0) return null;
  const { barTicks, piece } = score;
  const { metre } = STYLES[piece];
  const spelling = spellingAt(score, phrase.start);
  const clef = clefFor(player.instrument, tune.map((n) => n.pitch)); // prettier-ignore
  const letters = [...phrase.letters];

  const signs: Sign[] = [];
  let at = 0;
  const rest = (until: number) => {
    while (at < until) {
      const on = at % barTicks;
      const length = signsFor(on, Math.min(until - at, barTicks - on), barTicks)[0] ?? 1;
      signs.push({ at, length, place: null, accidental: null, tied: false, sounds: -1, letter: null }); // prettier-ignore
      at += length;
    }
  };
  /** What each place was last marked with in this bar: a sign holds until the bar line. */
  const marked = new Map<number, number>();
  let bar = -1;
  for (const n of tune) {
    const start = n.start - phrase.start;
    rest(start);
    const on = start % barTicks;
    if (Math.floor(start / barTicks) !== bar) marked.clear();
    bar = Math.floor(start / barTicks);
    const { step, alter } = written(n.pitch, spelling);
    const usual = marked.get(step) ?? spelling.signature[mod(step, 7)] ?? 0;
    marked.set(step, alter);
    const text = carries([on, n.length], metre) ? letters.shift() : undefined;
    const kept = text !== undefined && mod(step + 2, 7) === noteOf(text); // A is 0 there, C here
    signsFor(on, n.length, barTicks).forEach((length, i, all) => {
      signs.push({
        ...{ at, length, place: step - BOTTOM[clef], sounds: start },
        accidental: i === 0 && alter !== usual ? alter : null,
        tied: i < all.length - 1,
        letter: i === 0 && text !== undefined ? { text, kept } : null,
      });
      at += length;
    });
  }
  rest(phrase.length);

  const sharp = !spelling.signature.includes(-1);
  const order = sharp ? ORDER : [...ORDER].reverse();
  const places = (sharp ? SHARPS : FLATS)[clef];
  const count = spelling.signature.filter((a) => a !== 0).length;
  return {
    clef,
    // Every key and mode here has its sharps or flats in the usual order, from the first on.
    key: { sharp, places: order.slice(0, count).map((_, i) => places[i] ?? 0) },
    time: barTicks === 16 ? "4/4" : piece === "waltz" ? "3/4" : "6/8",
    ticks: phrase.length,
    bars: phrase.length / barTicks,
    signs,
    spoken: tune.map((n) => NAMES[mod(written(n.pitch, spelling).step, 7)]).join(" "),
  };
}

/** How many of the letters that a phrase spells kept their own notes. */
export function lettersKept(score: Score, index: number): { kept: number; all: number } {
  const letters = pageOf(score, index)?.signs.flatMap((s) => (s.letter ? [s.letter] : [])) ?? [];
  return { kept: letters.filter((l) => l.kept).length, all: letters.length };
}
