import { City, type RepoConfig } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { buildIR } from "../../compiler/test/build-ir.ts";
import {
  byOwnerCommits,
  codeTotals,
  evidence,
  forkNote,
  permille,
  repoCard,
  repoNote,
  siteCi,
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
