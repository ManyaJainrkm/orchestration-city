/**
 * Measures how sharp or flat each recording is, and writes it into sounds.json, so that the
 * player can put it right (docs/score-rules.md section 10). Run after encode-sounds.ts:
 *   tsx scripts/tune-sounds.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Orchestra } from "@orchestration-city/player";
import { centsOff } from "./pitch.ts";
import { readWav } from "./wav.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LIST = join(ROOT, "apps/web/src/sound/sounds.json");

const list = JSON.parse(readFileSync(LIST, "utf8")) as Orchestra;
const report: string[] = [];
for (const [name, samples] of Object.entries(list)) {
  if (name === "beat") continue; // it has no pitch
  const cents = new Map<string, number>();
  for (const r of samples.regions)
    if (!cents.has(r.sample)) cents.set(r.sample, offOf(r.sample, r.keycenter));
  for (const r of samples.regions) r.cents = cents.get(r.sample) ?? 0;
  const off = [...cents.values()].filter((c) => c !== 0);
  const most = off.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0);
  report.push(`${name}: ${String(off.length)} of ${String(cents.size)} put right, by up to ${String(most)} cents`); // prettier-ignore
}
writeFileSync(LIST, JSON.stringify(list, null, 1) + "\n");
console.log(report.join("\n"));

function offOf(sample: string, key: number): number {
  return centsOff(readWav(join(ROOT, ".cache/sounds", `${sample}.wav`)), key);
}
