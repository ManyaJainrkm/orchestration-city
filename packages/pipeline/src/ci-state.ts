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
  /** What started it: "push", "schedule", "pull_request", ... */
  event: string;
  /** The commit it ran on. */
  commit: string;
  /** The account that started it, and the repo its commit is in: a fork, for some requests. */
  by: string | null;
  from: string | null;
  /** GitHub run status: "completed", or "queued", "in_progress", "waiting", ... */
  status: string;
  /** GitHub run conclusion once completed: "success", "failure", "cancelled", ... */
  conclusion: string | null;
  createdAt: string;
  url: string;
}

/** GitHub's list of workflow runs, as the rules below read it. */
export function workflowRuns(data: unknown): WorkflowRun[] {
  const { workflow_runs } = data as { workflow_runs: Record<string, unknown>[] };
  return workflow_runs.map((r) => ({
    id: Number(r.id),
    workflowPath: String(r.path).replace(/@.*$/, ""),
    branch: String(r.head_branch),
    event: String(r.event),
    commit: String(r.head_sha),
    by: (r.actor as { login?: string } | null | undefined)?.login ?? null,
    from: (r.head_repository as { full_name?: string } | null | undefined)?.full_name ?? null,
    status: String(r.status),
    conclusion: r.conclusion === null ? null : String(r.conclusion),
    createdAt: String(r.created_at),
    url: String(r.html_url),
  }));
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

/**
 * Whether a run says something about the default branch. A pull request's run does not, even
 * when its branch is called main: that is a fork's main, and its failure is not this repo's.
 */
export const onDefaultBranch = (run: WorkflowRun, defaultBranch: string) =>
  run.branch === defaultBranch && !run.event.startsWith("pull_request");

/** What a completed run says: it passed, it failed, or (cancelled, skipped) nothing. */
export function verdict(run: WorkflowRun): Verdict | null {
  if (run.status !== "completed" || run.conclusion === null) return null;
  return PASS.has(run.conclusion) ? "passing" : FAIL.has(run.conclusion) ? "failing" : null;
}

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
      input.runs.filter((r) => r.workflowPath === path && onDefaultBranch(r, input.defaultBranch)),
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
  const withVerdict = newestFirst.filter((r) => verdict(r) !== null);
  const newest = newestFirst[0];
  const latest = withVerdict[0];

  const verdictFields: Partial<CiResult> = {};
  if (latest) {
    verdictFields.lastVerdict = verdict(latest) ?? "failing";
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
    if (verdict(r) === "passing") break;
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
