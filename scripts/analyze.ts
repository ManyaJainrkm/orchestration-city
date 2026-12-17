/**
 * Resolves the city's repos (config plus discovery, D36), writes the resolved config for the
 * later steps, then runs the analyzer on every included repo and reports, per repo, how many
 * files were analyzed, failed (by reason) and skipped (by reason).
 *
 * Usage: REPO_READ_TOKEN=... pnpm analyze:repos
 * IR files go to .cache/ir/ (generated data is never committed). Commit emails stay in memory.
 * Repos are bare clones: nothing is checked out, installed or run.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeRepo,
  classifyPath,
  needsContent,
  type FilterOptions,
  type RepoFile,
} from "@orchestration-city/analyzer";
import {
  github,
  loadPinnedParsers,
  ownerLines,
  parseNextLink,
  parserVersion,
  resolveConfig,
} from "@orchestration-city/pipeline";
import { CodebaseIR, type RepoConfig } from "@orchestration-city/schema";
import { readConfig, writeResolved } from "./resolved.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CACHE = join(ROOT, ".cache");
const token = process.env.REPO_READ_TOKEN;
if (!token) {
  console.error("REPO_READ_TOKEN is not set. Use a read-only GitHub token.");
  process.exit(1);
}
const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" };

function git(dir: string, args: string[]): Buffer {
  return execFileSync("git", ["-C", dir, ...args], { env, maxBuffer: 256 * 1024 * 1024 });
}

/** A bare clone of the default branch, fetched fresh. Returns the folder and the head commit. */
function cloneBare(repo: RepoConfig): { dir: string; sha: string } {
  const dir = join(CACHE, "repos", `${repo.owner}__${repo.name}.git`);
  mkdirSync(join(CACHE, "repos"), { recursive: true });
  if (!existsSync(dir)) {
    const url = `https://github.com/${repo.owner}/${repo.name}.git`;
    execFileSync("git", ["clone", "--quiet", "--bare", "--single-branch", url, dir], { env });
  }
  const branch = git(dir, ["symbolic-ref", "--short", "HEAD"]).toString().trim();
  git(dir, ["fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/heads/${branch}`]);
  return { dir, sha: git(dir, ["rev-parse", branch]).toString().trim() };
}

/** Every file at the commit, with its size; bytes only for files the analyzer reads. */
function readTree(dir: string, sha: string, options: FilterOptions): RepoFile[] {
  const out: RepoFile[] = [];
  const listing = git(dir, ["ls-tree", "-r", "-l", "-z", sha]).toString("utf8");
  for (const row of listing.split("\0")) {
    const m = /^\d+ (\w+) ([0-9a-f]+) +(-|\d+)\t(.+)$/s.exec(row);
    if (!m || m[1] !== "blob") continue; // submodules ("commit") are not files of this repo
    const path = m[4] as string;
    const size = m[3] === "-" ? 0 : Number(m[3]);
    const file: RepoFile = { path, size };
    if (needsContent(path, size, options))
      file.bytes = new Uint8Array(git(dir, ["cat-file", "blob", m[2] as string]));
    out.push(file);
  }
  return out;
}

/** fetch with retries for network errors and 5xx responses (3 tries, growing delay). */
async function fetchRetry(url: string, init: RequestInit): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status < 500 || attempt === 3) return res;
    } catch (err) {
      if (attempt === 3) throw err;
    }
    await new Promise((r) => setTimeout(r, 1000 * attempt));
  }
}

/** Commit emails GitHub links to the owner's login in this repo (D10). Memory only. */
async function ownerEmails(repo: RepoConfig, login: string): Promise<Set<string>> {
  const emails = new Set<string>();
  let url: string | null =
    `https://api.github.com/repos/${repo.owner}/${repo.name}/commits?author=${login}&per_page=100`;
  for (let page = 0; url && page < 20; page++) {
    const res = await fetchRetry(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "orchestration-city-analyze",
      },
    });
    if (!res.ok) throw new Error(`commits by owner -> ${res.status}`);
    for (const c of (await res.json()) as { commit: { author: { email: string } } }[]) {
      emails.add(c.commit.author.email.toLowerCase());
    }
    url = parseNextLink(res.headers.get("link"));
  }
  return emails;
}

function count<T extends string>(items: T[]): string {
  const m = new Map<string, number>();
  for (const i of items) m.set(i, (m.get(i) ?? 0) + 1);
  return (
    [...m]
      .sort()
      .map(([k, v]) => `${k} ${v}`)
      .join(", ") || "none"
  );
}

async function main() {
  const { config: cfg, report: found } = await resolveConfig(
    github(token ?? "", "orchestration-city-analyze"),
    readConfig(),
    new Date(),
  );
  mkdirSync(join(CACHE, "ir"), { recursive: true });
  writeResolved(cfg);
  const parsers = await loadPinnedParsers();
  const report: string[] = [...found, "", `parser version ${parserVersion()}`, ""];

  for (const repo of cfg.halls.flatMap((h) => h.repos).filter((r) => r.included)) {
    const label = `${repo.owner}/${repo.name}`;
    try {
      const { dir, sha } = cloneBare(repo);
      const filterOptions: FilterOptions = repo.sourceFolders
        ? { sourceFolders: repo.sourceFolders }
        : {};
      const files = readTree(dir, sha, filterOptions);
      const mine = await ownerEmails(repo, cfg.ownerLogin);
      const owned = new Map<string, Set<number>>();
      let blameFailures = 0;
      for (const f of files) {
        if (!f.bytes || !classifyPath(f.path, f.size, filterOptions).analyze) continue;
        try {
          const porcelain = git(dir, [
            "blame",
            "-w",
            "-M",
            "-C",
            "--line-porcelain",
            sha,
            "--",
            f.path,
          ]);
          owned.set(f.path, ownerLines(porcelain.toString("utf8"), mine));
        } catch {
          blameFailures += 1;
        }
      }
      const ir = CodebaseIR.parse(
        analyzeRepo({
          repo: { owner: repo.owner, name: repo.name, commit: sha },
          files,
          parsers,
          isOwnerLine: (path, line) => owned.get(path)?.has(line) ?? false,
          ...(repo.template ? { template: repo.template } : {}),
          ...(repo.sourceFolders ? { sourceFolders: repo.sourceFolders } : {}),
        }),
      );
      writeFileSync(
        join(CACHE, "ir", `${repo.owner}__${repo.name}.json`),
        JSON.stringify(ir) + "\n",
      );

      const analyzed = ir.files.filter((f) => f.status === "analyzed");
      const failed = ir.files.flatMap((f) => (f.status === "failed" ? [f] : []));
      const skipped = ir.files.flatMap((f) => (f.status === "skipped" ? [f.reason] : []));
      const symbols = ir.symbols.filter((s) => s.kind === "function" || s.kind === "method");
      const ownerLinesTotal = ir.symbols.reduce((n, s) => n + s.authorship.ownerLines, 0);
      const linesTotal = ir.symbols.reduce((n, s) => n + s.metrics.lines, 0);
      report.push(
        `${label} @ ${sha.slice(0, 7)}`,
        `  files ${ir.files.length}: analyzed ${analyzed.length}, failed ${failed.length}, skipped ${skipped.length}`,
        `  unsupported (skipped as unsupported-language) ${skipped.filter((r) => r === "unsupported-language").length}`,
        `  failed by reason: ${count(failed.map((f) => f.reason))}`,
        ...failed.map((f) => `    ${f.reason}: ${f.path}`),
        `  skipped by reason: ${count(skipped)}`,
        `  functions and methods ${symbols.length}, edges ${ir.calls.length} (resolved ${ir.calls.filter((c) => c.kind === "resolved").length}, inferred ${ir.calls.filter((c) => c.kind === "inferred").length}), entry points ${ir.entryPoints.length}`,
        `  owner lines ${ownerLinesTotal} of ${linesTotal}; blame failures ${blameFailures}`,
        "",
      );
    } catch (err) {
      // One repo failing is reported; it never stops the others.
      report.push(`${label}: FAILED ${String(err)}`, "");
    }
  }
  console.log(report.join("\n"));
}

await main();
