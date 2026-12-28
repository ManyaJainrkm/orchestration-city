import { type City, RepoCard } from "@orchestration-city/schema";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Evidence } from "../src/Evidence.tsx";
import { List } from "../src/List.tsx";
import { OWN } from "../src/ways.ts";

const LINE = "The part this test says I owned.";
const card = (change: Partial<RepoCard>): RepoCard =>
  RepoCard.parse({
    owner: "team",
    name: "project",
    ownership: "team",
    commit: "0123456789abcdef0123456789abcdef01234567",
    stale: false,
    summary: null,
    capabilities: [],
    live: null,
    ci: { state: "no-ci" },
    activity: { commitsInWindow: 0, windowDays: 30 },
    code: {
      analyzedFiles: 1,
      failedFiles: 0,
      skippedFiles: 0,
      lines: 100,
      ownerLines: 2,
      templateLines: 0,
    },
    evidence: [],
    ...change,
  });
const city = (repo: RepoCard): City => ({
  siteVersion: 1,
  incidents: { record: [], summons: [], failingDays: 3 },
  visitor: null,
  halls: [{ id: "ai", title: "AI", repos: [repo] }],
  classified: [],
  conservatoire: [],
  bandstand: [],
  forgotten: [],
});
const pages = (repo: RepoCard) => [
  renderToStaticMarkup(createElement(List, { city: city(repo) })),
  renderToStaticMarkup(createElement(Evidence, { repo, ways: OWN })),
];

describe("what the owner owned in a team repo", () => {
  it("is the line from the config, on the list and on the repo's page, and never a share", () => {
    for (const html of pages(card({ owned: LINE }))) {
      expect(html).toContain(LINE);
      expect(html).not.toMatch(/\d%/);
    }
  });

  it("is left out until the line is written, and nothing stands in for it", () => {
    for (const html of pages(card({ owned: null }))) {
      expect(html).not.toContain("What I owned");
      expect(html).not.toMatch(/\d%/);
    }
  });

  it("is not said of the owner's own repos", () => {
    for (const html of pages(card({ ownership: "own", owned: null })))
      expect(html).not.toContain("What I owned");
  });

  it("goes with functions that are in the owner's commits, not ones the owner wrote", () => {
    for (const html of pages(card({ owned: LINE }))) {
      expect(html.toLowerCase()).toContain("in my commits");
      expect(html).not.toContain("I wrote");
    }
  });
});
