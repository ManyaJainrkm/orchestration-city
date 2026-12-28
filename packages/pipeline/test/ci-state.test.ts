import { describe, expect, it } from "vitest";
import { computeCiState, type WorkflowRun } from "../src/ci-state.ts";

const NOW = "2026-12-14T12:00:00Z";
const TESTS = ".github/workflows/tests.yml";
const LINT = ".github/workflows/lint.yml";

let id = 0;
function run(partial: Partial<WorkflowRun> & { createdAt: string }): WorkflowRun {
  id += 1;
  return {
    id,
    workflowPath: TESTS,
    branch: "main",
    event: "push",
    commit: "a".repeat(40),
    by: "ada",
    from: "ada/thing",
    status: "completed",
    conclusion: "success",
    url: `https://example.test/runs/${id}`,
    ...partial,
  };
}

const base = { defaultBranch: "main", now: NOW, staleAfterDays: 30, fetchOk: true };

describe("computeCiState", () => {
  it("is no-ci when no workflows are configured, whatever the runs say", () => {
    const runs = [run({ createdAt: "2026-12-13T00:00:00Z", conclusion: "failure" })];
    expect(computeCiState({ ...base, configured: [], runs })).toMatchObject({ state: "no-ci" });
  });

  it("is stale-unknown when the fetch failed", () => {
    expect(
      computeCiState({ ...base, configured: [TESTS], runs: [], fetchOk: false }),
    ).toMatchObject({ state: "stale-unknown", reason: "fetch-failed" });
  });

  it("is stale-unknown when a configured workflow has never completed", () => {
    expect(computeCiState({ ...base, configured: [TESTS], runs: [] })).toMatchObject({
      state: "stale-unknown",
      reason: "no-completed-runs",
    });
  });

  it("is passing when the latest completed run succeeded", () => {
    const runs = [
      run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "failure" }),
      run({ createdAt: "2026-12-12T00:00:00Z", conclusion: "success" }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "passing",
      lastCompletedAt: "2026-12-12T00:00:00Z",
    });
  });

  it("is failing with failingSince and consecutiveFailures", () => {
    const runs = [
      run({ createdAt: "2026-11-23T00:00:00Z", conclusion: "success" }),
      run({ createdAt: "2026-12-02T00:00:00Z", conclusion: "failure" }),
      run({ createdAt: "2026-12-03T00:00:00Z", conclusion: "cancelled" }),
      run({ createdAt: "2026-12-05T00:00:00Z", conclusion: "timed_out" }),
      run({ createdAt: "2026-12-06T00:00:00Z", conclusion: "skipped" }),
      run({ createdAt: "2026-12-08T00:00:00Z", conclusion: "failure" }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "failing",
      failingSince: "2026-12-02T00:00:00Z",
      consecutiveFailures: 3,
    });
  });

  it("counts every failure when there has never been a success", () => {
    const runs = [
      run({ createdAt: "2026-12-01T00:00:00Z", conclusion: "failure" }),
      run({ createdAt: "2026-12-02T00:00:00Z", conclusion: "startup_failure" }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "failing",
      failingSince: "2026-12-01T00:00:00Z",
      consecutiveFailures: 2,
    });
  });

  it("ignores cancelled and skipped runs when choosing the verdict", () => {
    const runs = [
      run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "success" }),
      run({ createdAt: "2026-12-11T00:00:00Z", conclusion: "cancelled" }),
      run({ createdAt: "2026-12-12T00:00:00Z", conclusion: "skipped" }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "passing",
    });
  });

  it("is in-progress when the newest run is running, and keeps the last verdict", () => {
    const runs = [
      run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "failure" }),
      run({ createdAt: "2026-12-14T11:00:00Z", status: "in_progress", conclusion: null }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "in-progress",
      checkedAt: NOW,
      lastVerdict: "failing",
    });
  });

  it("uses timestamps, not input order", () => {
    const runs = [
      run({ createdAt: "2026-12-12T00:00:00Z", conclusion: "success" }),
      run({ createdAt: "2026-12-01T00:00:00Z", conclusion: "failure" }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "passing",
    });
  });

  it("ignores runs on other branches and of unconfigured workflows", () => {
    const deploy = ".github/workflows/deploy.yml";
    const runs = [
      run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "success" }),
      run({ createdAt: "2026-12-11T00:00:00Z", conclusion: "failure", branch: "feature" }),
      run({ createdAt: "2026-12-12T00:00:00Z", conclusion: "failure", workflowPath: deploy }),
    ];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "passing",
    });
  });

  it("is stale-unknown when the last completed run is older than the threshold", () => {
    const runs = [run({ createdAt: "2026-10-01T00:00:00Z", conclusion: "success" })];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "stale-unknown",
      reason: "too-old",
      lastVerdict: "passing",
    });
  });

  it("is not stale exactly at the threshold", () => {
    const runs = [run({ createdAt: "2026-11-14T12:00:00Z", conclusion: "success" })];
    expect(computeCiState({ ...base, configured: [TESTS], runs })).toMatchObject({
      state: "passing",
    });
  });

  describe("several configured workflows (most severe wins)", () => {
    it("a failing test workflow is not hidden by a later passing lint workflow", () => {
      const runs = [
        run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "failure" }),
        run({ createdAt: "2026-12-11T00:00:00Z", conclusion: "success", workflowPath: LINT }),
      ];
      expect(computeCiState({ ...base, configured: [TESTS, LINT], runs })).toMatchObject({
        state: "failing",
      });
    });

    it("in-progress beats passing", () => {
      const runs = [
        run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "success" }),
        run({
          createdAt: "2026-12-14T11:00:00Z",
          status: "queued",
          conclusion: null,
          workflowPath: LINT,
        }),
        run({ createdAt: "2026-12-09T00:00:00Z", conclusion: "success", workflowPath: LINT }),
      ];
      expect(computeCiState({ ...base, configured: [TESTS, LINT], runs })).toMatchObject({
        state: "in-progress",
      });
    });

    it("stale-unknown beats passing", () => {
      const runs = [run({ createdAt: "2026-12-10T00:00:00Z", conclusion: "success" })];
      expect(computeCiState({ ...base, configured: [TESTS, LINT], runs })).toMatchObject({
        state: "stale-unknown",
      });
    });
  });
});
