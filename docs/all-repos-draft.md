# Every repo recognised: tiers and the schema addition (draft for review)

Checklist section 3. Nothing here is built yet. The schema lines below wait for the owner's line by line review; the config and the city follow once she approves them.

## The rule, in one paragraph

A repo becomes a **concert hall** when the analyzer can read it and git blame credits code in it to the owner: that is work the city can play and Evidence Mode can show line by line. Every other public repo of hers that has her commits becomes a **room in the Conservatoire**, shown with only what GitHub states. A **fork** of someone else's repo goes on the **bandstand**, as "contributed to X", only when its default branch carries commits by her login; a fork without her commits stays out. **Private** repos stay Classified plaques with no name. Config can still promote (name a repo in a hall), demote (a new `conservatoire` list) or hide (`exclude`) any repo.

## Where each repo lands (checked on GitHub, Dec 19)

Commits are on the default branch; "hers" means authored by `ManyaJainrkm`.

| Repo                                                                                                                                                                                          | GitHub facts                                                   | Today      | Proposed                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ---------- | ----------------------------------------- |
| f1-t/agentic-ai                                                                                                                                                                               | team, Python, CI                                               | hall       | hall                                      |
| saksh12/firsthour                                                                                                                                                                             | team, CI                                                       | hall       | hall                                      |
| Sage-Project                                                                                                                                                                                  | TypeScript                                                     | hall       | hall                                      |
| venn-connections                                                                                                                                                                              | TypeScript                                                     | hall       | hall                                      |
| cf_ai_deploycoach                                                                                                                                                                             | TypeScript                                                     | hall       | hall                                      |
| farmos-autopilot                                                                                                                                                                              | fork, Python, 3 of hers                                        | hall (D37) | hall                                      |
| Portfolio                                                                                                                                                                                     | JavaScript                                                     | hall       | hall                                      |
| Harmoneyes                                                                                                                                                                                    | JavaScript                                                     | hall       | hall                                      |
| cse543-fraud-detection                                                                                                                                                                        | team, Python                                                   | hall       | hall                                      |
| orchestration-city                                                                                                                                                                            | TypeScript                                                     | hall       | hall                                      |
| NIUA-frontend                                                                                                                                                                                 | CSS, HTML, JS, PHP; 79 commits, all hers                       | missing    | Conservatoire                             |
| springboot-application                                                                                                                                                                        | Java; 28 of 29 commits hers                                    | missing    | Conservatoire                             |
| CSE535-Project1-ContextMonitor                                                                                                                                                                | Kotlin; 4 commits, all hers                                    | missing    | Conservatoire                             |
| LogisticRegression-Fairness                                                                                                                                                                   | Jupyter notebook; 1 commit, hers                               | missing    | Conservatoire                             |
| setu                                                                                                                                                                                          | HTML, JS; 4 of 7 commits hers; blame credits her 0 lines (D17) | left out   | Conservatoire, if she agrees (question 2) |
| pipeline-nodejs                                                                                                                                                                               | 1 commit, about 2 KB, no language                              | missing    | left out: nearly empty                    |
| product-service-jenkins                                                                                                                                                                       | Java; 0 commits by her login                                   | missing    | left out: no commits of hers              |
| UPYOG-Setup-DevOps                                                                                                                                                                            | fork of upyog; 14 of 54 commits hers                           | missing    | bandstand                                 |
| Spring-Boot-Jenkins-CI-CD                                                                                                                                                                     | fork; 1 of 12 commits hers                                     | missing    | bandstand                                 |
| CIOps, Hiremate-AI, UPYOG-DevOps, UPYOG-NIUA, k8s-monitoring-helm, legal-reasoning-pipeline, microservices-architecture-complete-project, spring-boot-project, upyog-configs, upyog-mdms-data | forks, 0 commits of hers on the default branch                 | missing    | left out                                  |
| 2 private repos                                                                                                                                                                               | private                                                        | 1 plaque   | Classified plaques                        |

Result: 10 halls, 4 or 5 Conservatoire rooms, 2 forks on the bandstand, plaques for private work.

## Schema addition: site data (`packages/schema/src/site.ts`)

Two new lists on `City`, after `classified`. About 30 lines.

```ts
/**
 * A repo shown from its GitHub facts alone, not analyzed: a room in the Conservatoire,
 * or a fork on the bandstand. Only what GitHub states, nothing inferred.
 */
export const RepoNote = z.strictObject({
  owner: GithubName,
  name: GithubName,
  /** GitHub's description, as the owner wrote it there. null when there is none. */
  description: z.string().min(1).max(350).nullable(),
  /** GitHub's language list, largest first. Empty when GitHub finds none. */
  languages: z.array(z.string().min(1)),
  ci: SiteCi,
  /** The owner's commits on the default branch, newest first: hash and date only. */
  ownerCommits: z.array(z.strictObject({ commit: Commit, at: Instant })).min(1),
  /** Every commit on the default branch, by anyone, so "4 of 7" can be shown. */
  allCommits: Count,
});
export type RepoNote = z.infer<typeof RepoNote>;

// In City:
  /** The owner's other public repos: one room each. */
  conservatoire: z.array(RepoNote),
  /** Forks where the owner has commits: "contributed to" the repo it was forked from. */
  bandstand: z.array(RepoNote.extend({ upstream: z.strictObject({ owner: GithubName, name: GithubName }) })),
```

The site data rule changes in one place: today strings come only from config, IDs, paths, enums and dates. This adds GitHub's description of a repo, written by its owner, and language names. No commit messages and no code (question 3).

## Schema addition: config (`packages/schema/src/config.ts`)

One optional line in `discover`:

```ts
/** Own repos to show as Conservatoire rooms even though they would be halls. */
conservatoire: z.array(githubName).optional(),
```

Promotion already works by naming a repo in a hall; `exclude` already hides any repo from every tier.

## Questions for the owner

1. **The hall rule.** Is "analyzable, with code blame credits to you" the right line for a hall? It keeps all 10 current halls. Alternatives: a minimum size, or only repos you name.
2. **setu.** D17 keeps it out because blame credits you no lines. As a Conservatoire room it would show its GitHub description, which already says it was built with AI coding agents. In, or out?
3. **Commit messages on the bandstand.** Recommended: show the count and dates, each linking to the commit on GitHub, without copying messages into the site. Alternative: copy the messages too.
4. **Private repos.** One plaque today (`safexpress-internship`). Should the second private repo get a plaque too, with text you supply?
