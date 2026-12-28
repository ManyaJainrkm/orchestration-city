import { describe, expect, it } from "vitest";
import { lettersOf, noteOf, plainLetters, wordLetters } from "../src/names.ts";
import { readingOrder } from "../src/order.ts";
import { factsOf, pieceOf } from "../src/piece.ts";
import { filesOf, LIKES, MAX_SECTIONS, planSections, type FileSize } from "../src/sections.ts";
import { buildIR, type Desc } from "./build-ir.ts";

const piece = (desc: Desc) => {
  const ir = buildIR(desc);
  return pieceOf(ir.repo.name, factsOf(ir, readingOrder(ir)));
};

describe("names as notes", () => {
  it("spells the alphabet over and over from A to G, as Ravel spelled Haydn", () => {
    const notes = [..."haydn"].map((l) => "ABCDEFG"[noteOf(l)]).join("");
    expect(notes).toBe("AADDG");
  });

  it("takes one letter from each word in turn", () => {
    expect(wordLetters("handleSubmit")).toBe("hsaunbdmliet");
    expect(wordLetters("get_user_id")).toBe("guiesdter");
    expect(wordLetters("HTTPServer")).toBe("hstetrpver");
  });

  it("names an anonymous function after its file, and drops accents, digits and signs", () => {
    expect(lettersOf("o/r/src/user-card.tsx::<anon:1>")).toBe("ucsaerrd");
    expect(lettersOf("o/r/m.py::Shop/open")).toBe("open");
    expect(plainLetters("Café-2 Émile")).toBe("cafeemile");
  });
});

describe("the kind of piece", () => {
  it("follows what starts the code, whatever the tests start", () => {
    const files = { "a.ts": [{ q: "one" }, { q: "two" }], "a.test.ts": [{ q: "t1" }, { q: "t2" }] };
    const tests: Desc["entries"] = [
      ["a.test.ts::t1", "test-function"],
      ["a.test.ts::t2", "test-function"],
    ];
    expect(piece({ files }).piece).toBe("nocturne");
    expect(piece({ files, entries: tests }).piece).toBe("etude");
    const route: Desc["entries"] = [["a.ts::one", "route-handler"], ...(tests ?? [])];
    expect(piece({ files, entries: route }).piece).toBe("barcarolle");
    // A server inside a test file is part of the test.
    const fake: Desc["entries"] = [
      ["a.test.ts::t2", "route-handler"],
      ...(tests ?? []).slice(0, 1),
    ];
    expect(piece({ files, entries: fake }).piece).toBe("etude");
  });

  it("takes its key note from the repo's first letter", () => {
    const files = { "a.ts": [{ q: "one" }] };
    expect(piece({ files, repo: "blog" }).key.tonic).toBe("B");
    expect(piece({ files, repo: "website" }).key.tonic).toBe("B"); // w, the 23rd letter
    expect(piece({ files, repo: "42" }).key.tonic).toBe("A");
  });

  it("gets darker with more decisions, and slower with longer functions", () => {
    const of = (branches: number, lines: number) =>
      piece({ files: { "a.ts": [{ q: "one", branches, lines }] } });
    expect([0, 1, 2, 4].map((b) => of(b, 5).key.mode)).toEqual([
      "lydian",
      "dorian",
      "minor",
      "phrygian",
    ]);
    const speeds = [2, 3, 8, 14, 90].map((lines) => of(0, lines).bpm);
    expect(speeds[0]).toBe(speeds[1]);
    expect(speeds[1]).toBeGreaterThan(speeds[2] ?? 0);
    expect(speeds[2]).toBeGreaterThan(speeds[3] ?? 0);
    expect(speeds[3]).toBe(speeds[4]);
  });
});

describe("sections", () => {
  const file = (path: string, functions: number, mine = functions, starts = null): FileSize => ({
    path,
    functions,
    mine,
    starts,
  });
  const summary = (files: FileSize[]) =>
    planSections(files).map((s) => `${s.path ?? "rest"} ${s.instrument}`);

  it("are folders, each with the instrument its kind of code likes best that is still free", () => {
    expect(
      summary([
        file("web/a.tsx", 9),
        file("web2/b.ts", 8),
        file("data/c.py", 7),
        file("api/d.go", 6),
      ]),
    ).toEqual(["web violin", "web2 viola", "data harp", "api cello"]);
  });

  it("follow what starts in the folder before its language, and put tests last", () => {
    const ir = buildIR({
      files: {
        "tests/t.py": [{ q: "a" }, { q: "b" }, { q: "c" }],
        "api/r.ts": [{ q: "get" }, { q: "help" }],
        "ui/v.tsx": [{ q: "View" }],
      },
      entries: [
        ["tests/t.py::a", "test-function"],
        ["api/r.ts::get", "route-handler"],
      ],
    });
    expect(summary(filesOf(ir))).toEqual(["api cello", "ui violin", "tests pizzicato"]);
  });

  it("are files when all the code is in one folder", () => {
    expect(summary([file("src/a.py", 3), file("src/b.py", 2)])).toEqual([
      "src/a.py harp",
      "src/b.py violin",
    ]);
  });

  it("never share an instrument: there is one for each of the five", () => {
    for (const ext of ["ts", "py", "go"]) {
      const files = "abcde".split("").map((d, i) => file(`${d}/m.${ext}`, 10 - i));
      expect(new Set(planSections(files).map((s) => s.instrument)).size).toBe(MAX_SECTIONS);
    }
    for (const likes of Object.values(LIKES)) expect(new Set(likes).size).toBe(MAX_SECTIONS);
  });

  it("are at most five: the owner's folders by name, and the rest together", () => {
    const files = "abcdef".split("").map((d, i) => file(`${d}/m.py`, 10 - i, d === "f" ? 5 : 0));
    expect(planSections(files).map((s) => s.path)).toEqual(["a", "b", "c", "f", null]);
  });
});
