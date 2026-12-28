/**
 * Read-only GitHub REST calls the pipeline needs each day: commits in the activity window
 * and workflow runs. Network only; the rules that read the results are pure functions.
 */
import { computeCiState, workflowRuns, type CiResult, type WorkflowRun } from "./ci-state.ts";
import { parseNextLink } from "./audit.ts";
import { brokenBranches, FAILING_DAYS, incidentsIn } from "./incidents.ts";
import type { Incident, ScoreContext } from "@orchestration-city/schema";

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
  /** The failures in GitHub's run history that count (incidents.ts), newest first. */
  incidents: Incident[];
}

/** Pages of a hundred runs read back for the record of incidents. */
const RUN_PAGES = 5;
/** Of the owner's other branches with a failure, how many are looked at. */
const SIDE_BRANCHES = 5;

/** Commits on the default branch in the window, the CI state (PLAN 4.6) and its incidents. */
export async function fetchDaily(
  gh: GitHub,
  repo: { owner: string; name: string; ciWorkflows: readonly string[] },
  options: {
    now: Date;
    windowDays: number;
    staleAfterDays: number;
    /** Whose city it is, to look back on their other branches too. */
    login?: string;
    failingDays?: number;
  },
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
  const runs: WorkflowRun[] = [];
  let fetchOk = true;
  try {
    let url: string | null =
      `${base}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=100`;
    for (let page = 0; url && page < RUN_PAGES; page++) {
      const answer = await gh.get(url);
      runs.push(...workflowRuns(answer.data));
      url = answer.next;
    }
  } catch {
    fetchOk = runs.length > 0;
  }
  const login = options.login ?? "";
  if (login)
    try {
      const mine = `${base}/actions/runs?actor=${encodeURIComponent(login)}&status=failure&per_page=100`;
      const failures = workflowRuns((await gh.get(mine)).data);
      for (const side of brokenBranches(failures, {
        login,
        defaultBranch: branch,
        most: SIDE_BRANCHES,
      })) {
        const url = `${base}/actions/runs?branch=${encodeURIComponent(side)}&per_page=100`;
        runs.push(...workflowRuns((await gh.get(url)).data));
      }
    } catch {
      // Without them the record holds the default branch's failures only.
    }
  const about = {
    login,
    configured: repo.ciWorkflows,
    runs,
    defaultBranch: branch,
    now: options.now.toISOString(),
  };
  const ci = computeCiState({ ...about, staleAfterDays: options.staleAfterDays, fetchOk });
  const failingDays = options.failingDays ?? FAILING_DAYS;
  return { commitsInWindow, ci, incidents: incidentsIn({ ...about, repo, failingDays }) };
}

/** The compiler's daily input for one repo. */
export function scoreContext(daily: Daily): ScoreContext {
  return {
    commitsInWindow: daily.commitsInWindow,
    ci: { state: daily.ci.state, consecutiveFailures: daily.ci.consecutiveFailures ?? 0 },
  };
}

/** What GitHub states about a repo shown without analysis (checklist 3). */
export interface NoteFacts {
  description: string | null;
  /** Largest first. */
  languages: string[];
  /** For a fork, the repo it was forked from. */
  upstream: { owner: string; name: string } | null;
  /** The owner's commits on the default branch, newest first. */
  ownerCommits: { commit: string; at: string }[];
  /** For a fork, the owner's commits on its other branches, newest first (D50). */
  branchCommits: { commit: string; at: string }[];
  /** For a fork, the owner's pull requests merged inside it, newest first. */
  pulls: { number: number; title: string; mergedAt: string }[];
  allCommits: number;
  ci: CiResult;
}

/**
 * The facts for a Conservatoire room or a bandstand fork: its description and languages as
 * GitHub gives them, the owner's commits on the default branch (hash and date, never the
 * message), every commit counted, and CI found by the D36 rule.
 */
export async function fetchNote(
  gh: GitHub,
  repo: { owner: string; name: string },
  login: string,
  options: { now: Date; windowDays: number; staleAfterDays: number; ciWorkflows: string[] },
): Promise<NoteFacts> {
  const base = `https://api.github.com/repos/${repo.owner}/${repo.name}`;
  const info = (await gh.get(base)).data as {
    description: string | null;
    default_branch: string;
    parent?: { name: string; owner: { login: string } };
  };
  const bytes = (await gh.get(`${base}/languages`)).data as Record<string, number>;
  const languages = Object.entries(bytes)
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([name]) => name);
  const commits = async (author: string | null) => {
    const out: { commit: string; at: string }[] = [];
    const who = author ? `&author=${encodeURIComponent(author)}` : "";
    let url: string | null = `${base}/commits?sha=${info.default_branch}${who}&per_page=100`;
    for (; url;) {
      const page = await gh.get(url);
      for (const c of page.data as { sha: string; commit: { author: { date: string } } }[])
        out.push({ commit: c.sha, at: c.commit.author.date });
      url = page.next;
    }
    return out;
  };
  const ownerCommits = await commits(login);
  const allCommits = (await commits(null)).length;
  const parent = info.parent ? { owner: info.parent.owner.login, name: info.parent.name } : null;
  const work = parent
    ? await forkWork(gh, repo, parent, login, info.default_branch)
    : { branchCommits: [], pulls: [] };
  const { ci } = await fetchDaily(gh, { ...repo, ciWorkflows: options.ciWorkflows }, options);
  const description = info.description?.trim() ?? "";
  return {
    description: description === "" ? null : description,
    languages,
    upstream: parent,
    ownerCommits,
    ...work,
    allCommits,
    ci,
  };
}

/** At most this many branches of a fork are searched for the owner's commits. */
const MOST_BRANCHES = 30;

/**
 * The owner's work in a fork that is not on its default branch (D50). Large projects take
 * changes on version branches, so a fork's default branch can hold none of them. Searched:
 * the branches the upstream does not have, and those the owner's own pull requests were
 * merged into. Merge commits are left out: the commits they merge are already counted.
 */
export async function forkWork(
  gh: GitHub,
  fork: { owner: string; name: string },
  upstream: { owner: string; name: string },
  login: string,
  defaultBranch: string,
): Promise<Pick<NoteFacts, "branchCommits" | "pulls">> {
  const all = async (url: string) => {
    const out: unknown[] = [];
    for (let next: string | null = url; next;) {
      const page = await gh.get(next);
      out.push(...(page.data as unknown[]));
      next = page.next;
    }
    return out;
  };
  const at = (r: { owner: string; name: string }) =>
    `https://api.github.com/repos/${r.owner}/${r.name}`;
  const branches = async (r: { owner: string; name: string }) =>
    ((await all(`${at(r)}/branches?per_page=100`)) as { name: string }[]).map((b) => b.name);

  const mine = (
    (await all(`${at(fork)}/pulls?state=closed&per_page=100`)) as {
      number: number;
      title: string;
      merged_at: string | null;
      user: { login: string } | null;
      base: { ref: string };
    }[]
  ).filter((p) => p.merged_at !== null && p.user?.login.toLowerCase() === login.toLowerCase());
  const theirs = new Set(await branches(upstream));
  const added = (await branches(fork)).filter((b) => !theirs.has(b));
  const search = [...new Set([...mine.map((p) => p.base.ref), ...added])]
    .filter((b) => b !== defaultBranch)
    .slice(0, MOST_BRANCHES);

  const found = new Map<string, string>();
  for (const branch of search) {
    const url = `${at(fork)}/commits?sha=${encodeURIComponent(branch)}&author=${encodeURIComponent(login)}&per_page=100`;
    const commits = (await gh.get(url)).data as {
      sha: string;
      commit: { author: { date: string } };
      parents: unknown[];
    }[];
    for (const c of commits) if (c.parents.length < 2) found.set(c.sha, c.commit.author.date);
  }
  const newest = (a: { at: string }, b: { at: string }) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  return {
    branchCommits: [...found].map(([commit, at]) => ({ commit, at })).sort(newest),
    pulls: mine
      .map((p) => ({ number: p.number, title: p.title, mergedAt: p.merged_at ?? "" }))
      .sort((a, b) => (a.mergedAt < b.mergedAt ? 1 : -1)),
  };
}
