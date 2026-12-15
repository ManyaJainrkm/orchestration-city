# Decision log

Every real choice: what was picked, the alternatives, and why. Newest decisions at the bottom. Status is `decided`, `proposed` (waiting for the owner) or `superseded`.

## D1. TypeScript everywhere, Node 24 LTS, pnpm workspaces (decided, Dec 14)

- **Alternatives:** a Python pipeline with a TypeScript frontend.
- **Why:** one zod schema package is shared by the pipeline, the compiler and the browser, so the IR and score types cannot drift between the code that writes them and the code that reads them.

## D2. Vite + React single-page app (decided, Dec 14)

- **Alternatives:** Next.js.
- **Why:** nothing is server-rendered; all data is static JSON. Next.js would add a server runtime and conventions this app never uses. Vite gives simple manual chunking, which the 3 s gate needs (3D and audio load lazily).

## D3. Cloudflare Pages + one Pages Function (decided, Dec 14)

- **Alternatives:** Vercel with one serverless function.
- **Why:** immutable atomic deployments, a free tier, built-in rate limiting, and a platform AI binding, so the function holds no third-party key. The owner has deployed two earlier projects on the same platform. Vercel would work equally well.

## D4. `web-tree-sitter` (WASM) with pinned grammars (decided, Dec 14)

- **Alternatives:** native `tree-sitter` Node bindings.
- **Why:** no native compile step in CI, the same parser in Node and in a browser (needed for D11), and exact grammar files pinned and hashed into `manifest.parserVersion`. Slower than native; irrelevant at this scale.

## D5. Embeddings: Workers AI `@cf/baai/bge-base-en-v1.5` (decided, Dec 14; terms re-checked Day 6)

- **Alternatives:** a hosted proprietary embedding model.
- **Why:** the same model is used at build time and request time, which is required because vectors from different models cannot be compared. Open weights, so the choice is reproducible and explainable. Availability, limits and data-retention terms are verified on Day 6.

## D6. Vitest, fast-check, Playwright (decided, Dec 14)

- **Alternatives:** Jest.
- **Why:** native ESM and TypeScript, one runner for every package; fast-check for compiler properties; Playwright for no-WebGL, keyboard and accessibility checks.

## D7. String samples from VSCO 2 Community Edition, CC0 (decided, Dec 14; license re-checked Day 4)

- **Alternatives:** pure synthesis.
- **Why:** synthesized strings sound cheap and would fail the listening test. CC0 carries no attribution or license risk. Samples load lazily.

## D8. Fine-grained read-only token `REPO_READ_TOKEN` (decided, Dec 14)

- **Alternatives:** the default workflow token.
- **Why:** a separate, higher rate limit and an explicit read-only scope.

## D9. Low-poly 3D rendered as pixel art (decided, Dec 14)

- **Alternatives:** hand-drawn 2D sprites and tiles.
- **Why:** matches the pixel-art references while keeping one 3D scene where players animate from the score and the camera can enter the hall. Rendering at a low internal resolution also makes the phone frame-rate gate easier.

## D10. Identity: config stores only the GitHub login (decided, Dec 14)

- **Alternatives:** list commit emails in config.
- **Why:** no email in any tracked file. At run time the pipeline lists the commits GitHub links to the login and takes their author emails as "mine", held in memory only. New emails linked to the account are picked up automatically. Teammates' emails are never stored.

## D11. Visitor cities run entirely in the visitor's browser (decided, Dec 14; built after Dec 24)

- **Alternatives:** a serverless function that fetches and analyzes on demand.
- **Why:** no server, no token, no stored data, and visitors spend their own GitHub rate limit. The only cost before Dec 24: the analyzer core and compiler import no Node APIs, enforced in CI. Details in `PLAN.md` section 10.

## D12. TypeScript 6.0, pinned; dependencies at least one day old (decided, Dec 14)

- **Alternatives:** TypeScript 7.0 (the latest release).
- **Why:** the lint toolchain (typescript-eslint 8.75) supports TypeScript only below 6.1. Lint coverage matters more than the newer compiler for this project. The package manager's release-age policy rejected two packages published the same day, so the previous releases are pinned instead of adding policy exceptions: a release that has been public for a day has had a chance to be pulled if it was compromised.

## D13. Naming checks run in local git hooks, not in CI (decided, Dec 14)

- **Alternatives:** a naming scan script in the repo, run in CI.
- **Why:** a tracked scanner would have to contain, or trivially encode, the very words the rule bans. Local `pre-commit`, `commit-msg` and `pre-push` hooks block bad commits before they exist, and a local full-history scan runs before the first push and on Day 10.

## D14. Which workflows count as CI (decided, Dec 15)

- **Rule:** only test workflows: `tests.yml` in `f1-t/agentic-ai` and `saksh12/firsthour`, and the new CI workflows for the owner's three repos once merged. Deploy workflows (for example `setu`'s Pages deploy) do not count. Until a repo's CI workflow is merged, it shows "No CI configured".
- **Alternatives:** every workflow on the default branch.
- **Why:** "CI health" should mean tests and lint passing. A deploy failing for an account reason is not CI health, and a deleted deploy workflow (as in `venn-connections`) would otherwise show as failing forever.

## D15. CI state across several configured workflows (decided, Dec 14)

- **Rule:** each configured workflow gets its own state from its runs on the default branch. The repo state is the most severe: failing, then in progress, then stale/unknown, then passing. A repo with no configured workflows is "No CI configured".
- **Alternatives:** take the single latest run across all configured workflows.
- **Why:** with one latest run, a failing test workflow could be hidden by a later passing lint workflow.

## D16. `ciStaleAfterDays` = 30 (decided, Dec 15)

- **Alternatives:** 7, 90, or never stale.
- **Why:** a verdict older than a month says little about the repo today, so it shows as stale/unknown, which is neutral, not failing. Configurable per city.

## D17. Leave `setu` out of the hall (decided, Dec 15)

- **Finding (Day 1 audit):** `setu` has about 947 non-blank lines of JavaScript, but git blame credits 0 of its 829 lines in analyzable files to the owner's linked identity. Every JavaScript line was committed under a different author identity, an automated coding assistant.
- **Rule:** keep `setu` as a candidate (`included: false`) and leave it out of the hall.
- **Alternatives:** include it, which under the attribution rules means every file plays as accompaniment and Evidence Mode lists nothing for it.
- **Why:** a repo in the city should carry evidence the owner can defend line by line. An own repo with no owner-attributed code helps neither the music nor the recruiter view.

## D18. Fully qualified symbol IDs (decided, Dec 14)

- **Rule:** stable symbol IDs are `owner/repo/path/file.ext::symbol`, for example `f1-t/agentic-ai/agents/router.py::pick_persona`. Owner and repo are lower-cased; the path keeps its case. Motif seeds hash the full ID, never the bare function name.
- **Alternatives:** IDs relative to the repo (`path::symbol`); GitHub's numeric repo id as the prefix.
- **Why:** repo-relative IDs collide across repos (two `src/app.tsx::App` would play the same motif), and a bare function name collides everywhere (`main`, `handler`). The owner/repo prefix is readable in Evidence Mode and in a code review, which a numeric id is not. Cost, stated plainly: renaming or transferring a repo changes every motif in it, the same trade-off as a file move.

## D19. Starter-template code is listed in config and never counts as the owner's (decided, Dec 15)

- **Finding:** `cf_ai_deploycoach` began from a starter template in a single commit, so git blame credits every template line to the owner. In `src/server.ts` only the `analyzeLog` tool looks like the owner's own code; the weather, timezone, calculator and scheduling tools, the server management methods and the default `fetch` handler look like template code.
- **Rule:** a repo entry in `config/city.config.json` may carry `template.paths` (whole files) and `template.symbols` (`path::qualname`, a stable ID without the `owner/repo/` prefix). Listed code plays as accompaniment and never appears in Evidence Mode. Exclusion is per symbol and is not inherited: a nested function the owner wrote inside a template function stays the owner's. The owner confirms each list. An entry that matches nothing in the analyzed repo fails the run, so a list cannot go stale silently.
- **Alternatives:** name the upstream template repo and commit, and mark symbols whose structure fingerprint matches it (less manual, but more code, network access and a rule that is harder to explain); or leave template code credited to the owner (Evidence Mode would list template tools as the owner's work).
- **Why:** blame records who committed a line, not who wrote it. A short, reviewed list is explicit, explainable in an interview, and cheap. The IR keeps the measured blame share and the template flag side by side, so neither hides the other.
