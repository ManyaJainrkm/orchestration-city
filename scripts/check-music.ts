/**
 * Checks every score against the rules of music (docs/score-rules.md), for the repos analyzed
 * into .cache/ir or another folder of IRs:
 *   tsx scripts/check-music.ts [folder]
 *
 * Each repo is compiled at every fullness, as commits come and go, and once under other names:
 * another key note, theme and chords. Any fault is printed and fails the run.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile, faultsIn } from "@orchestration-city/compiler";
import { CodebaseIR } from "@orchestration-city/schema";

const folder = process.argv[2] ?? join(fileURLToPath(new URL("..", import.meta.url)), ".cache/ir");
/** From none to many: each brings another fullness. */
const COMMITS = [0, 1, 5, 15, 40];
const NAMES = ["amber", "bolt", "cedar", "dune", "elm", "fjord", "gulf"];

let [scores, bars, bad] = [0, 0, 0];
for (const file of readdirSync(folder).filter((f) => f.endsWith(".json"))) {
  const ir = CodebaseIR.parse(JSON.parse(readFileSync(join(folder, file), "utf8")));
  const ways = [
    ...COMMITS.map((commits) => ({ commits, name: ir.repo.name })),
    ...NAMES.map((name) => ({ commits: 5, name })),
  ];
  for (const { commits, name } of ways) {
    const score = compile(
      { ...ir, repo: { ...ir.repo, name } },
      { commitsInWindow: commits, ci: { state: "passing", consecutiveFailures: 0 } },
    );
    scores++;
    bars += score.lengthTicks / score.barTicks;
    const faults = faultsIn(score);
    if (faults.length === 0) continue;
    bad++;
    console.error(`${file} as ${name}, ${String(commits)} commits:`);
    for (const f of faults.slice(0, 5))
      console.error(`  bar ${String(f.bar)}, ${f.rule}: ${f.what}`);
  }
}
console.log(`${String(scores)} scores, ${String(bars)} bars, ${String(bad)} with a fault`);
if (bad > 0 || scores === 0) process.exitCode = 1;
