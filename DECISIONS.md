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

- **Rule:** only test workflows: `tests.yml` in `f1-t/agentic-ai` and `saksh12/firsthour`, and the new CI workflows for the owner's three repos once merged. Deploy workflows (for example `setu`'s Pages deploy) do not count. Until a repo's CI workflow is merged, it shows "No CI configured". Since Dec 17 (D36), a repo whose config names no workflows has them found by rule each run.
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
- **Rule:** a repo entry in `config/city.config.json` may carry `template.paths` (whole files) and `template.symbols` (`path::qualname`, a stable ID without the `owner/repo/` prefix). Listed code plays as accompaniment and never appears in Evidence Mode. Exclusion covers the listed symbol and its anonymous descendants (inline callbacks, which cannot be listed by a stable name), down to the next named symbol. A named function the owner wrote inside a template function stays the owner's unless it is listed too (amended Dec 15, after the first real run showed template functions with anonymous helpers). The owner confirms each list. An entry that matches nothing in the analyzed repo fails the run, so a list cannot go stale silently.
- **Amended Dec 16:** a `template.paths` entry ending in `/` is a folder and covers every analyzed file under it. Used for `venn-connections` `src/components/ui/` (46 generated UI library files, 3,905 of its 5,239 lines), confirmed by the owner.
- **Alternatives:** name the upstream template repo and commit, and mark symbols whose structure fingerprint matches it (less manual, but more code, network access and a rule that is harder to explain); or leave template code credited to the owner (Evidence Mode would list template tools as the owner's work).
- **Why:** blame records who committed a line, not who wrote it. A short, reviewed list is explicit, explainable in an interview, and cheap. The IR keeps the measured blame share and the template flag side by side, so neither hides the other.

## D20. Codebase IR, version 1 (decided, Dec 15; reviewed by the owner)

- **Shape:** `packages/schema/src/ir.ts`. One IR per repo per commit: `files` (each analyzed, failed with a reason, or skipped with a reason), `symbols` (module, class, function, method), `calls` (edges), `entryPoints`.
- **No source text, by construction:** every string is a repo path, a stable ID, an enum value or a hash. All objects are strict, so an extra field (for example a code snippet) fails validation. Qualnames are checked against a pattern that admits only names, key paths, `<anon:k>`, `<module>` and `#n`.
- **Every non-blank line belongs to exactly one symbol,** the innermost one around it. A function's `lines` excludes functions nested in it, so nothing is counted twice; the schema checks that each file's symbol lines add up to the file's non-blank lines. Top-level code belongs to a `<module>` symbol, which is what calls `main()` from a `__main__` guard.
- **Metrics are raw counts** (`lines`, `branches`, `loops`, `maxNesting`), only the ones the compiler uses (PLAN 4.5). The compiler decides what they mean musically.
- **Authorship is two integers** (`ownerLines` of `lines`) plus the template flag (D19), not a float share: exact, and canonical JSON never has to print a fraction.
- **Edges:** `resolved` (one target) or `inferred` (sorted candidate list), with `via` = `call`, `callback` (a function passed as a value) or `decorator`, and `count` = call sites. External and unresolvable calls are counts on the calling symbol, not edges.
- **Entry points:** a fixed rule table in the schema maps each rule to its kind, so the UI can explain every entry point and the schema rejects a kind that does not match its rule.
- **Determinism is checked, not hoped for:** arrays must be sorted by plain string order with no duplicates, and every ID an edge, entry point or parent names must exist.
- **Left out on purpose:** timestamps, grammar hashes (they go in the manifest, so a grammar bump does not rewrite every fixture), display names and file paths on symbols (both are in the ID; `splitSymbolId` reads them), "unreferenced" (derived: no incoming edge and not an entry point).
- **Alternatives:** a looser schema with optional fields, filled in as the analyzer grows; a float `ownerShare`; per-symbol edge lists.
- **Why:** the compiler and Evidence Mode trust the IR completely, so every check that can live in the schema does, and the schema stays the single place a reviewer reads to know what the analyzer promises.

## D21. Names for functions that have no name of their own (decided, Dec 15)

- **Rule (extends D18):** a function or arrow assigned to a variable, field or object key takes that name. Inside object literals the keys are joined with `.` up to the nearest variable or scope, passing through wrapping calls, so the `execute` of `tools: { getWeather: tool({ execute }) }` in `const result = streamText({...})` is `result.tools.getWeather.execute`. A key that is not a plain identifier, and any function passed directly as an argument (`arr.map(x => ...)`, `it("...", () => ...)`), is `<anon:k>`.
- **Alternatives:** use only declared names and make everything else `<anon:k>`.
- **Why:** with ordinals only, the seven tool functions in `cf_ai_deploycoach` would be `<anon:1>` to `<anon:7>`, and adding one tool in the middle would renumber, and so re-motif, every later one. Key paths are stable under insertion and readable in Evidence Mode. Test titles are string literals, so they never become names (no source text).

## D22. A file with any syntax error is recorded as failed (decided, Dec 15)

- **Rule:** if the parse tree holds any ERROR or MISSING node, the file is `failed` with reason `syntax-error` and contributes no symbols. The run continues.
- **Alternatives:** keep the symbols the error-tolerant parser still recovered and record an error count.
- **Why:** symbols recovered around an error can have wrong ranges, wrong nesting and wrong edges, and the honesty rules prefer "unanalyzed" to wrong. Risk, stated plainly: if a grammar lags a language feature, real files fail. The Day 3 run reports failed counts per repo, and this is revisited if they are not small.

## D23. Fixture fingerprints are written as tokens (decided, Dec 15)

- **Rule:** expected IR files write each fingerprint as a token such as `"@dup"`. The fixture gate requires equal tokens to get equal hashes and different tokens to get different hashes, then compares the whole IR exactly.
- **Alternatives:** write the 16-digit hashes into the expected files.
- **Why:** which functions are duplicates is a hand-checkable fact; a hash value is not, and copying it from the analyzer's own output would make the test check the analyzer against itself.

## D24. tsconfig path aliases are resolved (decided, Dec 15)

- **Finding:** the first real run treated `@/...` imports in `venn-connections` (81 of them) as outside the repo, so most of its call graph was missing: 96 resolved edges.
- **Rule:** a specifier matching `compilerOptions.paths` in the nearest `tsconfig.json` or `jsconfig.json` above the importing file is mapped through it. `extends` is not followed. An in-repo import of a missing file is `unresolvable`, not `external`. Pinned by the `ts-path-aliases` fixture.
- **Alternatives:** leave aliases as a known limit.
- **Why:** aliases are the normal way modern TS apps import their own code; ignoring them misreports the owner's own repos. With aliases, `venn-connections` has 280 resolved edges.

## D25. Name-based candidates stay within one language (decided, Dec 15)

- **Rule:** `obj.m()` with no type information lists in-repo methods named `m` from the same language family only (Python, or JS / TS).
- **Why:** the `dynamic-dispatch` fixture caught the analyzer listing TS methods as candidates for a Python call, which can never happen at run time.

## D26. Score format, version 1 (decided, Dec 15; reviewed by the owner)

- **Rule:** `packages/schema/src/score.ts`. One score per repo: `players` (continuo, files by path, back desk), `phrases` (which symbol plays when, its role, how the reading order reached it, and which structure devices shaped it) and `notes` (start, length, pitch, velocity, voice, player, phrase). Integers only. The schema checks sort order, references, notes inside their phrase, whole bars, and one honesty rule: no player is detuned unless CI is failing.
- **Alternatives:** MIDI files; notes as positional tuples to save bytes; phrases without notes, rendered by the player.
- **Why:** JSON the zod schema can check is what the rest of the project already trusts. Named fields are readable in review. Phrases carry symbol IDs, so Evidence Mode and the stage can say what is playing without reading notes. Notes are written out, not rendered by the player, so the determinism test covers the actual music.

## D27. The compiler reads the IR plus a small daily context (decided, Dec 15; reviewed by the owner)

- **Finding:** PLAN 4.5 says the compiler "reads only the IR", but its fullness and tuning layers need the 30-day commit count and the CI state, which the IR does not hold and should not hold: the IR describes one commit, and these change daily without one.
- **Rule:** `compile(ir, context)`, where `ScoreContext` holds the hall key, tempo, `commitsInWindow` and the CI state. Both inputs are validated; the function stays pure.
- **Alternatives:** add activity and CI to the IR (every daily run would rewrite every IR); apply the layers in the browser player (the determinism test would no longer cover them).
- **Why:** the score stays a pure function of declared inputs, and the IR stays a fact about code.

## D28. Which code plays: reading order and an 8-period budget (decided, Dec 15; reviewed by the owner)

- **Finding:** the real repos have 87 to 3,816 functions. At 2 to 4 bars each, `venn-connections` alone would play for over 20 minutes.
- **Rule:** a breadth-first reading order from the entry points over the call graph; the owner's reached code plays the melody in that order until 8 periods (32 bars, 64 seconds) are used. Anonymous functions fold into their named parent. Teammates', template and unreferenced code is the accompaniment. Rules: `docs/score-rules.md` section 3.
- **Alternatives:** rank by size or fan-in; scale the length with the repo; play every function faster.
- **Why:** starting from entry points plays what a reader of the code would read first, and the rule is one sentence in an interview. The cost, stated plainly: most code in a large repo does not play, so Evidence Mode lists exactly what did.

## D29. A continuo that does not come from code (decided, Dec 15; reviewed by the owner)

- **Rule:** the bass plays the hall's fixed chord progression (root of each bar's chord) under every section. It is not attributed to any file, and the UI says so.
- **Alternatives:** derive the bass from code too.
- **Why:** risk R2 (the music sounds random). A steady harmonic floor makes code-derived lines sound like music, and the listening test compares real and control clips over the same continuo, so it cannot help the real clip win.

## D30. One trigger plan for the browser and the offline renderer (decided, Dec 15)

- **Rule:** `packages/player` turns a score into sample triggers (time, hold, release, sample, playback rate, gain) from the library's own SFZ mappings. The development player page schedules those triggers with Web Audio, and `scripts/render.ts` mixes the same triggers into WAV for the listening clips. Short viola notes (the ostinato) use the spiccato samples. Each real and control clip pair shares one gain, so loudness cannot give the real clip away.
- **Alternatives:** Tone.js samplers in the page and a separate offline mixer; Tone.js offline rendering in a headless browser.
- **Why:** two renderers that choose samples differently would make the listening test judge a different sound than the site plays. With one plan they differ only in resampling details. Tone.js comes with the hall (Days 8 to 9), where its shared transport drives the visuals (PLAN 4.8); the plan feeds it unchanged.

## D31. Control clips shuffle pitch order within each voice (decided, Dec 15)

- **Rule:** the control clip keeps every note's voice, start, length, velocity and player, and the continuo unchanged. Within each voice, the pitches of the code-derived notes are shuffled with a fixed seed; unison doublings move together. Clips are the first 16 bars (32 s) of three repos.
- **Alternatives:** draw new random pitches from E minor within each voice's range.
- **Why:** PLAN 6.2 requires the control to match everything except intent. A shuffle keeps the exact pitch distribution and register of each voice, so the only difference left is the order the compiler chose.

## D32. Site data, version 1 (proposed, Dec 16; for the owner's review)

- **Rule:** the pipeline publishes `manifest.json` and `data/<generationId>/city.json` plus one score per repo (docs/site-data.md). A repo card holds config facts, CI, activity, code totals and the owner's evidence: symbols git blame credits mostly to the owner, minus template code, each with its reach, entry kinds and call counts. Capabilities written by the owner must link to that evidence.
- **Alternatives:** publish the full IR and filter in the browser; store ready-made GitHub links.
- **Why:** the full IR would publish teammates' symbol names and line counts for no reason, and would be several times larger, which works against the 3 s list view. Links built from owner, name, commit and path cannot be redirected by repo content (PLAN 4.9).

## D33. Where AI may be mentioned (decided, Dec 16; shortened Dec 24; asked for by the owner)

- **Rule:** AI may be mentioned only where it does work that fixed rules could not do: in the product (the job matching embedding model, D5) or in an analyzed repo (a model a project calls). The tools used to build this project are not named in tracked content.
- **Alternatives:** no AI mentions at all (the earlier rule).
- **Why:** the earlier rule hid real facts: D5 already names the embedding model, and Sage's summary needs to say it calls a language model. Keeping AI out of the deterministic parts' descriptions keeps the main claim true: the same code always gives the same music.

## D34. The daily deploy workflow (decided, Dec 17)

- **Rule:** `.github/workflows/deploy.yml` runs once a day (06:17 UTC) and on demand, never on pull requests. It runs the tests, `analyze:repos`, `build:data` and `build:web`, uploads the site data (never the IR) as a 7-day workflow artifact, creates the Pages project on the first run, and deploys `apps/web/dist` as one deployment. The deploy tool is pinned in the lockfile (`wrangler` 4.173.1) with its usage metrics off. The host's deploy action runs that pinned copy and takes the generic secrets `DEPLOY_API_TOKEN` and `DEPLOY_ACCOUNT_ID` as inputs, so no variable in the repo is named after a vendor or tool. Any failed step stops the run before the deploy, so the last good deployment stays live.
- **Alternatives:** calling the deploy tool directly (it reads its token only from a variable named after the host, which the naming rule forbids); connecting the host to the repo with git builds (the host would build without the token and the pipeline).
- **Why:** one pinned tool in the lockfile, one job for the whole pipeline, and no deploy when anything fails. Not built yet (PLAN 3): carrying a failed repo's last good data forward. Today one failing repo fails the whole run, and the site keeps the previous day's data.

## D35. The plaza view: pinned three.js and a hand-written pixel pass (proposed, Dec 17; for the owner's review)

- **Rule:** the plaza (`#/city`) is a lazy-loaded chunk built on `three` 0.187.0 and `@react-three/fiber` 9.8.2, pinned. The scene renders into a low-resolution target (about 270 pixels tall, scaled up by a whole number with nearest-neighbour sampling). One short shader then paints a dithered sunset sky, draws outlines where depth jumps, and snaps every pixel to a fixed 21-colour palette picked by eye from the references. Every part is a scaled shared shape, batched into one instanced mesh per shape and colour (32 draw calls). The repo buildings ring the square (`plazaLayout`) and unlabelled blocks fill the streets around it (`fillerLayout`); both layouts are pure and tested. Signs are DOM links over the awnings, moved apart when they overlap. Bloom is not built yet: lamps and windows glow through unlit palette colours.
- **Alternatives:** a post-processing library for pixelation, outlines and bloom; helper libraries for HTML labels and instancing; one mesh per part.
- **Why:** the pixel pass is a shader we can read in one sitting, where a post-processing library adds far more code and runs its effects at full resolution. Batching keeps a frame at about 2 ms on a laptop with 32 draw calls, where one mesh per part would be several thousand. DOM signs stay sharp and reachable by keyboard. Still open: the frame-rate gate on a real mid-range phone (PLAN 6.5), bloom, and real landmarks (PLAN 8).

## D36. The owner's repos are found each run (decided, Dec 17; asked for by the owner)

- **Rule:** before analysis, the pipeline lists the owner's public repos and adds each one that is not a fork, not archived, not empty, at least 3 days old, mostly Python, JavaScript or TypeScript by GitHub's count, not on the exclude list and not named in config. A repo joins the first hall whose `topics` match its GitHub topics, else the default hall. It is "team" when anyone but the owner (bots aside) has commits in it. Any repo whose config names no CI workflows has them found each run: a workflow counts as CI when it runs on push or pull request and neither its file name nor its name mentions deploy, release, publish or pages. The resolved list is written to `.cache/city.resolved.json`, and the later steps read it, so one run analyzes and publishes the same repos. Anything the config says about a repo wins.
- **Alternatives:** the hand-kept list the brief asked for; every repo of the owner, forks and other languages included; a list filtered by a fixed date.
- **Why:** the owner asked not to add each new project by hand. The age wait keeps a just-created repo off the site for a few days, the language rule keeps out repos the analyzer cannot read (which also keeps `setu` and the Java and Kotlin projects out, as D17 intended), and the exclude list hides anything else in one line. Finding CI by rule means a merged CI workflow shows up the next morning instead of waiting for a config edit. On Dec 17 this adds `cse543-fraud-detection` (team), `Harmoneyes`, `Portfolio` and `orchestration-city`, all to AI and Agents until more halls exist.

## D37. A build-named folder can be declared hand-written source (decided, Dec 17; asked for by the owner)

- **Finding:** in `farmos-autopilot`, a team hackathon project, the web app is served straight from `dist/` with no build step. The owner's three demo features (trucks that face their heading, a rain effect, a speed control) are there, in `dist/app.mjs` and `dist/rain.mjs`. The analyzer skips every `dist/` folder as build output, so the city would credit her with nothing.
- **Rule:** a repo's config may list `sourceFolders`, as repo paths ending in "/". Files under them skip the build-folder check and nothing else: vendored folders, minified and generated files, and the size cap still apply. A named folder that matches no file stops the run, like a template entry (D19). `farmos-autopilot` is named in config as a team repo with `sourceFolders: ["dist/"]`; discovery skips it as a fork. Checked locally on Dec 17: 17 of its functions become the owner's evidence, all in those three features, and none of the teammate's code.
- **Alternatives:** stop skipping `dist/` everywhere; guess hand-written code from file content; leave the repo out.
- **Why:** in most repos `dist/` really is build output, so the rule stays and the exception is named per repo, in config, where review sees it. The owner's orchestration for the same hackathon is in four open pull requests on a teammate's repo, `MalaikaKamranKhan/FleetPhoenix`; the city reads main branches only, so it joins as a team repo once they are merged (PLAN 8), not from an unmerged branch.

## D38. A living city at eye level before December 24 (decided, Dec 19; asked for by the owner)

- **Finding:** with plaza steps 1 to 3 live, the owner saw the plaza as "just a picture": a still view from 58 metres up that reads as a cheap cluster of buildings, unlike her stroll storyboard. The page also drew only on demand, so nothing could move.
- **Rule:** the city redraws every frame and something is always moving (sky, water, light, trees, petals). The default view is at the visitor's eye level, starting from storyboard frame 1, and one fixed walk leads from the canal through the square and up the boulevard into the hall, where the music plays. Her reference images are her own work and are matched as closely as the style allows. The new order and what moves past December 24 are in PLAN 5, "Revised December 19".
- **Alternatives:** keep the aerial plaza and add stroll mode after launch (PLAN 11 as written); a free-roaming walk now.
- **Why:** the eye-level walk is the experience the site exists to show, and a visitor judges it in the first seconds. One fixed path gives that experience in the days left, without collision, side streets or the full facade kit that free walking needs. Measured first: on her phone, the continuously redrawn plaza held 58 to 60 fps with a slowest frame of 17 ms, so redrawing every frame fits the budget.

## D39. Repos as concert halls spread through the city, walked into (decided, Dec 19; asked for by the owner)

- **Finding:** the repos stood as tall apartment blocks in a ring round the square, named by labels near their roofs, and only five or so could be seen. The owner asked for halls, not blocks, spread through the city, named at eye level, entered through their gates. She also asked for free walking with the arrow keys, WASD and the mouse, with her own character in view, which replaces D38's one fixed path.
- **Rule:** each repo is a concert hall after the stroll storyboard's "Repo Hall": its name painted in pixel capitals on a marquee over the doors, from the GitHub data. On the square's side of the canal each hall stands in a small square of its own on the street grid; across the water they line the two streets that leave the bridges. Nothing is built in a hall's approach. Walking in through the open gates opens the repo's page; coming back stands the visitor outside that hall. A classified hall keeps its gates shut. Tests walk from the start to every hall's door and check each name board can be seen from its approach.
- **Alternatives:** keep the ring of buildings and add a hall interior; floating labels over every hall; one fixed path (D38).
- **Why:** a recruiter should meet each project as a place, find it without a guide, and read its name without hunting for it. Placing halls by rule keeps the layout testable as repos come and go. Everything the owner asked for, in order, is in docs/checklist.md.

## D40. Every public repo recognised: halls, the Conservatoire and the bandstand (decided, Dec 19; approved by the owner)

- **Finding:** the city showed 10 of the owner's 26 public repos. The rest were left out by D36's rules: written in languages the analyzer cannot read (Kotlin, Java, CSS and PHP, a notebook), forks, or, for `setu`, code git blame credits to no one but an automated coding assistant (D17). On Dec 19, GitHub showed the owner's commits on the default branch of `NIUA-frontend` (79 of 79), `springboot-application` (28 of 29), `CSE535-Project1-ContextMonitor` (4 of 4), `LogisticRegression-Fairness` (1 of 1), `setu` (4 of 7), and of the forks `UPYOG-Setup-DevOps` (14 of 54), `Spring-Boot-Jenkins-CI-CD` (1 of 12) and `farmos-autopilot` (3, already a hall by D37).
- **Rule:** a repo is a concert hall when the analyzer reads it and git blame credits code in it to the owner; a hall that turns out to have none becomes a room. Every other own public repo becomes a room in the Conservatoire, and every fork goes to the bandstand as "contributed to" its upstream, both only when the owner's login has commits on the default branch. They show GitHub's facts alone: description, languages, CI, the owner's commits as hash and date, and the total commit count (docs/site-data.md). Commit messages are not copied. Archived, private, empty, excluded and too-new repos go nowhere. Config demotes a would-be hall with `discover.conservatoire`, promotes a repo by naming it in a hall, and hides any repo with `exclude`. `setu` leaves the config and becomes a room by rule, replacing D17's `included: false`. Private repos are Classified plaques without names: one per private repo, plaque text null until the owner writes it.
- **Alternatives:** a hall for every repo; leaving non-analyzable repos out (D36 as it stood); copying commit messages onto the bandstand.
- **Why:** a recruiter should see all of the owner's work, each piece weighted by what can be shown of it. Halls carry evidence line by line; rooms carry only facts GitHub confirms, so nothing is inferred about code the city cannot read. A fork without her commits is someone else's work and stays out. The schema lines were drafted in docs/all-repos-draft.md and approved as drafted.

## D41. Street life placed by rule, in every direction (decided, Dec 19; asked for by the owner)

- **Finding:** the people, shops and scenes stood only along the quay, the boulevard and the square, where the first views look. A coverage audit (is there a person within 20 m of each 6 m cell of the walkable city?) found 925 of 1,319 cells empty and three whole compass sectors without anyone. The background street grid also stopped 70 m behind the square, though the visitor can walk 130 m, so the view behind the start and the ground behind the quay row were open and bare.
- **Rule:**
  - The background grid covers the whole walkable city, lined up with the old grid so no existing block moves.
  - Every background block gets a ground-floor use from a fixed cycle keyed by its place on the grid: a cafe, bakery or patisserie, florist, bookshop, boutique, bistro, or a home. Neighbours along and across a lane never match. Its lane gets a scene from a second cycle: a busker with listeners, neighbours talking, a flower barrow, a market stall, a dog walker stopped to chat, or a bike rack and someone waiting.
  - Walkers follow whole lanes, extended block by block while the way stays clear of every building.
  - The square, the boulevard, the bridge streets and every hall's forecourt have their own scenes. People in scenes take one of 18 looks, chosen by seed, holding what suits what they do.
  - Everything is chosen from grid numbers and seeds, so the city is the same on every load.
  - People behind the camera or past 95 m are not drawn, and the others are posed every frame, every second or every fourth by distance.
  - A test checks every compass sector has blocks far out; the audit is rerun in the game after changes.
- **Alternatives:** placing scenes by hand around the views being tested; filling the outer ring with trees and open ground; instancing whole repeated street sections.
- **Why:** hand placement covers only the views someone happened to check, which is how the quay filled up and the back streets stayed empty. Rules keyed to grid places cover every street, vary between neighbours and dress new blocks automatically. Measured after: 5 cells of 1,319 without a person within 20 m, all inside the concert hall's footprint, and 101 shop signs where there were 6. About 830 animated people hold 60 fps on the laptop (median frame 16.7 ms, slowest 18.9 ms). The phone is not measured yet.

## D42. The site's samples are encoded once and committed (decided, Dec 19; approved by the owner)

- **Finding:** the hall needs the 149 string samples the scores use (VSCO 2 Community Edition, CC0, D7). Today they are 234 MB of WAV on the laptop only, about 11 seconds each, while a note lasts at most 2 seconds plus a release of up to 1 second.
- **Rule:**
  - A small script cuts each sample to 3.5 seconds with a short fade and encodes it as AAC (`.m4a`), about 8 MB in all. It runs once, on the laptop, with `ffmpeg`, which the owner agreed to install.
  - The files are committed with a list of checksums and the upstream commit they came from.
  - The site loads them per section as needed.
- **Alternatives:** the deploy workflow downloads and encodes the 234 MB each run.
- **Why:** the daily deploy then downloads nothing, and the site plays the same bytes every day, whatever the runner's `ffmpeg` version. These are third-party CC0 recordings, not pipeline output, so the rule against committing generated data is not about them.

## D43. The audio clock is the transport; no Tone.js (decided, Dec 19; approved by the owner)

- **Finding:** PLAN 4.8 and D30 planned Tone.js for its shared transport, but the trigger plan (D30) already schedules Web Audio directly.
- **Rule:** the hall schedules the trigger plan on `AudioContext.currentTime`, with a lookahead window, pause, volume and mute, and a low-pass filter for the door. Each frame, the stage reads the clock, subtracts the output latency and finds the notes sounding, so a dropped frame never desynchronizes it (PLAN 4.8). If time runs short, the hall is cut in this order: the balconies and chandelier, then the players' bowing. The music, the controls, the Evidence links and the sync gate are never cut (hall decision C, PLAN 5).
- **Alternatives:** Tone.js's Transport and samplers.
- **Why:** it keeps PLAN 4.8's principle, that visuals pull from the clock, without a dependency, and the hall chunk stays smaller. The cost is about 100 lines of scheduling code, covered by tests.

## D44. The sunset reference sets the sky and the palette; stone barely reflects, water does (decided, Dec 21; asked for by the owner)

- **Finding:** the sky did not match the owner's sunset reference, and the fixed 64 colours (D38) could not show its pastels. A first wet floor mirrored the city through 64 far-apart colours, so faint reflections jumped between hues and looked like broken glass.
- **Rule:**
  - The palette has 98 colours. The 34 new ones are the reference's sky and skyline, a ramp of five close paving shades, and a ramp of three for water at sunset.
  - The sky is a pastel gradient from lilac overhead to cream and salmon at the skyline, with a low sun disc and billowing clouds. The far tower is an invented iron lattice, not a real landmark (PLAN 8).
  - Paving is even stone slabs with thin joints, in rings round the fountain and in straight courses elsewhere. It mirrors at most about a tenth of what is above it, blurred, and keeps its own hue. Roads mirror nothing. The fountain and the canal are the only strong mirrors.
  - A surface asks to be mirrored through a tiny alpha value (`MIRROR` in `motion.ts`), which the pixel pass reads.
- **Alternatives:** a planar reflection, which draws the whole city twice; reflections baked into textures, which cannot follow the visitor.
- **Why:** marching the depth buffer costs one short loop on the pixels that need it, and close palette steps keep a mild reflection mild. Measured on the laptop: 60 fps, slowest frame about 18 ms. The phone is not measured yet.

## D45. One hall for each repo, its room before its sound, with a way into the live project (decided, Dec 21; asked for by the owner)

- **Finding:** the owner asked for the halls' insides next, and whether visitors could open the real product from them. The storyboard already has a "Live Demo" panel. Of the addresses on GitHub, one was dead (Sage) and most were missing.
- **Rule:**
  - Each repo's gates in the city lead to its own hall, `#/hall/<owner>/<name>`. Evidence Mode stays at `#/repo/...` and is linked from the hall and the list.
  - Sections, their names and their size come only from the repo's folders and the owner's functions in them (docs/hall-design.md, section 4).
  - `live` in the config maps a repo to its public address, https only. A repo without one shows no button.
  - Arms are worked out from where the hands must be, so the same code can later move each bow on its real notes.
- **Alternatives:** one hall with a section for each repo (the first design); reading the address from GitHub's website field.
- **Why:** the owner's storyboards show one repo to a hall, with its modules as sections. A dead link in a portfolio is worse than no link, so the owner chooses each address.

## D46. A team hall seats the whole project and marks the owner's part (proposed, Dec 21; for the owner's review)

- **Finding:** the owner opened the hall of `f1-t/agentic-ai` and saw only `tests` and `eval`. The sections were built from the owner's evidence, 76 of 3,655 functions, so the hall looked like a small, incomplete project.
- **Rule:**
  - A repo card carries `files`: each file with functions and how many, whoever wrote them, not counting template code. It holds no function names, line numbers or authors.
  - The hall's sections come from all of those files. Folders the owner wrote in always keep their own name, and have gold names when others wrote part of the repo.
  - A section's panel says how many functions are the owner's, and names only those. Evidence Mode is unchanged: it lists only what the owner wrote.
- **Alternatives:** keep only the owner's folders and explain it in a note; publish teammates' function names too, which D32 rules out.
- **Why:** a visitor should see what the project is, and which part of it is the owner's, without either being overstated. File paths and counts are facts about the repo and name no person.

## D47. The Conservatoire is a gallery of every project, with filmed front pages (proposed, Dec 21; asked for by the owner)

- **Finding:** the owner asked for each project as a picture in a gallery, showing the moving front pages of the ones with a website, and chose all projects over only the Conservatoire's five. Six have a live address that answers. Venn's, Sage's and setu's were found on the owner's own portfolio page. The owner approved showing all three on Dec 22.
- **Rule:**
  - `#/conservatoire` opens the gallery. The list view keeps its Conservatoire section, and the bandstand still leads to the list.
  - A front page is shown as a short silent film, made on the owner's computer by `pnpm record:sites` and committed with its address and date. A film whose address is no longer the config's is not shown.
  - A project with a poster its authors made shows that poster instead (added Dec 22 for PITWALL, the `agentic-ai` repo).
  - A project with neither gets a painted poster with its real name. Nothing on a poster looks like a website the project does not have.
  - Conservatoire repos and forks can have a `live` address too, set only in the config.
- **Alternatives:** the live pages in frames inside the page, which would load six sites at once, wait for any that sleeps, and cannot be drawn as pixel art; filming in the daily deploy, which would then fail when one of those sites is down.
- **Why:** a film always works, can be drawn as pixel art from a distance and shown sharp up close, and the real site is one press away. The films add about 5 MB to the repo and load only inside the gallery.

## D48. Anyone's GitHub username becomes a city, built in their browser (proposed, Dec 22; asked for by the owner)

- **Rule:**
  - `#/city/<login>` reads that account's public repos from the GitHub API and the code host, and runs the same analyzer and compiler as the owner's city, in web workers in the visitor's own browser. There is no server, token, database or log. The username stays in the part of the address that browsers do not send.
  - Eight repos are chosen for halls by the same kind of rule as the owner's, and the visitor can choose up to twelve. The rest are rooms in the Conservatoire, and forks go on the bandstand. Up to three repos of teams the account works in are among them (D59).
  - Each repo is read within limits: at most 160 files and 2.5 MB. What was left out is said on the page.
  - All code counts alike: git blame needs a clone, so no share is claimed for anyone. Job matching stays the owner's only.
- **Alternatives:** a server with a token, which would need a database, limits and money, and would see who looks up whom; building cities ahead of time for known accounts.
- **Why:** it works for every account the moment it is typed, costs nothing to run, and learns nothing about the visitor. The price, stated plainly: GitHub allows 60 requests an hour from one network without a token, which is about three new cities. Repos already read are kept for the session.
- **Order:** PLAN sections 9 and 10 put visitor cities and La Diva after every December 24 gate. The owner asked for both on Dec 22, and that request is the go. Gates still open at that point: the blind listening test, the matching benchmark, the load gate, browser tests with the accessibility scan, and the README.

## D49. More languages, and notebooks (proposed, Dec 22)

- **Finding:** many accounts would have had no halls, because only Python, JavaScript and TypeScript were read.
- **Rule:** the analyzer also reads the languages listed in `packages/pipeline/src/grammars.ts`, and the code cells of Jupyter notebooks, each with its pinned grammar and one fixture. Calls in them are resolved by name within the same rules (D25). The owner's own config keeps its shorter list, so no repo of hers changes place without her word.
- **Alternatives:** halls without music for other languages.
- **Why:** the music comes from functions and calls, which these languages all have.

## D50. A fork joins the bandstand for work on any branch (proposed, Dec 22; asked for by the owner)

- **Finding:** `UPYOG-NIUA` was left out: none of its default branch's commits are the owner's, but another branch has three, and three pull requests were merged in the owner's fork. `UPYOG-DevOps` has one commit on another branch.
- **Rule:** a fork is shown when the owner has commits on any branch, and the card says which commits are on other branches, and links the pull requests.
- **Alternatives:** the default branch only, which hides how forks are normally used.
- **Why:** contributions to someone else's project live on branches. The card says exactly where the work is, and does not say the original project took it.

## D51. Score version 2: each repo its own piece, played by the whole repo (proposed, Dec 22 to 23; asked for by the owner)

- **Finding:** in version 1 every repo played in E minor at one speed with one form, so they sounded alike, and only the owner's functions had tunes. In a team project the owner's part is often small (1.9% of the lines in `agentic-ai`), and many people's repos would have had almost no music.
- **Rule** (`docs/score-rules.md`):
  - What starts the code picks the piece, its decisions pick the mode, the length of its functions the speed, its folders the instruments. Names are spelled as notes: the repo's is the theme, a function's its tune.
  - Everyone's code plays. Only starter templates and code nothing calls stay in the background.
  - When others wrote most of the code, the middle of the piece is kept for the owner's functions, and each function of the owner's is marked "my code" while it plays.
  - The programme gives every reason in words, with the repo's own numbers.
- **Changes earlier decisions:** D28 (the melody was the owner's code only; the length was 8 periods) and D32 as far as function names go: a score names the functions it plays, whoever wrote them. It names no person. Evidence Mode still lists only the owner's.
- **Alternatives:** a language model that writes the music, which could not be explained and would differ each time; mapping raw numbers straight to pitches, which can be explained but does not sound like music; keeping team repos to the owner's part.
- **Why:** both methods have a name and a history (musical cryptograms, and parameter mapping in data sonification), so the answer to "why does it sound like this" is a sentence, not a guess.

## D52. Only recorded strings, harp and light percussion (decided, Dec 23; asked for by the owner)

- **Finding:** the owner did not like the synthesized instruments, and asked for harps, violins and a light bossa nova beat.
- **Rule:**
  - Every instrument is a recording from VSCO 2 Community Edition, commit 44030090 (CC0): bowed strings, plucked violin, harp, and shaker, drum, claves, congas and triangle. 115 more files were downloaded with the owner's permission, encoded once and committed like the others (D42).
  - The kind of code picks a section's instrument, and no two sections of a repo share one.
  - The beat plays only for repos with commits in the last 30 days, and the programme says so (chosen by the owner).
- **Alternatives:** keep the winds and brass, which were synthesized; a beat for every repo, which would make them more alike.
- **Why:** recordings of real instruments sound like an orchestra, and an instrument for each kind of code can be explained. The committed sounds grow from 6.3 to 8.2 MB, loaded only when music starts, and only the instruments a piece uses.

## D53. The hall plays by itself, and a seat is a place to read (decided, Dec 22; asked for by the owner)

- **Rule:** the music starts when the doors open if the visitor has already clicked in the page, which browsers require. The controls are in a strip above the stage, so they do not cover the player's character. Taking a seat opens the README and the code files beside the stage, or neither, while the orchestra plays.
- **Alternatives:** a separate page for the files, which would stop the music.
- **Why:** the two things a visitor comes for, the project and the performance, can be had at once. README and code are shown as text only, never as live markup.

## D54. The city has sounds of its own, and music through the doors (decided, Dec 23; asked for by the owner)

- **Rule:** water, birds, wind, footsteps, cars and the bicycle are made in the browser from noise and simple tones, by where the player stands. Near a hall, its own theme can be heard through the doors. One mute button and one volume serve the whole site.
- **Alternatives:** recordings, which would add megabytes to the first view of the city.
- **Why:** they load nothing, and they lead the visitor to a hall by ear.

## D55. A bicycle, and traffic that makes way (decided, Dec 23; asked for by the owner)

- **Rule:** the player can take a bicycle anywhere outside. Up speeds up, down brakes. Cars ahead slow down and pull aside, and people step out of the way. Nothing can be hit, and there are no crashes.
- **Alternatives:** real traffic rules with collisions.
- **Why:** it is for looking at the city faster, not a driving game.

## D56. A page for every file of a repo (decided, Dec 23; asked for by the owner)

- **Finding:** a hall's evidence lists only files with functions to play, so a site of mostly HTML and styles seemed to be one file.
- **Rule:** the Files page lists every file of the repo by folder and says of each why it is or is not in the music.
- **Alternatives:** adding files without functions to the evidence, which would blur what the music is made of.
- **Why:** nothing of a project is hidden, and the music still claims only what it uses.

## D57. The Conservatoire finds a picture for every room, in anybody's city (decided, Dec 23; asked for by the owner)

- **Rule:** for each repo, in this order: the front page of its live site, a web page in the repo, a screenshot or poster that its README or folders show, a chart from a notebook. A repo with none of these keeps a painted poster. Nothing that is fetched is ever run.
- **Limits, stated plainly:** PDF posters are not shown, images that GitHub keeps outside the repo can only be linked, and a page that is empty without its own server is passed over.
- **Alternatives:** a painted poster for every repo, which would show nothing of the work.

## D58. Every score is checked against the rules of music theory (decided, Dec 24; asked for by the owner)

- **Finding:** the owner heard that `agentic-ai` did not sound like a normal orchestration. Of 70 repos checked against textbook rules, 69 broke at least one. The harp's recordings were up to 30 hundredths of a semitone flat.
- **Rule:** the compiler works by the laws in `packages/compiler/src/laws.ts` (docs/score-rules.md, section 5), and `pnpm check:music` fails if any bar of any score breaks one. Every recording is measured and played in tune. The beat suits the kind of piece: marches have no bossa nova. The staff shows each instrument in its own clef.
- **Changes earlier decisions:** a repo with failing tests no longer plays out of tune (D26). Its weather and La Diva say that.
- **Cost, stated plainly:** about six in ten letters of a name keep their own note. The others move to the nearest note that fits the chord.
- **Alternatives:** correcting only the scores that sounded wrong, which would leave every new visitor's city unchecked.
- **Why:** a rule that is checked holds for repos nobody has listened to.

## D59. La Diva comes from real failures, and any past one can be seen again (decided, Dec 24; asked for by the owner)

- **Finding:** only 5 of 12 sampled accounts had anything to look back on. Failures of publishing jobs and of other branches were not counted, and repos shared with a team under an organization were missing from visitors' cities, among them a teammate's.
- **Rule:** docs/la-diva.md. She comes by herself only for failing tests of a default branch, as before. Flashback also covers other workflows of the default branch, and runs the city's owner started on other branches. A visitor's city has up to three repos of teams the account has worked in, with at least four commits of theirs made there since the repo was opened.
- **After:** 9 of the same 12 accounts have something real to replay. The other three have no failed runs of their own, and the panel says so.
- **Alternatives:** made-up incidents for accounts without any, which the brief forbids.
- **Why:** a flashback is only worth seeing if it happened.

## D60. La Diva's band is made of recorded metal instruments (decided, Dec 24; asked for by the owner)

- **Rule:** when she comes the city's music stops and a metal band plays: electric guitars, bass guitar and drums, no synthesizers. Her voice is the high one; the solo (D61) plays when she is silent. Every note has a reason (docs/la-diva.md, section 5).
- **Recordings:** 140 files (44 MB) from three CC0 libraries at fixed commits, downloaded with the owner's permission. 104 short sounds are made of them, 1.7 MB, loaded only when she comes (D42).
- **Amplifier:** the guitar recordings are the bare strings. The distortion is worked out in the browser, so it can grow as she comes nearer and with how bad the failure is.
- **Alternatives:** a finished recording of a band, which could not follow the repo's key, theme or the length of her walk; synthesized guitars, which the owner ruled out.
- **Why:** the same evening works in anybody's city, and it is still a real guitar.

## D61. La Diva sings with the owner's own voice, and her guitarist has a solo (decided, Dec 25; asked for by the owner)

- **Voice:** a 30 second recording the owner hummed. 16 seconds of held notes are used, 200 kB. Each note of a song is one of them at another pitch, by laying out the cycles of its wave again (PSOLA, Moulines and Charpentier 1990). The recording itself stays out of the repository.
- **Tune (replaced by D63, back since D65):** the eight phrases of the same recording, the owner's own and not from an existing song (confirmed Dec 25), on the beat and in the failing repo's key turned minor. The tune written for her before is gone.
- **Words:** she sings without words, because the recording does. The words are shown as in an opera house.
- **Solo (replaced by D63, back since D65):** composed once, eight bars, from the last fall of her tune. It has to be memorable (one figure, four times), hard (13 notes a second at the end), and right (chord notes on the beat, the leading note resolved by her). All of that is tested, and so is whether two hands could play it.
- **Its high notes** are made from the highest recorded string by the same method as the voice, not downloaded.
- **Out of tune:** at most 21 hundredths of a semitone now, before up to 84. A solo and a voice that answer each other have to agree.
- **Alternatives:** recordings of a trained singer, which the owner's own voice replaced; a solo made by rule from each repo's code, which would be different every time and remembered by nobody. The repo is in it by its key, and its own theme comes just before.

## D62. When La Diva comes by herself, only those looking on are shown the film (decided, Dec 25)

- **Rule:** an arrival nobody asked for cuts to the film if the visitor has not moved or looked round for four seconds. Any key or drag gives the view back, and so does the end of her song. A visitor who is walking keeps walking, and finds "Watch" in the panel.
- **After her song** the arrival turns into her stay, so "Not tonight" can be reached at once. Before, it could be reached only after a refresh.
- **The ground shakes** with her heels, by two degrees at the most. Not with reduced motion.
- **Reduced motion:** up to nine still pictures and a "Next picture" button, instead of one.
- **Alternatives:** always the film, which takes the controls away; never the film, where a visitor looking the wrong way misses her altogether.

## D63. La Diva scolds, once, and can be paused (decided, Dec 25; asked for by the owner; the tune and the solo undone by D65)

- **Finding:** while `agentic-ai` failed she sang her song at its hall in a loop, for as long as the visitor stayed: theme, solo and a seven second note, 42 seconds a round. The owner found the tune too emotional, the solo too long, and no way to stop her.
- **Rule:** she sings once, on arriving. Afterwards she waits in silence, tapping a heel, and the city's own music plays again. "Pause her" (P) holds everything where it is.
- **Tune:** a telling-off made of the playground taunt (flat 3, 1, 4) in short notes that drop at the end, with words a strict parent would say. The hummed tune of D61 is no longer used; the voice is.
- **Shorter:** at the hall 20 seconds instead of 42. The solo is four bars instead of eight, and made of the taunt.
- **Harmony:** the chords under her prefer to stay on the tonic, and the flat sixth, the chord of laments, is made expensive.
- **Alternatives:** the same song at a lower volume, which would still be the wrong character; a setting to loop or not, which nobody would look for.
- **Why:** the joke is that she is unimpressed. A lament makes her care.

## D64. Two people in every city to talk to: a guide and a flirt (decided, Dec 25; asked for by the owner)

- **Rule:** Théo waits in the first view and, if befriended, walks the visitor to four places that have a story. Colette on the bridge flirts, and remembers the other of the two players by the nose (docs/friends.md).
- **Stories are data:** each is a fact of that account's repos with a condition for telling it, and he says how it is known. So it works for any account, and a city with nothing to tell has a short walk.
- **Lines are written by hand,** not generated: they are checked by tests, cost nothing, and say the same true thing every time.
- **Never in the way:** nobody speaks first, walking off ends any talk, and only one box is ever open.
- **Remembered in the browser only,** as a few flags and story ids. A story's id holds the commit, so new code makes it news.
- **Alternatives:** a guided tour with arrows, which takes the city away from the visitor; everybody in the street having a line, which is noise; lines made up on the spot, which could say things that are not true of somebody's code.
- **Why:** a visitor who does not know what is interesting here should not have to find it alone.

## D65. La Diva has her old song back, and still sings it only once (decided, Dec 28; asked for by the owner)

- **Finding:** the owner heard the scolding tune of D63 and its four-bar solo and found both worse: too complicated.
- **Rule:** the song, the solo, the voice, the band and her gestures are those of D61 again, unchanged. From D63 stays what was wrong before: she sings once, then waits in silence while the city's own music plays, and she can be paused or skipped.
- **Checked:** at the hall of `agentic-ai`, in the running city: every sound of her band falls in one performance of 36 seconds, and none in the minute after it.
- **Alternatives:** a third tune, which nobody asked for. The scolding version is kept outside the repository.
- **Why:** the repetition was the fault. The tune was not.

## D66. The guides speak first, lead from just in front, and nothing closes unread (decided, Dec 28; asked for by the owner)

- **Finding:** somebody new walked into the bandstand, got a list of forks, and took that for the whole city. The Conservatoire, the best part, was known only to those who already knew.
- **Rule:** Théo calls out to whoever is new and offers the Conservatoire first. A third friend, Margot, stands at the bandstand and says that this is not all of it. This changes "nobody speaks first" of D64: a guide calls one line, once, and it can be ignored.
- **Whose city:** the visitor of their own city is greeted as its mayor and builder. In the site's own city he speaks of Manya. For any other account he asks, because the page cannot know and must not pretend to.
- **Leading:** two metres in front, at the visitor's speed. Before, he kept four metres ahead at his own pace, and Colette ran.
- **Something new each time:** more than twenty small stories, told in turn. His life is invented, the city's history is what happened, and La Diva's visits stay with the record.
- **Reading:** a line stays until it is answered or closed, or until it could be read and the visitor has walked off. Before, a runner lost it after a second.
- **Alternatives:** an arrow or a banner to the Conservatoire, which says where but not why; walking exactly beside the visitor, where a guide cannot be followed; closing a line after a fixed time.
- **Why:** a city that has to be found by luck is a list of projects.

## D67. A project's own front page hangs behind its orchestra (decided, Dec 28; the owner's idea)

- **Rule:** the picture the Conservatoire has of a project hangs on the stage, in front of the middle window. The side windows still show the sunset. In other people's cities it is whatever picture the gallery finds; without one the window stays.
- **It moves with the music only,** so that a silent hall is still, and never with reduced motion.
- **Dark pages** are lit up by laying the picture over itself as light. Shrunk to the size of a stage, thin pale text on black would otherwise be gone.
- **Alternatives:** the page in the window itself, which takes away the sunset and looks like a mistake in the glass; a screen beside the stage, where nobody looks.
- **Why:** the hall plays the code, and now it also shows what the code is for.

## D68. La Diva never quotes the orchestra (decided, Dec 28; asked for by the owner)

- **Finding:** the owner heard La Diva's vocals in the last seconds of `agentic-ai`, from 1:34. They were: at the hall she sang the failing repo's theme, its name spelled in notes, and the orchestra ends on that theme. 13 notes in a row, the same pitches and the same rhythm.
- **Rule:** at the hall she sings the last couplet of her own tune, and her band no longer plays the theme as its riff. From the repo she takes only the key. Her tune, her solo and her voice are unchanged.
- **Checked:** her song is the same whatever notes a repo has. The longest run she shares with any melody of the ten halls is now 3 notes, in one hall 4, which is chance.
- **Changes:** the part of D59 and D61 in which the repo is in her song by its theme. It is still named on the bill, and she stands in front of it.
- **Alternatives:** another theme for the orchestra, which would no longer be the repo's name; the theme for the guitars only, which would still be heard as hers.
- **Why:** a quotation nobody was told about sounds like a fault.

## D69. The city has seasons, by the real calendar (decided, Dec 28; asked for by the owner)

- **Rule:** light snow from late November, all there is of it in January, gone by the middle of March; from then to the end of May a shower now and then (docs/seasons.md).
- **Not a repo's weather:** a cloud over one hall still means failing tests. The season is over everything, bright, and explained in the line under the city.
- **Worked out, not looked up:** from the visitor's date and time alone. No weather service, no location.
- **Alternatives:** the real weather of Paris, which needs a service and would rain on half of all visitors; snow as a layer over the picture, which slides over people as they walk.
- **Why:** a reason to come back, and it makes no claim about anybody's code.

## D70. Team repos say what the owner owned, and functions are "in my commits" (decided, Dec 28; asked for by the owner)

- **Rule:**
  - A team repo shows one line about what the owner owned, from `owned` in the config, in the owner's own words. It takes the place of a share of the lines on the list, the repo's page, the hall's programme and the gallery. Without a line, nothing is shown: no tool writes or guesses one.
  - What git blame credits to the owner is called "in my commits", never "I wrote", everywhere on the site.
  - The introduction leads with the walkable city and the code analysis. Music comes last, in a few words.
- **Alternatives:** keep the share of lines, which says nothing about what the part was and undersells design, review and tests; take the line from the repo's README, which speaks for the whole team.
- **Why:** blame knows whose commit last changed a line and nothing more, so the site claims no more than that. What somebody was responsible for is theirs to say.
