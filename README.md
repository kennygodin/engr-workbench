# Gantry

Governed AI engineering workbench: connect GitHub repos, map them into modules, and ship changes through
plan → approve → maker → checker → tests → approve → PR.

| Folder | What |
| --- | --- |
| `gantry-api` | NestJS API (`src/main.ts`) + BullMQ worker (`src/worker.ts`), Prisma/Postgres, Redis |
| `gantry-web` | React + Vite dashboard (CIS UI kit) |

## Prerequisites

- Bun 1.2+, Node 22+, Docker Desktop running
- `gh` CLI signed in (`gh auth status`): Gantry clones repos and opens PRs as this account
- Claude access: either your `claude` login, or `ANTHROPIC_API_KEY` in `gantry-api/.env`

## Run it

```bash
# 1. API + worker
cd gantry-api
cp .env.example .env          # first time only
bun install
bun run infra:up              # Postgres :5452, Redis :6402
bun run db:deploy             # apply migrations
bun run dev                   # API on :4100  (Swagger: /api/docs)
bun run dev:worker            # in a second terminal

# 2. Web
cd ../gantry-web
bun install
bun run dev                   # http://localhost:5180
```

## Where things live

- Clones: `~/.gantry/repos/<owner>__<name>`
- Per-run worktrees: `~/.gantry/worktrees/<run-id>` on branch `gantry/<run-id prefix>`
- Agents never touch the default branch; a PR is only opened after a person approves the change.

## Tests and CI

See `docs/CI.md` for the PR workflow, the ephemeral Postgres/Redis integration suite
(`cd gantry-api && bun run test:integration:local`) and the one-time branch protection setup.

## Settings (`gantry-api/.env`)

| Variable | Default | Meaning |
| --- | --- | --- |
| `AGENT_MODEL` | `claude-opus-5-5` | Model for every role |
| `AGENT_MAX_BUDGET_USD` | `5` | Spend cap per agent step |
| `AGENT_MAX_TURNS` | `80` | Turn cap per agent step |
| `PIPELINE_MAX_ATTEMPTS` | `3` | Maker retries after a checker rejection or failing tests |
