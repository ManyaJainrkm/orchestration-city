/**
 * Read-only GitHub REST calls the pipeline needs each day: commits in the activity window
 * and workflow runs. Network only; the rules that read the results are pure functions.
 */
import { computeCiState, type CiResult, type WorkflowRun } from "./ci-state.ts";
import { parseNextLink } from "./audit.ts";
import type { ScoreContext } from "@orchestration-city/schema";

export interface GitHub {
  get(url: string): Promise<{ data: unknown; next: string | null }>;
}

/** A client for a read-only token, with retries on server errors. */
export function github(token: string, agent: string): GitHub {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": agent,
  };
  return {
    async get(url) {
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(url, { headers });
          if (res.ok) {
            return {
              data: (await res.json()) as unknown,
              next: parseNextLink(res.headers.get("link")),
            };
          }
          if (res.status < 500 || attempt === 3)
            throw new Error(`GET ${url} -> ${String(res.status)}`);
        } catch (err) {
          if (attempt === 3) throw err;
        }
        await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    },
  };
}

export interface Daily {
  commitsInWindow: number;
  ci: CiResult;
}

/** Commits on the default branch in the window, and the CI state (PLAN 4.6). */
export async function fetchDaily(
  gh: GitHub,
  repo: { owner: string; name: string; ciWorkflows: readonly string[] },
  options: { now: Date; windowDays: number; staleAfterDays: number },
): Promise<Daily> {
  const base = `https://api.github.com/repos/${repo.owner}/${repo.name}`;
  const branch = ((await gh.get(base)).data as { default_branch: string }).default_branch;
  const since = new Date(options.now.getTime() - options.windowDays * 86_400_000).toISOString();
  let commitsInWindow = 0;
  for (let url: string | null = `${base}/commits?sha=${branch}&since=${since}&per_page=100`; url;) {
    const page = await gh.get(url);
    commitsInWindow += (page.data as unknown[]).length;
    url = page.next;
  }
  let runs: WorkflowRun[] = [];
  let fetchOk = true;
  try {
    const url = `${base}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=100`;
    const data = (await gh.get(url)).data as { workflow_runs: Record<string, unknown>[] };
    runs = data.workflow_runs.map((r) => ({
      id: Number(r.id),
      workflowPath: String(r.path).replace(/@.*$/, ""),
      branch: String(r.head_branch),
      status: String(r.status),
      conclusion: r.conclusion === null ? null : String(r.conclusion),
      createdAt: String(r.created_at),
      url: String(r.html_url),
    }));
  } catch {
    fetchOk = false;
  }
  const ci = computeCiState({
    configured: repo.ciWorkflows,
    runs,
    defaultBranch: branch,
    now: options.now.toISOString(),
    staleAfterDays: options.staleAfterDays,
    fetchOk,
  });
  return { commitsInWindow, ci };
}

/** The compiler's daily input for one repo of a hall. */
export function scoreContext(
  hall: { key: { tonic: ScoreContext["key"]["tonic"] }; bpm: number },
  daily: Daily,
): ScoreContext {
  return {
    key: { tonic: hall.key.tonic, mode: "minor" },
    bpm: hall.bpm,
    commitsInWindow: daily.commitsInWindow,
    ci: { state: daily.ci.state, consecutiveFailures: daily.ci.consecutiveFailures ?? 0 },
  };
}
