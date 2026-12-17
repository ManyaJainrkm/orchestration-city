/**
 * The resolved config (D36): config/city.config.json plus the repos discovery found and
 * every repo's CI workflows. pnpm analyze:repos writes it; the later steps read it, so one
 * run analyzes, compiles and publishes the same list of repos.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { asResolved, type ResolvedConfig } from "@orchestration-city/pipeline";
import { CityConfig } from "@orchestration-city/schema";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const RESOLVED_PATH = join(ROOT, ".cache/city.resolved.json");

export function readConfig(): CityConfig {
  return CityConfig.parse(JSON.parse(readFileSync(join(ROOT, "config/city.config.json"), "utf8")));
}

export function writeResolved(cfg: ResolvedConfig): void {
  writeFileSync(RESOLVED_PATH, JSON.stringify(cfg, null, 1) + "\n");
}

/**
 * The resolved config from the last analysis. Offline and without one, the config as it
 * stands (no discovered repos, no detected CI), which is enough for working on the site.
 */
export function readResolved(offline = false): ResolvedConfig {
  if (!existsSync(RESOLVED_PATH)) {
    if (offline) return asResolved(readConfig());
    throw new Error(`no ${RESOLVED_PATH}; run pnpm analyze:repos first`);
  }
  // Parsed by the config schema, then filled: every entry written by writeResolved has CI.
  return asResolved(CityConfig.parse(JSON.parse(readFileSync(RESOLVED_PATH, "utf8"))));
}
