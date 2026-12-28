import { Mode, Piece } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { cheapest, phraseOf, themeOf, voicesOver } from "../src/laws.ts";
import {
  chordFor,
  chordsFor,
  degreeOf,
  inChord,
  keyOf,
  nearest,
  pitchOf,
  SCALES,
  stepUnder,
  STYLES,
  tone,
  trioOf,
} from "../src/music.ts";
import { noteOf } from "../src/names.ts";
import { FORMS } from "../src/piece.ts";

const E_MINOR = keyOf("E", "minor");
const FOUR = STYLES.march.metre;

describe("pitch helpers", () => {
  it("maps scale steps to pitches of the key", () => {
    const pitches = [35, 36, 37, 38, 39, 40, 41, 42].map((s) => pitchOf(s, E_MINOR));
    expect(pitches).toEqual([64, 66, 67, 69, 71, 72, 74, 76]);
    expect(stepUnder(64, E_MINOR)).toBe(35);
    expect(stepUnder(65, E_MINOR)).toBe(35); // F is not in E minor
  });

  it("orders the modes from bright to dark, one lowered note at a time", () => {
    for (let i = 1; i < Mode.options.length; i++) {
      const [a, b] = [Mode.options[i - 1], Mode.options[i]];
      if (!a || !b) continue;
      const lowered = SCALES[a].filter((n, k) => n !== SCALES[b][k]);
      expect(lowered).toHaveLength(1);
      expect(SCALES[a].reduce((x, y) => x + y)).toBe(SCALES[b].reduce((x, y) => x + y) + 1);
    }
  });

  it("finds the note a letter names, in any key", () => {
    // In E, the letter g is the third note of the scale.
    expect(degreeOf("g", E_MINOR)).toBe(2);
    expect(pitchOf(nearest(35, degreeOf("g", E_MINOR)), E_MINOR)).toBe(67);
    expect(trioOf(E_MINOR)).toEqual(keyOf("A", "minor"));
  });

  it("raises the seventh note under the dominant, in every mode, so that it leads home", () => {
    for (const mode of Mode.options) {
      const key = keyOf("C", mode);
      const chord = [4, 6, 8].map((s) => pitchOf(s, key, true) % 12);
      expect(chord).toEqual([7, 11, 2]); // G, B and D: the same dominant for all six
    }
    expect(pitchOf(6, keyOf("C", "minor"))).toBe(10);
  });
});

describe("harmony", () => {
  const LEVELS = [0, 1, 3, 6];
  const chordsOf = (mode: Mode) =>
    LEVELS.flatMap((calls) =>
      [false, true].flatMap((closed) => chordsFor(keyOf("C", mode), calls, closed)),
    );

  it("has a diminished chord only on its third, and only in the two darkest modes", () => {
    for (const mode of Mode.options)
      for (const c of chordsOf(mode)) {
        const [root = 0, , fifth = 0] = [0, 2, 4].map((s) => pitchOf(c.root + s, c.key, c.leads));
        if (fifth - root === 7) continue;
        expect([mode, fifth - root, c.bass - c.root]).toEqual(["minor", 6, 2]);
      }
  });

  it("asks on the dominant, then answers at home", () => {
    for (const mode of Mode.options)
      for (const calls of LEVELS) {
        const [open, closed] = [false, true].map((c) => chordsFor(keyOf("C", mode), calls, c));
        expect(open?.at(-1)).toMatchObject({ root: 4, leads: true });
        expect(closed?.slice(-2)).toMatchObject([{ root: 4, leads: true }, { root: 0 }]);
      }
  });

  it("uses one more chord for each level of calls", () => {
    const used = LEVELS.map(
      (calls) =>
        new Set([false, true].flatMap((c) => chordsFor(E_MINOR, calls, c)).map((c) => c.root)).size,
    );
    expect(used).toEqual([2, 3, 4, 5]);
  });

  it("counts a chord's notes from its bass, up and down", () => {
    const home = chordFor("home", E_MINOR);
    expect([-1, 0, 1, 2, 3].map((i) => tone(home, 28, i))).toEqual([25, 28, 30, 32, 35]);
    const far = chordFor("far", E_MINOR); // F sharp, A, C, standing on A
    expect([-1, 0, 1, 2].map((i) => tone(far, 31, i))).toEqual([29, 31, 33, 36]);
  });
});

describe("rhythm", () => {
  it("fills whole bars without overlaps, in every metre and at every level", () => {
    for (const piece of Piece.options) {
      const { metre, theme, bass, harp } = STYLES[piece];
      expect(metre.ticks).toBe(FORMS[piece].barTicks);
      for (const cell of [...metre.cells.flat(), theme]) {
        let end = 0;
        for (const [on, length] of cell) {
          expect(on).toBeGreaterThanOrEqual(end);
          end = on + length;
        }
        expect(end).toBeLessThanOrEqual(metre.ticks);
        // The first part of the bar is played again on its own, so it must hold a note.
        expect(cell.some(([on]) => on < metre.part)).toBe(true);
      }
      for (const [on, length] of [...bass, ...harp])
        expect(on + length).toBeLessThanOrEqual(metre.ticks);
    }
  });
});

describe("the cheapest way", () => {
  it("looks two choices back, and always takes the same one of two equal ways", () => {
    const row = [
      [1, 2],
      [1, 2],
      [1, 2],
    ];
    // Three different numbers in a row cost nothing, the same one twice running costs 1.
    const cost = (_: number, now: number, last?: number, before?: number) =>
      (now === last ? 1 : 0) + (now === before ? 1 : 0);
    expect(cheapest(row, cost)).toEqual({ way: [2, 1, 1], cost: 1 });
  });
});

describe("phrases", () => {
  /** A bass that stays out of the way: every note is far below and never moves. */
  const STILL = Array.from({ length: 200 }, () => 30);
  const phrase = (letters: string, moves: ("home" | "away" | "turn")[]) =>
    phraseOf(
      letters,
      FOUR.cells[0]?.[1] ?? [], // quarter, quarter, half
      FOUR,
      moves.map((m) => chordFor(m, E_MINOR)),
      35,
      0,
      STILL,
      false,
    );
  const pitches = (notes: ReturnType<typeof phrase>) =>
    notes.map((n) => pitchOf(n.step, n.chord.key, n.chord.leads));

  it("spells the letters, repeats the tune in the next chord, and ends on its root", () => {
    const notes = phrase("egb", ["home", "turn"]);
    expect(pitches(notes).slice(0, 3)).toEqual([64, 67, 71]); // E, G, B
    expect(notes.at(-1)).toMatchObject({ start: 24, length: 8 });
    expect((pitches(notes).at(-1) ?? 0) % 12).toBe(11); // B, the dominant's root
  });

  it("moves a letter only where a law forbids it", () => {
    // F sharp on a strong beat over E minor can only lean on E, so the letter f gives way.
    const [first] = phrase("fbb", ["home", "turn"]);
    expect(inChord(first?.step ?? 0, chordFor("home", E_MINOR))).toBe(true);
    // Between two notes a step away it is a passing note, and stays.
    const passing = phrase("gab", ["home", "turn"]).slice(0, 3);
    expect(pitches(passing)).toEqual([67, 69, 71]);
  });

  it("repeats its first part in the third bar of four", () => {
    const third = phrase("egb", ["home", "home", "away", "turn"]).filter(
      (n) => n.start >= 32 && n.start < 48,
    );
    expect(third.map((n) => n.start - 32)).toEqual([0, 4, 8, 12]);
  });

  it("spells the repo's name in the theme, over chords that suit it, and rests at home", () => {
    const { theme, metre } = STYLES.waltz;
    const { notes, chords } = themeOf("sagepr", theme, metre, 35, E_MINOR, () => STILL);
    const letters = notes.slice(0, -1).map((n) => (n.step + E_MINOR.letter) % 7);
    expect(letters).toEqual([..."sagepr"].map(noteOf));
    expect((notes.at(-1)?.step ?? 1) % 7).toBe(0);
    expect(chords.slice(-2)).toMatchObject([{ leads: true }, { root: 0 }]);
  });
});

describe("the harp's voices", () => {
  it("move as little as they can, and lead the leading note home", () => {
    const [home, turn] = [chordFor("home", E_MINOR), chordFor("turn", E_MINOR)];
    const bars = [home, turn, home].map((chord, i) => {
      const bass = i === 1 ? 35 : 40;
      return { chord, first: bass, last: bass };
    });
    const voices = voicesOver(bars);
    const leading = voices[1]?.findIndex((p) => p % 12 === 3) ?? -1; // D sharp
    expect((voices[2]?.[leading] ?? 0) - (voices[1]?.[leading] ?? 0)).toBe(1);
    for (let j = 0; j < 3; j++)
      expect(Math.abs((voices[1]?.[j] ?? 0) - (voices[0]?.[j] ?? 0))).toBeLessThanOrEqual(4);
  });
});
