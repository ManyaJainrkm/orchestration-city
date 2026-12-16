import { z } from "zod";

/**
 * The city config: the explicit list of repos that become the city.
 * Never "all repos of a user". Every repo is named here on purpose.
 */

const githubName = z.string().regex(/^[A-Za-z0-9_.-]+$/, "letters, digits, '_', '.', '-' only");

export const RepoConfig = z.object({
  owner: githubName,
  name: githubName,
  /** "own": Manya owns the repo. "team": read only, never forked or re-hosted. */
  ownership: z.enum(["own", "team"]),
  /** false while a repo is only a candidate (for example waiting on the audit). */
  included: z.boolean(),
  /**
   * Workflow files whose runs count as CI, as repo paths such as ".github/workflows/tests.yml".
   * Empty means "No CI configured". Deploy workflows are not listed here.
   */
  ciWorkflows: z.array(z.string().startsWith(".github/workflows/")),
  /**
   * Code that came from a starter template, whatever git blame says (D19).
   * It plays as accompaniment and never appears in Evidence Mode.
   * Every entry must match something in the analyzed repo, or the run fails.
   */
  template: z
    .strictObject({
      /** Whole files, as repo paths. A path ending in "/" is a folder: every file under it. */
      paths: z.array(z.string().min(1)),
      /** Single symbols, as "path::qualname": a stable ID without its "owner/repo/" prefix. */
      symbols: z.array(z.string().regex(/^[^:]+::.+$/, 'expected "path::qualname"')),
    })
    .optional(),
  /** One paragraph in the owner's words, shown on the repo's card (docs/site-data.md). */
  summary: z.string().min(1).max(600).optional(),
  /**
   * What the repo shows the owner can do, each linked to code that shows it, as "path::qualname".
   * The build fails if a link is not the owner's evidence.
   */
  capabilities: z
    .array(
      z.strictObject({
        title: z.string().min(1).max(120),
        symbols: z.array(z.string().regex(/^[^:]+::.+$/, 'expected "path::qualname"')).min(1),
      }),
    )
    .optional(),
  /** Why this repo is in the config, or why it is still a candidate. Shown nowhere publicly. */
  note: z.string().optional(),
});
export type RepoConfig = z.infer<typeof RepoConfig>;

export const HallConfig = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  /** Musical identity of the hall. Kept as data so later halls only add config. */
  key: z.object({
    tonic: z.enum(["C", "D", "E", "F", "G", "A", "B"]),
    mode: z.enum(["major", "minor"]),
  }),
  bpm: z.number().int().min(40).max(200),
  feel: z.enum(["straight", "half-time"]),
  repos: z.array(RepoConfig).min(1),
});
export type HallConfig = z.infer<typeof HallConfig>;

export const ClassifiedBuilding = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Plaque text supplied by Manya. null until supplied. No code, no internal names. */
  plaqueText: z.string().nullable(),
});

export const CityConfig = z
  .object({
    schemaVersion: z.literal(1),
    /** GitHub login whose commits count as "mine". Emails are resolved at run time, never stored. */
    ownerLogin: githubName,
    /** A completed CI run older than this makes the state "stale/unknown". */
    ciStaleAfterDays: z.number().int().positive(),
    /** Window for the "fullness" layer. */
    activityWindowDays: z.number().int().positive(),
    halls: z.array(HallConfig).min(1),
    classified: z.array(ClassifiedBuilding),
  })
  .superRefine((cfg, ctx) => {
    const seen = new Set<string>();
    for (const hall of cfg.halls) {
      for (const repo of hall.repos) {
        const key = `${repo.owner}/${repo.name}`.toLowerCase();
        if (seen.has(key)) ctx.addIssue({ code: "custom", message: `repo listed twice: ${key}` });
        seen.add(key);
      }
    }
  });
export type CityConfig = z.infer<typeof CityConfig>;
