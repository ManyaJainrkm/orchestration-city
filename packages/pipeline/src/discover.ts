/**
 * Finding the owner's repos each run (D36). The rules are pure functions; resolveConfig is
 * the only part that reads the network. Its result is the config with every repo named and
 * every repo's CI workflows filled in, which the later pipeline steps read unchanged.
 */
import type { CityConfig, ForgottenRepo, HallConfig, RepoConfig } from "@orchestration-city/schema";
import { isCiWorkflow } from "./ci-workflow.ts";
import { forgottenIn } from "./forgotten.ts";
import type { GitHub } from "./github.ts";

/** A public repo of the owner, as GitHub's repo list describes it. */
export interface FoundRepo {
  name: string;
  fork: boolean;
  archived: boolean;
  private: boolean;
  /** GitHub's primary language, by bytes. null for an empty repo. */
  language: string | null;
  /** Kilobytes. 0 for an empty repo. */
  size: number;
  createdAt: string;
  topics: string[];
}

/** A repo whose CI workflows are known: named in config, or detected (D36). */
export type ResolvedRepo = Omit<RepoConfig, "ciWorkflows"> & { ciWorkflows: string[] };
export type ResolvedHall = Omit<HallConfig, "repos"> & { repos: ResolvedRepo[] };
/** A repo shown from GitHub facts alone: a Conservatoire room or a fork on the bandstand. */
export interface Room {
  owner: string;
  name: string;
  place: "conservatoire" | "bandstand";
}
export type ResolvedConfig = Omit<CityConfig, "halls"> & { halls: ResolvedHall[]; rooms: Room[] };

/** The config as it stands, with no CI where none is named: for offline work only. */
export function asResolved(cfg: CityConfig): ResolvedConfig {
  return {
    ...cfg,
    halls: cfg.halls.map((h) => ({
      ...h,
      repos: h.repos.map((r) => ({ ...r, ciWorkflows: r.ciWorkflows ?? [] })),
    })),
    rooms: [],
  };
}

export type SkipReason =
  | "named in config"
  | "excluded"
  | "fork"
  | "archived"
  | "private"
  | "empty"
  | "language"
  | "too new";

type Discover = NonNullable<CityConfig["discover"]>;

const key = (owner: string, name: string) => `${owner}/${name}`.toLowerCase();

/** Why a found repo stays out of the city, or null when it joins. First reason wins. */
export function skipReason(
  repo: FoundRepo,
  rules: Discover,
  named: ReadonlySet<string>,
  owner: string,
  now: Date,
): SkipReason | null {
  if (named.has(key(owner, repo.name))) return "named in config";
  if (rules.exclude.some((n) => n.toLowerCase() === repo.name.toLowerCase())) return "excluded";
  if (repo.fork) return "fork";
  if (repo.archived) return "archived";
  if (repo.private) return "private";
  if (repo.size === 0 || repo.language === null) return "empty";
  if (!rules.languages.includes(repo.language)) return "language";
  const ageDays = (now.getTime() - new Date(repo.createdAt).getTime()) / 86_400_000;
  if (ageDays < rules.minAgeDays) return "too new";
  return null;
}

/**
 * Where a repo that is not a hall goes (checklist 3): an own repo the analyzer cannot read
 * becomes a Conservatoire room, a fork goes to the bandstand. Whether the owner has commits
 * in it is checked later, from its commits; a room without them is dropped then. Hidden,
 * archived, private, empty and too-new repos go nowhere.
 */
export function roomFor(
  repo: FoundRepo,
  skip: SkipReason | null,
  rules: Discover,
  now: Date,
): Room["place"] | null {
  const ageDays = (now.getTime() - new Date(repo.createdAt).getTime()) / 86_400_000;
  if (ageDays < rules.minAgeDays) return null;
  if (skip === "fork" && !repo.archived && !repo.private && repo.size > 0) return "bandstand";
  if (skip === "language") return "conservatoire";
  const demoted = rules.conservatoire ?? [];
  if (skip === null && demoted.some((n) => n.toLowerCase() === repo.name.toLowerCase()))
    return "conservatoire";
  return null;
}

/** The first hall listing one of the repo's topics, else the default hall. */
export function hallFor(topics: readonly string[], halls: readonly HallConfig[], fallback: string) {
  return halls.find((h) => h.topics?.some((t) => topics.includes(t)))?.id ?? fallback;
}

/** "team" when anyone but the owner (bots aside) has commits in the repo. */
export function ownershipFrom(
  contributors: readonly { login: string; type: string }[],
  owner: string,
): "own" | "team" {
  const others = contributors.filter(
    (c) => c.type === "User" && c.login.toLowerCase() !== owner.toLowerCase(),
  );
  return others.length > 0 ? "team" : "own";
}

/** Discovered repos, appended to their halls after the repos named in config. */
export function withDiscovered(
  cfg: CityConfig,
  found: readonly { repo: RepoConfig; hall: string }[],
): HallConfig[] {
  return cfg.halls.map((h) => ({
    ...h,
    repos: [...h.repos, ...found.filter((f) => f.hall === h.id).map((f) => f.repo)],
  }));
}

/** The config with some of the owner's repos under new names, wherever it names them. */
export function withRenames(cfg: CityConfig, renames: ReadonlyMap<string, string>): CityConfig {
  const owner = cfg.ownerLogin;
  const now = (o: string, name: string) => renames.get(key(o, name)) ?? name;
  const mine = (names: readonly string[]) => names.map((n) => now(owner, n));
  return {
    ...cfg,
    halls: cfg.halls.map((h) => ({
      ...h,
      repos: h.repos.map((r) => ({ ...r, name: now(r.owner, r.name) })),
    })),
    ...(cfg.discover && {
      discover: {
        ...cfg.discover,
        exclude: mine(cfg.discover.exclude),
        ...(cfg.discover.conservatoire && {
          conservatoire: mine(cfg.discover.conservatoire),
        }),
      },
    }),
    ...(cfg.live && {
      live: Object.fromEntries(
        Object.entries(cfg.live).map(([at, url]) => {
          const [o = "", name = ""] = at.split("/");
          return [`${o}/${now(o, name)}`, url];
        }),
      ),
    }),
  };
}

// ------------------------------------------------------------------ network

/**
 * The owner's repos that config still calls by an old name. GitHub forwards an old name to
 * the repo, which would otherwise be in the city twice: once as config knows it, once as new.
 */
async function findRenames(
  gh: GitHub,
  cfg: CityConfig,
  listed: readonly string[],
): Promise<Map<string, string>> {
  const owner = cfg.ownerLogin;
  const known = new Set(listed.map((n) => key(owner, n)));
  const names = [
    ...cfg.halls.flatMap((h) => h.repos.map((r) => `${r.owner}/${r.name}`)),
    ...Object.keys(cfg.live ?? {}),
  ];
  const out = new Map<string, string>();
  for (const at of new Set(names)) {
    const mine = at.toLowerCase().startsWith(`${owner.toLowerCase()}/`);
    if (!mine || known.has(at.toLowerCase())) continue;
    try {
      const { name } = (await gh.get(`https://api.github.com/repos/${at}`)).data as {
        name: string;
      };
      if (known.has(key(owner, name))) out.set(at.toLowerCase(), name);
    } catch (err) {
      // Deleted or made private: the step that needs it will say so.
      if (!String(err).includes("-> 404")) throw err;
    }
  }
  return out;
}

async function listAll<T>(gh: GitHub, url: string): Promise<T[]> {
  const out: T[] = [];
  for (let next: string | null = url; next;) {
    const page = await gh.get(next);
    out.push(...(page.data as T[]));
    next = page.next;
  }
  return out;
}

/** The owner's public repos that nobody has touched for long: one request for every hundred. */
export async function fetchForgotten(
  gh: GitHub,
  owner: string,
  playing: readonly string[],
  now: Date,
): Promise<ForgottenRepo[]> {
  const text = (v: unknown) => (typeof v === "string" && v !== "" ? v : null);
  const listed = await listAll<Record<string, unknown>>(
    gh,
    `https://api.github.com/users/${owner}/repos?type=owner&sort=created&direction=asc&per_page=100`,
  );
  const repos = listed.map((r) => ({
    owner,
    name: String(r.name),
    private: r.private !== false,
    fork: r.fork === true,
    archived: r.archived === true,
    size: Number(r.size),
    description: text(r.description),
    language: text(r.language),
    createdAt: String(r.created_at),
    pushedAt: String(r.pushed_at ?? r.created_at),
  }));
  return forgottenIn(repos, playing, now);
}

/** The repo's workflow files that count as CI, by isCiWorkflow. None when it has no folder. */
export async function detectCiWorkflows(
  gh: GitHub,
  owner: string,
  name: string,
): Promise<string[]> {
  const base = `https://api.github.com/repos/${owner}/${name}/contents/.github/workflows`;
  let files: { path: string; type: string }[];
  try {
    files = (await gh.get(base)).data as { path: string; type: string }[];
  } catch (err) {
    if (String(err).includes("-> 404")) return [];
    throw err;
  }
  const out: string[] = [];
  for (const f of files.filter((f) => f.type === "file" && /\.ya?ml$/.test(f.path))) {
    const file = (await gh.get(`https://api.github.com/repos/${owner}/${name}/contents/${f.path}`))
      .data as { content: string; encoding: string };
    const text = Buffer.from(file.content, file.encoding === "base64" ? "base64" : "utf8").toString(
      "utf8",
    );
    if (isCiWorkflow(f.path, text)) out.push(f.path);
  }
  return out.sort();
}

export interface Resolved {
  config: ResolvedConfig;
  /** One line per found repo and per detected workflow list, for the run log. */
  report: string[];
}

/**
 * The config with discovered repos added and every repo's CI workflows filled in. Repos
 * named in config keep everything they say; only a missing ciWorkflows is detected.
 */
export async function resolveConfig(gh: GitHub, written: CityConfig, now: Date): Promise<Resolved> {
  const report: string[] = [];
  const owner = written.ownerLogin;
  const found: { repo: RepoConfig; hall: string }[] = [];
  const rooms: Room[] = [];
  let cfg = written;

  if (written.discover) {
    const listed = await listAll<Record<string, unknown>>(
      gh,
      `https://api.github.com/users/${owner}/repos?type=owner&sort=created&direction=asc&per_page=100`,
    );
    const renames = await findRenames(
      gh,
      written,
      listed.map((r) => String(r.name)),
    );
    for (const [was, name] of renames)
      report.push(`renamed ${was}: now ${name}; update config/city.config.json`);
    cfg = withRenames(written, renames);
    const rules = cfg.discover ?? written.discover;
    const named = new Set(cfg.halls.flatMap((h) => h.repos.map((r) => key(r.owner, r.name))));
    for (const r of listed) {
      const repo: FoundRepo = {
        name: String(r.name),
        fork: r.fork === true,
        archived: r.archived === true,
        private: r.private === true,
        language: typeof r.language === "string" ? r.language : null,
        size: Number(r.size),
        createdAt: String(r.created_at),
        topics: Array.isArray(r.topics) ? r.topics.map(String) : [],
      };
      const skip = skipReason(repo, rules, named, owner, now);
      const room = roomFor(repo, skip, rules, now);
      if (room) {
        rooms.push({ owner, name: repo.name, place: room });
        report.push(`found ${repo.name}: ${room}${skip ? ` (${skip})` : ""}`);
        continue;
      }
      if (skip) {
        report.push(`found ${repo.name}: left out (${skip})`);
        continue;
      }
      const contributors = await listAll<{ login: string; type: string }>(
        gh,
        `https://api.github.com/repos/${owner}/${repo.name}/contributors?per_page=100`,
      );
      const hall = hallFor(repo.topics, cfg.halls, rules.defaultHall);
      const ownership = ownershipFrom(contributors, owner);
      found.push({ repo: { owner, name: repo.name, ownership, included: true }, hall });
      report.push(`found ${repo.name}: joins ${hall} as ${ownership}`);
    }
  }

  const halls: ResolvedHall[] = [];
  for (const h of withDiscovered(cfg, found)) {
    const repos: ResolvedRepo[] = [];
    for (const r of h.repos) {
      if (r.ciWorkflows || !r.included) {
        repos.push({ ...r, ciWorkflows: r.ciWorkflows ?? [] });
        continue;
      }
      const ciWorkflows = await detectCiWorkflows(gh, r.owner, r.name);
      report.push(`ci ${r.owner}/${r.name}: ${ciWorkflows.join(", ") || "none"}`);
      repos.push({ ...r, ciWorkflows });
    }
    halls.push({ ...h, repos });
  }
  return { config: { ...cfg, halls, rooms }, report };
}
