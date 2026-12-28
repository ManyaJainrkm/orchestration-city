import { BEAT, type Instrument, type Score, type ScoreContext } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { compile, TUNING } from "../src/compile.ts";
import { buildIR, type Desc, type Fn } from "./build-ir.ts";

const CTX: ScoreContext = {
  commitsInWindow: 0,
  ci: { state: "no-ci", consecutiveFailures: 0 },
};
const ctx = (over: Partial<ScoreContext>): ScoreContext => ({ ...CTX, ...over });

/** main calls each named function in turn; all in m.py unless the name has a "path::" prefix. */
function chain(fns: Fn[], extra: Partial<Desc> = {}) {
  return buildIR({
    files: { "m.py": [{ q: "main", lines: 2 }, ...fns] },
    calls: fns.map((f) => ["m.py::main", `m.py::${f.q}`]),
    entries: [["m.py::main", "py-main-function"]],
    ...extra,
  });
}
const nameOf = (symbol: string | null) => symbol?.split("::")[1] ?? "theme";
const bar = (score: Score, tick: number) => tick / score.barTicks;
const form = (score: Score) =>
  score.phrases.map(
    (p) => `${nameOf(p.symbol)} ${p.role} ${bar(score, p.start)}+${bar(score, p.length)}`,
  );
const phraseIndex = (score: Score, name: string) =>
  score.phrases.findIndex((p) => nameOf(p.symbol) === name);
const playedBy = (score: Score, phrase: number, instrument: Instrument) =>
  score.notes.filter(
    (n) => n.phrase === phrase && playerOf(score, n.player)?.instrument === instrument,
  );
const playerOf = (score: Score, i: number) => {
  const p = score.players[i];
  return p?.kind === "beat" ? undefined : p;
};

describe("form", () => {
  it("opens and closes with the theme, and packs phrases into 4-bar periods between", () => {
    const score = compile(
      chain([
        { q: "a", lines: 13 },
        { q: "b", lines: 2 },
        { q: "c", lines: 2 },
        { q: "d", lines: 2 },
      ]),
      CTX,
    );
    expect(form(score)).toEqual([
      "theme theme 0+4",
      "main melody 4+2",
      "main echo 6+2", // a is long, so main's half period is answered
      "a melody 8+4",
      "b melody 12+2",
      "c melody 14+2",
      "d melody 16+2",
      "d echo 18+2", // the last period is completed the same way
      "theme theme 20+4",
    ]);
    expect(score.lengthTicks).toBe(24 * 16);
  });

  it("plays about a minute and a half of a long repo, whatever the speed", () => {
    const fns = (lines: number) =>
      Array.from({ length: 40 }, (_, i) => ({ q: `f${String(i).padStart(2, "0")}`, lines }));
    const seconds = (s: Score) => (s.lengthTicks * 15) / s.bpm;
    const slow = compile(chain(fns(30)), CTX);
    const quick = compile(chain(fns(3)), CTX);
    expect(quick.bpm).toBeGreaterThan(slow.bpm);
    for (const s of [slow, quick]) {
      expect(seconds(s)).toBeGreaterThan(80);
      expect(seconds(s)).toBeLessThan(120);
    }
  });

  it("ends at home: the last bass note is the key note", () => {
    const score = compile(chain([{ q: "a", lines: 20 }], { repo: "gallery" }), CTX);
    const bass = score.notes.filter((n) => n.player === 0);
    expect(score.key.tonic).toBe("G");
    // Held for the whole bar, after a bar of the dominant.
    expect(bass.at(-1)).toMatchObject({ length: 16 });
    expect(bass.slice(-3).map((n) => n.pitch % 12)).toEqual([2, 9, 7]);
  });

  it("plays a repo nothing starts, and one others wrote, and is silent only without code", () => {
    const loose = buildIR({ files: { "m.py": [{ q: "helper", lines: 4 }] } });
    expect(form(compile(loose, CTX))).toContain("helper melody 4+2");
    const theirs = buildIR({
      files: { "m.py": [{ q: "main", owner: 0 }] },
      entries: [["m.py::main", "py-main-function"]],
    });
    expect(form(compile(theirs, CTX))).toContain("main melody 4+2");
    const starter = buildIR({ files: { "m.py": [{ q: "main", template: true }] } });
    expect(compile(starter, CTX)).toMatchObject({ lengthTicks: 0, phrases: [], notes: [] });
  });

  it("keeps the middle for the owner's code when others wrote most", () => {
    const names = Array.from({ length: 30 }, (_, i) => `f${String(i).padStart(2, "0")}`);
    const team = (mine: string[]) => {
      const fns = names.map((q) => ({ q, lines: 20, owner: mine.includes(q) ? 20 : 0 }));
      return compile(
        chain(fns, { files: { "m.py": [{ q: "main", lines: 2, owner: 0 }, ...fns] } }),
        CTX,
      );
    };
    const during = (s: Score) =>
      s.phrases
        .filter((p) => p.role === "melody" && p.start >= (s.middle?.start ?? Infinity))
        .filter((p) => p.start < (s.middle?.start ?? 0) + (s.middle?.length ?? 0))
        .map((p) => nameOf(p.symbol));
    // f00 is the owner's too, and waits for the middle; f27 would never have been reached.
    const two = team(["f00", "f27"]);
    expect(two.middle?.owners).toBe(true);
    expect(during(two)).toEqual(["f00", "f27"]);
    expect(two.phrases[phraseIndex(two, "f01")]?.start).toBeLessThan(two.middle?.start ?? 0);
    // With most of it theirs, the owner's code is everywhere, and the middle just goes on.
    const most = team(names.slice(0, 25));
    expect(most.middle?.owners).toBe(false);
    const heard = most.phrases.filter((p) => p.role === "melody").map((p) => nameOf(p.symbol));
    expect(heard).toEqual(["main", ...names].slice(0, heard.length));
    // Short pieces have no middle.
    expect(compile(chain([{ q: "a", lines: 20 }]), CTX).middle).toBeNull();
  });
});

describe("devices", () => {
  const two: Desc["files"] = {
    "a/m.py": [
      { q: "main", lines: 2 },
      { q: "x", lines: 2 },
      { q: "y", lines: 2 },
    ],
    "b/n.ts": [{ q: "far", lines: 2 }],
  };

  it("plays a self call as a canon: the next section enters half a bar later", () => {
    const ir = buildIR({
      files: two,
      calls: [["a/m.py::main", "a/m.py::main"]],
      entries: [["a/m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    const main = phraseIndex(score, "main");
    expect(score.phrases[main]?.devices).toEqual(["canon"]);
    const [lead, answer] = [playedBy(score, main, "harp"), playedBy(score, main, "violin")];
    expect(answer[0]?.start).toBe((lead[0]?.start ?? 0) + 8);
    expect(answer.length).toBeGreaterThan(0);
    // The same tune, except where the chord has moved on in the meantime.
    const same = answer.filter((n, i) => Math.abs(n.pitch - (lead[i]?.pitch ?? 0)) % 12 === 0);
    expect(same.length).toBeGreaterThan(answer.length / 2);
  });

  it("trades bars between sections for a cycle, and adds an ostinato for loops", () => {
    const ir = buildIR({
      files: {
        "a/m.py": [
          { q: "main", lines: 2 },
          { q: "ping", lines: 20, loops: 1 },
          { q: "pong", lines: 2 },
        ],
        "b/n.ts": [{ q: "far", lines: 2 }],
        "c/n.go": [{ q: "away", lines: 2 }],
      },
      calls: [
        ["a/m.py::main", "a/m.py::ping"],
        ["a/m.py::ping", "a/m.py::pong"],
        ["a/m.py::pong", "a/m.py::ping"],
      ],
      entries: [["a/m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    const ping = phraseIndex(score, "ping");
    const start = score.phrases[ping]?.start ?? 0;
    expect(score.phrases[ping]?.devices).toEqual(["ostinato", "trade"]);
    const bars = (i: Instrument) => [
      ...new Set(playedBy(score, ping, i).map((n) => Math.floor((n.start - start) / 16))),
    ];
    expect(bars("harp")).toEqual([0, 2]);
    expect(bars("violin")).toEqual([1, 3]);
    expect(playedBy(score, ping, "cello")).toHaveLength(32); // the figure, going round
  });

  it("doubles duplicated code from its own sections, and plays the group once", () => {
    const ir = buildIR({
      files: {
        "a/m.py": [
          { q: "main", lines: 2 },
          { q: "copy", lines: 6, fp: "ab" },
        ],
        "b/x.ts": [{ q: "copy", lines: 6, fp: "ab" }],
      },
      calls: [
        ["a/m.py::main", "a/m.py::copy"],
        ["a/m.py::main", "b/x.ts::copy"],
      ],
      entries: [["a/m.py::main", "py-main-function"]],
    });
    const score = compile(ir, CTX);
    expect(score.phrases.filter((p) => nameOf(p.symbol) === "copy")).toHaveLength(1);
    const copy = phraseIndex(score, "copy");
    expect(score.phrases[copy]?.devices).toEqual(["unison"]);
    const times = (i: Instrument) => playedBy(score, copy, i).map((n) => n.start);
    expect(times("violin")).toEqual(times("harp"));
    expect(times("violin").length).toBeGreaterThan(0);
  });
});

describe("what makes a function's tune", () => {
  const tune = (fn: Fn, name = "r") => {
    const score = compile(chain([fn], { repo: name }), CTX);
    const i = phraseIndex(score, fn.q);
    const start = score.phrases[i]?.start ?? 0;
    return score.notes
      .filter((n) => n.phrase === i)
      .map((n) => ({ on: n.start - start, length: n.length, pitch: n.pitch }));
  };
  const rhythm = (t: ReturnType<typeof tune>) => t.map((n) => `${n.on}+${n.length}`).join(" ");
  const mean = (t: ReturnType<typeof tune>) => t.reduce((s, n) => s + n.pitch, 0) / t.length;

  it("spells its name, so another name is another tune", () => {
    expect(tune({ q: "bach", lines: 20 })).not.toEqual(tune({ q: "dead", lines: 20 }));
    expect(tune({ q: "bach", lines: 20 })).toEqual(tune({ q: "bach", lines: 20 }));
  });

  it("changes its rhythm with its branches and its height with its nesting", () => {
    const plain = tune({ q: "bach", lines: 20 });
    expect(rhythm(tune({ q: "bach", lines: 20, branches: 7 }))).not.toBe(rhythm(plain));
    // One tune can sit a little lower than another, so the height is that of several together.
    const height = (nesting: number) => {
      const names = ["bach", "load_file", "render", "get_user", "parse", "draw", "save", "bead"];
      return (
        names.reduce((sum, q) => sum + mean(tune({ q, lines: 20, nesting })), 0) / names.length
      );
    };
    expect(height(3)).toBeGreaterThan(height(0) + 5);
  });
});

describe("daily layers", () => {
  const ir = buildIR({
    files: {
      "m.py": [{ q: "main", lines: 20 }],
      "lib.py": [{ q: "t1" }, { q: "t2" }, { q: "t3" }], // nothing calls these
    },
    entries: [["m.py::main", "py-main-function"]],
  });
  const accompaniment = (commits: number) =>
    compile(ir, ctx({ commitsInWindow: commits }))
      .phrases.filter((p) => p.role === "accompaniment")
      .map((p) => nameOf(p.symbol));

  it("adds held lines with commits, never touching the melody", () => {
    expect(accompaniment(0)).toEqual([]);
    expect(accompaniment(4)).toEqual(["t1"]);
    expect(accompaniment(15)).toEqual(["t1", "t2"]);
    const melody = (commits: number) => {
      const score = compile(ir, ctx({ commitsInWindow: commits }));
      const main = phraseIndex(score, "main");
      return score.notes.filter((n) => n.phrase === main).map(({ phrase: _, ...n }) => n);
    };
    expect(melody(40)).toEqual(melody(0));
  });

  it("has a light beat only when there were commits lately, fuller with more of them", () => {
    const beat = (commits: number) => {
      const score = compile(ir, ctx({ commitsInWindow: commits }));
      const player = score.players.findIndex((p) => p.kind === "beat");
      return { score, player, notes: score.notes.filter((n) => n.player === player) };
    };
    expect(beat(0).player).toBe(-1);
    const one = beat(1);
    expect(one.player).toBe(one.score.players.length - 1);
    const struck = (commits: number) => new Set(beat(commits).notes.map((n) => n.pitch));
    expect(struck(1)).toEqual(new Set([BEAT.shaker, BEAT.drum]));
    expect(struck(5).size).toBe(3);
    expect(struck(15).size).toBe(4);
    // It waits for the code, and leaves the last chord with one stroke.
    const { barTicks, lengthTicks } = one.score;
    expect(one.notes[0]?.start).toBe(4 * barTicks);
    const end = one.notes.filter((n) => n.start >= lengthTicks - barTicks);
    expect(new Set(end.map((n) => n.start))).toEqual(new Set([lengthTicks - barTicks]));
  });

  it("never lets CI change a note: a failing repo is told, not played (D58)", () => {
    const notes = (state: ScoreContext["ci"]["state"], consecutiveFailures: number) =>
      compile(ir, ctx({ ci: { state, consecutiveFailures } })).notes;
    expect(notes("failing", 9)).toEqual(notes("passing", 0));
  });
});

describe("tuning", () => {
  it("keeps every loudness a MIDI velocity, whatever adds up", () => {
    const { velocity, arc, downbeatAccent, finale } = TUNING;
    const most = Math.max(velocity.entry + Math.max(...(arc[4] ?? [])), velocity.theme + finale);
    expect(most + downbeatAccent).toBeLessThanOrEqual(127);
  });
});
