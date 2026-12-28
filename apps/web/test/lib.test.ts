import type { EvidenceSymbol } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { ciText, parseRoute, percent, permalink, place, runUrl } from "../src/lib.ts";

const repo = { owner: "ManyaJainrkm", name: "venn-connections", commit: "a".repeat(40) };
const fn: EvidenceSymbol = {
  symbol: "manyajainrkm/venn-connections/src/routes/play now.tsx::Board/onDrop",
  kind: "method",
  lines: { start: 12, end: 30 },
  ownerPermille: 1000,
  reach: "resolved",
  entryKinds: [],
  callers: 1,
  callees: 2,
};

describe("links", () => {
  it("builds a permalink pinned to the analyzed commit, path encoded", () => {
    expect(permalink(repo, fn)).toBe(
      `https://github.com/ManyaJainrkm/venn-connections/blob/${"a".repeat(40)}/src/routes/play%20now.tsx#L12-L30`,
    );
  });

  it("builds a run link from the run id only", () => {
    expect(runUrl(repo, 42)).toBe(
      "https://github.com/ManyaJainrkm/venn-connections/actions/runs/42",
    );
  });

  it("splits a symbol into its file and name", () => {
    expect(place(fn)).toEqual({ path: "src/routes/play now.tsx", name: "Board/onDrop" });
  });
});

describe("ciText", () => {
  it("never shows no CI as a warning", () => {
    expect(ciText({ state: "no-ci" }).tone).toBe("neutral");
    expect(ciText({ state: "stale-unknown", reason: "fetch-failed" }).tone).toBe("neutral");
  });

  it("says how long CI has been failing", () => {
    const t = ciText({
      state: "failing",
      lastRunId: 1,
      failingSince: "2026-12-02T09:14:00Z",
      consecutiveFailures: 4,
    });
    expect(t).toEqual({
      label: "CI failing",
      detail: "Failing since 2 Dec 2026, 4 runs in a row.",
      tone: "bad",
    });
  });
});

describe("percent", () => {
  it("keeps one decimal for small shares", () => {
    expect(percent(923, 49427)).toBe("1.9%");
    expect(percent(972, 1184)).toBe("82%");
    expect(percent(0, 0)).toBe("0%");
  });
});

describe("parseRoute", () => {
  it("reads Evidence Mode routes and falls back to the list", () => {
    expect(parseRoute("#/repo/f1-t/agentic-ai")).toEqual({
      view: "evidence",
      owner: "f1-t",
      name: "agentic-ai",
    });
    expect(parseRoute("#/repo/x/<script>")).toEqual({ view: "list" });
    expect(parseRoute("#/hall/f1-t/agentic-ai")).toEqual({
      view: "hall",
      owner: "f1-t",
      name: "agentic-ai",
    });
    expect(parseRoute("#/hall/x")).toEqual({ view: "list" });
    expect(parseRoute("")).toEqual({ view: "list" });
  });

  it("opens the site's own plaza, or the city of a GitHub username", () => {
    expect(parseRoute("#/city")).toEqual({ view: "city" });
    expect(parseRoute("#/city/x")).toEqual({ visit: { login: "x", picked: [] }, view: "city" });
    expect(parseRoute("#/city/<b>")).toEqual({ view: "list" });
  });

  it("opens the gallery in the Conservatoire, and the list at the bandstand", () => {
    expect(parseRoute("#/conservatoire")).toEqual({ view: "gallery" });
    expect(parseRoute("#/conservatoire/x")).toEqual({ view: "list" });
    expect(parseRoute("#/bandstand")).toEqual({ view: "list", section: "bandstand" });
    expect(parseRoute("#/bandstand/x")).toEqual({ view: "list" });
  });
});
