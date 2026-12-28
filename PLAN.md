# Orchestration City: Build Plan

Status: DRAFT, waiting for approval. No code is written until this plan is approved.
Deadline: build complete on December 24, 2026.
Sources: the design doc (December 14, 2026) and the project brief. Where they conflict, the brief wins. Every conflict is listed in section 2.

---

## 1. What ships on December 24

In priority order. A lower item never takes time from a higher one.

1. **Analysis pipeline.** File filtering, Tree-sitter parsing (Python, JavaScript, TypeScript only), stable symbol IDs, a call graph with every edge marked `resolved` or `inferred`, entry points (including framework hooks), and a language-neutral codebase IR.
2. **Score compiler.** Reads only the IR. Deterministic score JSON. Three layers: notes (structure), fullness (30-day commits), tuning (CI health).
3. **Recruiter layer.** A list view that works with no WebGL and no sound, Evidence Mode, five CI states, and job-description matching that shows evidence and gaps (never a percentage).
4. **One concert hall** (AI and Agents, E minor, chamber strings, 120 BPM in half-time feel) plus a living sunset city seen at eye level (D38, Dec 19). The visitor walks it freely as her own 3D character (D39). Every public repo is recognised: concert halls spread through the city, the Conservatoire and the bandstand (D39, D40). Its streets are populated in every direction, with shops, terraces, a market, musicians and walkers placed by rule (D41).

Out of scope until after December 24: the other two halls, the Finale, the intercom, conductor mode, history replay, live webhooks, npm packaging, more languages, boats, visitor cities (section 10) and La Diva (section 9). (Since brought forward by the owner: visitor cities and La Diva, D48; people to talk to in the street, D64.)

The one Dec 24 change for visitor cities: the analyzer and compiler must run in a browser as well as in Node (section 10, "What changes now").

---

## 2. Where the brief overrides the design doc

| Topic | Design doc | Brief (wins) | Consequence |
|---|---|---|---|
| Deadline | MVP Jan 10, v1 Jan 20 | Build complete Dec 24 | Four weekly stages compressed into 10 days. See risk R1. |
| Matching benchmark | 15 to 20 job descriptions | About 10 | Smaller sample; see section 6.3 for a design that still says something. |
| Listening test | 5 listeners, 4 of 5 must pick real code | Two clips, run by Manya | Section 6.2 proposes a stronger protocol. |
| First-paint gate | 3 people find the best project in 30 s | Project info in under 3 s | Both are worth keeping; the 30 s test is optional. |
| Serverless functions | Two (matching, intercom) | One (embed the job description) | Intercom is out of scope. |
| Parser bindings | Node native bindings | Not specified | I propose `web-tree-sitter` (WASM) in Node; see D4. |
| CI weather | Eight weather states | Five CI states | Five states are the data model; streak length and flakiness are stored as attributes so richer weather (and La Diva) can be added later without a schema change. |
| Art direction | Stylized low-poly, "no mixing with pixel art" | Retro pixel-art Paris at sunset, per the reference images in `references/` | Low-poly 3D rendered through a pixel-art pipeline (D9, 4.10). React Three Fiber stays. |
| Landmarks | "Inspired by Paris, not a replica: no copied landmarks" | References show recognizable real landmarks in the skyline | Open decision, section 8. Default until decided: invented skyline silhouettes only. |
| Whose city | Manya's repos only | Brief: an explicit repo list in config, never "all repos of a user"; the browser reads only static JSON. Added Dec 14: visitors can build their own city | Manya's city keeps every brief rule. Changed Dec 17 (D36), at her request: her own public repos are found each run instead of listed by hand; the config keeps team repos, exclusions, template code and her text. Visitor cities run entirely in the visitor's browser on repos the visitor picks (up to six), with no server and no token added. Post-launch, section 10. |

---

## 3. Architecture

```
GitHub Action (daily cron + manual run)
  1. fetch     repo metadata, commits (30 days), workflow runs   [Octokit, paginated, rate-limit backoff]
  2. clone     each repo (partial clone, never executed)         [git blame for attribution]
  3. filter    skip vendored, generated, minified, binary, huge files
  4. parse     web-tree-sitter: Python, JS, TS, TSX              [per-file timeout, failures recorded]
  5. IR        symbols, calls, entry points, metrics, authorship  -> ir.json per repo
  6. compile   IR -> score                                        -> score.json per repo
  7. city      CI state, activity, plaque data                    -> city.json
  8. embed     summaries and evidence units                       -> embeddings.json
  9. publish   write data/<generationId>/..., then manifest.json, then build and deploy the site

Browser (static site)
  list view + Evidence Mode   (default route, no WebGL, no audio)
  hall + plaza                (lazy-loaded chunk: React Three Fiber, drei, Tone.js)
  job matching                (ranking runs in the browser; only the job description embedding needs the server)

One serverless function
  POST /api/embed   job description text in, vectors out. No logging, no storage, size cap, rate limit.
```

**Atomic publish.** The pipeline writes every artifact into a new folder `data/<generationId>/`, writes `manifest.json` last, then builds and deploys the whole site as one immutable deployment. The host swaps deployments atomically, so a visitor can never see a manifest pointing at half-written files. If any pipeline step fails, nothing is deployed and the last good deployment stays live; the site shows a stale badge when `manifest.generatedAt` is more than 7 days old. If one repo fails to fetch, its last good artifacts are carried forward from the live manifest and marked stale, and the other repos still update.

**Generated data is not committed to git.** It is produced in CI and deployed. This keeps teammates' derived data out of git history and keeps the repo small. Each run's artifacts are also uploaded as a workflow artifact for debugging.

**Source text is never published.** Artifacts contain paths, line ranges, symbol names, metrics and GitHub permalinks, never code bodies. This avoids re-hosting team code, keeps JSON small, and removes a whole class of injection risk.

### Proposed stack (each line becomes a DECISIONS.md entry on Day 1)

| ID | Layer | Choice | Main alternative | Why |
|---|---|---|---|---|
| D1 | Language | TypeScript everywhere, Node 24 LTS (already installed on your laptop), pnpm workspaces | Python pipeline + TS frontend | One schema package (zod) shared by pipeline, compiler and browser, so the IR and score types cannot drift between producer and consumer. |
| D2 | Frontend | Vite + React SPA | Next.js | Nothing is server-rendered: all data is static JSON. Next.js would add a server runtime, routing conventions and build complexity that this app never uses. Vite also gives simple manual chunking, which the 3 s gate needs (3D and audio in a lazy chunk). |
| D3 | Hosting | Cloudflare Pages + one Pages Function | Vercel + one serverless function | Immutable atomic deployments, free tier, built-in rate limiting, and an AI binding (D5) so the function holds no third-party key. You already deployed `cf_ai_deploycoach` and `venn-connections` on Cloudflare, so it is defensible from experience. Vercel is equally valid; I would switch with no other plan changes. |
| D4 | Parsing | `web-tree-sitter` (WASM) with pinned grammars, run in Node | Native `tree-sitter` Node bindings (the doc's choice) | No native compile step in CI, identical parser in any environment, and the exact grammar WASM files are pinned and hashed into `manifest.parserVersion`. Slightly slower than native; irrelevant at this scale. |
| D5 | Embeddings | Cloudflare Workers AI `@cf/baai/bge-base-en-v1.5` (768 dims) | OpenAI `text-embedding-3-small` | Same model at build time (REST, from the Action) and at request time (binding, from the function), which is required: vectors from different models cannot be compared. Open-weights model, so the choice is reproducible and explainable. No key in the function. To verify on Day 6: current availability, limits, and the provider's data-retention terms, which the privacy note must state honestly. |
| D6 | Tests | Vitest, fast-check (property tests), Playwright (smoke + no-WebGL + accessibility via axe) | Jest | Fast, native ESM and TS, one runner for every package. |
| D7 | Audio samples | Strings from VSCO 2 Community Edition (CC0), a small subset, compressed | Pure synthesis | Synth strings sound cheap and would sink the listening test. CC0 means no attribution or license risk (license re-checked on Day 4 before any file is added). Samples load lazily, after the first screen. |
| D8 | GitHub access | Fine-grained read-only token in Actions secrets as `REPO_READ_TOKEN` | Default `GITHUB_TOKEN` | All six repos are public, so the default token could read them, but a dedicated token has a higher, separate rate limit and an explicit read-only scope. |
| D9 | Visual style | Low-poly 3D scene rendered at low internal resolution, nearest-neighbor upscale, fixed sunset palette, outline pass | Hand-drawn 2D sprites and tiles | Matches the pixel-art references while keeping one 3D scene where players animate from the score, the camera can enter the hall, and La Diva can later stand in the same world at the same scale. 2D sprites would need hundreds of hand-drawn frames. Side benefit: shading far fewer pixels makes the phone frame-rate gate easier, not harder. |

Environment and secret names: `REPO_READ_TOKEN`, `EMBEDDING_API_KEY` (Workers AI REST token, Action only), `DEPLOY_API_TOKEN`, `DEPLOY_ACCOUNT_ID`. No `LLM_API_KEY` is needed in scope, because nothing in scope calls a generative model.

### Repository layout

```
packages/schema      zod schemas + types: config, IR, score, city, manifest, embeddings (versioned)
packages/analyzer    filter, parse, symbols, call graph, entry points, attribution, IR writer
                     (core takes file contents in memory; no Node APIs, so it also runs in a browser Worker)
packages/compiler    IR -> score. Pure functions, no I/O, no clock, no Math.random, no Node APIs
packages/matcher     skill taxonomy, keyword index, hybrid ranking (shared by benchmark and browser)
packages/pipeline    fetch, clone, orchestrate, publish
apps/web             list view, Evidence Mode, hall, plaza, audio engine
functions/api        embed endpoint
fixtures/            analyzer test corpus, each with expected IR
scripts/             repo audit, naming scan, clip export, benchmark
docs/                ENGINEERING_RULES.md, IR and score format notes
config/city.config.json
```

---

## 4. Key technical designs (summaries; full specs go in docs and DECISIONS.md)

### 4.1 Stable symbol IDs
Fully qualified: `<owner>/<repo>/<path>::<qualified name>`, for example `f1-t/agentic-ai/agents/router.py::pick_persona`, `manyajainrkm/venn-connections/src/app.tsx::App`. Owner and repo are lower-cased (GitHub treats them case-insensitively); the path keeps its case. Motif seeds hash the full ID, never the bare function name, so `App` in two repos gets two different motifs. Decided Dec 14 (D18). Nested functions use `outer/inner`. Anonymous functions (inline callbacks) use `<parent>/<anon:k>` where `k` is the ordinal among anonymous siblings. Redefinitions in the same scope get `#2`. Line numbers are never part of an ID, so edits that move code do not change identity. Known limit: renaming a symbol, moving a file, or renaming or transferring a repo creates new IDs (new motifs). This is stated in the docs, not hidden.

### 4.2 Call edges
- `resolved`: target found through lexical scope, same-module definition, `self`/`this` inside the defining class, or an import of an in-repo module.
- `inferred`: target guessed, for example `obj.save()` matched by name to in-repo methods; the edge stores the candidate list.
- External calls (libraries) are counted per function but are not edges.
- `getattr`, computed property calls and dynamic imports are counted as `unresolvable` per function so the IR records what it could not see.

### 4.3 Entry points (each stores its kind and the rule that matched, so it can be explained)
Python: `if __name__ == "__main__"`, `main`, Flask/FastAPI route decorators, Click/Typer commands, pytest `test_*` and unittest methods.
JS/TS: `package.json` `bin`/`main`, exported React components, file-based routes (including TanStack Start `createFileRoute`, used by `venn-connections`), Express-style handlers, Workers `export default { fetch }`, Durable Object classes, `it`/`test` blocks.
Final rule list is set by the Day 1 audit, which shows which frameworks the six repos actually use.

### 4.4 Attribution (team repos)
`git blame -w -M -C` with an ignore-revs list for pure formatting commits. A function is yours if you authored the majority of its non-blank lines; the IR stores the exact share. Limit, stated plainly: blame credits the last person to change a line, not who designed it.

**Identity (D10).** The config stores only the GitHub login `ManyaJainrkm`. At run time the pipeline asks the GitHub API which commit emails are linked to that login and treats those as "mine". No email address is written to any tracked file, teammates' emails are never stored, and a new email linked to the account is picked up automatically. Checked December 14: every commit linked to the login in all six repos uses one name and one email, and no unlinked commit appears to be yours.

**Team repo share, measured December 14 (commits on the default branch):** `f1-t/agentic-ai`: 9 of 625 commits and 6 of 148 merged PRs are yours. `saksh12/firsthour`: 2 of 128 commits and 1 of 35 merged PRs. Commit counts do not measure code share, so the Day 1 audit measured your share of current non-blank lines in analyzable files with `git blame -w -M -C`: `f1-t/agentic-ai` 923 of 49,790 lines (1.9%), `saksh12/firsthour` 1,176 of 10,911 lines (10.8%). Full results: `docs/audit/2026-12-14.md`. If it is small, the team sections will be mostly accompaniment and Evidence Mode for those repos will be short. That is the honest outcome, and it is what Evidence Mode is for. Your role on a team (design, reviews, pairing) can appear in Evidence Mode only as clearly labelled text written by you, kept separate from code-measured evidence.

### 4.5 Score compiler (proposal; you review line by line)
_Changed Dec 22 to 23 (D51, D52): the rules are now `docs/score-rules.md`, version 2. The points below on E minor cells and on whose code plays the melody describe version 1._

- Integer time only: ticks on a 16th-note grid, MIDI pitch numbers, integer velocity. No floats in the score, which makes byte-identical output easy to guarantee.
- Motif identity: a seeded PRNG (seed = hash of the stable symbol ID) picks the contour and rhythm cell from a small library of hand-written E minor cells. Variations come from structure: size sets phrase length (2 or 4 bars), branch count adds syncopation, loops become ostinatos, nesting depth sets register, self-recursion plays as a canon, mutual recursion trades the theme between two voices, duplicate fingerprints play in unison, inferred edges play quieter than resolved ones, unreferenced functions play softly in the background.
- Composition rules: phrase arcs, cadences at phrase ends, call and response between sections, everything snapped to E minor and the grid, per-section pitch ranges, a voice cap per hall.
- Layers: fullness (how many players and how loud) from 30-day commit counts; tuning from CI state. "No CI configured" and "stale/unknown" are always in tune.
- Your code plays the melody; teammates' code plays softer accompaniment.
- Canonical JSON writer: sorted keys, fixed field order, no timestamps. Generation time lives only in `manifest.json`, otherwise the determinism test could never pass.

### 4.6 CI states
Computed from workflow runs on the default branch, **only for workflows listed in config** for that repo. This matters now: `venn-connections` has no workflow files today, but its last run is a failed run of a deploy workflow that was later deleted. A naive "latest run" rule would show it as failing forever.

| State | Rule (draft) |
|---|---|
| passing | latest completed configured run concluded `success` |
| failing | latest completed configured run concluded `failure` or `timed_out`; stores `failingSince` and `consecutiveFailures` |
| in progress | newest configured run was running at snapshot time; the last verdict is still shown in Evidence Mode |
| no CI configured | no configured workflows. Neutral styling, never red |
| stale/unknown | fetch failed, or the last completed run is older than a configurable threshold |

`cancelled` and `skipped` runs are ignored when choosing the verdict. A newer run's timestamp always wins over an older one. Unit tests cover every row plus the edge cases.

### 4.7 Job matching
1. Skill tags: a hand-curated taxonomy with aliases (for example "k8s" to Kubernetes) applied to both the job description and your config tags.
2. Keywords: BM25 over evidence units (your summaries, capabilities, and the symbol and file names they link to).
3. Embeddings: the job description is split into requirement lines; each is embedded and compared with evidence-unit embeddings.
4. Fusion: reciprocal rank fusion of the three rankings. No hand-tuned weights, so there is nothing to overfit on 10 job descriptions.
5. Output per requirement: "met by" (repo, capability, file or symbol link) or "not shown in these projects". Never a percentage.
If the function fails, matching still runs on tags and keywords and the UI says semantic matching is unavailable.

### 4.8 Audio and visual sync
One shared transport. Since D43 (Dec 19) that is the audio clock itself, `AudioContext.currentTime`, with no Tone.js. Visuals pull from it every frame (read time, find which notes are sounding) instead of relying on per-note callbacks, so a dropped frame never desynchronizes the stage. Output latency from the audio context is subtracted. The gate measures the offset between scheduled note time and the frame that shows it.

### 4.9 Untrusted repo content
Never install, build or run anything from analyzed repos. Clone with LFS smudging off, symlinks skipped, per-file size cap and parse timeout (in a worker), and a per-repo file cap. In the browser, every repo-derived string renders as text only; links are built from config (`https://github.com/<owner>/<repo>/blob/<sha>/<path>#L..`), never taken from repo content.

### 4.10 Art direction: pixel-art Paris at sunset
Targets: `references/city-plaza-sunset.webp`, `references/city-plaza-dusk-canal.webp`, `references/hall-interior-strings.webp`. We adapt their layout, palette and lighting; a 3D scene built in two days will be simpler than a detailed 2D illustration, and that is expected.

Rendering pipeline (one post-processing chain, shared by plaza, hall and later La Diva):
1. Low-poly meshes, flat shading, small textures with nearest-neighbor filtering, emissive windows and lamps.
2. Render to a low-resolution target (internal height tuned on your phone), then upscale by a whole-number factor with nearest-neighbor sampling so every "pixel" is the same size.
3. Bloom on lamps and windows at low resolution, then quantize to a fixed palette sampled from the references, with ordered dithering on the sky gradient only.
4. Outline pass from depth and normal edges.
5. Fixed hero camera angles with short eased moves, and camera positions snapped to the pixel grid when still, which prevents "pixel crawl" shimmer.

All text and controls stay in the DOM at native resolution, so they remain sharp, readable and accessible. The list view uses the same palette but is plain, fast HTML.

**Plaza for December 24** (a slice of the references, not the whole city):
- Round fountain square in the center; a boulevard axis from the square to the concert hall steps.
- The hall at the end of the boulevard: domed facade, arched windows, treble-clef banners. Inspired by Paris opera houses, not a replica.
- Superseded on Dec 19 (D39, D40): each repo is a concert hall in a small square of its own or on a bridge street, its name painted on a marquee over the doors and its CI weather above. Smaller repos are rooms in the Conservatoire, forks with her commits stand on the bandstand, and private repos are Classified plaques.
- A canal with one stone bridge along the front edge. Cheap water shader. It is also where La Diva will rise later.
- Lamps with bloom, glowing windows, a painted backdrop layer for the distant skyline.
- Moved into active scope on December 19 by Manya: 3D pedestrians, cafe diners and a street musician, with the visitor as a 3D figure (docs/checklist.md section 9). Later the same day, on her directive to populate the city in every direction (D41):
  - the background street grid reaches the edge of the walkable city, so no view ends in open ground;
  - every background block has a ground floor, a shop of one of six kinds or a home, and a scene in its lane;
  - the square has a market, two cafe pavilions, sitters, a musician and people at the fountain;
  - walkers, couples, cyclists and dog walkers use every lane, the boulevard and the bridge streets.
- Boats stay later.
- Everything in the city is real 3D geometry: trees, people, the visitor, vehicles, furniture. The pixel look comes from the palette pass, flat shading and outlines, never from sprites or camera-facing cards.

**Hall interior** (from `hall-interior-strings.webp`): proscenium stage with red curtains, a tall arched window showing the sunset skyline behind the stage, a chandelier, side balconies. Each repo is a section seated in an arc, each file is a player (instanced low-poly musicians, a visible cap per section; remaining files sit in a "back desk" that plays as one quiet voice). The visitor enters through a side doorway, which is the door click; the camera then settles in the aisle view of the reference. A static conductor figure and seated audience silhouettes are optional polish. `hall-interior-brass.webp` is the post-launch Products and Hacks hall.

---

## 5. Day-by-day plan

Each stage: tests first, small commits, gate checks run and reported before the next stage starts. Each stage ends with a teach-back (5 bullets plus the 2 hardest interview questions with answers).

### Day 1 (Dec 14 to 15): scaffold and rules
- `git init` this folder as its own repository (see R0).
- Local-only setup: exclude the local agent rules file and agent folder via `.git/info/exclude`; install `pre-commit`, `commit-msg` and `pre-push` hooks (the pattern is assembled at runtime so the hook file never contains the plain words; `pre-push` also checks branch names and every commit being pushed); turn off co-author and "generated with" lines in user-level settings and show you the diff.
- Workspace scaffold (pnpm, TS strict, ESLint, Prettier, Vitest), `docs/ENGINEERING_RULES.md`, `DECISIONS.md` (D1 to D8), `README.md` skeleton, `config/city.config.json`.
- `scripts/audit.ts`: for every configured repo, report visibility, languages, analyzable file counts after filtering, test files, test frameworks, workflows, CI state under the 4.6 rules, and for `setu` whether its JavaScript is meaningful (lines of JS outside vendored files, number of functions).
- CI for this repo: lint, typecheck, tests.
- CI workflows (lint plus tests) for `Sage-Project`, `venn-connections`, `cf_ai_deploycoach`, delivered as one pull request per repo for you to merge. Where a repo has no tests, I add a few real ones so CI means something.
- Naming scan before the first push: `git ls-files`, full history scan of contents and messages, branch names; report.
- **Check:** scaffold CI green, hooks proven to block a test commit containing a banned word, audit report reviewed with you.

### Days 2 to 3 (Dec 16 to 17): analysis pipeline
- IR schema draft first (for your line-by-line review), then fixtures with hand-written expected IR: direct calls, recursion, mutual recursion, loops, conditionals, nested functions, callbacks, decorators, dynamic dispatch, multiple entry points, generated files. Python and TS versions of each where meaningful.
- Filter, parse, symbols, edges, entry points, metrics, duplicate fingerprints, attribution, IR writer, partial-failure handling (a fixture with a deliberately broken file).
- Analyzer core imports no Node APIs (disk and network live in `packages/pipeline`); a CI step bundles it for the browser so a stray Node import fails the build (section 10).
- Run on all real repos; report per-repo parsed, failed, unsupported counts.
- **GATE:** every fixture matches its expected IR in CI.

### Days 4 to 5 (Dec 18 to 19): score compiler and player
- Compiler for one repo, a minimal Tone.js player page, listen, then the whole hall.
- Determinism test: compile twice in separate processes and compare bytes; property tests (all notes in E minor, all onsets on the grid, voice cap respected).
- Offline render to WAV for the listening clips (6.2).
- **GATE:** determinism test passes in CI; two clips (real, control) exported for your blind test.

### Days 6 to 7 (Dec 20 to 21): recruiter layer and deploy
- Pipeline Action end to end, atomic publish, first deploy.
- List view (default route, no WebGL or audio needed), Evidence Mode, five CI states, classified plaque building.
- Skill taxonomy, keyword index, embed function, hybrid ranking, requirement-level evidence and gaps; benchmark script.
- Playwright: list view with WebGL disabled, keyboard-only navigation, axe check.
- **GATE:** hybrid beats semantic-only on your labeled benchmark (6.3); project info usable in under 3 s (6.4).

### Days 8 to 9 (Dec 22 to 23): hall and plaza
- Door with audio unlock and a low-pass sweep (muffled to clear over about 1.5 s), stage with sections and players (instanced meshes), players animate from the Transport, mute-all, volume, keyboard navigation, `prefers-reduced-motion` (static stage, list view default).
- Pixel-art pipeline (4.10) built first and tested on the phone profile before any detailed modelling, because it sets the frame budget for everything else.
- Hall interior as in 4.10.
- Plaza as in 4.10: square, fountain, boulevard, hall facade, one block per repo, canal and bridge, CI weather. Weather is the first thing cut if late, then decorative detail.
- Vibrance is required, not polish (Manya, Dec 17): a palette of 48 to 64 colours sampled from the two plaza references instead of the 21 picked by eye, bloom on lamps and windows, and cheap batched detail (flower boxes, blossom trees, striped awnings, cafe tables, canal reflections, gilded hall trim).
- Perf overlay (fps, frame time p95, JS heap where the browser exposes it).
- **GATE:** sync offset measured and reported; load time, frame rate and memory on a laptop and on your mid-range phone (6.5).

### Day 10 (Dec 24): bug bash and launch docs
- Bug bash, final naming scan with report, README (architecture diagram, setup, limitations, decision log), demo shot checklist, `[N]` placeholders for all measured metrics.

**Cut order if late:** plaza weather, then hall animation polish. Never cut: tests, gates, list view, Evidence Mode.

### Revised December 19: the last five days (D38)
Manya, Dec 19: the plaza from above is "just a picture" and reads as a cheap cluster of buildings; the city must be alive and seen from the visitor's own eye level, as in the stroll storyboard. Her reference images are her own original work, so they are matched as closely as the low-poly pixel style allows, not only "adapted". The days from here:
1. **A living city** (Dec 19 to 20). The scene redraws every frame. Clouds drift, the canal shimmers and its lamp reflections ripple, the fountain sprays, lamps flicker, trees sway, blossom falls. The opening view is storyboard frame 1: low, across the canal, a third of the frame sky.
2. **The walk** (Dec 20 to 22). One fixed path at eye height from the canal bridge, through the square, up the boulevard to the hall doors: arrow keys or WASD, taps on a phone, drag to look around. Plaza design steps 4 and 5 (nature and street detail) move into this step, because boxes look cheap up close: blossom trees, cafe tables and awnings, benches, flower boxes, railings, the facade kit. Signs stay readable and clickable along the way.
3. **The hall** (Dec 22 to 24). The walk ends at the doors and carries the visitor into the hall, where the music plays: `docs/hall-design.md`.

Moved past December 24, plainly: the matching benchmark gate (6.3), Playwright with axe, and README polish. The blind listening test and the phone gate stay, because they need Manya more than build time. Free walking replaced the fixed path (D39), and the lanes, pedestrians and street scenes came into scope on December 19 (D41, docs/checklist.md section 9). Still after launch: the corridor into a hall's interior (11.2). (Greeting people and La Diva were built before it after all: D64, D48.)

**Where this stands, evening of December 19.**
- Step 1, the living city: built and checked in the game.
- Step 2, the walk: built and checked; free walking replaced the fixed path (D39), and every street is populated (D41). It awaits Manya's review (checklist sections 2, 3 and 9).
- Step 3, the hall: not started. Her decisions A, B and C in `docs/hall-design.md` were approved as recommended the same evening (D42, D43), so its first step, sound on the site, can begin.
- Nothing since `cb5cf7d` is committed; commits wait for her OK.

**Cut order for the five days:** hall balconies and chandelier, then players' bowing, then close-up street detail beyond the path. Never cut: motion in the city, the walk to the hall, the music, its controls and the Evidence links.

---

## 6. Gate protocols

### 6.1 Fixture gate
Expected IR files are hand-written before the analyzer code for that feature. A fixture documents what the analyzer cannot see (for example a `getattr` call) as explicitly as what it can.

### 6.2 Listening test
The control clip must match the real clip on everything except intent: same instruments, tempo, length, number of notes, note durations, register range and velocity distribution; only pitch choice and order are randomized within E minor. Otherwise listeners can tell the clips apart by density, which says nothing about composition.
Statistics: with 5 listeners and a 4 of 5 threshold, pure guessing passes about 19% of the time (6 of 32 outcomes). Recommendation: 3 clip pairs per listener (15 judgments with 5 listeners) and a threshold of 12 of 15, which guessing passes under 2% of the time. I will export 3 pairs; you can still use only one.

### 6.3 Matching benchmark
With six repos, "a labeled repo lands in the top 3" is passed by a random ranking about half the time, so that metric cannot separate the two methods. Proposal: you label each job description at the requirement level (which repo and capability meets each requirement, or "missing"). Metrics: precision at 1 of the evidence shown per requirement, and accuracy of the met/missing call. The method is frozen before you label, so it cannot be tuned to the test set. Results are reported for both methods, with the sample size, and with no significance claims at n of about 10.

### 6.4 Load gate
"Usable project information in under 3 s" measured as Largest Contentful Paint of the list view, Lighthouse mobile preset (throttled network and CPU), cold cache, on the deployed site. The 3D and audio chunk must not be in the critical path.

### 6.5 Device gate
I can measure the laptop and an emulated phone profile. Real phone numbers need your phone: I will add a perf overlay and a step-by-step script; you run it and send me the numbers. iOS Safari does not expose JS memory, so memory on an iPhone comes from Safari Web Inspector on your Mac.

---

## 7. Risks

| ID | Risk | Mitigation |
|---|---|---|
| R0 | This folder currently sits inside a git repository rooted at your home folder (it is a checkout of `cf_ai_deploycoach`). A stray `git add -A` could stage personal files into the wrong repo. | Day 1: `git init` here so this project is its own repository. Separately, you should decide what to do with the home-folder repo; I will not touch it. |
| R1 | Four weeks of design-doc scope in 10 days, with Christmas at the end. | Priority order, cut order, gates. Several gates depend on your time (listening test, labels, phone test); section 8 lists when I need each. |
| R2 | The music sounds random. | One repo first, listen before scaling; hand-written rhythm cells and cadences; matched control clip. |
| R3 | `f1-t/agentic-ai` CI on main has failed since Dec 2 (tests workflow). It is a team repo you do not own, so you cannot clear it before launch. | It will honestly show as failing. Options: ask the team to fix it, or accept it. Evidence Mode explains CI health is not code quality. |
| R4 | `f1-t/agentic-ai` is about 122 MB, with about 3 MB of Python. Some of that is likely data or generated code. | Partial clone, filtering, per-file caps; the audit reports exactly what is analyzed. |
| R5 | Static call resolution in Python and JS is approximate. | `resolved` vs `inferred` vs `unresolvable` in the IR; copy says "static structure". |
| R6 | Attribution by blame is imperfect. | Mailmap, ignore-revs, majority rule, share stored and shown. |
| R7 | Embedding provider retention or availability. | Verify terms on Day 6; degrade to tags and keywords if the function fails. |
| R8 | Phone frame rate. | Low internal resolution (D9), instanced players, capped draw calls, reduced-motion path, plaza weather cut first. |
| R9 | Pixel-art 3D shimmers when the camera moves. | Fixed hero angles, short eased moves, camera snapped to the pixel grid when still. |
| R10 | The references are detailed 2D illustrations; a 3D scene built in two days will look simpler. | Match layout, palette, lighting and silhouette first; detail is polish after Dec 24. |
| R11 | La Diva's concept may read as derived from existing giant-character videos. | Open decision before any La Diva work (section 9). |
| R12 | Visitor cities pull time away from the Dec 24 gates. | Post-launch. The only work before Dec 24 is keeping the analyzer and compiler browser-safe, enforced by a CI bundle check. |
| R13 | Visitors share GitHub's 60 requests per hour per IP (an office or campus network may already have used some). | About 19 requests for six repos, a visible budget meter, responses cached in the visitor's own session storage, and a clear "GitHub limit reached, resets at ..." message. |

---

## 8. Inputs needed from Manya, and when

| Needed | By |
|---|---|
| Approval of this plan | Before any code |
| Git author identity | Answered Dec 14: GitHub login `ManyaJainrkm` (see D10) |
| Go-ahead to create the public `orchestration-city` GitHub repo (the name is free today) | Day 1 |
| Go-ahead for the three CI pull requests | Day 1 |
| Which workflows count as CI per repo (proposal: tests workflows only; `setu`'s Pages deploy does not count) | Day 1 |
| One-paragraph summary and 3 to 5 capabilities per repo | Day 5 |
| Safexpress plaque text (approved by them) | Day 5 |
| About 10 job descriptions, labeled per requirement | Day 6 |
| Cloudflare account, plus the tokens created by you and stored as secrets (I cannot create accounts or keys) | Day 6 |
| Blind listening test | Days 5 to 6 |
| Phone test run | Day 9 |
| Where the reference images came from (made by you with an image tool, or someone else's art), so we know if they can be committed and how to credit them | Answered Dec 19: her own original work, no copyright issue; match them closely. The portrait-gallery mood image in `references/interiors/` was noted (11.8) as a game screenshot: to confirm with her before anything is taken from it |
| Real landmarks in the skyline: yes or no (the design doc says no) | Answered Dec 19: yes, as in her references (an Eiffel Tower silhouette in the far skyline) |
| Visitor cities: when | Answered Dec 14: after Dec 24, first post-launch feature, before La Diva. Analyzer and compiler stay browser-safe from Day 2 (section 10) |
| Order after Dec 24 of stroll mode and repo concert halls (section 11) against visitor cities (10) and La Diva (9) | Before post-launch work starts |
| Repo concert halls: keep the domed hall as the themed concert and give each repo building its own concert, or one of the two (11.8) | Answered Dec 17: both |
| Module rule and instrument families: the rule that groups files into sections and maps sections to instruments (11.4), reviewed line by line like the compiler | Before 11.4 is built |
| GitHub's logo on buildings and signs, as in the storyboards (11.8) | Before 11.6 |
| FleetPhoenix: her four orchestration pull requests merged by its owner, then it joins as a team repo (D37) | Whenever merged |
| Card text for `farmos-autopilot` (summary and capabilities) | Before it is featured |
| Review of the visitor, the people and the populated city (docs/checklist.md section 9; screenshots in `references/progress/populated/`) | Before they are committed |
| Hall decisions A (where the samples come from), B (no Tone.js) and C (what is cut first), in `docs/hall-design.md` | Answered Dec 19: all three as recommended (D42, D43; C is the cut order in PLAN 5) |

---

## 9. Post-launch: La Diva (not started until every Dec 24 gate passes and Manya says go)

**Built Dec 23 to 25, differently from the plan below.** What stands is docs/la-diva.md (D59 to D63, D65): she comes for failing tests, never for pull requests, her band is recorded, not synthesized, and she sings once, with the owner's own voice. The plan is kept as history.

A giant, deadpan opera-meets-pop performer who appears when a repo's main branch has been failing for several days. The city is in chaos; she is having a perfectly ordinary performance. That contrast is the joke. Concept sheets: `references/la-diva-concept-*.webp`. The final art direction is the character brief of December 14, which replaces the earlier gown design.

**Look.** Deliberately low-budget late-1990s game character, built in the same pixel-art pipeline as the city (D9) so she never looks pasted on. Tall, slightly exaggerated, a little awkward. Chunky lavender updo or bob made of a few large clumps. Warm medium skin, minimal heavy-lidded eyes, dark plum lips, a permanent unimpressed half-smile, very little facial geometry. Sleeveless, high-neck, knee-length midnight-blue sequin dress with a pixel sparkle pattern, long midnight-blue opera gloves, pearl drop earrings, silver-blue platform heels that read clearly in wide shots, a 1940s-style ribbon microphone.

**Trigger.** A repo's main branch has been `failing` for at least 3 days (configurable). Never for one failed run, `no CI configured`, `stale/unknown` or `in progress`. On by default in replay mode; behind an off-by-default toggle in the live city. Because 4.6 already stores `failingSince`, the trigger is a pure function, unit-tested against all five states and the threshold. Evidence Mode: "CI on main has failed for N days", linking to the failing workflow.

**PR behaviour** (added December 14)

| Stage | Rule (thresholds configurable) | City | Music | La Diva |
|---|---|---|---|---|
| New PR | opened since the previous snapshot | a small bell near the building, a golden envelope outside | unchanged | not present |
| Awaiting action | open longer than `prAwaitingDays` | envelope stays | unchanged | appears beside the building, tapping her heel, microphone in hand. Caption: "I believe we are waiting for an encore." |
| Stale PR | open longer than `prStaleDays` | glowing pending symbol on the building, nearby lamps flicker | the section's phrases stop on an unresolved half cadence (on the dominant) instead of the tonic | performs |
| Merged | merged since the previous snapshot | building lights turn gold | the withheld cadence resolves to the tonic | a short, dismissive bow, then she leaves through the river (`sink`) |
| Closed without merging | closed since the previous snapshot | envelope removed | phrases resolve normally | leaves without a bow |

Rules that keep it honest and calm:
- Counted: open, non-draft PRs targeting the default branch, opened by people. Drafts and bot PRs (for example dependency updates) never summon her.
- One La Diva at a time. Precedence: CI failing for the threshold, then stale PR, then awaiting PR; ties go to the oldest.
- The data is a daily snapshot, so "new" means "since the last snapshot", never a live notification. Live arrival needs webhooks, which stay out of scope.
- The two musical signals stay separate: failing CI detunes a section, a waiting PR withholds its cadence. A listener can tell them apart.
- Copy says "waiting for review or merge", never anything about quality. Evidence Mode: "PR #N has been open for N days", linking to the PR. PR titles are untrusted text, rendered as text.
- Same visibility rule as the CI trigger: on in replay mode, behind the off-by-default toggle in the live city.
- Data: the pipeline adds a PR summary per repo to `city.json` (number, opened, merged or closed time, draft and bot flags, link). The stage logic is a pure function of that summary and the snapshot time, unit-tested for every stage, the thresholds, drafts, bots, closed-unmerged, and precedence against the CI trigger.

What the data looks like today (checked December 14): none of the six repos has an open PR. The four solo repos have never had one. All PR history is in the team repos (at least 100 closed PRs in `f1-t/agentic-ai`, 38 in `saksh12/firsthour`). So in the live city this behaviour would almost never fire, and in replay mode nearly every event would be about teammates' PRs. See the open decisions below.

**Clips** (exact names, all inside one `La_Diva.glb`): `idle`, `rise`, `walk`, `high-note`, `bow`, `sink`, plus `heel-tap` (an impatient idle loop with a readable heel contact event) for the PR behaviour. The dismissive bow is a faster, shallower playback of `bow` unless it reads poorly, in which case it becomes its own clip, `bow-dismissive`. Authored at 24 or 30 keyframes per second and interpolated at display rate, so motion is smooth while the posing stays stiff and old-game-like.

**Technical design**
- Build: a Blender Python script, committed to this repo, that generates the mesh from primitives, the skeleton and weights, the shape keys and all six clips, then exports the GLB and renders the front, side and three-quarter previews headless. Reproducible, reviewable line by line, and provenance is clear because every vertex comes from our own code. Blender is free and its license does not apply to what it outputs. Blender is not installed yet. Hand touch-up of the face and hair in Blender is allowed if the scripted version lacks charm.
- Budget: 5,000 to 10,000 triangles, 512 or 1024 textures with nearest filtering, plus a second level of detail at roughly a quarter of the triangles for distant shots. Modelled at human height in meters, scaled up in the scene.
- Separate parts: body, dress, gloves, shoes, hair, earrings, microphone. Legs and feet fully modelled and rigged; shoes never merge with the ground.
- Events: glTF has no standard for animation events, so foot contacts (and note start and end in `high-note`) are stored as times in each animation's `extras` field. The engine fires an event when the animation clock crosses one. Unit-tested.
- Mouth: a `mouthOpen` morph target, driven by the amplitude of her synthesized Tone.js voice, so her mouth follows the note exactly.
- Destruction: stylized only, never people. Props (carriage, lamp, market stall) have an intact and a broken version plus a few instanced debris pieces, swapped on a footstep event within a radius. No physics engine.
- Water: instanced particles in the engine, not in the GLB.
- Audio: a sustained, detuned soprano-like synth voice in Tone.js, synced to the section's detuning on the shared Transport. No recordings, no samples of any song.
- Loading: lazy import, so she adds nothing to initial load. Reduced motion shows a still frame of the cracked hall. Mute-all silences her.
- Any animation or asset library is license-checked and recorded in DECISIONS.md.

**Open decisions before any La Diva work**
- Originality review of the overall concept (a giant singer rising from water and walking through a city) against existing giant-character videos, and how the README describes her origins.
- Whether she may appear over team repos Manya does not own. This now matters more: with the PR behaviour, almost every event she would react to is a teammate's PR.
- Values for `prAwaitingDays` and `prStaleDays`.
- Whether the city should show a measured review-speed stat in replay mode (for example the median time from PR opened to merged), as the design doc suggests for CI recovery. Shown only as a measured value, never estimated.

**Gate.** Never appears for no-CI, stale or in-progress repos; phone frame rate stays within budget with her on screen; numbers reported.

---

## 10. Post-launch, first: visitor cities ("Build your city")

**Built Dec 22 to 24** (D48, D57, D59): up to twelve halls instead of six repos, and team repos too. The plan is kept as history.

Decided December 14: first feature after launch, before La Diva. Not started until every Dec 24 gate passes and Manya says go. The browser-safe constraint below applies from Day 2.

A visitor types a GitHub username and gets their own small Parisian city: a plaza with one building per repo, CI weather, and a hall where their code plays. Manya's city stays the front page, because recruiters come to see hers. "Build your city" is the hook that makes other people try it and share it.

**D11. Visitor cities run entirely in the visitor's browser.** Checked December 14: GitHub's REST API and its raw file host both allow requests from any website (CORS `*`), and the API allows 60 requests per hour per visitor IP without a token. GitHub's GraphQL API refuses requests without a token.
- No server, no token, no database. Manya's token never serves visitors (it stays in Actions secrets), and visitors spend their own rate limit, not hers.
- The username goes in the URL fragment (`/#/city/<login>`). Browsers never send the fragment to the server, so it cannot appear in hosting logs, and the link is still shareable.
- Nothing about a visitor is stored or logged by us.
- Alternative rejected: a serverless function that fetches and analyzes on demand. It would need a token for rate limits, CPU time per request, abuse protection and a policy for stored results, and it would break the brief's "one serverless function" rule.

**Flow**
1. One request lists the visitor's public repos. Forks and archived repos are left out. The six most recently pushed are preselected and the visitor can change the selection. Never "all repos".
2. Per selected repo: the file tree (1 request), workflow runs on the default branch (1), commits in the last 30 days (1). About 19 requests for six repos, inside the hourly limit. A budget meter shows what is left. At the limit, the page says when GitHub resets it.
3. Python and JS/TS files come from the raw file host, which does not report against the API limit (to confirm under load; fetches are capped and spaced either way). The same analyzer parses them in a Web Worker so the page stays responsive. Per-repo caps on file count and bytes; anything over a cap is listed as not analyzed.
4. The same compiler turns the IR into a score. Same code in, same music out, in Node or in a browser.
5. Repos with no Python or JS/TS still get a building and CI weather, labelled "language not analyzed yet".

**Honest labels for visitor cities**
- No contribution awareness: line-level authorship needs the GraphQL API, which needs sign-in. Every file plays as melody, and the page says the city is built from all public code in these repos, not only code the visitor wrote.
- CI health uses every workflow on the default branch, because there is no per-repo config. The label says so and links to the runs.
- No job matching for visitors. Evidence Mode still shows symbols, entry points and permalinks.
- Private repos are never shown.

**Security.** Repo content is untrusted data: parsed, never executed, inside a Worker, with size and time limits per file. All names and paths are rendered as text. Strict Content Security Policy. A hostile repo can at worst make its own city slow, and the time limits cap that.

**What changes now (the only Dec 24 cost).** The analyzer core and the compiler take file contents in memory and import no Node APIs. All disk and network access lives in `packages/pipeline` (Node) or a thin browser fetcher added later. A CI step bundles both packages for the browser, so a stray Node import fails the build. This is cheap now, avoids a rewrite later, and makes both packages easier to test.

**Estimate.** About 3 working days after launch: fetcher with budget meter, Worker wiring, repo picker, labels, tests with recorded GitHub responses (including the rate-limit and over-cap paths), and a Playwright flow.

**Gate.** A city for a sample public account builds within [N] s on a laptop and on the phone profile; a Playwright network check confirms no request to our own site carries the username; the rate-limit and over-cap paths pass their tests.

---

## 11. Post-launch: stroll mode and repository concert halls

Manya's brief of December 17, in her words: `docs/concert-halls-brief.md`. Storyboards, local only: `references/interiors/` (`stroll-storyboard.png`, `repo-concert-storyboard.png` and mood images). This section is the plan for building it. Where they differ, the brief wins unless this section gives a reason and she has agreed. Not started until every Dec 24 gate passes and she says go.

**Her three non-negotiables.**
- **M1.** The conductor conducts the generated score: tempo, section entrances and transitions, never a free-running animation.
- **M2.** Modules are selectable: hear one alone and see exactly which files it is.
- **M3.** Real evidence is reachable from the hall: source, architecture, demos, GitHub.

**What already exists to build on.** One score per repo with its tempo, every phrase's start, role and symbol, and every note's player, where a player is a file (D26). One shared transport that visuals read every frame (4.8). Evidence Mode, with permalinks pinned to the analyzed commit. The plaza scene and pixel pass (D35), and repo discovery (D36).

### 11.1 Stroll mode
- Arrow keys or WASD walk; dragging, or pointer lock with Esc to leave, looks around; on a phone, an on-screen stick and drag. Since D38 (Dec 19) the eye-level view is the default, and since D39 free walking with collision ships on December 24 instead of one fixed path. A still establishing view is the reduced-motion view; the list view stays the route for keyboard and screen-reader visitors.
- Collision against building footprints from the pure layout functions, so it can be tested without WebGL.
- Street level needs a facade kit: doors, cornices, balconies with flowers, shop fronts, the canal walk and a garden. From above, boxes are enough; at eye level they are not, which makes this kit most of the work.
- Moving cameras make pixel art shimmer (R9). Snap the camera to the pixel grid whenever it stops, keep moves smooth, and measure how much shimmer is left while walking.
- Pedestrians, cafe sitters and street musicians are in the city since Dec 19 (D41). Greeting them (storyboard 8): two can be talked to since Dec 25, and since Dec 28 a third at the bandstand; they call to whoever is new and lead them to the Conservatoire first (D64, D66, docs/friends.md).
- The city keeps the real calendar since Dec 28: light snow in winter, showers now and then in spring (D69, docs/seasons.md).

### 11.2 Entering a building
Walk up to a door and press Enter or click it: the doors open, light spills out, and one continuous camera path carries the visitor down a short corridor into the auditorium while the interior loads (it is lazy, like the plaza). Leaving is always one key or button away and walks back out to the street (brief 12F).

### 11.3 The repo hall interior
One shared interior kit: stage and proscenium, velvet curtains, chandeliers, curved balconies, gilded panels and arched windows. Variations by hall theme (brief 14), never a new style per repo. The repo's name and summary above the stage are DOM text, as on the plaza (brief 15).

### 11.4 Modules as orchestra sections (M2)
- **Module rule.** A module is a folder, by one fixed rule: the first level of folders under the repo's source root (such as `src/api` or `src/components`), with small folders merged into "Other". A section is labelled with its folder name. It gets a role name such as "UI" or "Data" only when a written rule supports it (for example, most of its files import React). The brief's Frontend, Backend, Data and Infrastructure are its own examples, and the analyzer cannot tell them apart honestly without such a rule.
- **Solo and mute.** Every note names its file, so a module's layer is the notes whose player is in that folder. Gains ramp over a beat or two rather than cutting (brief 11).
- **The silence problem, stated plainly.** D28 plays the owner's code in reading order until 64 seconds are used. A module the reading order does not reach would be silent when soloed, which would look broken. Proposal: compile each module as its own layer, read from that module's entry points within its own budget, and play the full piece as all the layers together. This changes the compiler, so Manya reviews it line by line, and the listening test runs again.
- **Instrument families.** The score knows only five string voices today. Brass, woodwinds, keys and percussion need score version 2 and more samples (VSCO 2 CE has them, CC0; licence re-checked, size budget set). Mapping a module to a family is a fixed rule, decided and reviewed like D28.
- **Musicians.** A capped number per section, never one per file (brief 4; 4.10 already caps players and seats the rest at a back desk). Files and functions appear when a section is selected. The function list is Evidence Mode filtered to that module, so every name links to its source (M3).
- **Infrastructure.** Dockerfiles, Kubernetes files and CI workflow files have no functions, so no code-derived notes. They appear in the module gallery and play nothing. Percussion keyed to CI runs would not come from code, so it is not planned.

### 11.5 The conductor (M1)
The beat comes from the score's tempo on the shared transport. A cue to a section comes from that section's next phrase start, dynamics from note velocities, and the cut-off from the score's end. Pause lowers the baton; solo turns the conductor to that section. A test checks that every cue lands on a phrase start, and the sync gate (4.8) measures the offset on screen.

### 11.6 Panels and evidence (M3)
- **Project details.** Name, summary, languages from the IR, CI state, activity, and links to GitHub and the live deployment, taken from config. Frameworks only from dependency files by a fixed rule; this is new pipeline data. Open pull requests and issues are counts from the daily run, shown with their date, never called live.
- **Activity.** A commit heatmap and timeline for the owner's repos. In team repos, only the owner's own commits, so teammates' names and messages are not published (as in D32).
- **Architecture.** A module dependency graph drawn from the IR's resolved call edges between modules: verified by analysis. Database, API and deployment diagrams only as the owner's own labelled content, never inferred.
- **Demo.** Screenshots she supplies, a video and the live deployment link. Nothing from an analyzed repo runs on this site (4.9).

### 11.7 CI and the music
Changed Dec 24 (D58): CI no longer detunes a repo. The weather and La Diva show a failure. Making a single section dissonant needs a failing check tied to a module, which the daily data cannot do, so it is not built. No CI and stale data each get their own explicit, neutral display (brief 13).

### 11.8 Not adopted as written, and why
- **Which hall a building opens.** PLAN 4.10 has one hall per theme with repos as sections; the brief gives every repo its own concert. Decided Dec 17: both. The domed hall plays the themed concert, with repos as sections, and each repo building opens its own concert, with modules as sections, built from the same interior kit.
- **GitHub's logo on buildings and signs** (storyboards). It is another company's trademark, and as building signage it reads as their endorsement. Proposal: a generic code icon with a "View on GitHub" text link.
- **The Eiffel Tower in the storyboards** is a real landmark. Answered Dec 19 (section 8): include it, as in her references.
- **"Live" activity.** The site is rebuilt daily from static data, so panels say "as of" their date.
- **The portrait-gallery mood image** is a screenshot of someone else's game: mood only, nothing copied from it.

### 11.9 Order and rough size
1. Module rule, per-module layers and the score v2 decision, for Manya's line-by-line review: about 3 days.
2. One repo hall: interior kit, the conductor, section select, solo and mute, functions linked to source: about 1.5 weeks.
3. Panels and their new pipeline data: about 1 week.
4. Stroll mode, the facade kit and the door transition: about 1.5 weeks.
5. Instrument families, samples and the listening test again: about 1 week.

Several weeks in all; these are rough. **Gates:** the conductor's cue offset is measured on screen; a test proves a solo plays only that module's notes; every panel fact traces to pipeline data in a test; frame time while walking, on her phone.
