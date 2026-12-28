/**
 * GitHub, asked from the visitor's own browser with no token (D11). GitHub gives every
 * network 60 such requests an hour, so each one is counted, and its answer is kept for the
 * rest of the visit. Nothing here reaches a server of ours.
 */

/** What is left of the hour's requests, as GitHub last said. */
export interface Budget {
  left: number;
  limit: number;
  /** When GitHub starts a new hour. */
  resetsAt: Date;
}

export type GithubProblem =
  /** The hour's requests are used up. */
  | { kind: "limit"; resetsAt: Date | null }
  | { kind: "not-found" }
  /** A repo with no commits yet. */
  | { kind: "empty" }
  /** No answer: offline, or something blocks the address. */
  | { kind: "unreachable" }
  | { kind: "refused"; status: number };

export class GithubError extends Error {
  readonly problem: GithubProblem;
  constructor(problem: GithubProblem) {
    super(`GitHub: ${problem.kind}`);
    this.problem = problem;
  }
}

/** Where answers are kept between pages: the tab's own storage, gone when it closes. */
export interface Shelf {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const API = "https://api.github.com";
const FRESH_MS = 60 * 60 * 1000;
const MOST_KEPT = 400_000;

export class Github {
  budget: Budget | null = null;
  readonly #fetch: typeof fetch;
  readonly #shelf: Shelf | null;
  readonly #now: () => number;
  #heard: (() => void) | null = null;

  constructor(options: { fetch?: typeof fetch; shelf?: Shelf | null; now?: () => number } = {}) {
    this.#fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
    this.#shelf = options.shelf ?? null;
    this.#now = options.now ?? Date.now;
  }

  /** Called whenever the budget changes. */
  onBudget(heard: (() => void) | null): void {
    this.#heard = heard;
  }

  /**
   * One request. `keep` picks the few fields the city needs, and only those are kept.
   * An answer from the last hour is used again without asking.
   */
  async get<T>(path: string, keep: (data: unknown) => T, signal?: AbortSignal): Promise<T> {
    const key = `github ${path}`;
    const kept = this.#kept<T>(key);
    if (kept !== undefined) return kept;
    let res: Response;
    try {
      res = await this.#fetch(`${API}${path}`, {
        headers: { Accept: "application/vnd.github+json" },
        ...(signal ? { signal } : {}),
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new GithubError({ kind: "unreachable" });
    }
    this.#count(res);
    if (!res.ok) throw new GithubError(this.#problem(res));
    const value = keep(await res.json());
    try {
      const text = JSON.stringify({ at: this.#now(), value });
      // The file list of a very large repo would push everything else off the shelf.
      if (text.length < MOST_KEPT) this.#shelf?.setItem(key, text);
    } catch {
      // The tab's storage is full: the answer is simply asked for again next time.
    }
    return value;
  }

  #kept<T>(key: string): T | undefined {
    try {
      const text = this.#shelf?.getItem(key);
      if (!text) return undefined;
      const { at, value } = JSON.parse(text) as { at: number; value: T };
      return this.#now() - at < FRESH_MS ? value : undefined;
    } catch {
      return undefined;
    }
  }

  #count(res: Response): void {
    // Searches have an allowance of their own, ten a minute: it says nothing about the hour.
    if (res.headers.get("x-ratelimit-resource") === "search") return;
    const number = (name: string) => {
      const text = res.headers.get(name);
      return text === null || text === "" ? NaN : Number(text);
    };
    const [left, limit, reset] = [
      number("x-ratelimit-remaining"),
      number("x-ratelimit-limit"),
      number("x-ratelimit-reset"),
    ];
    if (![left, limit, reset].every(Number.isFinite)) return;
    this.budget = { left, limit, resetsAt: new Date(reset * 1000) };
    this.#heard?.();
  }

  #problem(res: Response): GithubProblem {
    if (res.status === 404) return { kind: "not-found" };
    if (res.status === 409) return { kind: "empty" };
    // GitHub answers 403 or 429 both at the hourly limit and when asked too quickly.
    if (res.status === 403 || res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      if (this.budget?.left === 0) return { kind: "limit", resetsAt: this.budget.resetsAt };
      if (wait > 0) return { kind: "limit", resetsAt: new Date(this.#now() + wait * 1000) };
      if (res.status === 429) return { kind: "limit", resetsAt: null };
    }
    return { kind: "refused", status: res.status };
  }
}

// ---------------------------------------------------------------- the questions asked

/** A public repo, as GitHub's list describes it. */
export interface Listed {
  owner: string;
  name: string;
  fork: boolean;
  archived: boolean;
  /** Kilobytes. 0 for an empty repo. */
  size: number;
  stars: number;
  description: string | null;
  /** GitHub's main language, by bytes. */
  language: string | null;
  branch: string;
  /** The project's own address, if its owner gave GitHub one. */
  homepage: string | null;
  /** Whether GitHub Pages serves a site from it. */
  pages: boolean;
  createdAt: string;
  pushedAt: string;
}

const text = (v: unknown) => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** An account's public repos, most recently pushed first: one request, the first 100. */
export const listRepos = (gh: Github, login: string, signal?: AbortSignal): Promise<Listed[]> =>
  gh.get(
    `/users/${encodeURIComponent(login)}/repos?type=owner&sort=pushed&per_page=100`,
    (data) => (data as Record<string, unknown>[]).map(listed),
    signal,
  );

const listed = (r: Record<string, unknown>): Listed => ({
  owner: (r.owner as { login: string }).login,
  name: String(r.name),
  fork: r.fork === true,
  archived: r.archived === true,
  size: Number(r.size),
  stars: Number(r.stargazers_count ?? 0),
  description: text(r.description),
  language: text(r.language),
  branch: String(r.default_branch),
  homepage: text(r.homepage),
  pages: r.has_pages === true,
  createdAt: String(r.created_at),
  pushedAt: String(r.pushed_at ?? r.created_at),
});

/** Fewer commits than this in someone else's repo is a visit, not a project. */
const TEAM_COMMITS = 4;
/** The most team projects a city takes in, and how many repos are looked at to find them. */
export const MOST_TEAMS = 3;
const TEAMS_ASKED = 8;
const DAY_MS = 86_400_000;

/**
 * The public repos of other accounts that this one works in, most of its commits first: from
 * GitHub's commit search, which reads default branches and leaves forks out. A copy of the
 * account's own work, uploaded by somebody else, holds the same commits, but they are older
 * than the copy: only commits made since a repo was opened count (to a day, as the first ones
 * are often made just before). Two searches, which GitHub does not count among the hour's
 * requests.
 */
export async function listTeams(
  gh: Github,
  login: string,
  signal?: AbortSignal,
): Promise<Listed[]> {
  const who = encodeURIComponent(login);
  const when = await gh.get(
    `/search/commits?q=author:${who}+-user:${who}&sort=author-date&per_page=100`,
    (data) => {
      const { items } = data as {
        items: {
          repository: { full_name: string; fork: boolean };
          commit: { author: { date: string } };
        }[];
      };
      const out: Record<string, number[]> = {};
      for (const { repository: r, commit } of items)
        if (!r.fork) (out[r.full_name] ??= []).push(Date.parse(commit.author.date));
      return out;
    },
    signal,
  );
  const asked = Object.entries(when)
    .filter(([, dates]) => dates.length >= TEAM_COMMITS)
    .sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1))
    .slice(0, TEAMS_ASKED)
    .map(([name]) => `repo:${name}`);
  if (asked.length === 0) return [];
  const found = await gh.get(
    `/search/repositories?q=${asked.join("+")}&per_page=${String(TEAMS_ASKED)}`,
    (data) =>
      (data as { items: Record<string, unknown>[] }).items.map((r) => ({
        repo: listed(r),
        opened: Date.parse(String(r.created_at)),
      })),
    signal,
  );
  return found
    .map(({ repo, opened }) => {
      const dates = when[`${repo.owner}/${repo.name}`] ?? [];
      return { repo, commits: dates.filter((d) => d > opened - DAY_MS).length };
    })
    .filter((t) => t.commits >= TEAM_COMMITS)
    .sort((a, b) => b.commits - a.commits || (a.repo.name < b.repo.name ? -1 : 1))
    .slice(0, MOST_TEAMS)
    .map((t) => t.repo);
}

export interface Head {
  /** The newest commit on the default branch. */
  commit: string;
  /** When each of the latest commits was made, newest first, at most 100. */
  dates: string[];
  /** Whether people other than the city's account made any of them. Bots are not people. */
  others: boolean;
}

const base = (r: Pick<Listed, "owner" | "name">) =>
  `/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`;

/** The latest commits on the default branch: one request. */
export const readHead = (
  gh: Github,
  repo: Listed,
  login: string,
  signal?: AbortSignal,
): Promise<Head> =>
  gh.get(
    `${base(repo)}/commits?sha=${encodeURIComponent(repo.branch)}&per_page=100`,
    (data) => {
      const commits = data as {
        sha: string;
        commit: { committer: { date: string } | null };
        author: { login?: string; type?: string } | null;
      }[];
      const [first] = commits;
      if (!first) throw new GithubError({ kind: "empty" });
      return {
        commit: first.sha,
        dates: commits.flatMap((c) => (c.commit.committer ? [c.commit.committer.date] : [])),
        others: commits.some(
          (c) =>
            c.author?.type === "User" &&
            c.author.login !== undefined &&
            c.author.login.toLowerCase() !== login.toLowerCase(),
        ),
      };
    },
    signal,
  );

export interface Tree {
  /** GitHub lists at most about 100,000 files; past that some are missing. */
  cut: boolean;
  files: { path: string; size: number }[];
}

/** Every file at a commit: one request. */
export const readTree = (
  gh: Pick<Github, "get">,
  repo: Pick<Listed, "owner" | "name">,
  commit: string,
  signal?: AbortSignal,
): Promise<Tree> =>
  gh.get(
    `${base(repo)}/git/trees/${commit}?recursive=1`,
    (data) => {
      const { tree, truncated } = data as {
        tree: { path: string; type: string; size?: number }[];
        truncated: boolean;
      };
      return {
        cut: truncated,
        files: tree.flatMap((e) =>
          e.type === "blob" ? [{ path: e.path, size: e.size ?? 0 }] : [],
        ),
      };
    },
    signal,
  );

/** The latest hundred workflow runs, of a branch, a commit or one account's failures: one request. */
export const readRuns = (
  gh: Github,
  repo: Pick<Listed, "owner" | "name">,
  of: { branch: string } | { commit: string } | { failedBy: string },
  signal?: AbortSignal,
): Promise<unknown> =>
  gh.get(
    `${base(repo)}/actions/runs?${
      "branch" in of
        ? `branch=${encodeURIComponent(of.branch)}`
        : "commit" in of
          ? `head_sha=${encodeURIComponent(of.commit)}`
          : `actor=${encodeURIComponent(of.failedBy)}&status=failure`
    }&per_page=100`,
    (data) => {
      const { workflow_runs } = data as { workflow_runs: Record<string, unknown>[] };
      const wanted = [
        "id",
        "path",
        "head_branch",
        "head_sha",
        "event",
        "status",
        "conclusion",
        "created_at",
        "html_url",
      ];
      return {
        // Of the person and the repo behind a run, only the names.
        workflow_runs: workflow_runs.map((r) => ({
          ...Object.fromEntries(wanted.map((k) => [k, r[k] ?? null])),
          actor: { login: (r.actor as { login?: string } | null)?.login },
          head_repository: {
            full_name: (r.head_repository as { full_name?: string } | null)?.full_name,
          },
        })),
      };
    },
    signal,
  );
