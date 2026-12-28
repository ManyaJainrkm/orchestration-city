import type { Incident } from "@orchestration-city/schema";
import { describe, expect, it } from "vitest";
import type { WorkflowRun } from "../src/ci-state.ts";
import { brokenBranches, incidentsIn, mergeIncidents, summonsOf } from "../src/incidents.ts";

const NOW = "2026-12-23T06:00:00Z";
const TESTS = ".github/workflows/tests.yml";
const LINT = ".github/workflows/lint.yml";
const DEPLOY = ".github/workflows/deploy.yml";
const REPO = { owner: "Some-One", name: "Thing" };
const ME = "Ada";

const run = (id: number, createdAt: string, part: Partial<WorkflowRun> = {}): WorkflowRun => ({
  id,
  workflowPath: TESTS,
  branch: "main",
  event: "push",
  commit: String(id).padStart(40, "0"),
  by: "ada",
  from: "some-one/thing",
  status: "completed",
  conclusion: "success",
  createdAt,
  url: `https://example.test/runs/${String(id)}`,
  ...part,
});
const failed = (id: number, at: string, part: Partial<WorkflowRun> = {}) =>
  run(id, at, { conclusion: "failure", ...part });
const find = (runs: WorkflowRun[], configured = [TESTS]) =>
  incidentsIn({
    repo: REPO,
    login: ME,
    configured,
    runs,
    defaultBranch: "main",
    now: NOW,
    failingDays: 3,
  });

describe("incidentsIn", () => {
  it("makes one incident of a streak, from its first failure to the first pass", () => {
    const got = find([
      run(1, "2026-12-01T00:00:00Z"),
      failed(2, "2026-12-02T04:41:42Z"),
      failed(3, "2026-12-02T15:30:37Z", { conclusion: "timed_out", by: "grace" }),
      run(4, "2026-12-06T09:00:00Z"),
      run(5, "2026-12-07T09:00:00Z"),
    ]);
    expect(got).toEqual([
      {
        id: "some-one/thing#2",
        ...REPO,
        kind: "tests",
        branch: "main",
        workflow: TESTS,
        commit: "2".padStart(40, "0"),
        runId: 2,
        reason: "failure",
        failedRuns: 2,
        ownRuns: 1,
        startedAt: "2026-12-02T04:41:42Z",
        detectedAt: NOW,
        resolvedAt: "2026-12-06T09:00:00Z",
        severity: "serious",
      },
    ]);
  });

  it("does not care about the order GitHub lists runs in", () => {
    const runs = [
      failed(2, "2026-12-02T00:00:00Z"),
      run(3, "2026-12-03T00:00:00Z"),
      failed(4, "2026-12-04T00:00:00Z"),
    ];
    expect(find([...runs].reverse())).toEqual(find(runs));
    expect(find(runs).map((i) => i.runId)).toEqual([4, 2]);
  });

  it("never makes one of a stranger's request, a stranger's branch, or a run with no verdict", () => {
    const at = "2026-12-02T00:00:00Z";
    expect(
      find([
        failed(1, at, { event: "pull_request", by: "grace" }),
        failed(2, at, { event: "pull_request_target", by: null, from: null }),
        failed(3, at, { branch: "wip", by: "grace" }),
        run(4, at, { conclusion: "cancelled" }),
        run(5, at, { conclusion: "skipped" }),
        run(6, at, { conclusion: "action_required" }),
        run(7, at, { status: "in_progress", conclusion: null }),
        failed(8, at, { workflowPath: "dynamic/dependabot/dependabot-updates" }),
      ]),
    ).toEqual([]);
  });

  it("remembers the owner's own broken branch, always as a brief one", () => {
    const got = find([
      failed(1, "2026-10-01T00:00:00Z", { branch: "wip", event: "pull_request" }),
      failed(2, "2026-10-02T00:00:00Z", { branch: "wip", by: "grace" }),
      // A pass on another branch, or on a fork's branch of the same name, fixes nothing here.
      run(3, "2026-10-03T00:00:00Z", { branch: "other" }),
      run(4, "2026-10-04T00:00:00Z", { branch: "wip", from: "grace/thing" }),
      run(5, "2026-11-20T00:00:00Z", { branch: "wip", by: "grace" }),
    ]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({
      kind: "branch",
      branch: "wip",
      failedRuns: 2,
      ownRuns: 1,
      resolvedAt: "2026-11-20T00:00:00Z",
      severity: "brief",
    });
  });

  it("remembers a site that could not be published, and tells it from failing tests", () => {
    const pages = "dynamic/pages/pages-build-deployment";
    const got = find([
      failed(1, "2026-12-01T00:00:00Z", { workflowPath: DEPLOY }),
      failed(2, "2026-12-02T00:00:00Z", { workflowPath: pages, event: "dynamic" }),
      run(3, "2026-12-02T01:00:00Z", { workflowPath: pages, event: "dynamic" }),
      failed(4, "2026-12-03T00:00:00Z"),
    ]);
    expect(got.map((i) => [i.runId, i.kind, i.severity])).toEqual([
      [4, "tests", "severe"],
      [2, "job", "brief"],
      [1, "job", "severe"],
    ]);
  });

  it("counts a run once, though two lists hold it", () => {
    const twice = failed(1, "2026-12-02T00:00:00Z");
    expect(find([twice, { ...twice }])[0]?.failedRuns).toBe(1);
  });

  it("does not let a cancelled run end a streak", () => {
    const got = find([
      failed(1, "2026-12-02T00:00:00Z"),
      run(2, "2026-12-03T00:00:00Z", { conclusion: "cancelled" }),
      failed(3, "2026-12-04T00:00:00Z"),
    ]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ failedRuns: 2, resolvedAt: null, severity: "severe" });
  });

  it("keeps the streaks of two workflows apart", () => {
    const got = find(
      [
        failed(1, "2026-12-02T00:00:00Z"),
        run(2, "2026-12-02T01:00:00Z", { workflowPath: LINT }),
        failed(3, "2026-12-03T00:00:00Z", { workflowPath: LINT }),
        run(4, "2026-12-03T00:31:00Z", { workflowPath: LINT }),
      ],
      [TESTS, LINT],
    );
    expect(got.map((i) => [i.runId, i.resolvedAt, i.severity])).toEqual([
      [3, "2026-12-03T00:31:00Z", "brief"],
      [1, null, "severe"],
    ]);
  });
});

describe("brokenBranches", () => {
  it("gives the owner's branches with a failure, the newest first, each once", () => {
    const at = (day: number) => `2026-12-0${String(day)}T00:00:00Z`;
    const failures = [
      failed(1, at(1), { branch: "old" }),
      failed(2, at(2), { branch: "new" }),
      failed(3, at(3), { branch: "new" }),
      failed(4, at(4)),
      failed(5, at(5), { branch: "hers", by: "grace" }),
      run(6, at(6), { branch: "fine" }),
    ];
    const ask = { login: "ADA", defaultBranch: "main" };
    expect(brokenBranches(failures, { ...ask, most: 5 })).toEqual(["new", "old"]);
    expect(brokenBranches(failures, { ...ask, most: 1 })).toEqual(["new"]);
  });
});

describe("mergeIncidents", () => {
  const [open] = find([failed(2, "2026-12-02T00:00:00Z")]) as [Incident];
  const merge = (before: Incident[], found: Incident[]) => mergeIncidents(before, found, NOW, 3);

  it("records the same failure once, however often it is seen", () => {
    const once = merge([], [open]);
    expect(merge(once, [open])).toEqual(once);
  });

  it("keeps the first sighting and learns when it was fixed", () => {
    const before = { ...open, detectedAt: "2026-12-05T06:00:00Z" };
    const [fixed] = find([failed(2, "2026-12-02T00:00:00Z"), run(9, "2026-12-20T00:00:00Z")]);
    expect(merge([before], [fixed as Incident])).toEqual([
      { ...before, resolvedAt: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("knows a streak again when its first runs have left GitHub's list", () => {
    const [later] = find([failed(7, "2026-12-09T00:00:00Z"), run(9, "2026-12-20T00:00:00Z")]);
    expect(merge([{ ...open, failedRuns: 5 }], [later as Incident])).toEqual([
      { ...open, failedRuns: 5, resolvedAt: "2026-12-20T00:00:00Z" },
    ]);
  });

  it("keeps what GitHub has forgotten, and adds what is new", () => {
    const old = {
      ...open,
      id: "some-one/thing#1",
      runId: 1,
      startedAt: "2026-08-01T00:00:00Z",
      resolvedAt: "2026-08-01T01:00:00Z",
    };
    expect(merge([old], [open]).map((i) => i.id)).toEqual(["some-one/thing#2", "some-one/thing#1"]);
  });
});

describe("summonsOf", () => {
  const runs = [failed(2, "2026-12-02T00:00:00Z")];
  const at = "some-one/thing";
  const who = (record: Incident[], failing = [at], excused: string[] = []) =>
    summonsOf(record, { failing, excused });

  it("calls her for an open failure of the configured days", () => {
    expect(who(find(runs))).toEqual(["some-one/thing#2"]);
    expect(who(find([failed(3, "2026-12-20T07:00:00Z")]))).toEqual([]); // 2 days and 23 hours
    expect(who(find([failed(3, "2026-12-20T05:00:00Z")]))).toHaveLength(1);
  });

  it("never calls her for a fixed failure, an excused repo, or one not failing today", () => {
    expect(who(find([...runs, run(3, "2026-12-22T00:00:00Z")]))).toEqual([]);
    expect(who(find(runs), [at], ["Some-One/thing"])).toEqual([]);
    // no CI, a run in progress, passing, or a state too old to trust
    expect(who(find(runs), [])).toEqual([]);
  });

  it("never calls her for a deploy or another branch, however long they fail", () => {
    const at = "2026-10-01T00:00:00Z";
    const old = find([failed(1, at, { workflowPath: DEPLOY }), failed(2, at, { branch: "wip" })]);
    expect(old).toHaveLength(2);
    expect(who(old)).toEqual([]);
  });

  it("asks for one incident per repo, the oldest first", () => {
    const two = find(
      [
        failed(5, "2026-12-10T00:00:00Z"),
        failed(4, "2026-12-08T00:00:00Z", { workflowPath: LINT }),
      ],
      [TESTS, LINT],
    );
    const other = { ...(find(runs)[0] as Incident), id: "a/b#2", owner: "a", name: "b" };
    expect(who([...two, other], [at, "a/b"])).toEqual(["a/b#2", "some-one/thing#4"]);
  });
});
