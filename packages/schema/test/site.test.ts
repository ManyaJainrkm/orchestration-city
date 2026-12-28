import { describe, expect, it } from "vitest";
import { CityConfig } from "../src/config.ts";
import { City, Manifest, type RepoCard } from "../src/site.ts";

const MAIN = "manyajainrkm/demo/app.py::main";
const HELPER = "manyajainrkm/demo/app.py::helper";

function validRepo(): RepoCard {
  return {
    owner: "ManyaJainrkm",
    name: "demo",
    ownership: "own",
    commit: "a".repeat(40),
    stale: false,
    summary: "A small demo.",
    owned: null,
    capabilities: [{ title: "Command line tool", symbols: [MAIN] }],
    live: null,
    ci: { state: "no-ci" },
    activity: { commitsInWindow: 3, windowDays: 30, orMore: false },
    code: {
      analyzedFiles: 1,
      failedFiles: 0,
      skippedFiles: 2,
      unreadFiles: 0,
      lines: 40,
      ownerLines: 38,
      templateLines: 0,
    },
    files: [{ path: "app.py", functions: 3, starts: null }],
    links: [],
    languages: [{ language: "python", lines: 40 }],
    evidence: [
      {
        symbol: HELPER,
        kind: "function",
        lines: { start: 10, end: 20 },
        ownerPermille: 1000,
        reach: "resolved",
        entryKinds: [],
        callers: 1,
        callees: 0,
      },
      {
        symbol: MAIN,
        kind: "function",
        lines: { start: 1, end: 8 },
        ownerPermille: 900,
        reach: "entry",
        entryKinds: ["script"],
        callers: 0,
        callees: 1,
      },
    ],
  };
}

function city(repo: unknown) {
  return {
    siteVersion: 1,
    halls: [{ id: "ai-agents", title: "AI and Agents", repos: [repo] }],
    classified: [{ id: "safexpress-internship", plaqueText: null }],
    conservatoire: [],
    bandstand: [],
  };
}

function problems(value: unknown): string[] {
  const result = City.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
}

function note(extra: Record<string, unknown> = {}) {
  return {
    owner: "ManyaJainrkm",
    name: "NIUA-frontend",
    description: null,
    languages: ["CSS", "HTML"],
    ci: { state: "no-ci" },
    ownerCommits: [{ commit: "b".repeat(40), at: "2025-03-12T10:00:00Z" }],
    allCommits: 1,
    ...extra,
  };
}

describe("Conservatoire and bandstand notes", () => {
  it("accepts a room and a fork with the owner's commits", () => {
    const fork = note({
      name: "UPYOG-Setup-DevOps",
      upstream: { owner: "upyog", name: "UPYOG-Setup-DevOps" },
    });
    expect(problems({ ...city(validRepo()), conservatoire: [note()], bandstand: [fork] })).toEqual(
      [],
    );
  });

  it("accepts a fork whose only commits of the owner's are on another branch", () => {
    const fork = {
      ...note({ ownerCommits: [] }),
      upstream: { owner: "niua-org", name: "UPYOG-NIUA" },
      branchCommits: [{ commit: "c".repeat(40), at: "2026-12-22T19:05:29Z" }],
    };
    expect(problems({ ...city(validRepo()), bandstand: [fork] })).toEqual([]);
    expect(problems({ ...city(validRepo()), bandstand: [{ ...fork, branchCommits: [] }] })).toEqual(
      ["a fork needs the owner's commits"],
    );
  });

  it("rejects a note without any commit of the owner's, or a fork without its upstream", () => {
    expect(
      problems({ ...city(validRepo()), conservatoire: [note({ ownerCommits: [] })] }),
    ).not.toEqual([]);
    expect(problems({ ...city(validRepo()), bandstand: [note()] })).not.toEqual([]);
  });

  it("carries no commit messages", () => {
    const commits = [{ commit: "b".repeat(40), at: "2025-03-12T10:00:00Z", message: "x" }];
    expect(
      problems({ ...city(validRepo()), conservatoire: [note({ ownerCommits: commits })] }),
    ).not.toEqual([]);
  });
});

describe("City", () => {
  it("takes a live address only over https, and reads older data without one", () => {
    const live = "https://example.com/demo/";
    expect(problems(city({ ...validRepo(), live }))).toEqual([]);
    for (const bad of ["http://example.com/", "javascript:alert(1)", "example.com"])
      expect(problems(city({ ...validRepo(), live: bad }))).not.toEqual([]);
    const older: Partial<RepoCard> = validRepo();
    delete older.live;
    expect(City.parse(city(older)).halls[0]?.repos[0]?.live).toBeNull();
  });

  it("links two different files of the list, in order", () => {
    const files = ["app.py", "b.py", "c.py"].map((path) => ({ path, functions: 3, starts: null }));
    const say = (links: RepoCard["links"]) => problems(city({ ...validRepo(), files, links }));
    const [a, b] = [
      { from: 0, to: 2, calls: 4 },
      { from: 2, to: 1, calls: 1 },
    ];
    expect(say([a, b])).toEqual([]);
    expect(say([b, a])).toContain("links are not sorted");
    expect(say([a, a])).toContain("links are not sorted");
    expect(say([{ from: 0, to: 3, calls: 1 }])).toContain("a link joins two files of the list");
    expect(say([{ from: 1, to: 1, calls: 1 }])).toContain("a link joins two files of the list");
  });

  it("counts at least as many functions in a file as the owner wrote there", () => {
    const say = (files: RepoCard["files"]) => problems(city({ ...validRepo(), files }));
    expect(say([{ path: "app.py", functions: 2, starts: null }])).toEqual([]);
    expect(say([{ path: "app.py", functions: 1, starts: null }])).toContain(
      "more evidence than functions in app.py",
    );
    expect(say([{ path: "b.py", functions: 9, starts: null }])).toContain(
      "more evidence than functions in app.py",
    );
    const twice = { path: "app.py", functions: 2, starts: null };
    expect(say([twice, twice])).toContain("files are not sorted by path");
    const older: Partial<RepoCard> = validRepo();
    delete older.files;
    expect(City.parse(city(older)).halls[0]?.repos[0]?.files).toEqual([]);
  });

  it("accepts consistent site data", () => {
    expect(problems(city(validRepo()))).toEqual([]);
  });

  it("rejects evidence out of order", () => {
    const repo = validRepo();
    repo.evidence.reverse();
    expect(problems(city(repo))).toContain("evidence is not sorted by symbol");
  });

  it("rejects evidence from another repo", () => {
    const repo = validRepo();
    repo.name = "other";
    expect(problems(city(repo)).some((m) => m.startsWith("symbol is not in"))).toBe(true);
  });

  it("rejects a capability that links to code not in evidence", () => {
    const repo = validRepo();
    repo.capabilities = [{ title: "Parsing", symbols: ["manyajainrkm/demo/app.py::parse"] }];
    expect(problems(city(repo))[0]).toMatch(/^capability links to code not in evidence/);
  });

  it("rejects code the owner wrote less than half of", () => {
    const repo = validRepo();
    const first = repo.evidence[0];
    if (first) first.ownerPermille = 500;
    expect(problems(city(repo))).not.toEqual([]);
  });

  it("ties reach entry to entry kinds", () => {
    const repo = validRepo();
    const main = repo.evidence[1];
    if (main) main.entryKinds = [];
    expect(problems(city(repo))).toContain("reach is entry exactly when entryKinds is not empty");
  });

  it("rejects line totals that do not add up", () => {
    const repo = validRepo();
    repo.code.templateLines = 5;
    expect(problems(city(repo))).toContain("line totals do not add up");
  });

  it("rejects extra fields, so no field can carry source text in", () => {
    const repo = { ...validRepo(), source: "def main(): ..." };
    expect(problems(city(repo))).not.toEqual([]);
  });

  it("keeps the failing state honest: it needs a streak and a start time", () => {
    const repo = validRepo();
    expect(problems(city({ ...repo, ci: { state: "failing", lastRunId: 7 } }))).not.toEqual([]);
    expect(
      problems(
        city({
          ...repo,
          ci: {
            state: "failing",
            lastRunId: 7,
            failingSince: "2026-12-02T09:14:00Z",
            consecutiveFailures: 4,
          },
        }),
      ),
    ).toEqual([]);
  });
});

describe("Manifest", () => {
  it("accepts a generation id of time and commit", () => {
    const m = {
      siteVersion: 1,
      generationId: "20261216T061500Z-bfb1df7",
      generatedAt: "2026-12-16T06:15:00Z",
    };
    expect(Manifest.safeParse(m).success).toBe(true);
    expect(Manifest.safeParse({ ...m, generationId: "latest" }).success).toBe(false);
  });
});

describe("what the owner owned in a team repo", () => {
  const accepts = (owned: Record<string, string>) =>
    CityConfig.safeParse({
      schemaVersion: 1,
      ownerLogin: "ManyaJainrkm",
      ciStaleAfterDays: 30,
      activityWindowDays: 30,
      halls: [{ id: "ai", title: "AI", repos: [] }],
      classified: [],
      owned,
    }).success;

  it("is one line for each repo, named in full", () => {
    expect(accepts({ "team/project": "One line in the owner's words." })).toBe(true);
    expect(accepts({ project: "Whose project?" })).toBe(false);
    expect(accepts({ "team/project": "Two\nlines" })).toBe(false);
    expect(accepts({ "team/project": "x".repeat(161) })).toBe(false);
    expect(accepts({ "team/project": "" })).toBe(false);
  });
});
