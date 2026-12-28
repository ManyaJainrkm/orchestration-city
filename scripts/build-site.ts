/**
 * Pipeline steps 6 to 9 for the site (PLAN 3, docs/site-data.md): for every included repo
 * with an IR, fetch its daily facts, compile its score and build its card. Writes
 *   .cache/site/data/<generationId>/city.json
 *   .cache/site/data/<generationId>/scores/<owner>__<name>.json
 *   .cache/site/data/<generationId>/files/<owner>__<name>.json
 * and then .cache/site/manifest.json, last.
 *
 * Usage: REPO_READ_TOKEN=... pnpm build:data   (after pnpm analyze:repos)
 *        pnpm build:data --offline   no network: every repo is marked stale, CI unknown and
 *                                    activity 0. For working on the site; never deployed.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalJson, compile } from "@orchestration-city/compiler";
import {
  byOwnerCommits,
  codeTotals,
  detectCiWorkflows,
  fetchDaily,
  fetchForgotten,
  fetchNote,
  forkNote,
  github,
  repoCard,
  repoFiles,
  repoNote,
  scoreContext,
  mergeIncidents,
  summonsOf,
  type Daily,
  type Room,
} from "@orchestration-city/pipeline";
import {
  City,
  CodebaseIR,
  Incidents,
  Manifest,
  type ForkNote,
  type Incident,
  type RepoCard,
  RepoFiles,
  type RepoNote,
} from "@orchestration-city/schema";
import { readConfig, readResolved } from "./resolved.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const offline = process.argv.includes("--offline");
const token = process.env.REPO_READ_TOKEN;
if (!offline && !token)
  throw new Error("REPO_READ_TOKEN is not set. Use a read-only GitHub token.");
const gh = github(token ?? "", "orchestration-city-site");
// The repos the last analysis resolved (D36), so the site lists exactly what was analyzed.
const cfg = readResolved(offline);
// Live addresses come straight from the config, so changing one needs no new analysis; the
// analysis also knows those of repos GitHub has renamed since.
const live = { ...cfg.live, ...readConfig().live };

// And so does what the owner owned in each team repo.
const { owned = {} } = readConfig();

// When La Diva comes is the owner's choice too, and needs no new analysis.
const { laDiva } = readConfig();

const now = new Date();
const head = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
  cwd: ROOT,
  encoding: "utf8",
}).trim();
const generationId = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z-${head}`;
const out = join(ROOT, ".cache/site");
const gen = join(out, "data", generationId);
for (const folder of ["scores", "files"]) mkdirSync(join(gen, folder), { recursive: true });

const halls: { id: string; title: string; repos: RepoCard[] }[] = [];
const found: Incident[] = [];
const failing: string[] = [];
// A hall needs code git blame credits to the owner; without any, the repo is a room instead.
const demoted: Room[] = [];
for (const hall of cfg.halls) {
  const repos: RepoCard[] = [];
  for (const repo of hall.repos.filter((r) => r.included)) {
    const file = `${repo.owner}__${repo.name}.json`;
    const irPath = join(ROOT, ".cache/ir", file);
    if (!existsSync(irPath))
      throw new Error(`no IR for ${repo.owner}/${repo.name}; run pnpm analyze:repos`);
    const ir = CodebaseIR.parse(JSON.parse(readFileSync(irPath, "utf8")));
    if (codeTotals(ir).ownerLines === 0) {
      demoted.push({ owner: repo.owner, name: repo.name, place: "conservatoire" });
      console.log(`${repo.owner}/${repo.name}: no code credited to the owner, a room instead`);
      continue;
    }
    const daily: Daily = offline
      ? {
          commitsInWindow: 0,
          ci: { state: "stale-unknown", reason: "fetch-failed", checkedAt: now.toISOString() },
          incidents: [],
        }
      : await fetchDaily(gh, repo, {
          now,
          windowDays: cfg.activityWindowDays,
          staleAfterDays: cfg.ciStaleAfterDays,
          failingDays: laDiva.failingDays,
          login: cfg.ownerLogin,
        });
    found.push(...daily.incidents);
    if (daily.ci.state === "failing") failing.push(`${repo.owner}/${repo.name}`);
    writeFileSync(join(gen, "scores", file), canonicalJson(compile(ir, scoreContext(daily))));
    writeFileSync(join(gen, "files", file), canonicalJson(RepoFiles.parse(repoFiles(ir))));
    const prefix = `${repo.owner}/${repo.name}/`.toLowerCase();
    repos.push(
      repoCard(
        repo,
        ir,
        { ...daily, windowDays: cfg.activityWindowDays },
        {
          summary: repo.summary ?? null,
          capabilities: (repo.capabilities ?? []).map((c) => ({
            title: c.title,
            symbols: c.symbols.map((s) => prefix + s),
          })),
          owned: owned[`${repo.owner}/${repo.name}`],
          live: live[`${repo.owner}/${repo.name}`],
        },
        offline,
      ),
    );
    console.log(
      `${repo.owner}/${repo.name}: ${daily.ci.state}, ${String(daily.commitsInWindow)} commits`,
    );
  }
  halls.push({ id: hall.id, title: hall.title, repos });
}

// The Conservatoire and the bandstand: GitHub's facts only, and only with the owner's commits.
const conservatoire: RepoNote[] = [];
const bandstand: ForkNote[] = [];
for (const room of [...cfg.rooms, ...demoted]) {
  const at = `${room.owner}/${room.name}`;
  if (offline) {
    console.log(`${at}: ${room.place}, left out offline`);
    continue;
  }
  const ciWorkflows = await detectCiWorkflows(gh, room.owner, room.name);
  const facts = await fetchNote(gh, room, cfg.ownerLogin, {
    now,
    windowDays: cfg.activityWindowDays,
    staleAfterDays: cfg.ciStaleAfterDays,
    ciWorkflows,
  });
  const fork = room.place === "bandstand" ? forkNote(room, facts, live[at]) : null;
  const note = fork ?? (room.place === "conservatoire" ? repoNote(room, facts, live[at]) : null);
  if (!note) {
    console.log(`${at}: left out, no commits of the owner's`);
    continue;
  }
  if (fork) bandstand.push(fork);
  else conservatoire.push(note);
  const elsewhere = fork ? `, ${String(fork.branchCommits.length)} on other branches` : "";
  console.log(
    `${at}: ${room.place}, ${String(note.ownerCommits.length)} of ${String(note.allCommits)} commits${elsewhere}`,
  );
}

// The record outlives GitHub's window of runs: what the last published city knew is kept.
const known = (await previousIncidents()).filter((i) =>
  halls.some((h) => h.repos.some((r) => r.owner === i.owner && r.name === i.name)),
);
const record = mergeIncidents(known, found, now.toISOString(), laDiva.failingDays);
const summons = summonsOf(record, { failing, excused: laDiva.excused });
console.log(
  `incidents: ${String(record.length)} on record (${String(known.length)} known before), ` +
    `she comes for ${summons.join(", ") || "none"}`,
);

// The Classified house: old public repos of the owner's that nobody has touched for long.
const forgotten = offline
  ? []
  : await fetchForgotten(
      gh,
      cfg.ownerLogin,
      halls.flatMap((h) => h.repos.map((r) => `${r.owner}/${r.name}`)),
      now,
    );
console.log(`forgotten: ${forgotten.map((r) => r.name).join(", ") || "none"}`);

// A line for a repo that is not a team repo in the city is a mistake in the config. A team repo
// without a line says nothing about who did what, and is named here so that one can be written.
const teams = halls.flatMap((h) => h.repos).filter((r) => r.ownership === "team");
const teamKeys = teams.map((r) => `${r.owner}/${r.name}`);
const strays = Object.keys(owned).filter((k) => !teamKeys.includes(k));
if (strays.length > 0) throw new Error(`"owned" names no team repo here: ${strays.join(", ")}`);
const untold = teams.filter((r) => r.owned === null).map((r) => `${r.owner}/${r.name}`);
if (untold.length > 0) console.log(`no "owned" line in the config for: ${untold.join(", ")}`);

const city = City.parse({
  siteVersion: 1,
  incidents: { record, summons, failingDays: laDiva.failingDays },
  halls,
  classified: cfg.classified,
  conservatoire: byOwnerCommits(conservatoire),
  bandstand: byOwnerCommits(bandstand),
  forgotten,
});
writeFileSync(join(gen, "city.json"), canonicalJson(city));
const manifest = Manifest.parse({
  siteVersion: 1,
  generationId,
  generatedAt: `${now.toISOString().slice(0, 19)}Z`,
});
writeFileSync(join(out, "manifest.json"), canonicalJson(manifest));
console.log(`site data: .cache/site/data/${generationId}/ and manifest.json`);

/**
 * The record of the city published before this one: from the live site when PREVIOUS_SITE names
 * it (the daily run starts on an empty machine), else from the last build on this one. Missing
 * or unreadable, the record starts again from GitHub's list.
 */
async function previousIncidents(): Promise<Incident[]> {
  const site = process.env.PREVIOUS_SITE;
  const read = async (path: string): Promise<unknown> => {
    if (!site) return JSON.parse(readFileSync(join(out, path), "utf8"));
    const res = await fetch(`${site}/${path}`);
    if (!res.ok) throw new Error(`GET ${path} -> ${String(res.status)}`);
    return res.json();
  };
  try {
    const { generationId: last } = Manifest.parse(await read("manifest.json"));
    const before = (await read(`data/${last}/city.json`)) as { incidents?: unknown };
    return before.incidents === undefined ? [] : Incidents.parse(before.incidents).record;
  } catch (err) {
    console.log(`no earlier record of incidents: ${String(err)}`);
    return [];
  }
}
