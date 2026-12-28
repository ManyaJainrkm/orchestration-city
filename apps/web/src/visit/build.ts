/**
 * Builds a city from a GitHub username, in the visitor's browser (D11, D48): one request
 * lists the account's public repos, then each repo that becomes a hall costs two or three
 * more (and up to two to look back at what failed), and its files come from GitHub's raw
 * host. Projects of other accounts that this one works in are found with two searches. One
 * repo failing never stops the city.
 */
import {
  brokenBranches,
  computeCiState,
  type CiResult,
  FAILING_DAYS,
  forgottenIn,
  incidentsIn,
  isCiWorkflow,
  siteCi,
  summonsOf,
  workflowRuns,
} from "@orchestration-city/pipeline/browser";
import {
  City,
  type Incident,
  RepoNote,
  type RepoCard,
  type RepoFiles,
  type Score,
} from "@orchestration-city/schema";
import {
  type Github,
  GithubError,
  type GithubProblem,
  type Listed,
  listRepos,
  listTeams,
  readHead,
  readRuns,
  readTree,
} from "./github.ts";
import { rawUrl } from "../lib.ts";
import { slugOf } from "../ways.ts";
import type { ReadRequest, ReadResult } from "./reader.ts";
import {
  chooseHalls,
  MOST_FORKS,
  MOST_ROOMS,
  safeAddress,
  STALE_AFTER_DAYS,
  WINDOW_DAYS,
  workflowsIn,
} from "./rules.ts";

/** Where one repo is on its way to becoming a hall. */
export interface Step {
  name: string;
  state: "waiting" | "asking" | "reading" | "hall" | "room" | "missed";
  /** Files read so far, while reading. */
  done: number;
  of: number;
}

export interface Built {
  city: City;
  /** What each hall plays, by `keyOf` its repo. */
  scores: Record<string, Score>;
  /** Every file of each hall's repo, by `keyOf` it. */
  files: Record<string, RepoFiles>;
  builtAt: string;
  /** Repos that should have been halls, and why they are not. */
  missed: { name: string; why: "limit" | "unreachable" | "unreadable" }[];
}

export interface BuildTools {
  gh: Github;
  read: (ask: ReadRequest, onProgress: (done: number, of: number) => void) => Promise<ReadResult>;
  download: (urls: readonly string[]) => Promise<(Uint8Array | null)[]>;
  /** Whether an address answers. */
  answers?: (url: string) => Promise<boolean>;
  now?: () => Date;
  onSteps?: (steps: readonly Step[], repos: readonly Listed[]) => void;
  signal?: AbortSignal;
}

/** A repo as a key: two accounts can have repos of the same name. */
export const keyOf = ({ owner, name }: Pick<Listed, "owner" | "name">) => `${owner}/${name}`;

/** With fewer of the hour's requests left than this, nobody's old branches are looked at. */
const SPARE = 20;

/** Repos asked about at once. */
const AT_ONCE = 4;

/** The account has nothing a city could show. */
export class NothingToShow extends Error {}

export async function buildCity(
  login: string,
  picked: readonly string[],
  tools: BuildTools,
): Promise<Built> {
  const { gh, signal } = tools;
  const now = tools.now?.() ?? new Date();
  const [own, teams] = await Promise.all([
    listRepos(gh, login, signal),
    // A city can do without team projects when GitHub's search is busy.
    listTeams(gh, login, signal).catch((): Listed[] => {
      signal?.throwIfAborted();
      return [];
    }),
  ]);
  const owner = own[0]?.owner ?? login;
  const repos = [...own, ...teams];
  const full = repos.filter((r) => r.size > 0);
  if (full.length === 0) throw new NothingToShow();

  const halls = chooseHalls(own, picked, teams);
  const homes = homesOf(full, tools.answers);
  const called = (r: Listed) => slugOf(owner, r);
  const steps: Step[] = halls.map((r) => ({ name: called(r), state: "waiting", done: 0, of: 0 }));
  const tell = (i: number, change: Partial<Step>) => {
    const step = steps[i];
    if (step) Object.assign(step, change);
    tools.onSteps?.(
      steps.map((s) => ({ ...s })),
      repos,
    );
  };
  tell(-1, {});

  const cards: (RepoCard | null)[] = halls.map(() => null);
  const cis = new Map<string, CiResult>();
  const past = new Map<string, Incident[]>();
  const scores: Built["scores"] = {};
  const lists: Built["files"] = {};
  const missed: Built["missed"] = [];
  let stop = false; // GitHub's hourly limit is reached: asking more would only fail

  const one = async (repo: Listed, i: number) => {
    const key = keyOf(repo);
    if (stop) {
      missed.push({ name: called(repo), why: "limit" });
      tell(i, { state: "missed" });
      return;
    }
    tell(i, { state: "asking" });
    try {
      const head = await readHead(gh, repo, owner, signal);
      const tree = await readTree(gh, repo, head.commit, signal);
      const { ci, incidents } = await ciOf(repo, owner, head.commit, tree.files, now, tools);
      cis.set(key, ci);
      past.set(key, incidents);
      const since = now.getTime() - WINDOW_DAYS * 86_400_000;
      const recent = head.dates.filter((d) => Date.parse(d) >= since).length;
      tell(i, { state: "reading" });
      const { card, score, files } = await tools.read(
        {
          owner: repo.owner,
          name: repo.name,
          commit: head.commit,
          files: tree.files,
          shared: head.others,
          description: words(repo.description, 600),
          live: (await homes).get(key) ?? null,
          commitsInWindow: recent,
          orMore: recent === 100,
          ci,
        },
        (done, of) => tell(i, { done, of }),
      );
      cards[i] = card;
      if (card && score) scores[key] = score;
      if (card && files) lists[key] = files;
      tell(i, { state: card ? "hall" : "room" });
    } catch (err) {
      signal?.throwIfAborted();
      const problem = err instanceof GithubError ? err.problem.kind : null;
      if (problem === "limit") stop = true;
      if (problem === "empty") {
        tell(i, { state: "room" });
        return;
      }
      const why = problem === "limit" || problem === "unreachable" ? problem : "unreadable";
      missed.push({ name: called(repo), why });
      tell(i, { state: "missed" });
    }
  };
  let next = 0;
  const lane = async () => {
    for (let i = next++; i < halls.length; i = next++) await one(halls[i] as Listed, i);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  signal?.throwIfAborted();

  const built = cards.filter((c) => c !== null);
  // At the limit before anything was read, a page that says so is worth more than an empty city.
  if (built.length === 0 && stop)
    throw new GithubError({ kind: "limit", resetsAt: gh.budget?.resetsAt ?? null });

  const isHall = new Set(built.map(keyOf));
  const others = full.filter((r) => !isHall.has(keyOf(r)));
  const lives = await homes;
  const note = (r: Listed) => roomFrom(r, lives.get(keyOf(r)) ?? null, cis.get(keyOf(r)));
  // The halls' failures only: La Diva needs a building to walk to.
  const record = built
    .flatMap((c) => past.get(keyOf(c)) ?? [])
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id));
  const failing = built.filter((c) => c.ci.state === "failing").map(keyOf);
  const city = City.parse({
    siteVersion: 1,
    incidents: {
      record,
      summons: summonsOf(record, { failing, excused: [] }),
      failingDays: FAILING_DAYS,
    },
    visitor: {
      login: owner,
      picked: [...picked],
      leftOut: repos.length - full.length,
    },
    halls: built.length > 0 ? [{ id: "halls", title: "Concert halls", repos: built }] : [],
    classified: [],
    conservatoire: others
      .filter((r) => !r.fork)
      .slice(0, MOST_ROOMS)
      .map(note),
    bandstand: others
      .filter((r) => r.fork)
      .slice(0, MOST_FORKS)
      .map((r) => ({ ...note(r), upstream: null, branchCommits: [], pulls: [] })),
    forgotten: forgottenIn(
      own.map((r) => ({ ...r, private: false })),
      [...isHall],
      now,
    ),
  });
  return { city, scores, files: lists, builtAt: now.toISOString(), missed };
}

/** A repo shown from GitHub's list alone, with no more requests. */
export function roomFrom(repo: Listed, live: string | null, ci?: CiResult): RepoNote {
  return {
    owner: repo.owner,
    name: repo.name,
    description: words(repo.description, 350),
    live,
    languages: repo.language ? [repo.language] : [],
    ci: ci ? siteCi(ci) : { state: "stale-unknown", reason: "not-checked" },
    ownerCommits: [],
    allCommits: null,
    pushedAt: new Date(repo.pushedAt).toISOString(),
  };
}

const words = (text: string | null, most: number) =>
  text === null ? null : text.length > most ? `${text.slice(0, most - 3).trimEnd()}...` : text;

/**
 * Each repo's live address: the one its owner gave GitHub, or else the site GitHub Pages
 * serves from it, when that answers.
 */
async function homesOf(
  repos: readonly Listed[],
  answers?: (url: string) => Promise<boolean>,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  await Promise.all(
    repos.map(async (r) => {
      const given = address(r.homepage);
      if (given) out.set(keyOf(r), given);
      if (given || !r.pages || !answers) return;
      const url = pagesUrl(r);
      if (await answers(url).catch(() => false)) out.set(keyOf(r), url);
    }),
  );
  return out;
}

/** Where GitHub Pages serves a repo's site. */
export function pagesUrl({ owner, name }: Pick<Listed, "owner" | "name">): string {
  const home = `https://${owner.toLowerCase()}.github.io/`;
  return name.toLowerCase() === `${owner.toLowerCase()}.github.io`
    ? home
    : `${home}${encodeURIComponent(name)}/`;
}

/** The project's own address when the site data can hold it. */
function address(homepage: string | null): string | null {
  const url = safeAddress(homepage);
  return url && RepoNote.shape.live.safeParse(url).success ? url : null;
}

/**
 * CI by the same rule as the site's own city (D36): workflows that run on push or pull
 * request and are not deploys. The files come from the raw host, so a repo without workflows
 * costs no request here. With them comes what went wrong before (incidents.ts): on the default
 * branch, and if nothing did there, on the account's own latest broken branch.
 */
async function ciOf(
  repo: Listed,
  login: string,
  commit: string,
  files: readonly { path: string }[],
  now: Date,
  tools: BuildTools,
): Promise<{ ci: CiResult; incidents: Incident[] }> {
  const paths = workflowsIn(files).slice(0, 12);
  const texts = await tools.download(paths.map((p) => rawUrl(repo, commit, p)));
  const decoder = new TextDecoder();
  const configured = paths.filter((path, i) => {
    const bytes = texts[i];
    return bytes ? isCiWorkflow(path, decoder.decode(bytes)) : false;
  });
  const { gh, signal } = tools;
  const ask = async (of: Parameters<typeof readRuns>[2]) =>
    workflowRuns(await readRuns(gh, repo, of, signal));
  let runs: ReturnType<typeof workflowRuns> = [];
  let fetchOk = true;
  if (paths.length > 0 || repo.pages) {
    try {
      runs = await ask({ branch: repo.branch });
    } catch (err) {
      signal?.throwIfAborted();
      if (err instanceof GithubError && err.problem.kind === "limit") throw err;
      fetchOk = false;
    }
  }
  const about = { configured, defaultBranch: repo.branch, now: now.toISOString() };
  const ci = computeCiState({ ...about, runs, staleAfterDays: STALE_AFTER_DAYS, fetchOk });
  const found = { ...about, repo, login, failingDays: FAILING_DAYS };
  let incidents = incidentsIn({ ...found, runs });
  if (incidents.length === 0 && paths.length > 0 && (gh.budget?.left ?? SPARE) >= SPARE) {
    try {
      const failures = await ask({ failedBy: login });
      const [side] = brokenBranches(failures, { login, defaultBranch: repo.branch, most: 1 });
      if (side) incidents = incidentsIn({ ...found, runs: await ask({ branch: side }) });
    } catch {
      signal?.throwIfAborted(); // Without an answer the city simply remembers less.
    }
  }
  return { ci, incidents };
}

/** What to say about a problem, in plain words. */
export function problemText(
  problem: GithubProblem,
  login: string,
): { title: string; text: string } {
  switch (problem.kind) {
    case "not-found":
      return {
        title: `GitHub has no account called ${login}`,
        text: "Check the spelling. It is the name in the address of a GitHub profile: github.com/name.",
      };
    case "limit":
      return {
        title: "GitHub needs a short break",
        text: `GitHub answers 60 questions an hour from each network without a sign-in, and this one has used them. ${
          problem.resetsAt
            ? `More are ready at ${clock(problem.resetsAt)}.`
            : "Try again in a minute."
        }`,
      };
    case "unreachable":
      return {
        title: "GitHub did not answer",
        text: "Check the connection, or whether something in the browser blocks api.github.com.",
      };
    case "empty":
      return { title: "Nothing to build with yet", text: `${login} has no public code yet.` };
    case "refused":
      return {
        title: "GitHub could not answer",
        text: `It answered with error ${String(problem.status)}. Trying again often helps.`,
      };
  }
}

const clock = (at: Date) => at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
