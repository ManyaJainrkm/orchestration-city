import { readFileSync } from "node:fs";
import { CityConfig, type HallConfig } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import {
  type FoundRepo,
  type GitHub,
  hallFor,
  isCiWorkflow,
  ownershipFrom,
  resolveConfig,
  roomFor,
  skipReason,
  withDiscovered,
} from "../src/index.ts";

const NOW = new Date("2026-12-17T12:00:00Z");
const RULES = {
  languages: ["Python", "JavaScript", "TypeScript"],
  minAgeDays: 3,
  exclude: ["hidden"],
  defaultHall: "ai-agents",
};

function found(name: string, extra: Partial<FoundRepo> = {}): FoundRepo {
  return {
    name,
    fork: false,
    archived: false,
    private: false,
    language: "TypeScript",
    size: 100,
    createdAt: "2026-01-01T00:00:00Z",
    topics: [],
    ...extra,
  };
}

describe("skipReason", () => {
  const named = new Set(["manyajainrkm/setu"]);
  const reason = (r: FoundRepo) => skipReason(r, RULES, named, "ManyaJainrkm", NOW);

  it("lets an ordinary repo of the owner join", () => {
    expect(reason(found("Harmoneyes", { language: "JavaScript" }))).toBeNull();
  });

  it("names the first reason a repo stays out", () => {
    expect(reason(found("setu", { fork: true }))).toBe("named in config");
    expect(reason(found("Hidden"))).toBe("excluded");
    expect(reason(found("a", { fork: true }))).toBe("fork");
    expect(reason(found("a", { archived: true }))).toBe("archived");
    expect(reason(found("a", { private: true }))).toBe("private");
    expect(reason(found("a", { size: 0 }))).toBe("empty");
    expect(reason(found("a", { language: null }))).toBe("empty");
    expect(reason(found("a", { language: "Java" }))).toBe("language");
    expect(reason(found("a", { createdAt: "2026-12-15T12:00:01Z" }))).toBe("too new");
    expect(reason(found("a", { createdAt: "2026-12-14T12:00:00Z" }))).toBeNull();
  });
});

describe("roomFor", () => {
  const place = (r: FoundRepo, rules: typeof RULES & { conservatoire?: string[] } = RULES) =>
    roomFor(r, skipReason(r, rules, new Set(), "ManyaJainrkm", NOW), rules, NOW);

  it("sends forks to the bandstand and repos the analyzer cannot read to the Conservatoire", () => {
    expect(place(found("UPYOG-Setup-DevOps", { fork: true, language: "Go" }))).toBe("bandstand");
    expect(place(found("NIUA-frontend", { language: "CSS" }))).toBe("conservatoire");
    expect(place(found("Sage-Project"))).toBeNull();
  });

  it("lets config move a would-be hall into the Conservatoire", () => {
    expect(place(found("Portfolio"), { ...RULES, conservatoire: ["portfolio"] })).toBe(
      "conservatoire",
    );
  });

  it("shows nothing hidden, archived, private, empty or too new", () => {
    expect(place(found("Hidden", { language: "Java" }))).toBeNull();
    expect(place(found("a", { fork: true, archived: true }))).toBeNull();
    expect(place(found("a", { fork: true, size: 0 }))).toBeNull();
    expect(place(found("a", { language: null }))).toBeNull();
    expect(place(found("a", { language: "Java", createdAt: "2026-12-16T00:00:00Z" }))).toBeNull();
  });
});

describe("hallFor", () => {
  const hall = (id: string, topics?: string[]) =>
    ({
      id,
      title: id,
      key: { tonic: "E", mode: "minor" },
      bpm: 120,
      feel: "straight",
      topics,
      repos: [],
    }) as HallConfig;
  const halls = [hall("ai-agents", ["ai", "llm"]), hall("products", ["web", "tool"])];

  it("picks the first hall listing one of the repo's topics", () => {
    expect(hallFor(["music", "web"], halls, "ai-agents")).toBe("products");
    expect(hallFor(["llm", "web"], halls, "products")).toBe("ai-agents");
  });

  it("falls back to the default hall", () => {
    expect(hallFor([], halls, "ai-agents")).toBe("ai-agents");
    expect(hallFor(["music"], [hall("ai-agents")], "ai-agents")).toBe("ai-agents");
  });
});

describe("ownershipFrom", () => {
  it("is own when only the owner and bots committed", () => {
    expect(
      ownershipFrom(
        [
          { login: "ManyaJainrkm", type: "User" },
          { login: "dependabot[bot]", type: "Bot" },
        ],
        "manyajainrkm",
      ),
    ).toBe("own");
  });

  it("is team when anyone else committed", () => {
    expect(
      ownershipFrom(
        [
          { login: "ManyaJainrkm", type: "User" },
          { login: "Tejas-1701", type: "User" },
        ],
        "ManyaJainrkm",
      ),
    ).toBe("team");
  });
});

describe("isCiWorkflow", () => {
  const root = new URL("../../../", import.meta.url);
  const own = (f: string) => readFileSync(new URL(`.github/workflows/${f}`, root), "utf8");

  it("counts this repo's ci workflow and not its deploy workflow", () => {
    expect(isCiWorkflow(".github/workflows/ci.yml", own("ci.yml"))).toBe(true);
    expect(isCiWorkflow(".github/workflows/deploy.yml", own("deploy.yml"))).toBe(false);
  });

  it("reads every way of writing the triggers", () => {
    expect(isCiWorkflow("t.yml", "on: push\njobs: {}")).toBe(true);
    expect(isCiWorkflow("t.yml", "on: [pull_request]\njobs: {}")).toBe(true);
    expect(isCiWorkflow("t.yml", "on:\n  pull_request:\n    branches: [main]\n")).toBe(true);
    expect(isCiWorkflow("t.yml", "on:\n  schedule:\n    - cron: '0 0 * * *'\n")).toBe(false);
    expect(isCiWorkflow("t.yml", "on: workflow_dispatch\n")).toBe(false);
  });

  it("leaves out deploys, releases and publishing, by file name or name", () => {
    expect(isCiWorkflow("pages.yml", "on: push\n")).toBe(false);
    expect(isCiWorkflow("main.yml", "name: Deploy to Pages\non: push\n")).toBe(false);
    expect(isCiWorkflow("release-please.yml", "on: push\n")).toBe(false);
    expect(isCiWorkflow("publish.yaml", "on: push\n")).toBe(false);
  });

  it("does not count a file that does not parse", () => {
    expect(isCiWorkflow("t.yml", "on: [push\n  :")).toBe(false);
    expect(isCiWorkflow("t.yml", "")).toBe(false);
  });
});

const config = (): CityConfig =>
  CityConfig.parse({
    schemaVersion: 1,
    ownerLogin: "ManyaJainrkm",
    ciStaleAfterDays: 30,
    activityWindowDays: 30,
    halls: [
      {
        id: "ai-agents",
        title: "AI and Agents",
        key: { tonic: "E", mode: "minor" },
        bpm: 120,
        feel: "half-time",
        repos: [
          {
            owner: "f1-t",
            name: "agentic-ai",
            ownership: "team",
            included: true,
            ciWorkflows: [".github/workflows/tests.yml"],
          },
          { owner: "ManyaJainrkm", name: "Sage-Project", ownership: "own", included: true },
          { owner: "ManyaJainrkm", name: "setu", ownership: "own", included: false },
        ],
      },
    ],
    classified: [],
    discover: RULES,
  });

describe("withDiscovered", () => {
  it("appends discovered repos after the named ones and leaves the config untouched", () => {
    const cfg = config();
    const before = JSON.stringify(cfg);
    const halls = withDiscovered(cfg, [
      {
        repo: { owner: "ManyaJainrkm", name: "Portfolio", ownership: "own", included: true },
        hall: "ai-agents",
      },
    ]);
    expect(halls[0]?.repos.map((r) => r.name)).toEqual([
      "agentic-ai",
      "Sage-Project",
      "setu",
      "Portfolio",
    ]);
    expect(JSON.stringify(cfg)).toBe(before);
  });
});

/** A GitHub that answers from a table of URLs, and 404 for anything else. */
function fakeGitHub(table: Record<string, unknown>): GitHub & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    get(url) {
      asked.push(url);
      if (!(url in table)) return Promise.reject(new Error(`GET ${url} -> 404`));
      return Promise.resolve({ data: table[url], next: null });
    },
  };
}

const api = "https://api.github.com";
const b64 = (s: string) => Buffer.from(s).toString("base64");

// The owner's public repos as GitHub listed them on Dec 17 (name, fork, language, size, created).
const LISTED = [
  ["cf_ai_deploycoach", false, "TypeScript", 118, "2026-04-08"],
  ["CIOps", true, null, 263, "2024-08-23"],
  ["CSE535-Project1-ContextMonitor", false, "Kotlin", 164, "2026-10-01"],
  ["cse543-fraud-detection", false, "Python", 14684, "2026-10-24"],
  ["farmos-autopilot", true, "Python", 194, "2026-11-19"],
  ["Harmoneyes", false, "JavaScript", 2465, "2026-07-05"],
  ["LogisticRegression-Fairness", false, "Jupyter Notebook", 4, "2026-04-14"],
  ["NIUA-frontend", false, "CSS", 16223, "2024-12-05"],
  ["orchestration-city", false, "TypeScript", 384, "2026-12-14"],
  ["pipeline-nodejs", false, null, 2, "2025-01-27"],
  ["Portfolio", false, "JavaScript", 4870, "2025-03-12"],
  ["product-service-jenkins", false, "Java", 42, "2025-01-17"],
  ["Sage-Project", false, "TypeScript", 466, "2026-07-20"],
  ["setu", false, "HTML", 12080, "2026-07-01"],
  ["UPYOG-Setup-DevOps", true, "Go", 25878, "2024-08-20"],
  ["venn-connections", false, "TypeScript", 8476, "2026-10-28"],
] as const;

describe("resolveConfig", () => {
  const table: Record<string, unknown> = {
    [`${api}/users/ManyaJainrkm/repos?type=owner&sort=created&direction=asc&per_page=100`]:
      LISTED.map(([name, fork, language, size, created]) => ({
        name,
        fork,
        archived: false,
        private: false,
        language,
        size,
        created_at: `${created}T00:00:00Z`,
        topics: [],
      })),
    [`${api}/repos/ManyaJainrkm/cse543-fraud-detection/contributors?per_page=100`]: [
      { login: "ManyaJainrkm", type: "User" },
      { login: "Tejas-1701", type: "User" },
    ],
    [`${api}/repos/ManyaJainrkm/Portfolio/contents/.github/workflows`]: [
      { path: ".github/workflows/static.yml", type: "file" },
    ],
    [`${api}/repos/ManyaJainrkm/Portfolio/contents/.github/workflows/static.yml`]: {
      encoding: "base64",
      content: b64("name: Deploy static content to Pages\non:\n  push:\n    branches: [main]\n"),
    },
    [`${api}/repos/ManyaJainrkm/Sage-Project/contents/.github/workflows`]: [
      { path: ".github/workflows/ci.yml", type: "file" },
    ],
    [`${api}/repos/ManyaJainrkm/Sage-Project/contents/.github/workflows/ci.yml`]: {
      encoding: "base64",
      content: b64("name: ci\non:\n  pull_request:\n  push:\n    branches: [main]\n"),
    },
  };
  for (const name of [
    "cf_ai_deploycoach",
    "Harmoneyes",
    "orchestration-city",
    "Portfolio",
    "venn-connections",
  ])
    table[`${api}/repos/ManyaJainrkm/${name}/contributors?per_page=100`] = [
      { login: "ManyaJainrkm", type: "User" },
    ];

  it("adds the owner's analyzable repos and fills in every repo's CI", async () => {
    const gh = fakeGitHub(table);
    const { config: out, report } = await resolveConfig(gh, config(), NOW);
    const repos = out.halls[0]?.repos ?? [];
    expect(repos.map((r) => [r.name, r.ownership, r.included, r.ciWorkflows])).toEqual([
      ["agentic-ai", "team", true, [".github/workflows/tests.yml"]],
      ["Sage-Project", "own", true, [".github/workflows/ci.yml"]],
      ["setu", "own", false, []],
      ["cf_ai_deploycoach", "own", true, []],
      ["cse543-fraud-detection", "team", true, []],
      ["Harmoneyes", "own", true, []],
      ["orchestration-city", "own", true, []],
      ["Portfolio", "own", true, []],
      ["venn-connections", "own", true, []],
    ]);
    expect(out.rooms.map((r) => [r.name, r.place])).toEqual([
      ["CIOps", "bandstand"],
      ["CSE535-Project1-ContextMonitor", "conservatoire"],
      ["farmos-autopilot", "bandstand"],
      ["LogisticRegression-Fairness", "conservatoire"],
      ["NIUA-frontend", "conservatoire"],
      ["product-service-jenkins", "conservatoire"],
      ["UPYOG-Setup-DevOps", "bandstand"],
    ]);
    expect(report).toContain("found CSE535-Project1-ContextMonitor: conservatoire (language)");
    expect(report).toContain("found CIOps: bandstand (fork)");
    expect(report).toContain("found pipeline-nodejs: left out (empty)");
    expect(report).toContain("found setu: left out (named in config)");
    expect(report).toContain("ci ManyaJainrkm/Portfolio: none");
    // A CI list named in config is never fetched, and nothing is asked about a hidden repo.
    expect(gh.asked.some((u) => u.includes("agentic-ai") || u.includes("/setu/"))).toBe(false);
  });

  it("follows a repo that was renamed, so it is never in the city twice", async () => {
    const cfg = config();
    const [hall] = cfg.halls;
    hall?.repos.push({
      owner: "ManyaJainrkm",
      name: "Old-Portfolio",
      ownership: "own",
      included: true,
      template: { paths: ["js/util.js"], symbols: [] },
    });
    cfg.live = { "ManyaJainrkm/Old-Portfolio": "https://example.org/" };
    const gh = fakeGitHub({
      ...table,
      // GitHub forwards the old name to the repo.
      [`${api}/repos/ManyaJainrkm/Old-Portfolio`]: { name: "Portfolio" },
    });
    const { config: out, report } = await resolveConfig(gh, cfg, NOW);
    const same = out.halls[0]?.repos.filter((r) => /portfolio/i.test(r.name)) ?? [];
    expect(same).toHaveLength(1);
    expect(same[0]).toMatchObject({ name: "Portfolio", template: { paths: ["js/util.js"] } });
    expect(out.live).toEqual({ "ManyaJainrkm/Portfolio": "https://example.org/" });
    expect(report.some((l) => l.startsWith("renamed manyajainrkm/old-portfolio"))).toBe(true);
    // The file as written is left alone, and repos GitHub lists are not asked about.
    expect(cfg.halls[0]?.repos.some((r) => r.name === "Old-Portfolio")).toBe(true);
    expect(gh.asked).not.toContain(`${api}/repos/ManyaJainrkm/Sage-Project`);
  });

  it("keeps a new repo out until it is minAgeDays old", async () => {
    const early = new Date("2026-12-16T23:59:59Z");
    const { config: out } = await resolveConfig(fakeGitHub(table), config(), early);
    expect(out.halls[0]?.repos.map((r) => r.name)).not.toContain("orchestration-city");
  });

  it("finds nothing new without a discover block", async () => {
    const cfg = { ...config(), discover: undefined };
    const gh = fakeGitHub(table);
    const { config: out } = await resolveConfig(gh, cfg, NOW);
    expect(out.halls[0]?.repos.map((r) => r.name)).toEqual(["agentic-ai", "Sage-Project", "setu"]);
    expect(gh.asked.some((u) => u.includes("/users/"))).toBe(false);
  });
});
