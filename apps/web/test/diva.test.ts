import type { Incident } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import { folklore, folkSolids } from "../src/city/diva/folklore.ts";
import { checkedRuns, fixtures, incidentOf, parseTarget } from "../src/city/diva/replay.ts";
import { nextAct, readSeen, writeSeen } from "../src/city/diva/record.ts";
import { canalPoint, distanceToCanal, CANAL_HALF_WIDTH, type Lot } from "../src/city/layout.ts";

const incident = (n: number, more: Partial<Incident> = {}): Incident => ({
  id: `f1-t/agentic-ai#${String(n)}`,
  owner: "f1-t",
  name: "agentic-ai",
  kind: "tests",
  branch: "main",
  workflow: ".github/workflows/tests.yml",
  commit: String(n).repeat(40).slice(0, 40),
  runId: n,
  reason: "failure",
  failedRuns: 1,
  ownRuns: 0,
  startedAt: `2026-12-0${String(n)}T04:41:00Z`,
  detectedAt: "2026-12-24T00:00:00Z",
  resolvedAt: null,
  severity: "severe",
  ...more,
});

describe("what the record asks of her", () => {
  const open = incident(2);
  const all = { record: [open], summons: [open.id], failingDays: 3 };

  it("brings her once, and never again on a refresh", () => {
    expect(nextAct(all, {}).kind).toBe("arrival");
    expect(nextAct(all, { [open.id]: "came" }).kind).toBe("stay");
    expect(nextAct(all, { [open.id]: "left" }).kind).toBe("calm");
  });

  it("lets her go when it is fixed, once", () => {
    const fixed = {
      ...all,
      record: [{ ...open, resolvedAt: "2026-12-05T00:00:00Z" }],
      summons: [],
    };
    expect(nextAct(fixed, { [open.id]: "came" }).kind).toBe("recovery");
    expect(nextAct(fixed, { [open.id]: "left" }).kind).toBe("calm");
    // Somebody who never saw her come has nothing to see leave.
    expect(nextAct(fixed, {}).kind).toBe("calm");
  });

  it("never comes for what is only on record", () => {
    expect(nextAct({ ...all, summons: [] }, {}).kind).toBe("calm");
  });

  it("keeps what was seen, and survives nonsense in the browser's storage", () => {
    const shelf = new Map<string, string>();
    const store = {
      getItem: (k: string) => shelf.get(k) ?? null,
      setItem: (k: string, v: string) => void shelf.set(k, v),
    };
    writeSeen(store, { [open.id]: "came" });
    expect(readSeen(store)).toEqual({ [open.id]: "came" });
    for (const bad of ["[", "null", '{"a":1}', "7"]) {
      const kept = readSeen({ getItem: () => bad });
      expect(kept).toEqual({});
    }
  });
});

describe("the developer's check of a real commit", () => {
  const sha = "a".repeat(40);
  const run = (id: number, conclusion: string | null, more = {}) => ({
    id,
    path: ".github/workflows/tests.yml",
    head_branch: "main",
    head_sha: sha,
    event: "push",
    status: conclusion === null ? "in_progress" : "completed",
    conclusion,
    created_at: "2026-12-02T04:41:00Z",
    html_url: "https://github.com/a/b/actions/runs/1",
    ...more,
  });

  it("reads a repo and a commit however they are pasted", () => {
    expect(parseTarget("https://github.com/f1-t/agentic-ai", sha)).toEqual({ owner: "f1-t", name: "agentic-ai", sha }); // prettier-ignore
    expect(parseTarget("f1-t/agentic-ai", `https://github.com/f1-t/agentic-ai/commit/${sha}`)?.sha).toBe(sha); // prettier-ignore
    expect(parseTarget("agentic-ai", sha)).toBeNull();
    expect(parseTarget("f1-t/agentic-ai", "6c2c7ac")).toBeNull();
    expect(parseTarget("a/../../b", sha)).not.toEqual({ owner: "a", name: "b", sha });
  });

  it("calls only a finished, failed run a failure", () => {
    const of = (c: string | null) => checkedRuns({ workflow_runs: [run(1, c)] }, sha)[0]?.failed;
    expect(of("failure")).toBe(true);
    expect(of("timed_out")).toBe(true);
    for (const c of ["success", "cancelled", "skipped", "neutral", null]) expect(of(c)).toBe(false);
  });

  it("ignores runs of other commits", () => {
    expect(checkedRuns({ workflow_runs: [run(1, "failure", { head_sha: "b".repeat(40) })] }, sha)).toEqual([]); // prettier-ignore
  });

  it("claims no more than the one run says", () => {
    const [found] = checkedRuns({ workflow_runs: [run(9, "failure")] }, sha);
    if (!found) throw new Error("no run");
    const i = incidentOf({ owner: "f1-t", name: "agentic-ai" }, found, "2026-12-24T00:00:00Z");
    expect(i).toMatchObject({ runId: 9, commit: sha, resolvedAt: null, failedRuns: 1, startedAt: "2026-12-02T04:41:00Z" }); // prettier-ignore
  });

  it("marks every made-up incident as a test", () => {
    for (const f of fixtures({ owner: "f1-t", name: "agentic-ai" })) {
      expect(f.id).toMatch(/^test\//);
      expect(f.workflow).toContain("test-fixture");
      expect(f.startedAt.startsWith("2000-")).toBe(true);
    }
  });
});

describe("how the city remembers her", () => {
  const lot = { key: "f1-t/agentic-ai", x: 40, z: -30, rotY: 0, kind: "hall" } as Lot;
  const where = { columns: [[5, 5]] as const, asOf: "2026-12-24T00:00:00Z" };

  it("puts up only the notice when nothing has happened", () => {
    expect(folklore([], [lot], where)).toHaveLength(1);
  });

  it("puts one poster by each hall she has been to, however often", () => {
    const some = folklore([incident(2), incident(1)], [lot], where);
    const near = some.filter((s) => Math.hypot(s.x - lot.x, s.z - lot.z) < 14);
    expect(near).toHaveLength(1);
    expect(folklore([incident(2, { name: "elsewhere" })], [lot], where).filter((s) => Math.hypot(s.x - lot.x, s.z - lot.z) < 14)).toHaveLength(0); // prettier-ignore
  });

  it("stands everything on dry ground", () => {
    for (const s of folkSolids(folklore([incident(2)], [lot], where)))
      expect(distanceToCanal(s.x, s.z)).toBeGreaterThan(CANAL_HALF_WIDTH + 0.5);
    const [x, z] = canalPoint(1, 0.5);
    expect(distanceToCanal(x, z)).toBeLessThan(0.1);
  });
});
