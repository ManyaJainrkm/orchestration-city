import { BEAT, type EvidenceSymbol, Instrument, type Score } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import {
  type Beater,
  BEATERS,
  type Body,
  instrumentParts,
  playPose,
  type Playing,
  reach,
} from "../src/city/instruments.ts";
import { Vector3 } from "three";
import {
  beatAt,
  beatOf,
  bowAt,
  energyAt,
  strokeAt,
  strokesOf,
  tapAt,
} from "../src/hall/playing.ts";
import {
  atDoors,
  BEAT_STAND,
  centreOf,
  closeUp,
  conductorClear,
  CONTINUO,
  ENTRY,
  floorAt,
  mayStand,
  PODIUM,
  ROOM,
  seating,
  SEATS,
  seatPlan,
  STAGE,
  step,
  STEPS,
  watch,
} from "../src/hall/room.ts";
import { kindOf, tallyOf, treeOf } from "../src/hall/files.ts";
import { planOf, startsOf } from "../src/hall/project.ts";
import { HARPS, MAX_SECTIONS, sectionsOf, whyPart } from "../src/hall/sections.ts";

const fn = (path: string, name: string): EvidenceSymbol => ({
  symbol: `me/repo/${path}::${name}`,
  kind: "function",
  lines: { start: 1, end: 9 },
  ownerPermille: 1000,
  reach: "resolved",
  entryKinds: [],
  callers: 1,
  callees: 0,
});
/** `n` functions in one file. */
const file = (path: string, n: number) =>
  Array.from({ length: n }, (_, i) => fn(path, `f${String(i)}`));

describe("how the project fits together", () => {
  const files = ["api/a.py", "api/b.py", "db/c.py", "web/d.py"].map((path) => ({
    path,
    functions: 5,
    starts: path === "web/d.py" ? ("route" as const) : null,
  }));
  const sections = sectionsOf({ files, evidence: [] });
  const label = (i: number) => sections[i]?.label;

  it("adds up the calls between folders and puts callers above what they call", () => {
    const plan = planOf(
      {
        files,
        links: [
          { from: 0, to: 1, calls: 9 }, // inside one folder: not drawn
          { from: 0, to: 2, calls: 2 },
          { from: 1, to: 2, calls: 3 },
          { from: 2, to: 0, calls: 1 },
          { from: 3, to: 0, calls: 4 },
        ],
      },
      sections,
    );
    expect(plan.order.map(label)).toEqual(["web", "api", "db"]);
    expect(plan.calls.map((c) => [label(c.from), label(c.to), c.calls])).toEqual([
      ["api", "db", 5],
      ["web", "api", 4],
      ["db", "api", 1],
    ]);
  });

  it("says where it starts, with the owner's own programs", () => {
    const main = { ...fn("run.py", "main"), entryKinds: ["script" as const] };
    expect(startsOf({ files, evidence: [main] })).toEqual([
      { what: "Web addresses", paths: ["web/d.py"] },
      { what: "Programs", paths: ["run.py"] },
    ]);
  });
});

describe("the list of files", () => {
  it("says what each silent file is", () => {
    const kinds = {
      "index.html": "page",
      "css/main.css": "style",
      "images/me.jpg": "picture",
      "fonts/a.woff2": "font",
      LICENSE: "words",
      "README.md": "words",
      ".gitignore": "settings",
      "package.json": "settings",
      "data/runs.json": "data",
      "strange.xyz": "other",
      noending: "other",
    };
    for (const [path, kind] of Object.entries(kinds))
      expect([path, kindOf(path, "unsupported-language")]).toEqual([path, kind]);
    expect(kindOf("a.py", "plays")).toBe("plays");
    expect(kindOf("a.min.js", "minified")).toBe("library");
    expect(kindOf("a.py", "failed")).toBe("unread");
  });

  it("puts the files in folders, and counts them", () => {
    const tree = treeOf([
      ["a/b/c/one.py", "plays"],
      ["a/b/c/two.py", "no-functions"],
      ["src/app.ts", "plays"],
      ["src/ui/x.css", "unsupported-language"],
      ["z.md", "unsupported-language"],
    ]);
    // Folders that hold only another folder are one step.
    expect(tree.folders.map((f) => [f.name, f.path, f.count, f.plays])).toEqual([
      ["a/b/c", "a/b/c", 2, 1],
      ["src", "src", 2, 1],
    ]);
    expect(tree.files).toEqual([{ name: "z.md", path: "z.md", kind: "words" }]);
    expect([tree.count, tree.plays]).toEqual([5, 2]);
  });

  it("counts the kinds, those that play first", () => {
    expect(
      tallyOf([
        ["a.css", "unsupported-language"],
        ["b.css", "unsupported-language"],
        ["a.py", "plays"],
      ]),
    ).toEqual([
      ["plays", 1],
      ["style", 2],
    ]);
  });
});

describe("sections of the orchestra", () => {
  it("are the repo's folders, largest first, named as the repo names them", () => {
    const s = sectionsOf({
      files: [],
      evidence: [...file("src/api/a.ts", 4), ...file("src/routes/b.ts", 20), ...file("main.ts", 2)],
    });
    expect(s.map((x) => [x.label, x.path, x.functions, x.part])).toEqual([
      ["routes", "src/routes", 20, "Violins"],
      ["api", "src/api", 4, "Violas"],
      ["top level", "", 2, "Harps"],
    ]);
  });

  it("are files when all the code is in one folder", () => {
    const s = sectionsOf({
      files: [],
      evidence: [...file("js/eyes.js", 12), ...file("js/instrument.js", 24)],
    });
    expect(s.map((x) => x.label)).toEqual(["instrument.js", "eyes.js"]);
  });

  it("stop at five, and count every function exactly once", () => {
    const evidence = Array.from({ length: 9 }, (_, i) => file(`d${String(i)}/x.py`, 9 - i)).flat();
    const s = sectionsOf({ files: [], evidence });
    expect(s).toHaveLength(MAX_SECTIONS);
    expect(s.at(-1)?.label).toBe("Other");
    expect(s.reduce((n, x) => n + x.functions, 0)).toBe(evidence.length);
    expect(s.flatMap((x) => x.files.flatMap((f) => f.functions))).toHaveLength(evidence.length);
  });

  it("keep whole paths when two folders end in the same name", () => {
    const s = sectionsOf({
      files: [],
      evidence: [...file("web/api/a.ts", 3), ...file("src/api/b.ts", 2)],
    });
    expect(s.map((x) => x.label)).toEqual(["web/api", "src/api"]);
  });

  it("seat the whole project, not only what the owner wrote", () => {
    const s = sectionsOf({
      files: [
        { path: "src/eval/score.py", functions: 40, starts: null },
        { path: "src/eval/theirs.py", functions: 60, starts: null },
        { path: "src/sim/car.py", functions: 1400, starts: null },
        { path: "tests/test_eval.py", functions: 1800, starts: null },
      ],
      evidence: file("src/eval/score.py", 20),
    });
    expect(s.map((x) => [x.label, x.functions, x.mine, x.musicians])).toEqual([
      ["tests", 1800, 0, HARPS],
      ["sim", 1400, 0, 5],
      ["eval", 100, 20, 3],
    ]);
    // In a section, the files the owner wrote in come first.
    expect(s[2]?.files.map((f) => [f.path, f.total, f.functions.length])).toEqual([
      ["src/eval/score.py", 40, 20],
      ["src/eval/theirs.py", 60, 0],
    ]);
  });

  it("say why each has its instrument, first choice or not", () => {
    const why = (work: Parameters<typeof whyPart>[0]["work"], instrument: Instrument) =>
      whyPart({ work, instrument });
    expect(why("scripts", "harp")).toBe("Python and Ruby ask for the harps first.");
    expect(why("scripts", "violin")).toContain("Another folder has them");
  });

  it("never hide a folder the owner wrote in behind larger ones", () => {
    const files = Array.from({ length: 8 }, (_, i) => ({
      path: `big${String(i)}/x.py`,
      functions: 500 - i,
      starts: null,
    }));
    const s = sectionsOf({
      files: [...files, { path: "small/mine.py", functions: 2, starts: null }],
      evidence: file("small/mine.py", 2),
    });
    expect(s.map((x) => x.label)).toEqual(["big0", "big1", "big2", "small", "Other"]);
  });

  it("seat 3 to 6 musicians each, and none for a repo with nothing to show", () => {
    const s = sectionsOf({ files: [], evidence: [...file("a/x.ts", 1), ...file("b/x.ts", 90)] });
    expect(s.map((x) => x.musicians)).toEqual([6, 3]);
    expect(sectionsOf({ files: [], evidence: [] })).toEqual([]);
    expect(seating([])).toEqual([]);
  });
});

describe("the stage", () => {
  const sizes = [[3], [6], [6, 3], [3, 3, 3], [6, 3, 3, 3], [6, 6, 6, 6, 6], [3, 3, 3, 3, 3]];
  it("gives a harp more room than a violin, at the back", () => {
    const seats = seating([
      { instrument: "violin", musicians: 6 },
      { instrument: "harp", musicians: 2 },
    ]);
    const harps = seats.filter((s) => s.instrument === "harp");
    harps.forEach((a, i) => {
      for (const b of harps.slice(i + 1))
        expect(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2])).toBeGreaterThan(1.1);
    });
    const depth = (list: typeof seats) => list.reduce((z, s) => z + s.row, 0) / list.length;
    expect(depth(harps)).toBeGreaterThan(depth(seats.filter((s) => s.instrument === "violin")));
  });

  it.each(sizes)("seats sections of %j with room to play", (...musicians) => {
    const sections = musicians.map((n) => ({ instrument: "violin" as const, musicians: n }));
    const seats = seating(sections);
    expect(seats).toHaveLength(musicians.reduce((a, b) => a + b, 0));
    const { x, z, h, apart } = BEAT_STAND;
    const beat = [-1, 0, 1].map((i) => ({
      at: [x + i * apart, STAGE.h + h, z] as const,
      heading: BEAT_STAND.heading,
    }));
    const all = [...seats, ...CONTINUO, ...beat];
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1))
        expect(Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2])).toBeGreaterThan(0.7);
      expect(Math.hypot(a.at[0] - PODIUM.x, a.at[2] - PODIUM.z)).toBeGreaterThan(1.4);
      expect(Math.abs(a.at[0])).toBeLessThan(STAGE.half - 0.4);
      expect(a.at[2]).toBeGreaterThan(STAGE.back + 0.8);
      expect(a.at[2]).toBeLessThan(STAGE.front);
      // Faces are seen from the seats: nobody turns their back to the audience.
      expect(Math.cos(a.heading)).toBeGreaterThan(0);
    });
  });

  it("sits sections left to right in their order", () => {
    const seats = seating([5, 4, 3].map((musicians) => ({ instrument: "viola", musicians })));
    const x = [0, 1, 2].map((i) => centreOf(seats, i)[0]);
    expect(x[0]).toBeLessThan(x[1] ?? 0);
    expect(x[1]).toBeLessThan(x[2] ?? 0);
  });
});

describe("moving to the music", () => {
  // Four notes of a violin, one after another, then a rest and one more.
  const notes = [0, 4, 8, 12, 32].map((start) => ({
    start,
    length: 4,
    pitch: 60 + start,
    velocity: 90,
    player: 2,
    phrase: 0,
  }));
  const score = {
    bpm: 60,
    barTicks: 16,
    piece: "march",
    players: [{}, {}, {}],
    notes: [...notes, { ...notes[0], pitch: 72 }].sort((a, b) => (a.start ?? 0) - (b.start ?? 0)),
  } as unknown as Score;
  const strokes = strokesOf(score)[2] ?? [];

  it("bows once for notes that start together", () => {
    expect(strokes.map((s) => [s.from, s.to])).toEqual([
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [8, 9],
    ]);
    expect(strokeAt(strokes, -0.1)).toBe(-1);
    expect(strokeAt(strokes, 1)).toBe(1);
    expect(strokeAt(strokes, 100)).toBe(4);
  });

  it("changes direction at each note, without a jump", () => {
    expect(bowAt(strokes, 0.02, false)).toBeGreaterThan(0.9);
    expect(bowAt(strokes, 0.98, false)).toBeLessThan(-0.9);
    for (const struck of [false, true])
      for (let t = -1; t < 12; t += 0.01) {
        const jump = Math.abs(bowAt(strokes, t + 0.01, struck) - bowAt(strokes, t, struck));
        expect(jump).toBeLessThan(0.25);
      }
  });

  it("lands a mallet when the note sounds, one hand and then the other", () => {
    for (const [i, s] of strokes.entries())
      expect(bowAt(strokes, s.from, true)).toBeCloseTo(i % 2 === 0 ? 1 : -1);
  });

  it("strikes every note with one hand, and lifts it in between", () => {
    for (const s of strokes) expect(tapAt(strokes, s.from)).toBeCloseTo(-1);
    expect(tapAt(strokes, 0.5)).toBeCloseTo(1);
    expect(tapAt(strokes, 6)).toBeCloseTo(1);
    for (let t = -1; t < 12; t += 0.01)
      expect(Math.abs(tapAt(strokes, t + 0.01) - tapAt(strokes, t))).toBeLessThan(0.25);
  });

  it("gives everyone on the beat's step their own strokes", () => {
    const strike = (start: number, pitch: number) => ({ start, length: 2, pitch, velocity: 60 });
    const beat = {
      ...score,
      players: [{ kind: "continuo" }, { kind: "beat" }],
      notes: [
        { ...strike(0, BEAT.shaker), player: 1 },
        { ...strike(0, BEAT.drum), player: 1 },
        { ...strike(0, BEAT.claves), player: 0 },
        { ...strike(2, BEAT.shaker), player: 1 },
        { ...strike(4, BEAT.claves), player: 1 },
      ],
    } as unknown as Score;
    const times = (who: Beater) => beatOf(beat, who).map((s) => s.from);
    expect(times("shaker")).toEqual([0, 0.5]);
    expect(times("congas")).toEqual([0]);
    expect(times("claves")).toEqual([1]);
  });

  it("rests between phrases and plays on the beat", () => {
    expect(energyAt(strokes, 3.5)).toBeGreaterThan(0.7);
    expect(energyAt(strokes, 6)).toBe(0);
    // The conductor's first beat is the largest, down as the bar begins.
    expect(beatAt(score, 0)).toBeCloseTo(-1);
    expect(beatAt(score, 1)).toBeCloseTo(-0.55);
    expect(beatAt(score, 4)).toBeCloseTo(-1);
  });
});

describe("walking in the hall", () => {
  it("starts in the aisle, and walks to the stage's edge but not through it", () => {
    let w = ENTRY;
    expect(mayStand(w.x, w.z)).toBe(true);
    for (let i = 0; i < 200; i++) w = step(w, 0.1, 0);
    expect(w.z).toBeLessThan(SEATS.first);
    expect(w.z).toBeGreaterThan(STAGE.front);
  });

  it("goes round the seats, never over them", () => {
    for (const s of seatPlan()) expect(mayStand(s.x, s.z)).toBe(false);
  });

  it("climbs to the stage by the steps, without a jump", () => {
    let w = { x: (STEPS.from + STEPS.to) / 2, z: 3.2, heading: Math.PI };
    let last = floorAt(w.x, w.z);
    for (let i = 0; i < 100; i++) {
      w = step(w, 0.05, 0);
      const h = floorAt(w.x, w.z);
      expect(h - last).toBeLessThan(0.12);
      last = h;
    }
    expect(last).toBeCloseTo(STAGE.h);
  });

  it("leaves by the doors only when walking out", () => {
    let w = { ...ENTRY, heading: 0 };
    for (let i = 0; i < 200; i++) w = step(w, 0.1, 0);
    expect(atDoors(w)).toBe(true);
    expect(atDoors({ ...w, heading: Math.PI })).toBe(false);
    expect(atDoors(ENTRY)).toBe(false);
  });

  it("keeps the camera inside the room wherever the visitor stands", () => {
    for (let x = -ROOM.half; x <= ROOM.half; x += 0.7)
      for (let z = STAGE.back; z <= ROOM.back; z += 0.7)
        for (let k = 0; k < 8; k++) {
          if (!mayStand(x, z)) continue;
          const { eye } = watch({ x, z, heading: (k * Math.PI) / 4 });
          expect(Math.abs(eye[0])).toBeLessThan(ROOM.half);
          expect(eye[2]).toBeGreaterThan(STAGE.back);
          expect(eye[2]).toBeLessThan(ROOM.back);
        }
  });

  it("looks at every section from in front, past the conductor", () => {
    for (const plan of [[6], [6, 3], [3, 3, 3], [5, 4, 3, 3], [6, 6, 6, 6, 6]]) {
      const seats = seating(plan.map((musicians) => ({ instrument: "cello", musicians })));
      plan.forEach((_, i) => {
        const c = centreOf(seats, i);
        for (const aside of [0, 1.1]) {
          const { eye } = closeUp(c, aside);
          expect(conductorClear(eye, c)).toBe(true);
          expect(eye[2]).toBeGreaterThan(c[2] + 1);
          expect(Math.abs(eye[0])).toBeLessThan(STAGE.half);
        }
      });
    }
  });
});

describe("holding an instrument", () => {
  const body: Body = { chest: 0.46, torso: 0.34, shoulder: 0.15, upper: 0.2, fore: 0.2 };
  it("puts the hand where it is asked to be, within the arm's length", () => {
    const near = new Vector3(0.1, 0.3, 0.25);
    expect(reach(body, 1, near, new Vector3(1, -1, 0)).at.distanceTo(near)).toBeLessThan(1e-6);
    const far = reach(body, 1, new Vector3(5, 0, 0), new Vector3(0, -1, 0)).at;
    expect(far.distanceTo(new Vector3(0.15, 0.25, 0))).toBeLessThanOrEqual(0.4);
  });

  it.each<Playing>([...Instrument.options, ...BEATERS, "baton"])(
    "gives a %s player something to hold and a whole pose at every point",
    (what) => {
      for (const bow of [-1, 0, 1]) {
        const pose = playPose(what, body, { angles: {}, lift: 0 } as never, bow);
        for (const a of Object.values(pose.angles).flat()) expect(Number.isFinite(a)).toBe(true);
        expect(pose.angles.armL).toBeDefined();
        expect(pose.angles.armR).toBeDefined();
      }
      if (what === "congas") return; // they stand on the floor, on the stage's side
      const parts = instrumentParts(what, body);
      expect(parts.length).toBeGreaterThan(0);
      for (const [, list] of parts) expect(list.length).toBeGreaterThan(0);
    },
  );
});
