# Orchestration City

GitHub repos become a city, and each repo's code becomes music played in a concert hall. The music is compiled from the static structure of the code (files, functions, calls and entry points), not from running it. It follows fixed rules, so the same code always gives the same music.

Status: live at [orchestration-city.pages.dev](https://orchestration-city.pages.dev/) and rebuilt once a day. Still in development: the job description matching in the plan is not built yet.

## Architecture

There is no application server. The site is static files, and the code analysis runs in one of two places: a daily GitHub Action for the owner's city, or the visitor's own browser for any other GitHub username. Both use the same analyzer.

```mermaid
flowchart LR
  subgraph action["Daily GitHub Action"]
    find["Find the repos"] --> analyze["Analyze bare clones, with git blame"]
    analyze --> data["Add commits and CI runs, check against the schemas"]
    data --> deploy["Deploy as one static site"]
  end
  subgraph browser["A visitor's browser"]
    name["GitHub username"] --> fetch["Fetch files from GitHub"]
    fetch --> workers["Analyze in Web Workers"]
  end
  deploy --> views["List, 3D city, halls, code pages"]
  workers --> views
```

| Folder              | What it does                                                                                                  |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `packages/schema`   | The zod schemas for the config, the codebase IR (intermediate representation), the score and the site data.   |
| `packages/analyzer` | Source files in, one IR per repo out: files, symbols, call edges and entry points.                            |
| `packages/compiler` | IR in, score out. A pure function: no clock, no network, and randomness only from seeds made of symbol names. |
| `packages/pipeline` | Finds repos, reads GitHub and `git blame`, works out the CI state and builds the site data.                   |
| `packages/player`   | Works out which recorded note sounds when; the site plays them with the Web Audio API.                        |
| `apps/web`          | The site: React, with the 3D city in Three.js through React Three Fiber.                                      |
| `apps/player`       | A local page for listening to scores while working on them.                                                   |

**From code to IR.** The analyzer drops vendored, generated, minified and oversized files, then parses the rest with Tree-sitter compiled to WebAssembly. It has grammars for Python, JavaScript, TypeScript, Java, Kotlin, C#, Go, Rust, C, C++, Ruby and PHP, and it also reads the code inside notebooks and web pages. It resolves names through scopes, imports and TypeScript path aliases. Each call edge is `resolved` when the target is certain and `inferred` when it was only matched by name. Entry points such as routes, commands, tests and exported components each record the rule that found them. The rules are in [docs/analyzer-rules.md](docs/analyzer-rules.md), and small repos in `fixtures/` pin them down with the exact IR expected.

**Untrusted input.** Analyzed repos are read as data. Nothing in them is checked out, installed, built or run. Every file has a size cap and a five second parse limit, and a file that fails is recorded with its reason while the rest goes on. Names and paths from a repo are shown as text only, and no source code is stored in the site data.

**The daily build.** `git blame` decides which lines are in the owner's commits, and GitHub's workflow runs give one of five CI states. Every step validates its output against the schemas. If a step fails, nothing is deployed and the last good site stays up. Parser files are pinned by version and hash.

**A visitor's city.** The browser asks GitHub's public API for the account's repos, picks up to 8 of them by rule (or up to 12 that the visitor picks), downloads their files and analyzes them in Web Workers. No token is used and nothing is sent to a server of this project.

**The 3D city.** The scene is real 3D geometry drawn at a low resolution. One full-screen shader then snaps it to a fixed palette and adds the outlines, haze and glow. Repeated shapes are drawn as instances. A hall is taller when its repo has more code, and the weather over it is its CI state. The 3D code loads only when the city is opened; the project list and the code pages work without WebGL.

**Checks.** CI runs lint, formatting, type checks, the tests, and a bundle that fails if a package meant for the browser imports a Node API.

The reasons behind these choices are in [DECISIONS.md](DECISIONS.md), and the original plan is in [PLAN.md](PLAN.md).

## Setup

Requires Node 24 and pnpm.

```bash
pnpm install
pnpm check
```

Repo audit (needs a read-only GitHub token in `REPO_READ_TOKEN`):

```bash
pnpm audit:repos
```

Analysis, scores and listening (each step reads the previous step's output in `.cache/`):

```bash
pnpm analyze:repos     # IR per repo, needs REPO_READ_TOKEN
pnpm compile:repos     # scores, needs REPO_READ_TOKEN for commit activity and CI state
pnpm player            # local score player at http://localhost:5180/
pnpm render:clips      # listening test clips in .cache/clips/
pnpm build:data        # site data in .cache/site/, needs REPO_READ_TOKEN (--offline: no network, local only)
pnpm web               # the site at http://127.0.0.1:5181/
```

The player and the clips need the string samples in `.cache/samples/` (see Credits). They are not committed.

## Limitations

- **Static analysis cannot see everything.** Names are resolved by scope and imports, not by types, so `obj.save()` lists every method called `save` as a possible target and marks the edge `inferred`. CommonJS `require`, dynamic imports and calls through variables are mostly not followed. "Unreferenced" means that no caller was found, not that the code is unused.
- **Authorship goes by `git blame`.** It says whose commit last changed a line, not who designed it. For a team repo, the line about what the owner owned is written by hand in the config.
- **CI state is not code quality.** It says only whether the test workflow passes on the main branch.
- **A file with a syntax error is left out**, except in C, C++, notebooks and web pages, where the analyzer skips the part it cannot read.
- **A visitor's city covers part of a large account.** At most 160 files and 2.5 MB are read per repo, and the page says what was left out. It uses GitHub's limit for requests without sign-in, which is 60 an hour, so building many cities in a row stops until the limit resets. It sees public repos only and cannot say who wrote what.
- **One repo that cannot be analyzed stops the daily deploy.** The last good site stays up, but no repo updates until it is fixed.
- **The 3D city needs WebGL 2.** Its frame rate has not been measured on phones, and there are no automated browser or accessibility tests yet.
- **Not built yet:** matching a job description to the code.

## Decisions

See [DECISIONS.md](DECISIONS.md). Project rules: [docs/ENGINEERING_RULES.md](docs/ENGINEERING_RULES.md).

## Credits

String samples: VS Chamber Orchestra: Community Edition (VSCO 2 CE) by Versilian Studios / Sam Gossner, with Ivy Audio / Simon Dalzell, released under CC0 1.0. Source: [github.com/sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE); homepage: [versilian-studios.com/vsco-community](https://versilian-studios.com/vsco-community/). The license asks for nothing; the credit is given because the authors ask for it.

La Diva's band, all CC0 1.0: electric guitar [Black and Green Guitars](https://github.com/sfzinstruments/karoryfer.black-and-green-guitars) and bass guitar [Growlybass](https://github.com/sfzinstruments/karoryfer.growlybass) by Karoryfer Lecolds, drums [Virtuosity Drums](https://github.com/sfzinstruments/virtuosity_drums) by Versilian Studios, played by Austin McMahon. Her voice is the author's own recording.
