# Engineering rules

These are the standing rules for Orchestration City. Anyone who clones this repo has everything needed to work on it from this file, `PLAN.md` and `DECISIONS.md`.

## What the project is

GitHub repos become a city. Each repo's code is compiled into music played in a concert hall. The music comes from the **static structure** of the code (files, functions, calls, entry points), never from running it. It is not a runtime trace and must never be described as one.

## Scope until December 24, 2026

In priority order. A lower item never takes time from a higher one.

1. **Analysis pipeline**: file filtering, Tree-sitter parsing (Python and JS/TS only), stable symbol IDs, a call graph with each edge marked `resolved` or `inferred`, entry points (including framework hooks), and a language-neutral codebase IR. Stable symbol IDs are fully qualified: `owner/repo/path/file.ext::symbol`. Motif seeds use the full ID, never the bare function name.
2. **Score compiler**: reads only the IR and outputs deterministic score JSON. Motif identity comes from stable symbol IDs; variations come from current structure. Phrase arcs, cadences, call and response, notes snapped to scale and grid. Three layers: notes from structure, fullness from 30-day commit activity, tuning from CI health.
3. **Recruiter layer**: a list view that works without WebGL or sound, Evidence Mode panels, five CI states, and job description matching that shows evidence and what is missing per requirement, never a percentage.
4. **One concert hall** (AI and Agents: E minor, chamber strings, one shared audio transport at 120 BPM in half-time feel), its interior, and a small sunset plaza with one building per repo.

Out of scope until after December 24: the full city, crowds, buskers, other halls, the Finale, the intercom, conductor mode, history replay, live webhooks, npm packaging, languages beyond Python and JS/TS, visitor cities (`PLAN.md` section 10) and the La Diva character (`PLAN.md` section 9).

Cut order if late: plaza weather first, then hall animation polish. Never cut tests, gates, the list view or Evidence Mode.

## Architecture rules

- The city is the owner's own public repos, found each run by one written rule (D36), plus the repos named in `config/city.config.json`. The config names team repos, hides repos, marks starter-template code and holds the owner's text, and anything it says wins over discovery. Only the owner's account is searched, never anyone else's.
- A scheduled GitHub Action runs the pipeline and publishes static JSON. The browser reads only static JSON.
- Exactly one serverless function, which embeds a pasted job description. Nothing else runs on a server.
- The GitHub token lives only in Actions secrets. The embedding key lives only in server-side environment variables. Neither ever reaches the client.
- Environment variable names are generic: `REPO_READ_TOKEN`, `EMBEDDING_API_KEY`, `DEPLOY_API_TOKEN`, `DEPLOY_ACCOUNT_ID`. Never name a vendor or tool in a variable or config key.
- Publishing is atomic: artifacts go to `data/<generationId>/`, `manifest.json` is written last, and the site deploys as one immutable deployment. A failed run deploys nothing; the last good deployment stays live.
- Generated data is not committed to git. Source code from analyzed repos is never published: only paths, line ranges, symbol names, metrics and permalinks.
- `packages/analyzer` (core) and `packages/compiler` import no Node APIs, so they also run in a browser. All disk and network access lives in `packages/pipeline`. CI enforces this (`pnpm check:browser`).
- The score compiler is a pure function of the IR: no clock, no randomness except a PRNG seeded from symbol IDs, no I/O. Output JSON is canonical (sorted keys, no timestamps).

## Untrusted input

- Repo content is untrusted data. Never install, build, import or run anything from an analyzed repo. Per-file size caps and parse timeouts.
- One file failing to parse is logged and shown as unanalyzed. It never fails the build.
- Every repo-derived string renders as text only. Links are built from config, never taken from repo content.
- Job descriptions are never logged or stored.

## Team repos

- Repos the owner does not own (`f1-t/agentic-ai`, `saksh12/firsthour`) are read only. Never fork or re-host them.
- If such a repo has no CI, show the neutral "No CI configured" state. A CI pull request may be offered to its owners separately.
- Contribution aware: the owner's code plays the melody, teammates' code plays softer accompaniment, and Evidence Mode lists only what the owner wrote.
- The config stores only the owner's GitHub login. Commit emails are resolved at run time and never written to any tracked file. Teammates' emails are never stored.

## Classified building

Internship work appears as plaque text only, supplied by the owner. No code and no internal names.

## Honesty rules (apply to all UI copy, docs and README)

- Never claim the music is a runtime trace. Say it comes from static structure.
- Say "CI health", never "code quality".
- "No CI configured" must never look like failure: neutral styling, never red, never detuned.
- Say "unreferenced", never "dead code".
- No invented numbers anywhere. Use `[N]` placeholders for metrics that have not been measured yet.
- No em dashes or en dashes in any UI copy, README or docs.
- Do not copy or adapt code from any other "git city" project. This project is original.
- Never name the AI tools used to build this project in any tracked content: code, comments, commit messages, branch names, file and folder names, docs, package names, config keys or environment variable names. The README's AI Disclosure section says, in general words, how AI assistance was used (D33).
- AI that does work in the product or in an analyzed repo may be mentioned where it matters: the embedding model behind job matching (D5), or the model a project calls, in that project's summary. Mention AI only where it does work that fixed rules could not do. Never suggest AI where the code follows fixed rules: the analysis, the music, CI status and Evidence Mode.

## Working process

- Work one pipeline stage at a time. Each stage ends at a gate (see `PLAN.md` section 5); the gate checks are run and reported before the next stage starts.
- Tests first. Never mark something done without running its tests.
- Every real choice goes in `DECISIONS.md`: what was picked, the alternatives, and why.
- After each stage, a teach-back: five plain-language bullets, plus the two hardest interview questions with strong answers.
- The IR schema and the score compiler are reviewed line by line by the owner, so they stay small and readable.
- If a requirement is technically wrong or unrealistic, say so directly and propose a fix.

## Testing standards

- Vitest for every package; fast-check property tests for the compiler; Playwright for the browser (list view with WebGL disabled, keyboard-only navigation, accessibility checks).
- Analyzer fixtures each have a hand-written expected IR. The fixture gate passes only when every fixture matches exactly in CI.
- Determinism: compiling the same IR twice, in separate processes, must give byte-identical output.
- CI runs `pnpm check`: lint, format check, typecheck, browser-safety check, tests.

## Commit style

- Small commits, one logical change each.
- Subject line in the imperative, lower case, no trailing period, under about 70 characters (for example `add ci state rules with tests`). A body explains why when it is not obvious.
- No co-author trailers and no "generated with" lines.
- Dependencies are pinned to exact versions, and only to releases at least one day old (the package manager's release-age policy).
