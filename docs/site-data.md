# Site data, version 1

Status: draft for review, Dec 16. Schema: `packages/schema/src/site.ts`.

The site is static. A daily pipeline run writes everything the browser needs, and nothing is computed from GitHub in the browser. The only server code is the embed function for job matching (PLAN 3).

## Files

```
manifest.json                       written last
data/<generationId>/city.json       every repo card, for the list view and Evidence Mode
data/<generationId>/scores/<owner>__<name>.json   one score per repo, for the hall
```

- `generationId` is the UTC time of the run plus this repo's short commit, for example `20261216T061500Z-bfb1df7`. A new run writes a new folder, then `manifest.json`, then deploys the whole site at once. A visitor never sees a manifest pointing at half-written files.
- `manifest.generatedAt` is the only clock time in the data. After 7 days without a new run the site shows a stale badge.
- A repo that fails to update keeps its last good card with `stale: true`. The other repos still update.

## What a repo card holds

| Field                  | From                     | Notes                                                                                                                  |
| ---------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| owner, name, ownership | config                   | Display spelling. Symbol IDs use the lower-case form.                                                                  |
| commit                 | IR                       | Permalinks point at this commit, so they never drift.                                                                  |
| summary, capabilities  | config, written by Manya | null and empty until written. Each capability links to code in `evidence`, checked when the data is built.             |
| owned                  | config, written by Manya | Team repos only: what she owned, in one line of at most 160 characters. Null until written, and then nothing is shown. |
| live                   | config                   | The running project's address, https only, or null. Shown as "Visit the live site".                                    |
| ci                     | daily context            | The five states of PLAN 4.6. The run link is built from the run id.                                                    |
| activity               | daily context            | Commits in the window, by anyone.                                                                                      |
| code                   | IR                       | Analyzed, failed and skipped files; lines; the owner's lines and template lines.                                       |
| files                  | IR and reading order     | Every file with functions and how many it holds, by anyone, without template code. Paths and counts only.              |
| evidence               | IR and reading order     | The owner's functions, methods and classes.                                                                            |

## The Conservatoire and the bandstand (D40)

Repos that are not halls carry only what GitHub states, plus the address of the running project if the config has one, in `conservatoire` (the owner's other public repos) and `bandstand` (forks).

| Field        | From   | Notes                                                                             |
| ------------ | ------ | --------------------------------------------------------------------------------- |
| owner, name  | GitHub | Display spelling.                                                                 |
| description  | GitHub | The repo's description as its owner wrote it on GitHub; null when there is none.  |
| languages    | GitHub | GitHub's language list, largest first.                                            |
| ci           | GitHub | The same five states as a repo card; workflows found by the D36 rule.             |
| live         | config | Where the public can use the project, or null; the same rule as a repo card.      |
| ownerCommits | GitHub | The owner's commits on the default branch: hash and date only, never the message. |
| allCommits   | GitHub | Every commit on the default branch, by anyone.                                    |
| upstream     | GitHub | Bandstand only: the repo it was forked from, shown as "contributed to".           |

A repo or fork without a commit by the owner's login on its default branch is left out. Commit links are built in the browser: `https://github.com/<owner>/<name>/commit/<hash>`.

## Evidence rules

- A symbol is evidence when git blame credits the owner with more than half of its non-blank lines and it is not starter-template code (D19). The share is stored in thousandths.
- Modules (a file's top-level code) are not evidence; their functions are.
- Teammates' functions are never named. A team repo's card shows totals for the whole repo and a function count for each file (`files`), and evidence only for the owner's part.
- `reach` comes from the same reading order the score uses: `entry`, `resolved`, `inferred` or `unreferenced`. The site says "unreferenced", never "dead code", and explains that a static reading cannot see every caller.
- `callers` and `callees` count resolved call edges, once per other symbol.

## What is never in the data

- Source text. Objects are strict, so no extra field can carry code in.
- Links read from a repo. Every link is built in the browser, except `live`, which only the owner's config can set. Code links come from owner, name, commit, path and line range: `https://github.com/<owner>/<name>/blob/<commit>/<path>#L<start>-L<end>`.
- Email addresses, or names of teammates.

Repo-derived strings (paths, symbol names, GitHub descriptions and language names) are rendered as text only.

## Config additions this needs (for review)

`summary` (one paragraph, at most 600 characters) and `capabilities` (a title plus the symbols that show it) per repo in `config/city.config.json`, in the owner's words. The build fails if a capability links to a symbol that is not the owner's evidence, so a capability can only point at code the owner wrote.

`owned` maps the `owner/name` of a team repo to one line about what the owner owned in it, in the owner's words (D70). The build stops if it names a repo that is not a team repo in the city, and lists the team repos that have no line yet. Changing it needs no new analysis.

`live` maps `owner/name` to the address where the public can use that project (D45). It is never taken from a repo or from GitHub's website field, which can be out of date. Changing it needs no new analysis.
