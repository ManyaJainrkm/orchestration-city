import { describe, expect, it } from "vitest";
import { RHYTHMS, fold, midiOf, nearest, realize, snap } from "../src/music.ts";

describe("pitch helpers", () => {
  it("maps scale steps to E natural minor", () => {
    expect([35, 36, 37, 38, 39, 40, 41, 42].map(midiOf)).toEqual([64, 66, 67, 69, 71, 72, 74, 76]);
    expect(midiOf(21)).toBe(40); // E2
    expect(midiOf(-1)).toBe(2); // D below E0, still in the key
  });

  it("snaps to the nearest chord tone, a tie going down", () => {
    expect(snap(36, 0)).toBe(35); // F# over E minor: E and G are both one step away
    expect(snap(38, 4)).toBe(39); // A over B minor: G below is not a chord tone, B above is
    expect(snap(39, 4)).toBe(39); // B is the root
  });

  it("finds the nearest step of a degree, and folds by octaves", () => {
    expect(nearest(35, 4)).toBe(32); // B below E4 is nearer than B above
    expect(nearest(35, 3)).toBe(38); // A above
    expect(fold(30, 35)).toBe(37);
    expect(fold(43, 35)).toBe(36);
  });
});

describe("realize", () => {
  it("states the motif, then cadences on the last chord's root", () => {
    // Cell [quarter, quarter, half], contour up, up; start on the root; chords i then v.
    const motif = { cell: RHYTHMS[0]?.[1] ?? [], contour: [1, 1, -2, 1], tone: 0 };
    expect(realize(motif, [0, 4], 35)).toEqual([
      { start: 0, length: 4, step: 35, bar: 0 }, // E4
      { start: 4, length: 4, step: 36, bar: 0 }, // F#4
      { start: 8, length: 8, step: 37, bar: 0 }, // G4, a tone of E minor on the strong beat
      { start: 16, length: 4, step: 32, bar: 1 }, // B3, root of v
      { start: 20, length: 4, step: 33, bar: 1 }, // C4
      { start: 24, length: 8, step: 32, bar: 1 }, // held B3: the cadence
    ]);
  });

  it("sequences and fragments a 4-bar phrase", () => {
    const motif = { cell: RHYTHMS[0]?.[1] ?? [], contour: [1, 1, -2, 1], tone: 0 };
    const notes = realize(motif, [0, 5, 3, 4], 35);
    const bar = (b: number) => notes.filter((n) => n.bar === b).map((n) => n.start - 16 * b);
    expect(bar(1)).toEqual([0, 4, 8]); // the motif again, on VI
    expect(bar(2)).toEqual([0, 4, 8, 12]); // its first half-bar, twice
    expect(bar(3)).toEqual([0, 4, 8]); // first half-bar, then the held cadence note
    expect(notes.at(-1)).toMatchObject({ length: 8 });
  });
});
