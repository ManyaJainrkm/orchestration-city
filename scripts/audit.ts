/**
 * Day 1 repo audit. For every repo in config/city.config.json: visibility, languages, analyzable
 * files after filtering, tests, test frameworks, workflows, CI state, 30-day activity, the owner's
 * share of current lines (git blame), and for candidate repos whether their JavaScript is meaningful.
 *
 * Usage: REPO_READ_TOKEN=... pnpm audit:repos
 * Writes docs/audit/<date>.md. Never prints or writes commit emails. Never runs code from a repo.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyContent, classifyPath, folderSkipReason } from "@orchestration-city/analyzer";
import {
  blameShare,
  computeCiState,
  detectTestFrameworks,
  extractInlineScripts,
  jsStats,
  parseNextLink,
  summarizeTree,
  type CiResult,
  type TreeEntry,
  type TreeSummary,
  type WorkflowRun,
} from "@orchestration-city/pipeline";
import { CityConfig, type RepoConfig } from "@orchestration-city/schema";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const CACHE = join(ROOT, ".cache", "repos");
const token = process.env.REPO_READ_TOKEN;
if (!token) {
  console.error("REPO_READ_TOKEN is not set. Use a read-only GitHub token.");
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "orchestration-city-audit",
};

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

async function getJson<T>(url: string): Promise<{ data: T; next: string | null }> {
  const res = await fetchRetry(url, { headers });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return { data: (await res.json()) as T, next: parseNextLink(res.headers.get("link")) };
}

async function getAll<T>(url: string, pick: (page: unknown) => T[], maxPages = 20): Promise<T[]> {
  const out: T[] = [];
  let next: string | null = url;
  for (let i = 0; next && i < maxPages; i++) {
    const page: { data: unknown; next: string | null } = await getJson<unknown>(next);
    out.push(...pick(page.data));
    next = page.next;
  }
  return out;
}

async function getRaw(owner: string, name: string, sha: string, path: string): Promise<string> {
  const url = `https://raw.githubusercontent.com/${owner}/${name}/${sha}/${path.split("/").map(encodeURIComponent).join("/")}`;
  const res = await fetchRetry(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`raw ${path} -> ${res.status}`);
  return res.text();
}

interface RepoAudit {
  repo: RepoConfig;
  visibility: string;
  defaultBranch: string;
  sizeKb: number;
  languages: Record<string, number>;
  treeTruncated: boolean;
  tree: TreeSummary;
  frameworks: string[];
  ci: CiResult;
  ciAllWorkflows: CiResult;
  commits30d: number;
  myCommits30d: number;
  share: { mine: number; total: number; filesBlamed: number; filesFailed: number } | null;
  candidateJs?: { files: number; lines: number; functionsApprox: number; inlineScripts: number };
  errors: string[];
}

const MANIFEST =
  /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|setup\.cfg|setup\.py|tox\.ini|pytest\.ini|Pipfile|conftest\.py)$/;

async function auditRepo(repo: RepoConfig, cfg: CityConfig, now: Date): Promise<RepoAudit> {
  const base = `https://api.github.com/repos/${repo.owner}/${repo.name}`;
  const errors: string[] = [];
  const { data: meta } = await getJson<{
    visibility: string;
    default_branch: string;
    size: number;
  }>(base);
  const branch = meta.default_branch;
  const { data: languages } = await getJson<Record<string, number>>(`${base}/languages`);
  const { data: head } = await getJson<{ sha: string }>(`${base}/commits/${branch}`);
  const { data: treeRes } = await getJson<{ tree: TreeEntry[]; truncated: boolean }>(
    `${base}/git/trees/${head.sha}?recursive=1`,
  );
  const tree = summarizeTree(treeRes.tree);

  // Test frameworks from non-vendored manifests.
  const manifests = treeRes.tree.filter(
    (e) => e.type === "blob" && MANIFEST.test(e.path) && folderSkipReason(e.path) === null,
  );
  const manifestFiles: { path: string; text: string }[] = [];
  for (const e of manifests.slice(0, 40)) {
    try {
      manifestFiles.push({
        path: e.path,
        text: await getRaw(repo.owner, repo.name, head.sha, e.path),
      });
    } catch (err) {
      errors.push(String(err));
    }
  }
  const frameworks = detectTestFrameworks(manifestFiles);

  // CI: runs on the default branch.
  let runs: WorkflowRun[] = [];
  let fetchOk = true;
  try {
    const { data } = await getJson<{ workflow_runs: Record<string, unknown>[] }>(
      `${base}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=100`,
    );
    runs = data.workflow_runs.map((r) => ({
      id: Number(r.id),
      workflowPath: String(r.path).replace(/@.*$/, ""),
      branch: String(r.head_branch),
      status: String(r.status),
      conclusion: r.conclusion === null ? null : String(r.conclusion),
      createdAt: String(r.created_at),
      url: String(r.html_url),
    }));
  } catch (err) {
    fetchOk = false;
    errors.push(String(err));
  }
  const ciArgs = {
    runs,
    defaultBranch: branch,
    now: now.toISOString(),
    staleAfterDays: cfg.ciStaleAfterDays,
    fetchOk,
  };
  const ci = computeCiState({ ...ciArgs, configured: repo.ciWorkflows ?? [] });
  const ciAllWorkflows = computeCiState({ ...ciArgs, configured: tree.workflows });

  // Activity in the window, and the owner's linked commit emails (memory only).
  const since = new Date(now.getTime() - cfg.activityWindowDays * 86_400_000).toISOString();
  type Commit = { author: { login: string } | null; commit: { author: { email: string } } };
  const recent = await getAll<Commit>(
    `${base}/commits?sha=${branch}&since=${since}&per_page=100`,
    (d) => d as Commit[],
  );
  const myCommits30d = recent.filter(
    (c) => c.author?.login?.toLowerCase() === cfg.ownerLogin.toLowerCase(),
  ).length;
  const mine = await getAll<Commit>(
    `${base}/commits?sha=${branch}&author=${cfg.ownerLogin}&per_page=100`,
    (d) => d as Commit[],
  );
  const myEmails = new Set(mine.map((c) => c.commit.author.email.toLowerCase()));

  const share = blameRepo(repo, branch, head.sha, treeRes.tree, myEmails, errors);

  const audit: RepoAudit = {
    repo,
    visibility: meta.visibility,
    defaultBranch: branch,
    sizeKb: meta.size,
    languages,
    treeTruncated: treeRes.truncated,
    tree,
    frameworks,
    ci,
    ciAllWorkflows,
    commits30d: recent.length,
    myCommits30d,
    share,
    errors,
  };

  if (!repo.included) audit.candidateJs = await candidateJs(repo, head.sha, treeRes.tree, errors);
  return audit;
}

/** Owner's share of current non-blank lines in analyzable files, by git blame. */
function blameRepo(
  repo: RepoConfig,
  branch: string,
  sha: string,
  tree: TreeEntry[],
  myEmails: Set<string>,
  errors: string[],
): RepoAudit["share"] {
  if (myEmails.size === 0) return { mine: 0, total: 0, filesBlamed: 0, filesFailed: 0 };
  mkdirSync(CACHE, { recursive: true });
  const dir = join(CACHE, `${repo.owner}__${repo.name}.git`);
  const env = { ...process.env, GIT_LFS_SKIP_SMUDGE: "1", GIT_TERMINAL_PROMPT: "0" };
  try {
    if (existsSync(dir)) {
      execFileSync(
        "git",
        ["-C", dir, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/heads/${branch}`],
        {
          env,
          stdio: "ignore",
        },
      );
    } else {
      // Bare clone: no working tree, so nothing from the repo is ever checked out or run.
      execFileSync(
        "git",
        [
          "clone",
          "--quiet",
          "--bare",
          "--single-branch",
          `https://github.com/${repo.owner}/${repo.name}.git`,
          dir,
        ],
        { env, stdio: "ignore" },
      );
    }
  } catch (err) {
    errors.push(`clone failed: ${String(err)}`);
    return null;
  }
  let mine = 0;
  let total = 0;
  let filesBlamed = 0;
  let filesFailed = 0;
  for (const e of tree) {
    if (e.type !== "blob" || !classifyPath(e.path, e.size).analyze) continue;
    try {
      const out = execFileSync(
        "git",
        ["-C", dir, "blame", "-w", "-M", "-C", "--line-porcelain", sha, "--", e.path],
        {
          env,
          maxBuffer: 64 * 1024 * 1024,
        },
      ).toString("utf8");
      const s = blameShare(out, myEmails);
      mine += s.mine;
      total += s.total;
      filesBlamed += 1;
    } catch {
      filesFailed += 1;
    }
  }
  return { mine, total, filesBlamed, filesFailed };
}

async function candidateJs(repo: RepoConfig, sha: string, tree: TreeEntry[], errors: string[]) {
  let files = 0;
  let lines = 0;
  let functionsApprox = 0;
  let inlineScripts = 0;
  for (const e of tree) {
    if (e.type !== "blob") continue;
    const v = classifyPath(e.path, e.size);
    const isHtml = /\.html?$/i.test(e.path) && folderSkipReason(e.path) === null;
    const isJs = v.analyze && (v.language === "javascript" || v.language === "jsx");
    if (!isHtml && !isJs) continue;
    try {
      const text = await getRaw(repo.owner, repo.name, sha, e.path);
      const bodies = isHtml ? extractInlineScripts(text) : [text];
      for (const body of bodies) {
        if (classifyContent(body) !== null) continue;
        const s = jsStats(body);
        lines += s.lines;
        functionsApprox += s.functionsApprox;
        if (isHtml) inlineScripts += 1;
      }
      files += 1;
    } catch (err) {
      errors.push(String(err));
    }
  }
  return { files, lines, functionsApprox, inlineScripts };
}

function pct(a: number, b: number): string {
  return b === 0 ? "n/a" : `${((100 * a) / b).toFixed(1)}%`;
}

function ciCell(c: CiResult): string {
  const parts: string[] = [c.state];
  if (c.reason) parts.push(`(${c.reason})`);
  if (c.lastVerdict && c.state !== c.lastVerdict) parts.push(`last verdict ${c.lastVerdict}`);
  if (c.failingSince)
    parts.push(`since ${c.failingSince.slice(0, 10)}, ${c.consecutiveFailures} failed runs`);
  return parts.join(" ");
}

function report(audits: RepoAudit[], now: Date): string {
  const L: string[] = [];
  L.push(`# Repo audit, ${now.toISOString().slice(0, 10)}`, "");
  L.push(
    "Generated by `pnpm audit:repos` from `config/city.config.json`. Static structure only; nothing from these repos was run.",
    "",
  );
  L.push(
    "| Repo | Role | Visibility | Analyzable files | Test files | Test frameworks | CI (configured) | CI (all workflows) |",
  );
  L.push("|---|---|---|---|---|---|---|---|");
  for (const a of audits) {
    const langs =
      Object.entries(a.tree.analyzable)
        .map(([k, v]) => `${k} ${v}`)
        .join(", ") || "none";
    L.push(
      `| ${a.repo.owner}/${a.repo.name}${a.repo.included ? "" : " (candidate)"} | ${a.repo.ownership} | ${a.visibility} | ${a.tree.analyzableTotal} (${langs}) | ${a.tree.testFiles} | ${a.frameworks.join(", ") || "none found"} | ${ciCell(a.ci)} | ${ciCell(a.ciAllWorkflows)} |`,
    );
  }
  L.push("", "## Per repo", "");
  for (const a of audits) {
    L.push(`### ${a.repo.owner}/${a.repo.name}`, "");
    L.push(
      `- Default branch: \`${a.defaultBranch}\`; size reported by GitHub: ${a.sizeKb} KB${a.treeTruncated ? "; file tree TRUNCATED by the API" : ""}`,
    );
    L.push(
      `- Languages (bytes, GitHub): ${
        Object.entries(a.languages)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ") || "none"
      }`,
    );
    L.push(
      `- Files: ${a.tree.totalFiles} total, ${a.tree.analyzableTotal} analyzable; skipped: ${
        Object.entries(a.tree.skipped)
          .map(([k, v]) => `${k} ${v}`)
          .join(", ") || "none"
      }`,
    );
    L.push(
      `- Workflow files: ${a.tree.workflows.map((w) => `\`${w}\``).join(", ") || "none"}; configured as CI: ${(a.repo.ciWorkflows ?? []).map((w) => `\`${w}\``).join(", ") || "none"}`,
    );
    L.push(
      `- Commits on the default branch in the last 30 days: ${a.commits30d} (owner: ${a.myCommits30d})`,
    );
    if (a.share) {
      L.push(
        `- Owner's share of current non-blank lines in analyzable files (git blame -w -M -C): ${a.share.mine} of ${a.share.total} (${pct(a.share.mine, a.share.total)}); files blamed ${a.share.filesBlamed}, failed ${a.share.filesFailed}`,
      );
    } else {
      L.push("- Owner's share of lines: not measured (clone failed)");
    }
    if (a.candidateJs) {
      const c = a.candidateJs;
      L.push(
        `- Candidate check, JavaScript outside vendored and minified files: ${c.files} files, ${c.inlineScripts} inline scripts, ${c.lines} non-blank lines, about ${c.functionsApprox} functions (rough count; exact after the parser)`,
      );
    }
    if (a.errors.length)
      L.push(`- Errors: ${a.errors.length} (${a.errors.slice(0, 3).join("; ")})`);
    L.push("");
  }
  return L.join("\n");
}

async function main() {
  const cfg = CityConfig.parse(
    JSON.parse(readFileSync(join(ROOT, "config/city.config.json"), "utf8")),
  );
  const now = new Date();
  const audits: RepoAudit[] = [];
  const failures: string[] = [];
  for (const repo of cfg.halls.flatMap((h) => h.repos)) {
    console.error(`auditing ${repo.owner}/${repo.name} ...`);
    try {
      audits.push(await auditRepo(repo, cfg, now));
    } catch (err) {
      // One repo failing is recorded in the report; it never stops the audit.
      failures.push(`${repo.owner}/${repo.name}: ${String(err)}`);
    }
  }
  let md = report(audits, now);
  if (failures.length)
    md += `\n## Repos that could not be audited\n\n${failures.map((f) => `- ${f}`).join("\n")}\n`;
  const outDir = join(ROOT, "docs", "audit");
  mkdirSync(outDir, { recursive: true });
  const out = join(outDir, `${now.toISOString().slice(0, 10)}.md`);
  writeFileSync(out, md + "\n");
  console.log(md);
  console.error(`wrote ${out}`);
}

await main();
