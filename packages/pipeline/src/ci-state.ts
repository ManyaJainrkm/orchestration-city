/**
 * CI health for one repo, from its workflow runs. Pure function: the caller passes "now".
 * Rules: PLAN.md section 4.6, DECISIONS.md D14 to D16.
 */

export type CiState = "passing" | "failing" | "in-progress" | "no-ci" | "stale-unknown";
export type Verdict = "passing" | "failing";

export interface WorkflowRun {
  id: number;
  /** Repo path of the workflow file, such as ".github/workflows/tests.yml". */
  workflowPath: string;
  branch: string;
  /** GitHub run status: "completed", or "queued", "in_progress", "waiting", ... */
  status: string;
  /** GitHub run conclusion once completed: "success", "failure", "cancelled", ... */
  conclusion: string | null;
  createdAt: string;
  url: string;
}

export interface CiInput {
  /** Workflow paths that count as CI for this repo (from config). */
  configured: readonly string[];
  runs: readonly WorkflowRun[];
  defaultBranch: string;
  /** ISO time of this snapshot. */
  now: string;
  staleAfterDays: number;
  /** false if the runs could not be fetched. */
  fetchOk: boolean;
}

export interface CiResult {
  state: CiState;
  reason?: "fetch-failed" | "no-completed-runs" | "too-old";
  /** Verdict of the latest completed run that counts. */
  lastVerdict?: Verdict;
  lastCompletedAt?: string;
  lastRunUrl?: string;
  lastRunId?: number;
  /** Set when failing: when the current streak of failures began, and its length. */
  failingSince?: string;
  consecutiveFailures?: number;
  checkedAt: string;
}

const PASS = new Set(["success"]);
const FAIL = new Set(["failure", "timed_out", "startup_failure"]);
// Every other conclusion (cancelled, skipped, neutral, action_required, stale) carries no verdict.

const SEVERITY: Record<CiState, number> = {
  failing: 4,
  "in-progress": 3,
  "stale-unknown": 2,
  passing: 1,
  "no-ci": 0,
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeCiState(input: CiInput): CiResult {
  const checkedAt = input.now;
  if (input.configured.length === 0) return { state: "no-ci", checkedAt };
  if (!input.fetchOk) return { state: "stale-unknown", reason: "fetch-failed", checkedAt };

  const perWorkflow = input.configured.map((path) =>
    workflowState(
      input.runs.filter((r) => r.workflowPath === path && r.branch === input.defaultBranch),
      input,
    ),
  );
  // Most severe wins; ties keep configured order, so the result is deterministic.
  return perWorkflow.reduce((worst, r) => (SEVERITY[r.state] > SEVERITY[worst.state] ? r : worst));
}

function workflowState(runs: readonly WorkflowRun[], input: CiInput): CiResult {
  const checkedAt = input.now;
  const newestFirst = [...runs].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
  );
  const withVerdict = newestFirst.filter(
    (r) =>
      r.status === "completed" &&
      r.conclusion !== null &&
      (PASS.has(r.conclusion) || FAIL.has(r.conclusion)),
  );
  const newest = newestFirst[0];
  const latest = withVerdict[0];

  const verdictFields: Partial<CiResult> = {};
  if (latest) {
    verdictFields.lastVerdict = PASS.has(latest.conclusion ?? "") ? "passing" : "failing";
    verdictFields.lastCompletedAt = latest.createdAt;
    verdictFields.lastRunUrl = latest.url;
    verdictFields.lastRunId = latest.id;
  }

  if (newest && newest.status !== "completed") {
    return { state: "in-progress", ...verdictFields, checkedAt };
  }
  if (!latest) return { state: "stale-unknown", reason: "no-completed-runs", checkedAt };

  const ageMs = Date.parse(input.now) - Date.parse(latest.createdAt);
  if (ageMs > input.staleAfterDays * DAY_MS) {
    return { state: "stale-unknown", reason: "too-old", ...verdictFields, checkedAt };
  }
  if (verdictFields.lastVerdict === "passing")
    return { state: "passing", ...verdictFields, checkedAt };

  // Failing: walk back through runs with a verdict until the last success.
  let streak = 0;
  let since = latest.createdAt;
  for (const r of withVerdict) {
    if (PASS.has(r.conclusion ?? "")) break;
    streak += 1;
    since = r.createdAt;
  }
  return {
    state: "failing",
    ...verdictFields,
    failingSince: since,
    consecutiveFailures: streak,
    checkedAt,
  };
}
