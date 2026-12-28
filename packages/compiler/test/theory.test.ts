import type { Note, Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { compile } from "../src/compile.ts";
import { chordOf, faultsIn, type Rule } from "../src/theory.ts";
import { buildIR } from "./build-ir.ts";

/**
 * The checker itself: a score that is right passes, and one wrong note of each kind is found.
 * Without this, a checker that never complains would look the same as a perfect compiler.
 */
const score = compile(
  buildIR({
    repo: "cedar",
    files: {
      "a/m.py": [
        { q: "main", lines: 20, branches: 1 },
        { q: "help", lines: 20 },
      ],
      "b/n.ts": [{ q: "far", lines: 20 }],
    },
    calls: [
      ["a/m.py::main", "a/m.py::help"],
      ["a/m.py::main", "b/n.ts::far"],
    ],
    entries: [["a/m.py::main", "py-main-function"]],
  }),
  { commitsInWindow: 20, ci: { state: "passing", consecutiveFailures: 0 } },
);
const change = (pick: (n: Note, s: Score) => boolean, to: (n: Note) => Partial<Note>): Rule[] => {
  const i = score.notes.findIndex((n) => pick(n, score));
  expect(i).toBeGreaterThanOrEqual(0);
  const notes = score.notes.map((n, k) => (k === i ? { ...n, ...to(n) } : n));
  return faultsIn({ ...score, notes }).map((f) => f.rule);
};
/** Every rule that is broken by making this change to one picked note or another. */
const anywhere = (pick: (n: Note) => boolean, to: (n: Note) => Partial<Note>): Rule[] =>
  score.notes.filter(pick).flatMap((picked) => change((n) => n === picked, to));
const isTune = (n: Note) => n.phrase !== null && score.phrases[n.phrase]?.role === "melody";
const isBass = (n: Note) => n.player === 0;

describe("the checker", () => {
  it("finds nothing wrong with a score as it is compiled", () => {
    expect(faultsIn(score)).toEqual([]);
  });

  it("finds one wrong note of each kind", () => {
    expect(change(isTune, (n) => ({ pitch: n.pitch + 1 }))).toContain("key");
    expect(change(isTune, () => ({ pitch: 20 }))).toContain("range");
    expect(anywhere(isTune, (n) => ({ pitch: n.pitch + 11 }))).toContain("leap");
    // The bass on another note: no chord any more, so no cadence either.
    const last = score.lengthTicks - score.barTicks;
    const bass = change((n) => isBass(n) && n.start === last, (n) => ({ pitch: n.pitch + 2 })); // prettier-ignore
    expect(bass).toEqual(expect.arrayContaining(["chord", "progression"]));
    // The dominant's third left hanging.
    const beat = change((n) => n.pitch === 36 && n.phrase === null && n.player > 1, () => ({ pitch: 82 })); // prettier-ignore
    expect(beat).toContain("beat");
  });

  it("finds a tune that stands on a note outside its chord, or leaves one by a leap", () => {
    const c = chordOf(score.notes.filter((n) => n.phrase === null && n.start < score.barTicks));
    expect(c).toMatchObject({ root: 0 }); // C, for cedar
    const downbeat = (n: Note) => isTune(n) && n.start % score.barTicks === 0;
    const rules = [1, 2].flatMap((d) => anywhere(downbeat, (n) => ({ pitch: n.pitch + d })));
    expect(rules).toEqual(expect.arrayContaining(["strong", "step"]));
  });

  it("finds voices that move in fifths, and mud in the depths", () => {
    // The harp's chords moved to lie a fifth over every bass note, all the way.
    const bassAt = (tick: number) => score.notes.findLast((n) => isBass(n) && n.start <= tick);
    const notes = score.notes.map((n) =>
      n.player === 1
        ? { ...n, pitch: (bassAt(n.start)?.pitch ?? 0) + 19 + ((n.pitch * 5) % 9) }
        : n,
    );
    const rules = new Set(faultsIn({ ...score, notes }).map((f) => f.rule));
    expect(rules).toContain("chord");
    expect(change(isBass, (n) => ({ pitch: n.pitch, length: n.length }))).toEqual([]);
    const low = score.notes.map((n) => (n.player === 1 ? { ...n, pitch: n.pitch - 24 } : n));
    expect(faultsIn({ ...score, notes: low }).map((f) => f.rule)).toContain("low");
  });

  it("names a chord by its notes, whichever is lowest", () => {
    const chord = (...pitches: number[]) =>
      chordOf(pitches.map((pitch) => ({ start: 0, length: 4, pitch, velocity: 60, player: 1, phrase: null }))); // prettier-ignore
    expect(chord(48, 52, 55)).toMatchObject({ root: 0, kind: "major", bass: 0 });
    expect(chord(40, 60, 67)).toMatchObject({ root: 0, kind: "major", bass: 4 });
    expect(chord(50, 53, 59)).toMatchObject({ root: 11, kind: "diminished", bass: 2 });
    expect(chord(48, 50, 55)).toBeNull();
  });
});
