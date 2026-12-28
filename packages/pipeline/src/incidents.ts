/**
 * The failures La Diva remembers (docs/la-diva.md), read from GitHub's own run history. An
 * incident is one unbroken streak of failing runs of one workflow on one branch: it starts
 * with the first failing run and ends with the first passing one after it. Three kinds count:
 * the default branch's tests, its other jobs, and runs the city's owner started on another
 * branch. Nothing else does: not a stranger's pull request, not a cancelled run, not a commit.
 * Pure.
 */
import type { Incident } from "@orchestration-city/schema";
import { onDefaultBranch, verdict, type WorkflowRun } from "./ci-state.ts";

const DAY_MS = 86_400_000;

/** Days of failing after which an incident is serious, when the config does not say. */
export const FAILING_DAYS = 3;
/** And this many times as long makes it severe. */
const SEVERE = 5;
/** GitHub runs some jobs of its own. Only publishing the site with Pages is the owner's. */
const GITHUBS_OWN = /^dynamic\/(?!pages\/)/;

export interface IncidentInput {
  repo: { owner: string; name: string };
  /** Whose city it is: on other branches than the default one, only their own runs count. */
  login: string;
  /** Workflow paths that count as CI for this repo. */
  configured: readonly string[];
  runs: readonly WorkflowRun[];
  defaultBranch: string;
  /** ISO time of this snapshot. */
  now: string;
  failingDays: number;
}

/** Whole days between two times. */
export const daysBetween = (from: string, to: string) =>
  Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / DAY_MS));

/** How bad an incident is: only how long the default branch stayed broken, for anyone to check. */
export function severityOf(
  incident: Pick<Incident, "kind" | "startedAt" | "resolvedAt">,
  now: string,
  failingDays: number,
): Incident["severity"] {
  if (incident.kind === "branch") return "brief";
  const days = daysBetween(incident.startedAt, incident.resolvedAt ?? now);
  return days >= failingDays * SEVERE ? "severe" : days >= failingDays ? "serious" : "brief";
}

const same = (a: string | null, b: string) => a?.toLowerCase() === b.toLowerCase();

/** Every incident in a repo's run history, newest first. */
export function incidentsIn(input: IncidentInput): Incident[] {
  const { repo, login, configured, defaultBranch, now, failingDays } = input;
  // A lane is one workflow on one branch: a pass in one says nothing about another.
  const lanes = new Map<string, { kind: Incident["kind"]; runs: Map<number, WorkflowRun> }>();
  for (const run of input.runs) {
    if (GITHUBS_OWN.test(run.workflowPath)) continue;
    const home = onDefaultBranch(run, defaultBranch);
    const kind = !home ? "branch" : configured.includes(run.workflowPath) ? "tests" : "job";
    const key = [run.workflowPath, home ? "" : `${run.from ?? ""}:${run.branch}`].join("\n");
    const lane = lanes.get(key) ?? { kind, runs: new Map<number, WorkflowRun>() };
    lanes.set(key, lane);
    lane.runs.set(run.id, run);
  }
  const out: Incident[] = [];
  for (const { kind, runs } of lanes.values()) {
    let open: Incident | null = null;
    const inOrder = [...runs.values()].sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
    );
    for (const run of inOrder) {
      const said = verdict(run);
      const own = same(run.by, login);
      if (said === "passing") {
        if (open) open.resolvedAt = run.createdAt;
        open = null;
      } else if (said === "failing" && open) {
        open.failedRuns += 1;
        if (own) open.ownRuns += 1;
      } else if (said === "failing" && (kind !== "branch" || own)) {
        open = {
          id: `${repo.owner}/${repo.name}#${String(run.id)}`.toLowerCase(),
          owner: repo.owner,
          name: repo.name,
          kind,
          branch: run.branch,
          workflow: run.workflowPath,
          commit: run.commit,
          runId: run.id,
          reason: run.conclusion as Incident["reason"],
          failedRuns: 1,
          ownRuns: own ? 1 : 0,
          startedAt: run.createdAt,
          detectedAt: now,
          resolvedAt: null,
          severity: "brief",
        };
        out.push(open);
      }
    }
  }
  for (const i of out) i.severity = severityOf(i, now, failingDays);
  return newestFirst(out);
}

/**
 * The branches to ask GitHub about next, newest failure first: those where the city's owner
 * had a failing run. A list of failures alone cannot say when each was fixed.
 */
export function brokenBranches(
  failures: readonly WorkflowRun[],
  { login, defaultBranch, most }: { login: string; defaultBranch: string; most: number },
): string[] {
  const theirs = failures
    .filter((r) => same(r.by, login) && r.branch !== defaultBranch && verdict(r) === "failing")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return [...new Set(theirs.map((r) => r.branch))].slice(0, most);
}

/** The same failure seen in two snapshots: same workflow and branch, and the times overlap. */
const sameFailure = (a: Incident, b: Incident) =>
  a.id === b.id ||
  (`${a.owner}/${a.name}`.toLowerCase() === `${b.owner}/${b.name}`.toLowerCase() &&
    a.workflow === b.workflow &&
    a.kind === b.kind &&
    a.branch === b.branch &&
    (a.resolvedAt === null || a.resolvedAt > b.startedAt) &&
    (b.resolvedAt === null || b.resolvedAt > a.startedAt));

/**
 * The record kept across days: what earlier snapshots knew, brought up to date by this one.
 * GitHub's list is a window that moves, so an old incident can leave it, or lose its first
 * runs. The first sighting keeps its id, its start and the moment it was noticed, so no
 * failure is ever listed twice.
 */
export function mergeIncidents(
  before: readonly Incident[],
  found: readonly Incident[],
  now: string,
  failingDays: number,
): Incident[] {
  const kept = before.map((i) => ({ ...i }));
  for (const f of found) {
    const old = kept.find((k) => sameFailure(k, f));
    if (!old) kept.push({ ...f });
    else {
      const { failedRuns, ownRuns, detectedAt } = old;
      if (f.startedAt < old.startedAt) Object.assign(old, { ...f, detectedAt });
      old.failedRuns = Math.max(failedRuns, f.failedRuns);
      old.ownRuns = Math.max(ownRuns, f.ownRuns);
      old.resolvedAt ??= f.resolvedAt;
    }
  }
  for (const i of kept) i.severity = severityOf(i, now, failingDays);
  return newestFirst(kept);
}

/**
 * Whom La Diva comes for, oldest first, one incident per repo: tests of the default branch
 * that still fail and have for the configured days, GitHub says today that the branch is failing (so never for a repo with
 * no CI, a run in progress or news too old to trust), and the config does not excuse the repo.
 */
export function summonsOf(
  record: readonly Incident[],
  options: {
    /** "owner/name" of every repo whose CI state is failing in this snapshot. */
    failing: readonly string[];
    excused: readonly string[];
  },
): string[] {
  const has = (list: readonly string[], i: Incident) =>
    list.some((r) => r.toLowerCase() === `${i.owner}/${i.name}`.toLowerCase());
  const repos = new Set<string>();
  return newestFirst([...record])
    .reverse()
    .filter((i) => {
      const repo = `${i.owner}/${i.name}`.toLowerCase();
      if (i.kind !== "tests" || i.resolvedAt !== null || i.severity === "brief") return false;
      if (repos.has(repo)) return false;
      if (!has(options.failing, i) || has(options.excused, i)) return false;
      repos.add(repo);
      return true;
    })
    .map((i) => i.id);
}

const newestFirst = (list: Incident[]) =>
  list.sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id));
