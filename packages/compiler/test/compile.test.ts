import type { ScoreContext } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { compile, motifFor } from "../src/compile.ts";
import { buildIR, type Fn } from "./build-ir.ts";

const CTX: ScoreContext = {
  key: { tonic: "E", mode: "minor" },
  bpm: 120,
  commitsInWindow: 0,
  ci: { state: "no-ci", consecutiveFailures: 0 },
};
const ctx = (over: Partial<ScoreContext>): ScoreContext => ({ ...CTX, ...over });

/** main calls each named function in turn; all in m.py unless the name has a "path::" prefix. */
function chain(fns: Fn[], extra: Record<string, Fn[]> = {}) {
  return buildIR({
    files: { "m.py": [{ q: "main", lines: 2 }, ...fns], ...extra },
    calls: fns.filter((f) => !f.q.includes("/")).map((f) => ["m.py::main", `m.py::${f.q}`]),
    entries: [["m.py::main", "py-main-function"]],
  });
}
const phrases = (score: ReturnType<typeof compile>) =>
  score.phrases.map((p) => `${p.symbol.split("::")[1] ?? ""} ${p.role} ${p.start}+${p.length}`);

describe("form", () => {
  it("packs short and long phrases into 4-bar periods, echoing a short one left alone", () => {
    const score = compile(
      chain([
        { q: "a", lines: 13 },
        { q: "b", lines: 2 },
        { q: "c", lines: 2 },
        { q: "d", lines: 2 },
      ]),
      CTX,
    );
    expect(phrases(score)).toEqual([
      "main melody 0+32",
      "main echo 32+32", // a is long, so main's half period is answered
      "a melody 64+64",
      "b melody 128+32",
      "c melody 160+32",
      "d melody 192+32",
      "d echo 224+32", // the last period is completed the same way
    ]);
    expect(score.lengthTicks).toBe(256);
  });

  it("stops at 8 periods", () => {
    const fns = Array.from({ length: 20 }, (_, i) => ({
      q: `f${String(i).padStart(2, "0")}`,
      lines: 20,
    }));
    const score = compile(chain(fns), CTX);
    expect(score.lengthTicks).toBe(8 * 64);
    expect(score.phrases.filter((p) => p.role === "melody")).toHaveLength(8);
  });

  it("ends on E: the last period closes on the tonic chord", () => {
    const score = compile(chain([{ q: "a", lines: 20 }]), CTX);
    const bass = score.notes.filter((n) => n.voice === "bass");
    expect(bass.at(-1)?.pitch).toBe(40); // E2
    // Period 1 of 2 is the last, so type B: i iv v i.
    expect(bass.filter((n) => n.start >= 64).map((n) => n.pitch)).toEqual([40, 45, 47, 40]);
  });

  it("plays nothing when none of the owner's code is reached", () => {
    const ir = chain([{ q: "a", lines: 4, owner: 0 }]);
    const theirs = buildIR({
      files: { "m.py": [{ q: "main", owner: 0 }] },
      entries: [["m.py::main", "py-main-function"]],
    });
    expect(compile(ir, CTX).lengthTicks).toBeGreaterThan(0);
    expect(compile(theirs, CTX)).toMatchObject({ lengthTicks: 0, phrases: [], notes: [] });
  });
});

describe("devices", () => {
  it("plays a self call as a canon an octave lower, half a bar later", () => {
    const ir = buildIR({
      files: { "m.py": [{ q: "main", lines: 2 }] },
      calls: [["m.py::main", "m.py::main"]],
      entries: [["m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    expect(score.phrases[0]?.devices).toEqual(["canon"]);
    const melody = score.notes.filter((n) => n.voice === "violin1" && n.phrase === 0);
    const canon = score.notes.filter((n) => n.voice === "violin2" && n.phrase === 0);
    const first = melody[0];
    expect(canon[0]).toMatchObject({
      start: (first?.start ?? 0) + 8,
      pitch: (first?.pitch ?? 0) - 12,
    });
    expect(canon.every((n) => n.start + n.length <= 32)).toBe(true);
  });

  it("trades bars between violins for a cycle, and adds an ostinato for loops", () => {
    const ir = buildIR({
      files: {
        "m.py": [
          { q: "main", lines: 2 },
          { q: "ping", lines: 20, loops: 1 },
          { q: "pong", lines: 2 },
        ],
      },
      calls: [
        ["m.py::main", "m.py::ping"],
        ["m.py::ping", "m.py::pong"],
        ["m.py::pong", "m.py::ping"],
      ],
      entries: [["m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    const ping = score.phrases.findIndex((p) => p.symbol.endsWith("::ping"));
    expect(score.phrases[ping]?.devices).toEqual(["ostinato", "trade"]);
    const start = score.phrases[ping]?.start ?? 0;
    const voiceInBar = (bar: number) =>
      new Set(
        score.notes
          .filter((n) => n.phrase === ping && n.voice.startsWith("violin"))
          .filter((n) => Math.floor((n.start - start) / 16) === bar)
          .map((n) => n.voice),
      );
    expect([0, 1, 2, 3].map((b) => [...voiceInBar(b)])).toEqual([
      ["violin1"],
      ["violin2"],
      ["violin1"],
      ["violin2"],
    ]);
    expect(score.notes.filter((n) => n.phrase === ping && n.voice === "viola")).toHaveLength(32);
  });

  it("doubles duplicated code in unison from its own files, and plays the group once", () => {
    const ir = buildIR({
      files: {
        "m.py": [
          { q: "main", lines: 2 },
          { q: "copy", lines: 6, fp: "ab" },
        ],
        "x.py": [{ q: "copy", lines: 6, fp: "ab" }],
      },
      calls: [
        ["m.py::main", "m.py::copy"],
        ["m.py::main", "x.py::copy"],
      ],
      entries: [["m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    expect(phrases(score)).toEqual(["main melody 0+32", "copy melody 32+32"]);
    expect(score.phrases[1]?.devices).toEqual(["unison"]);
    const line = (path: string) => {
      const player = score.players.findIndex((p) => p.kind === "file" && p.path === path);
      return score.notes
        .filter((n) => n.phrase === 1 && n.player === player)
        .map((n) => [n.start, n.pitch]);
    };
    expect(line("x.py")).toEqual(line("m.py"));
    expect(line("x.py").length).toBeGreaterThan(0);
  });
});

describe("motif identity", () => {
  it("depends on the full stable ID, so the same name in two repos differs", () => {
    const a = motifFor("manyajainrkm/sage-project/src/app.tsx::App", 0);
    const b = motifFor("manyajainrkm/venn-connections/src/app.tsx::App", 0);
    expect(motifFor("manyajainrkm/sage-project/src/app.tsx::App", 0)).toEqual(a);
    expect(a).not.toEqual(b);
  });

  it("keeps a motif when the structure changes, varying only its rhythm level", () => {
    const one = motifFor("o/r/m.py::f", 0);
    const two = motifFor("o/r/m.py::f", 7);
    expect(two.contour).toEqual(one.contour);
    expect(two.tone).toBe(one.tone);
  });
});

describe("daily layers", () => {
  const ir = buildIR({
    files: {
      "m.py": [{ q: "main", lines: 20 }],
      "lib.py": [
        { q: "t1", owner: 0 },
        { q: "t2", owner: 0 },
        { q: "t3", owner: 0 },
      ],
    },
    calls: [
      ["m.py::main", "lib.py::t1"],
      ["m.py::main", "lib.py::t2"],
      ["m.py::main", "lib.py::t3"],
    ],
    entries: [["m.py::main", "py-main-function"]],
  });
  const accompaniment = (commits: number) =>
    compile(ir, ctx({ commitsInWindow: commits }))
      .phrases.filter((p) => p.role === "accompaniment")
      .map((p) => p.symbol.split("::")[1]);

  it("adds accompaniment lines with commits, never touching the melody", () => {
    expect(accompaniment(0)).toEqual([]);
    expect(accompaniment(4)).toEqual(["t1"]);
    expect(accompaniment(15)).toEqual(["t1", "t2"]);
    const melody = (commits: number) =>
      compile(ir, ctx({ commitsInWindow: commits }))
        .notes.filter((n) => n.voice === "violin1")
        .map(({ player: _seat, ...n }) => n); // seats move when accompaniment files join
    expect(melody(40)).toEqual(melody(0));
  });

  it("plays the continuo in half notes from fullness 2", () => {
    const bass = (commits: number) =>
      compile(ir, ctx({ commitsInWindow: commits })).notes.filter((n) => n.voice === "bass").length;
    expect([bass(0), bass(4), bass(5)]).toEqual([4, 4, 8]);
  });

  it("detunes players only while CI is failing, alternating sharp and flat", () => {
    const cents = (state: ScoreContext["ci"]["state"], failures: number) =>
      compile(
        ir,
        ctx({ commitsInWindow: 4, ci: { state, consecutiveFailures: failures } }),
      ).players.map((p) => p.detuneCents);
    expect(cents("failing", 3)).toEqual([0, 20, -20]);
    expect(cents("failing", 9)).toEqual([0, 30, -30]);
    for (const state of ["passing", "in-progress", "no-ci", "stale-unknown"] as const) {
      expect(cents(state, 0)).toEqual([0, 0, 0]);
    }
  });

  it("moves every pitch to the hall's tonic", () => {
    const inE = compile(ir, CTX).notes.map((n) => n.pitch);
    const inA = compile(ir, ctx({ key: { tonic: "A", mode: "minor" } })).notes.map((n) => n.pitch);
    expect(inA).toEqual(inE.map((p) => p + 5));
  });
});

describe("players", () => {
  it("seats the first 12 files to play and puts the rest on the back desk", () => {
    const files: Record<string, Fn[]> = {};
    const calls: [string, string][] = [];
    for (let i = 0; i < 15; i++) {
      const path = `f${String(i).padStart(2, "0")}.py`;
      files[path] = [{ q: "run", lines: 2 }];
      calls.push(["m.py::main", `${path}::run`]);
    }
    const ir = buildIR({
      files: { "m.py": [{ q: "main", lines: 2 }], ...files },
      calls,
      entries: [["m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    expect(score.players.map((p) => (p.kind === "file" ? p.path : p.kind))).toEqual([
      "continuo",
      "f00.py",
      "f01.py",
      "f02.py",
      "f03.py",
      "f04.py",
      "f05.py",
      "f06.py",
      "f07.py",
      "f08.py",
      "f09.py",
      "f10.py",
      "m.py",
      "back-desk",
    ]);
  });
});
