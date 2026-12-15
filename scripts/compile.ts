/**
 * Compiles IR files into scores (docs/score-rules.md).
 *
 * Usage:
 *   REPO_READ_TOKEN=... pnpm compile:repos
 *     Every included repo with an IR in .cache/ir/: fetches its daily context (commits in the
 *     activity window, CI runs), compiles, writes .cache/score/, prints a report.
 *   tsx scripts/compile.ts --in ir.json --context context.json --out score.json
 *     One file, no network. The determinism test runs this twice in separate processes.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { canonicalJson, compile } from "@orchestration-city/compiler";
import { computeCiState, parseNextLink, type WorkflowRun } from "@orchestration-city/pipeline";
import {
  CityConfig,
  CodebaseIR,
  ScoreContext,
  type HallConfig,
  type RepoConfig,
  type Score,
} from "@orchestration-city/schema";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const { values: args } = parseArgs({
  options: { in: { type: "string" }, context: { type: "string" }, out: { type: "string" } },
});

if (args.in !== undefined) {
  if (args.context === undefined || args.out === undefined) {
    throw new Error("--in needs --context and --out");
  }
  const ir = CodebaseIR.parse(JSON.parse(readFileSync(args.in, "utf8")));
  const context = ScoreContext.parse(JSON.parse(readFileSync(args.context, "utf8")));
  writeFileSync(args.out, canonicalJson(compile(ir, context)));
} else {
  await compileAll();
}

async function compileAll(): Promise<void> {
  const token = process.env.REPO_READ_TOKEN;
  if (!token) throw new Error("REPO_READ_TOKEN is not set. Use a read-only GitHub token.");
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "orchestration-city-compile",
  };
  const get = async (url: string) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await fetch(url, { headers });
        if (res.ok)
          return {
            data: (await res.json()) as unknown,
            next: parseNextLink(res.headers.get("link")),
          };
        if (res.status < 500 || attempt === 3)
          throw new Error(`GET ${url} -> ${String(res.status)}`);
      } catch (err) {
        if (attempt === 3) throw err;
      }
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  };

  const cfg = CityConfig.parse(
    JSON.parse(readFileSync(join(ROOT, "config/city.config.json"), "utf8")),
  );
  const now = new Date();
  mkdirSync(join(ROOT, ".cache/score"), { recursive: true });
  const rows: string[] = [];

  const contextFor = async (repo: RepoConfig, hall: HallConfig): Promise<ScoreContext> => {
    const base = `https://api.github.com/repos/${repo.owner}/${repo.name}`;
    const meta = (await get(base)).data as { default_branch: string };
    const branch = meta.default_branch;
    let commits = 0;
    const since = new Date(now.getTime() - cfg.activityWindowDays * 86_400_000).toISOString();
    for (
      let url: string | null = `${base}/commits?sha=${branch}&since=${since}&per_page=100`;
      url;
    ) {
      const page = await get(url);
      commits += (page.data as unknown[]).length;
      url = page.next;
    }
    let runs: WorkflowRun[] = [];
    let fetchOk = true;
    try {
      const data = (
        await get(`${base}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=100`)
      ).data as { workflow_runs: Record<string, unknown>[] };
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
      now: now.toISOString(),
      staleAfterDays: cfg.ciStaleAfterDays,
      fetchOk,
    });
    return {
      key: { tonic: hall.key.tonic, mode: "minor" },
      bpm: hall.bpm,
      commitsInWindow: commits,
      ci: { state: ci.state, consecutiveFailures: ci.consecutiveFailures ?? 0 },
    };
  };

  for (const hall of cfg.halls) {
    for (const repo of hall.repos.filter((r) => r.included)) {
      const file = `${repo.owner}__${repo.name}.json`;
      const irPath = join(ROOT, ".cache/ir", file);
      if (!existsSync(irPath)) {
        rows.push(`| ${repo.owner}/${repo.name} | no IR; run pnpm analyze:repos first | | | | | |`);
        continue;
      }
      const ir = CodebaseIR.parse(JSON.parse(readFileSync(irPath, "utf8")));
      const context = await contextFor(repo, hall);
      const score = compile(ir, context);
      writeFileSync(join(ROOT, ".cache/score", file), canonicalJson(score));
      rows.push(row(repo, context, score));
    }
  }
  console.log(`Scores compiled ${now.toISOString().slice(0, 10)}\n`);
  console.log(
    "| Repo | Commits (30 d) / fullness | CI | Length | Melody phrases | Accompaniment | Notes | Seats |",
  );
  console.log("|---|---|---|---|---|---|---|---|");
  for (const r of rows) console.log(r);
}

function row(repo: RepoConfig, ctx: ScoreContext, s: Score): string {
  const count = (role: string) => s.phrases.filter((p) => p.role === role).length;
  const devices = new Map<string, number>();
  for (const p of s.phrases) for (const d of p.devices) devices.set(d, (devices.get(d) ?? 0) + 1);
  const bars = s.lengthTicks / 16;
  const seats = s.players.filter((p) => p.kind === "file").length;
  const desk = s.players.some((p) => p.kind === "back-desk") ? " + back desk" : "";
  const deviceText = [...devices].map(([d, n]) => `${d} ${String(n)}`).join(", ") || "none";
  return [
    `| ${repo.owner}/${repo.name}`,
    `${String(ctx.commitsInWindow)} / ${String(s.layers.fullness)}`,
    s.layers.ci,
    `${String(bars)} bars (${String(bars * 2)} s)`,
    `${String(count("melody"))} (+${String(count("echo"))} echoes; ${deviceText})`,
    String(count("accompaniment")),
    String(s.notes.length),
    `${String(seats)}${desk} |`,
  ].join(" | ");
}
