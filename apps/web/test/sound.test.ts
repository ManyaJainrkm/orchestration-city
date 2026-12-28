import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { compile } from "@orchestration-city/compiler";
import { plan, type Samples } from "@orchestration-city/player";
import { BEAT, Mode, Piece, type Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { buildIR, type Fn } from "../../../packages/compiler/test/build-ir.ts";
import { keyName, leadAt, reasons, spell, titleOf } from "../src/sound/explain.ts";
import { lettersKept } from "../src/sound/notation.ts";
import { firstFrom, heardAt } from "../src/sound/performance.ts";
import { onset, orchestra } from "../src/sound/samples.ts";

const SAMPLES = join(import.meta.dirname, "../src/sound/samples");

/** A small repo: one file of functions, each calling the next, started as a script. */
const repo = (name: string, functions: Fn[]) =>
  buildIR({
    repo: name,
    files: { "src/main.py": functions.map((f) => ({ lines: 5, branches: 1, ...f })) },
    calls: functions
      .slice(1)
      .map((f, i): [string, string] => [
        `src/main.py::${functions[i]?.q ?? ""}`,
        `src/main.py::${f.q}`,
      ]),
    entries: [[`src/main.py::${functions[0]?.q ?? ""}`, "py-main-function"]],
  });

describe("the sounds", () => {
  it("are exactly the recordings the list names, so none is missing or left over", () => {
    const listed = new Set(
      Object.values(orchestra).flatMap((s) => s.regions.map((r) => `${r.sample}.m4a`)),
    );
    expect(listed.size).toBeGreaterThan(100);
    expect(readdirSync(SAMPLES).sort()).toEqual([...listed].sort());
    for (const f of listed) expect(existsSync(join(SAMPLES, f))).toBe(true);
  });

  it("cover every key, loud and soft, and everything the beat strikes", () => {
    const { beat, ...pitched } = orchestra;
    const covers = (s: Samples, key: number, velocity: number, turn: number) =>
      s.regions.filter(
        (r) =>
          r.lokey <= key &&
          key <= r.hikey &&
          r.lovel <= velocity &&
          velocity <= r.hivel &&
          (r.seq === 0 || r.seq === turn),
      ).length;
    // The harp and the plucked violins, whose keys are worked out from the files' names.
    for (const s of [pitched.harp, pitched.pizzicato])
      for (let key = 24; key <= 108; key++)
        for (const velocity of [40, 90])
          for (let turn = 1; turn <= s.seqLength; turn++)
            expect(covers(s, key, velocity, turn)).toBe(1);
    for (const key of Object.values(BEAT))
      for (let turn = 1; turn <= beat.seqLength; turn++)
        expect(covers(beat, key, 60, turn)).toBe(1);
  });

  it("start where the sound starts, not at the encoder's silence", () => {
    const quiet = new Float32Array(2000);
    const loud = Float32Array.from({ length: 2000 }, (_, i) => (i < 1024 ? 0.0002 : 0.2));
    expect(onset([quiet, loud], 44100)).toBe(1024 - 32);
    // Silence all through, or a sound from the first moment: nothing is cut.
    expect(onset([quiet], 44100)).toBe(0);
    expect(onset([loud.subarray(1024)], 44100)).toBe(0);
  });
});

describe("the performance", () => {
  it("finds where to go on from", () => {
    const at = [0, 0, 1, 2.5].map((time) => ({ time }));
    expect(firstFrom(at, 0)).toBe(0);
    expect(firstFrom(at, 0.5)).toBe(2);
    expect(firstFrom(at, 2.5)).toBe(3);
    expect(firstFrom(at, 9)).toBe(4);
  });

  it("reads what is heard now between two steps of the audio clock", () => {
    const clock = (contextTime: number, performanceTime: number) => ({
      currentTime: 10.08,
      outputLatency: 0.07,
      baseLatency: 0.02,
      getOutputTimestamp: () => ({ contextTime, performanceTime }),
    });
    expect(heardAt(clock(10, 5000), 5012)).toBeCloseTo(10.012);
    // An empty timestamp, or one that stands still, is not trusted.
    expect(heardAt(clock(0, 0), 5012)).toBeCloseTo(10.01);
    expect(heardAt(clock(3, 5000), 5012)).toBeCloseTo(10.01);
  });
});

describe("why it sounds like this", () => {
  it("spells names in notes, h being A again", () => {
    expect(spell("sage")).toBe("E A G E");
    expect(spell("haydn")).toBe("A A D D G");
  });

  const quiet = { commitsInWindow: 0, ci: { state: "no-ci", consecutiveFailures: 0 } } as const;
  const some: Fn[] = [{ q: "load" }, { q: "walk", loops: 2 }, { q: "draw" }];
  const score = compile(repo("sage", some), quiet);

  it("gives a reason for the piece, the key, the speed and the tune, with the repo's numbers", () => {
    expect(titleOf(score)).toBe(`March in ${keyName(score)}`);
    const text = reasons(score).map((r) => `${r.heard} | ${r.because}`);
    expect(text[0]).toContain("scripts you run");
    expect(text[1]).toContain("100 decisions");
    expect(text[2]).toContain(`${String(score.facts.typicalLines)} lines or shorter`);
    expect(text[3]).toContain("E A G E");
    expect(text.join("\n")).toContain("1 function has loops");
    expect(text.join("\n")).not.toMatch(/undefined|NaN|[\u2013\u2014]/);
  });

  it("explains the middle, and whose code it is", () => {
    const middle = (owners: boolean) =>
      reasons({
        ...score,
        key: { ...score.key, tonic: "F" },
        middle: { start: 0, length: 1, owners },
      }).find((r) => r.heard.startsWith("Middle"));
    expect(middle(false)?.heard).toBe("Middle: up to B flat");
    expect(middle(false)?.because).not.toContain("my commits");
    expect(middle(true)?.because).toContain("kept for the code in my commits");
  });

  it("says whether there is a beat, and why", () => {
    const beat = (commitsInWindow: number) =>
      reasons(compile(repo("sage", some), { ...quiet, commitsInWindow })).find((r) =>
        /beat$/.test(r.heard),
      );
    expect(beat(0)).toMatchObject({ heard: "No beat" });
    expect(beat(1)?.because).toContain("There were commits in the last 30 days");
    expect(beat(1)?.because).toContain("a soft drum on every step"); // the march's own beat
  });

  it("plays right while checks fail, and says so only then", () => {
    const failing = compile(repo("sage", some), {
      ...quiet,
      ci: { state: "failing", consecutiveFailures: 4 },
    });
    const says = (s: Score) => reasons(s).some((r) => r.heard === "Still in tune");
    expect([says(score), says(failing)]).toEqual([false, true]);
    expect(failing.notes).toEqual(score.notes);
  });

  it("owns up to the letters that had to move", () => {
    const seen = new Set<boolean>();
    for (const name of ["ace", "cage", "bead", "gab", "zqkx", "walrus", "sage", "facade"]) {
      const piece = compile(repo(name, some), quiet);
      const { kept, all } = lettersKept(piece, 0);
      const text = reasons(piece).find((r) => r.heard.startsWith("Opening tune"))?.because;
      expect(text).toContain(
        kept === all
          ? "Every letter kept its own note."
          : `${String(kept)} of its ${String(all)} letters kept their own notes`,
      );
      seen.add(kept === all);
    }
    expect(seen).toContain(false);
  });

  it("has words for every piece and mode", () => {
    for (const piece of Piece.options)
      for (const mode of Mode.options) {
        const text = JSON.stringify(reasons({ ...score, piece, key: { ...score.key, mode } }));
        expect(text).not.toMatch(/undefined|NaN/);
      }
  });

  it("follows the function being played, from the theme to the end", () => {
    expect(leadAt(score, 0)).toMatchObject({ name: "sage", path: null });
    const melody = score.phrases.findIndex((p) => p.role === "melody");
    const start = score.phrases[melody]?.start ?? 0;
    expect(leadAt(score, start)).toMatchObject({
      phrase: melody,
      name: "load",
      path: "src/main.py",
    });
    expect(leadAt(score, score.lengthTicks)).toBeNull();
    const seen = new Set<string>();
    for (let t = 0; t < score.lengthTicks; t++) seen.add(leadAt(score, t)?.name ?? "");
    for (const { q } of some) expect(seen).toContain(q);
  });

  it("finds a sound for every note", () => {
    for (const t of plan(score, orchestra)) expect(t.sample).not.toBe("");
  });
});
