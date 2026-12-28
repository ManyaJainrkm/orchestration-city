import { compile } from "@orchestration-city/compiler";
import type { Note, Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { buildIR } from "../../../packages/compiler/test/build-ir.ts";
import { clefFor, type Clef, lettersKept, pageOf, tuneOf } from "../src/sound/notation.ts";

/** One tune of the given notes, for one instrument, in one key. */
function written(
  key: Score["key"],
  pitches: readonly (readonly [pitch: number, length: number])[],
  instrument: "violin" | "viola" | "cello" = "violin",
  letters = "",
) {
  let start = 0;
  const notes = pitches.map(([pitch, length]): Note => {
    const n = { start, length, pitch, velocity: 80, player: 2, phrase: 0 };
    start += length;
    return n;
  });
  const score = {
    piece: "march",
    key,
    barTicks: 16,
    middle: null,
    players: [
      { kind: "continuo", instrument: "bass" },
      { kind: "continuo", instrument: "harp" },
      { kind: "section", path: "src", instrument },
    ],
    phrases: [{ start: 0, length: Math.ceil(start / 16) * 16, player: 2, letters, devices: [] }],
    notes,
  } as unknown as Score;
  const page = pageOf(score, 0);
  if (!page) throw new Error("no page");
  return page;
}

describe("clefs", () => {
  it("are the ones each instrument reads", () => {
    const clefs: [Parameters<typeof clefFor>[0], number[], Clef][] = [
      ["violin", [70], "treble"],
      ["pizzicato", [70], "treble"],
      ["viola", [60], "alto"],
      ["cello", [50, 55, 57], "bass"],
      ["cello", [60, 67, 69], "tenor"],
      ["bass", [36], "bass"],
      ["harp", [67], "treble"],
      ["harp", [50], "bass"],
    ];
    for (const [instrument, pitches, clef] of clefs)
      expect([instrument, clefFor(instrument, pitches)]).toEqual([instrument, clef]);
  });

  it("put middle C in its place: under the treble staff, on the alto's middle line", () => {
    const place = (i: "violin" | "viola" | "cello", pitch: number) =>
      written({ tonic: "C", mode: "major" }, [[pitch, 16]], i).signs[0]?.place;
    expect(place("violin", 60)).toBe(-2); // one line below the staff
    expect(place("viola", 60)).toBe(4); // the middle line
    expect(place("cello", 60)).toBe(10); // one line above the bass staff
    expect(place("cello", 64)).toBe(8); // tenor clef: C is the fourth line, E is two over it
  });
});

describe("key signatures", () => {
  const signature = (tonic: Score["key"]["tonic"], mode: Score["key"]["mode"]) => {
    const { sharp, places } = written({ tonic, mode }, [[67, 16]]).key;
    return places.length === 0 ? "none" : `${String(places.length)}${sharp ? "#" : "b"}`;
  };
  it("have the sharps or flats of the key and its mode", () => {
    expect(signature("C", "major")).toBe("none");
    expect(signature("A", "minor")).toBe("none");
    expect(signature("E", "minor")).toBe("1#");
    expect(signature("D", "major")).toBe("2#");
    expect(signature("F", "major")).toBe("1b");
    expect(signature("D", "phrygian")).toBe("2b");
    expect(signature("F", "lydian")).toBe("none");
    expect(signature("C", "phrygian")).toBe("4b");
    expect(signature("B", "major")).toBe("5#");
  });
  it("start with F sharp on the top line, and B flat on the middle one", () => {
    expect(written({ tonic: "G", mode: "major" }, [[67, 16]]).key.places).toEqual([8]);
    expect(written({ tonic: "F", mode: "major" }, [[67, 16]]).key.places).toEqual([4]);
  });
});

describe("notes on the page", () => {
  it("mark only what the key does not say, once in a bar", () => {
    // A minor: G sharp needs a sharp, once; in the next bar again, and G then a natural.
    const page = written({ tonic: "A", mode: "minor" }, [
      ...([68, 69, 68, 69].map((p) => [p, 4]) as [number, number][]),
      ...([68, 69, 67, 69].map((p) => [p, 4]) as [number, number][]),
    ]);
    expect(page.signs.map((s) => s.accidental)).toEqual([1, null, null, null, 1, null, 0, null]);
    expect(page.spoken).toBe("G A G A G A G A");
  });

  it("are tied when no single sign is as long, and rests fill the bar", () => {
    const page = written({ tonic: "C", mode: "major" }, [
      [67, 5],
      [69, 4],
    ]);
    expect(page.signs.map((s) => [s.at, s.length, s.place !== null, s.tied])).toEqual([
      [0, 4, true, true],
      [4, 1, true, false],
      [5, 3, true, true], // to the middle of the bar, which can always be seen
      [8, 1, true, false],
      [9, 6, false, false],
      [15, 1, false, false],
    ]);
  });

  it("carry the letters, and tell those that kept their note from those that moved", () => {
    const page = written({ tonic: "C", mode: "major" }, [[67, 8], [69, 8]], "violin", "gb"); // prettier-ignore
    expect(page.signs.map((s) => s.letter)).toEqual([
      { text: "g", kept: true },
      { text: "b", kept: false },
    ]);
  });
});

describe("every tune of a whole score", () => {
  const names = ["load_file", "render", "bach", "get_user", "walk", "zip", "parse_all", "main"];
  const score = compile(
    buildIR({
      repo: "harmony",
      files: {
        "a/m.py": names.slice(0, 4).map((q, i) => ({ q, lines: 9, branches: i * 3, nesting: i })),
        "b/n.ts": names.slice(4).map((q, i) => ({ q, lines: 9, branches: i * 2, loops: i % 2 })),
      },
      calls: [
        ["a/m.py::bach", "a/m.py::bach"],
        ["a/m.py::load_file", "b/n.ts::walk"],
      ],
      entries: [["a/m.py::load_file", "py-main-function"]],
    }),
    { commitsInWindow: 9, ci: { state: "passing", consecutiveFailures: 0 } },
  );
  const tunes = score.phrases.flatMap((p, i) => (p.role === "accompaniment" ? [] : [i]));

  it("fills its bars exactly, and lights up every note while it sounds", () => {
    expect(tunes.length).toBeGreaterThan(3);
    for (const i of tunes) {
      const page = pageOf(score, i);
      expect(page).not.toBeNull();
      let at = 0;
      for (const s of page?.signs ?? []) {
        expect(s.at).toBe(at);
        at += s.length;
      }
      expect(at).toBe(page?.ticks);
      const sounding = new Set(page?.signs.map((s) => s.sounds));
      for (const n of tuneOf(score, i))
        expect(sounding).toContain(n.start - (score.phrases[i]?.start ?? 0));
    }
  });

  it("stands on or near the staff in its clef: never more than four lines away", () => {
    for (const i of tunes)
      for (const { place } of pageOf(score, i)?.signs ?? [])
        if (place !== null) {
          expect(place).toBeGreaterThanOrEqual(-8);
          expect(place).toBeLessThanOrEqual(16);
        }
  });

  it("keeps most letters of its names", () => {
    const all = tunes.map((i) => lettersKept(score, i));
    const sum = (k: "kept" | "all") => all.reduce((n, l) => n + l[k], 0);
    expect(sum("all")).toBeGreaterThan(20);
    expect(sum("kept") / sum("all")).toBeGreaterThan(0.4);
  });
});
