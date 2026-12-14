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

## Limitations

To be written.

## Decisions

See [DECISIONS.md](DECISIONS.md). Project rules: [docs/ENGINEERING_RULES.md](docs/ENGINEERING_RULES.md).

## AI Disclosure
