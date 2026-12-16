# Orchestration City

GitHub repos become a city, and each repo's code becomes music played in a concert hall. The music is compiled from the static structure of the code (files, functions, calls and entry points), not from running it.

Status: in development. First release planned for December 24, 2026.

## Architecture

To be written on Day 10, with a diagram. The plan is in [PLAN.md](PLAN.md).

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

To be written.

## Decisions

See [DECISIONS.md](DECISIONS.md). Project rules: [docs/ENGINEERING_RULES.md](docs/ENGINEERING_RULES.md).

## Credits

String samples: VS Chamber Orchestra: Community Edition (VSCO 2 CE) by Versilian Studios / Sam Gossner, with Ivy Audio / Simon Dalzell, released under CC0 1.0. Source: [github.com/sgossner/VSCO-2-CE](https://github.com/sgossner/VSCO-2-CE); homepage: [versilian-studios.com/vsco-community](https://versilian-studios.com/vsco-community/). The license asks for nothing; the credit is given because the authors ask for it.

## AI Disclosure
