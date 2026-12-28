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
import { fetchDaily, github, scoreContext, type ResolvedRepo } from "@orchestration-city/pipeline";
import { CodebaseIR, ScoreContext, type Score } from "@orchestration-city/schema";
import { readResolved } from "./resolved.ts";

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
  const gh = github(token, "orchestration-city-compile");
  const cfg = readResolved();
  const now = new Date();
  mkdirSync(join(ROOT, ".cache/score"), { recursive: true });
  const rows: string[] = [];

  const contextFor = async (repo: ResolvedRepo): Promise<ScoreContext> => {
    const daily = await fetchDaily(gh, repo, {
      now,
      windowDays: cfg.activityWindowDays,
      staleAfterDays: cfg.ciStaleAfterDays,
    });
    return scoreContext(daily);
  };

  for (const hall of cfg.halls) {
    for (const repo of hall.repos.filter((r) => r.included)) {
      const file = `${repo.owner}__${repo.name}.json`;
      const irPath = join(ROOT, ".cache/ir", file);
      if (!existsSync(irPath)) {
        rows.push(
          `| ${repo.owner}/${repo.name} | no IR; run pnpm analyze:repos first | | | | | | |`,
        );
        continue;
      }
      const ir = CodebaseIR.parse(JSON.parse(readFileSync(irPath, "utf8")));
      const context = await contextFor(repo);
      const score = compile(ir, context);
      writeFileSync(join(ROOT, ".cache/score", file), canonicalJson(score));
      rows.push(row(repo, context, score));
    }
  }
  console.log(`Scores compiled ${now.toISOString().slice(0, 10)}\n`);
  console.log(
    "| Repo | Piece | Commits (30 d) / fullness | CI | Length | Melody phrases | Accompaniment | Notes | Sections |",
  );
  console.log("|---|---|---|---|---|---|---|---|---|");
  for (const r of rows) console.log(r);
}

function row(repo: ResolvedRepo, ctx: ScoreContext, s: Score): string {
  const count = (role: string) => s.phrases.filter((p) => p.role === role).length;
  const devices = new Map<string, number>();
  for (const p of s.phrases) for (const d of p.devices) devices.set(d, (devices.get(d) ?? 0) + 1);
  const bars = s.lengthTicks / s.barTicks;
  const seconds = Math.round((s.lengthTicks * 15) / s.bpm);
  const sections = s.players.flatMap((p) =>
    p.kind === "section" ? [`${p.path ?? "the rest"}: ${p.instrument}`] : [],
  );
  const deviceText = [...devices].map(([d, n]) => `${d} ${String(n)}`).join(", ") || "none";
  return [
    `| ${repo.owner}/${repo.name}`,
    `${s.piece}, ${s.key.tonic} ${s.key.mode}, ${String(s.bpm)}`,
    `${String(ctx.commitsInWindow)} / ${String(s.layers.fullness)}`,
    s.layers.ci,
    `${String(bars)} bars (${String(seconds)} s)`,
    `${String(count("melody"))} (+${String(count("echo"))} echoes; ${deviceText})`,
    String(count("accompaniment")),
    String(s.notes.length),
    `${sections.join("; ")} |`,
  ].join(" | ");
}
