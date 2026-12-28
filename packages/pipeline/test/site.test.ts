import { City, type RepoConfig, RepoFiles } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { buildIR } from "../../compiler/test/build-ir.ts";
import {
  byOwnerCommits,
  codeTotals,
  evidence,
  fileLinks,
  forkNote,
  languagesOf,
  permille,
  repoCard,
  repoFiles,
  repoNote,
  siteCi,
  sourceFiles,
  type DailyFacts,
} from "../src/site.ts";
import type { NoteFacts } from "../src/github.ts";

const repo: RepoConfig = {
  owner: "O",
  name: "r",
  ownership: "own",
  included: true,
  ciWorkflows: [],
};
const facts: DailyFacts = {
  commitsInWindow: 3,
  windowDays: 30,
  ci: { state: "no-ci", checkedAt: "2026-12-16T06:00:00Z" },
};
const none = { summary: null, capabilities: [] };

const ir = buildIR({
  files: {
    "app.py": [
      { q: "main", lines: 6 },
      { q: "main/<anon:1>", lines: 4 },
      { q: "helper", lines: 4 },
      { q: "theirs", lines: 10, owner: 2 },
      { q: "starter", lines: 5, template: true },
      { q: "unused", lines: 3 },
      { q: "Store", kind: "class", lines: 1 },
      { q: "Store/save", lines: 2 },
    ],
  },
  calls: [
    ["app.py::main/<anon:1>", "app.py::helper"],
    ["app.py::main", "app.py::theirs"],
    ["app.py::main", "app.py::Store/save"],
  ],
  entries: [["app.py::main", "py-main-function"]],
});
const byName = (q: string) => evidence(ir).find((e) => e.symbol === `o/r/app.py::${q}`);

describe("evidence", () => {
  it("lists only the owner's named functions and methods, sorted by ID", () => {
    expect(evidence(ir).map((e) => e.symbol.split("::")[1])).toEqual([
      "Store/save",
      "helper",
      "main",
      "unused",
    ]);
  });

  it("never lists teammates' code or template code", () => {
    expect(byName("theirs")).toBeUndefined();
    expect(byName("starter")).toBeUndefined();
  });

  it("folds anonymous helpers in: their calls count as the named function's", () => {
    expect(byName("main")?.callees).toBe(3);
    expect(byName("helper")?.callers).toBe(1);
  });

  it("carries the reading order's reach and entry kinds", () => {
    expect(byName("main")).toMatchObject({ reach: "entry", entryKinds: ["script"] });
    expect(byName("helper")).toMatchObject({ reach: "resolved", entryKinds: [] });
    expect(byName("unused")?.reach).toBe("unreferenced");
    expect(byName("Store/save")?.kind).toBe("method");
  });
});

describe("sourceFiles", () => {
  it("counts everyone's functions but template code, and names none of them", () => {
    // main, helper, theirs, unused and Store/save; not the starter, the class or the helper
    // folded into main.
    expect(sourceFiles(ir)).toEqual([{ path: "app.py", functions: 5, starts: null }]);
  });
});

describe("repoFiles", () => {
  const all = buildIR({
    files: {
      "app.py": [{ q: "main", lines: 6 }],
      "deep/down/in/here.py": [{ q: "f", lines: 6 }],
      "kit.py": [{ q: "starter", lines: 5, template: true }],
      "names.py": [],
    },
  });
  all.files.push(
    { path: "logo.png", status: "skipped", reason: "unsupported-language" },
    { path: "odd.py", status: "failed", language: "python", reason: "syntax-error" },
    { path: "z/jquery.min.js", status: "skipped", reason: "minified" },
  );

  it("lists every file with what the orchestra does with it", () => {
    const list = repoFiles(all);
    expect(RepoFiles.parse(list)).toEqual(list);
    expect(list.more).toBe(0);
    expect(list.files).toEqual([
      ["app.py", "plays"],
      ["deep/down/in/here.py", "plays"],
      ["kit.py", "template"],
      ["logo.png", "unsupported-language"],
      ["names.py", "no-functions"],
      ["odd.py", "failed"],
      ["z/jquery.min.js", "minified"],
    ]);
  });

  it("keeps the files that play when there are too many, and says how many are left out", () => {
    const list = repoFiles(all, 3);
    expect(list.files.map(([path]) => path)).toEqual(["app.py", "deep/down/in/here.py", "kit.py"]);
    expect(list.more).toBe(4);
  });
});

describe("fileLinks and languagesOf", () => {
  const two = buildIR({
    files: {
      "a.py": [
        { q: "main", lines: 6 },
        { q: "main/<anon:1>", lines: 2 },
      ],
      "b.py": [
        { q: "load", lines: 5 },
        { q: "save", lines: 3, owner: 0 },
      ],
      "starter.py": [{ q: "start", lines: 5, template: true }],
    },
    calls: [
      ["a.py::main", "b.py::load"],
      ["a.py::main/<anon:1>", "b.py::save"],
      ["b.py::load", "b.py::save"],
      ["b.py::load", "starter.py::start"],
    ],
  });
  it("counts calls from one listed file into another, by places in the list", () => {
    expect(sourceFiles(two).map((f) => f.path)).toEqual(["a.py", "b.py"]);
    expect(fileLinks(two)).toEqual([{ from: 0, to: 1, calls: 2 }]);
  });
  it("adds up the lines read in each language", () => {
    const [only, ...rest] = languagesOf(two);
    expect(rest).toEqual([]);
    expect(only).toEqual({ language: "python", lines: codeTotals(two).lines });
  });
});

describe("permille", () => {
  it("keeps a majority share above one half and below whole", () => {
    expect(permille(1001, 2001)).toBe(501);
    expect(permille(999, 1000)).toBe(999);
    expect(permille(9999, 10000)).toBe(999);
    expect(permille(7, 7)).toBe(1000);
  });
});

describe("codeTotals", () => {
  it("counts template lines apart from the owner's", () => {
    const t = codeTotals(ir);
    expect(t.templateLines).toBe(5);
    expect(t.ownerLines + t.templateLines).toBeLessThanOrEqual(t.lines);
  });
});

describe("siteCi", () => {
  it("keeps the run id, never a stored link", () => {
    expect(
      siteCi({
        state: "failing",
        lastRunId: 42,
        lastRunUrl: "https://example.invalid/",
        failingSince: "2026-12-02T09:14:00Z",
        consecutiveFailures: 4,
        checkedAt: "2026-12-16T06:00:00Z",
      }),
    ).toEqual({
      state: "failing",
      lastRunId: 42,
      failingSince: "2026-12-02T09:14:00Z",
      consecutiveFailures: 4,
    });
  });

  it("refuses a failing result without its streak", () => {
    expect(() => siteCi({ state: "failing", checkedAt: "2026-12-16T06:00:00Z" })).toThrow();
  });
});

describe("repoCard", () => {
  it("builds a card the City schema accepts", () => {
    const card = repoCard(repo, ir, facts, none);
    const city = {
      siteVersion: 1,
      halls: [{ id: "h", title: "H", repos: [card] }],
      classified: [],
      conservatoire: [],
      bandstand: [],
    };
    expect(City.safeParse(city).success).toBe(true);
  });

  it("rejects a capability that points at code the owner did not write", () => {
    const text = {
      summary: "x",
      capabilities: [{ title: "Theirs", symbols: ["o/r/app.py::theirs"] }],
    };
    const card = repoCard(repo, ir, facts, text);
    const city = {
      siteVersion: 1,
      halls: [{ id: "h", title: "H", repos: [card] }],
      classified: [],
      conservatoire: [],
      bandstand: [],
    };
    expect(City.safeParse(city).success).toBe(false);
  });
});

describe("Conservatoire and bandstand notes", () => {
  const facts = (extra: Partial<NoteFacts> = {}): NoteFacts => ({
    description: "A course project",
    languages: ["Kotlin"],
    upstream: null,
    ownerCommits: [
      { commit: "a".repeat(40), at: "2026-10-01T10:00:00Z" },
      { commit: "b".repeat(40), at: "2026-10-03T10:00:00Z" },
    ],
    branchCommits: [],
    pulls: [],
    allCommits: 3,
    ci: { state: "no-ci", checkedAt: "2026-12-19T00:00:00Z" },
    ...extra,
  });
  const at = { owner: "ManyaJainrkm", name: "CSE535" };

  it("keeps only what GitHub states, the owner's commits newest first", () => {
    const note = repoNote(at, facts());
    expect(note?.ownerCommits.map((c) => c.at)).toEqual([
      "2026-10-03T10:00:00Z",
      "2026-10-01T10:00:00Z",
    ]);
    expect(note).toMatchObject({
      description: "A course project",
      allCommits: 3,
      ci: { state: "no-ci" },
    });
  });

  it("leaves out a repo or fork without the owner's commits, and a fork without its upstream", () => {
    expect(repoNote(at, facts({ ownerCommits: [] }))).toBeNull();
    expect(forkNote(at, facts())).toBeNull();
    const up = { owner: "upyog", name: "UPYOG-Setup-DevOps" };
    expect(forkNote(at, facts({ upstream: up }))?.upstream).toEqual(up);
    expect(forkNote(at, facts({ upstream: up, ownerCommits: [] }))).toBeNull();
  });

  it("keeps a fork whose only commits of the owner's are on another branch (D50)", () => {
    const upstream = { owner: "niua-org", name: "UPYOG-NIUA" };
    const own = facts().ownerCommits;
    const branchCommits = [...own, { commit: "c".repeat(40), at: "2026-12-22T19:05:29Z" }];
    const pulls = [{ number: 1, title: "Fix it", mergedAt: "2026-12-22T21:09:49Z" }];
    const other = forkNote(at, facts({ upstream, ownerCommits: [], branchCommits, pulls }));
    expect(other?.ownerCommits).toEqual([]);
    expect(other?.branchCommits.map((c) => c.at)).toEqual([
      "2026-12-22T19:05:29Z",
      "2026-10-03T10:00:00Z",
      "2026-10-01T10:00:00Z",
    ]);
    expect(other?.pulls).toEqual(pulls);
    // A commit on both the default branch and another counts once.
    expect(forkNote(at, facts({ upstream, branchCommits }))?.branchCommits).toHaveLength(1);
  });

  it("adds the running project's address only when the config gives one", () => {
    const live = "https://example.com/demo/";
    const upstream = { owner: "upyog", name: "x" };
    expect(repoNote(at, facts())?.live).toBeNull();
    expect(repoNote(at, facts(), live)?.live).toBe(live);
    expect(forkNote(at, facts({ upstream }), live)?.live).toBe(live);
  });

  it("orders rooms by the owner's commits, most first", () => {
    const one = repoNote(
      { ...at, name: "b" },
      facts({ ownerCommits: facts().ownerCommits.slice(0, 1) }),
    );
    const two = repoNote({ ...at, name: "a" }, facts());
    expect(byOwnerCommits([one, two].filter((n) => n !== null)).map((n) => n.name)).toEqual([
      "a",
      "b",
    ]);
  });
});
