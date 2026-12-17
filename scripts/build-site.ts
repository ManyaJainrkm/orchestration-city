/**
 * Pipeline steps 6 to 9 for the site (PLAN 3, docs/site-data.md): for every included repo
 * with an IR, fetch its daily facts, compile its score and build its card. Writes
 *   .cache/site/data/<generationId>/city.json
 *   .cache/site/data/<generationId>/scores/<owner>__<name>.json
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
  fetchDaily,
  github,
  repoCard,
  scoreContext,
  type Daily,
} from "@orchestration-city/pipeline";
import { City, CodebaseIR, Manifest, type RepoCard } from "@orchestration-city/schema";
import { readResolved } from "./resolved.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const offline = process.argv.includes("--offline");
const token = process.env.REPO_READ_TOKEN;
if (!offline && !token)
  throw new Error("REPO_READ_TOKEN is not set. Use a read-only GitHub token.");
const gh = github(token ?? "", "orchestration-city-site");
// The repos the last analysis resolved (D36), so the site lists exactly what was analyzed.
const cfg = readResolved(offline);

const now = new Date();
const head = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
  cwd: ROOT,
  encoding: "utf8",
}).trim();
const generationId = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z-${head}`;
const out = join(ROOT, ".cache/site");
const gen = join(out, "data", generationId);
mkdirSync(join(gen, "scores"), { recursive: true });

const halls: { id: string; title: string; repos: RepoCard[] }[] = [];
for (const hall of cfg.halls) {
  const repos: RepoCard[] = [];
  for (const repo of hall.repos.filter((r) => r.included)) {
    const file = `${repo.owner}__${repo.name}.json`;
    const irPath = join(ROOT, ".cache/ir", file);
    if (!existsSync(irPath))
      throw new Error(`no IR for ${repo.owner}/${repo.name}; run pnpm analyze:repos`);
    const ir = CodebaseIR.parse(JSON.parse(readFileSync(irPath, "utf8")));
    const daily: Daily = offline
      ? {
          commitsInWindow: 0,
          ci: { state: "stale-unknown", reason: "fetch-failed", checkedAt: now.toISOString() },
        }
      : await fetchDaily(gh, repo, {
          now,
          windowDays: cfg.activityWindowDays,
          staleAfterDays: cfg.ciStaleAfterDays,
        });
    writeFileSync(join(gen, "scores", file), canonicalJson(compile(ir, scoreContext(hall, daily))));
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

const city = City.parse({ siteVersion: 1, halls, classified: cfg.classified });
writeFileSync(join(gen, "city.json"), canonicalJson(city));
const manifest = Manifest.parse({
  siteVersion: 1,
  generationId,
  generatedAt: `${now.toISOString().slice(0, 19)}Z`,
});
writeFileSync(join(out, "manifest.json"), canonicalJson(manifest));
console.log(`site data: .cache/site/data/${generationId}/ and manifest.json`);
