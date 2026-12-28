import { z } from "zod";

/**
 * The city config. The owner's own public repos are found each run (D36); this file names
 * only what discovery cannot know: team repos in other accounts, repos to hide, starter
 * template code, and the owner's own words. A repo named here always wins over discovery.
 */

const githubName = z.string().regex(/^[A-Za-z0-9_.-]+$/, "letters, digits, '_', '.', '-' only");

export const RepoConfig = z.object({
  owner: githubName,
  name: githubName,
  /** "own": Manya owns the repo. "team": read only, never forked or re-hosted. */
  ownership: z.enum(["own", "team"]),
  /** false keeps the repo out of the city, even when discovery finds it. */
  included: z.boolean(),
  /**
   * Workflow files whose runs count as CI, as repo paths such as ".github/workflows/tests.yml".
   * Empty means "No CI configured". Deploy workflows are not listed here. Left out, the
   * pipeline finds them by the D36 rule each run.
   */
  ciWorkflows: z.array(z.string().startsWith(".github/workflows/")).optional(),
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
  /**
   * Folders whose name says build output (such as `dist/`) but which hold hand-written source
   * in this repo, as repo paths ending in "/" (D37). Every entry must match a file in the
   * analyzed repo, or the run fails.
   */
  sourceFolders: z
    .array(z.string().regex(/^[^/].*\/$/, 'expected a folder path ending in "/"'))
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
  /** A discovered repo tagged on GitHub with any of these topics joins this hall (D36). */
  topics: z.array(z.string().regex(/^[a-z0-9-]+$/)).optional(),
  /** Repos named on purpose, in order. Discovered repos follow them. */
  repos: z.array(RepoConfig),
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
    /** When La Diva comes (docs/la-diva.md). */
    laDiva: z
      .strictObject({
        /** Days the default branch must have been failing. */
        failingDays: z.number().int().positive(),
        /** Repos she never comes for, as "owner/name". Their failures are still recorded. */
        excused: z.array(z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)),
      })
      .default({ failingDays: 3, excused: [] }),
    halls: z.array(HallConfig).min(1),
    classified: z.array(ClassifiedBuilding),
    /**
     * Where a project can be used by the public, as "owner/name": its address. Written by the
     * owner, never read from a repo, and only https. It works for discovered repos too.
     */
    live: z
      .record(
        z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'expected "owner/name"'),
        z.url({ protocol: /^https$/ }),
      )
      .optional(),
    /**
     * What the owner owned in a team repo, as "owner/name": one line in the owner's own words.
     * Never written or guessed by a tool. It works for discovered repos too.
     */
    owned: z
      .record(
        z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/, 'expected "owner/name"'),
        z
          .string()
          .regex(/^\S.*\S$/, "one line, without spaces at its ends")
          .max(160),
      )
      .optional(),
    /**
     * Finding the owner's repos each run (D36): public, not forks, not archived, not empty,
     * at least minAgeDays old, mostly in one of the analyzer's languages, not excluded and
     * not named in a hall. Left out, the city is exactly the repos named in the halls.
     */
    discover: z
      .strictObject({
        /** GitHub's primary-language names the analyzer reads. */
        languages: z.array(z.string().min(1)).min(1),
        /** A new repo waits this many days, so a half-started one does not appear at once. */
        minAgeDays: z.number().int().min(0),
        /** Repo names under ownerLogin never to show. */
        exclude: z.array(githubName),
        /** Hall for discovered repos whose topics match no hall. */
        defaultHall: z.string(),
        /** Own repos to show as Conservatoire rooms even though they would be halls. */
        conservatoire: z.array(githubName).optional(),
      })
      .optional(),
  })
  .superRefine((cfg, ctx) => {
    if (cfg.discover && !cfg.halls.some((h) => h.id === cfg.discover?.defaultHall))
      ctx.addIssue({
        code: "custom",
        message: `no hall ${cfg.discover.defaultHall} for discovery`,
      });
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
