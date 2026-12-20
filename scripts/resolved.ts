/**
 * The resolved config (D36): config/city.config.json plus the repos discovery found and
 * every repo's CI workflows. pnpm analyze:repos writes it; the later steps read it, so one
 * run analyzes, compiles and publishes the same list of repos.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { asResolved, type ResolvedConfig, type Room } from "@orchestration-city/pipeline";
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
  const json = JSON.parse(readFileSync(RESOLVED_PATH, "utf8")) as { rooms?: unknown };
  return { ...asResolved(CityConfig.parse(json)), rooms: parseRooms(json.rooms) };
}

/** The Conservatoire rooms and bandstand forks discovery found, checked field by field. */
function parseRooms(value: unknown): Room[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error("resolved rooms is not a list");
  return value.map((r: unknown, i) => {
    const { owner, name, place } = (r ?? {}) as Record<string, unknown>;
    if (
      typeof owner !== "string" ||
      typeof name !== "string" ||
      (place !== "conservatoire" && place !== "bandstand")
    )
      throw new Error(`resolved room ${String(i)} is malformed`);
    return { owner, name, place };
  });
}
