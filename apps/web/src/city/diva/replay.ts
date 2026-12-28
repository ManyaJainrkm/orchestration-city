/**
 * The developer's incident replay (docs/la-diva.md): what can be played, and the check that a
 * commit's run really failed. A commit never fails, a run does, so the check asks GitHub for
 * the runs of that commit and believes only a finished run that says "failure". Pure; it reads
 * nothing itself and nothing here is ever written to the record.
 */
import type { Incident } from "@orchestration-city/schema";
import { verdict, type WorkflowRun, workflowRuns } from "@orchestration-city/pipeline/browser";

/** "owner/name" and a commit, as typed or as a GitHub address of either. */
export function parseTarget(
  repo: string,
  sha: string,
): { owner: string; name: string; sha: string } | null {
  const path = repo
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "")
    .replace(/\.git$/, "");
  const [owner, name] = path.split("/");
  const hash = /[0-9a-f]{40}/i.exec(sha.trim())?.[0]?.toLowerCase();
  const ok = (s: string | undefined): s is string => s !== undefined && /^[\w.-]+$/.test(s);
  return ok(owner) && ok(name) && hash ? { owner, name, sha: hash } : null;
}

export interface Checked {
  run: WorkflowRun;
  failed: boolean;
}

/** Every run GitHub has of that commit, and which of them finished and failed. */
export const checkedRuns = (data: unknown, sha: string): Checked[] =>
  workflowRuns(data)
    .filter((run) => run.commit === sha)
    .map((run) => ({ run, failed: verdict(run) === "failing" }));

/**
 * An incident to replay for a run that failed. It says only what the one run says: when it
 * was, and that it failed. Whether anybody fixed it later is not known, and not claimed.
 */
export function incidentOf(
  { owner, name }: { owner: string; name: string },
  { run }: Checked,
  now: string,
): Incident {
  return {
    id: `${owner}/${name}#${String(run.id)}`.toLowerCase(),
    owner,
    name,
    kind: "tests",
    branch: run.branch,
    workflow: run.workflowPath,
    commit: run.commit,
    runId: run.id,
    reason:
      run.conclusion === "timed_out" || run.conclusion === "startup_failure"
        ? run.conclusion
        : "failure",
    failedRuns: 1,
    ownRuns: 0,
    startedAt: run.createdAt,
    detectedAt: now,
    resolvedAt: null,
    severity: "brief",
  };
}

/** Made-up incidents for testing without GitHub. Shown everywhere as a test event. */
export const fixtures = ({ owner, name }: { owner: string; name: string }): Incident[] =>
  (["brief", "serious", "severe"] as const).map((severity, i) => ({
    id: `test/${severity}#${String(i + 1)}`,
    owner,
    name,
    kind: "tests",
    branch: "main",
    workflow: ".github/workflows/test-fixture.yml",
    commit: String(i + 1).repeat(40),
    runId: i + 1,
    reason: "failure",
    failedRuns: 1 + i * 2,
    ownRuns: 1 + i * 2,
    startedAt: "2000-01-01T00:00:00Z",
    detectedAt: "2000-01-01T00:00:00Z",
    resolvedAt: ["2000-01-01T02:00:00Z", "2000-01-06T00:00:00Z", "2000-01-21T00:00:00Z"][i] ?? null,
    severity,
  }));
