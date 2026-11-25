# Working conventions — Gantry / WayaBank Automation

Read this before changing code. Also read `docs/MEMORY.md` for current state and gaps.

## Project

Governed AI engineering workbench for WayaBank: connect GitHub repos, map them into
modules/features/user stories/endpoints, and ship changes through
plan → human approve → maker → checker → tests → human approve → PR.

- `gantry-api` — NestJS + BullMQ + Prisma/Postgres + Redis. API on `:4100`, worker separate.
- `gantry-web` — React 19 + Vite + TanStack Query dashboard on `:5180`.

## Non-negotiable rules

1. **No AI attribution.** Never add `Co-Authored-By`, "Generated with Claude/OpenCode",
   or any tool/agent signature to commits, PR titles, PR bodies, or code comments.
   Commits and PRs are authored by the human only.
2. **Agents never touch the default branch.** All work happens in a `gantry/*` worktree;
   a PR is opened only after a person approves the change.
3. **No secrets in the repo or in prompts.** `.env` is gitignored. Keep `ANTHROPIC_API_KEY`
   empty; the runtime uses the free OpenCode adapter by default.
4. **Keep the maker/checker separation.** The checker is read-only and must not be merged
   with the maker.
5. **Update `docs/MEMORY.md`** after each milestone: what changed, what is next, any
   decisions or model switches. It is the durable project memory.

## Cost constraint

The team has no cash budget. Use free options only:

- Build assistant: OpenCode free models (see `docs/MEMORY.md` → Model strategy).
- Gantry runtime: the **OpenCode CLI adapter** on free models (`AGENT_DRIVER=opencode`).
  Do not require a paid `ANTHROPIC_API_KEY`, and do not spend the user's Claude Pro quota
  on Gantry runs. The Claude adapter stays as an optional fallback only.
- Next task and adapter checklist: `docs/MEMORY.md` → §0 "Resume here".

## Commands

```bash
# API
cd gantry-api
bun install
bun run infra:up        # Postgres :5452, Redis :6402 (Docker must be running)
bun run db:deploy
bun run dev             # API
bun run dev:worker      # worker, second terminal
bun run check           # format + lint + typecheck + test

# Web
cd gantry-web
bun install
bun run dev             # http://localhost:5180
bun run typecheck
```

## Repo

`https://github.com/kennygodin/engr-workbench.git` (private).
