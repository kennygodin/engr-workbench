# Project memory — WayaBank Automation (Gantry)

> Durable state for the team and for agents. Update this file after every milestone.
> Last updated: **2026-11-25**

## 1. The ask (from the MD)

Build an AI agent platform for WayaBank that can:

- **Existing live systems:** bulk-load all repos/services; auto-test, auto-resolve, auto-deploy;
  AI maker/checker and human maker/checker; notifications; alerts; security; health checks.
- **Existing systems needing updates:** prompt for the required change; AI reviews the system and
  proposes actions; AI performs them and requests review; regression testing; human accepts /
  rejects / modifies; view functionality modularly (modules → features → user stories → acceptance
  criteria); update a function; versioning; test run; deploy; live; maker/checker; security.
- **New systems / features / projects:** requirements, repos, documentation, user stories,
  acceptance criteria, third-party APIs, detailed requirements, build, test, integrate,
  preview + security checks, deploy.
- **Dashboard:** 22-row audit table — item, status, action, score %, comments/recommendations,
  "assist to implement", "re-run after implementation".
- **Frontend assistant:** organise by modules / features / user stories / screens / consumed
  endpoints / test cases / test results / health / recommendations; edit each; rebuild at any
  granularity; preview changes; activity log (time, date, what, by whom, retest status);
  deploy; export/share; versioning.

Demo deadline: **Thursday 4pm**.

## 2. What exists today (Gantry)

A working governed AI engineering workbench — not a mockup.

| Capability | Status | Where |
|---|---|---|
| Connect GitHub repo, clone, AI-index into modules | Done | `gantry-api/src/modules/indexing/` |
| Modules → features → user stories → endpoints → test files → health | Done | `index.processor.ts`, `prisma/schema/gantry.prisma` |
| Plan → human approve/revise → maker → checker → tests → human approve → PR | Done | `pipeline/pipeline.service.ts` |
| Separate AI maker vs checker (checker read-only) | Done | `agents/agent-adapter.ts` (`ROLE_TOOLS`) |
| Live run log (SSE), steps, cost, cancel, retry | Done | `events/`, `run-detail-page.tsx` |
| Approval inbox, diff viewer, test output, PR link | Done | `approvals-page.tsx`, `review-view.tsx` |
| Guardrails: no default-branch writes, worktrees, budget/turn caps | Done | `workspaces.service.ts`, prompts |
| Dashboard: overview, repos, modules, runs | Done | `gantry-web/src/features/` |

Size: ~2,700 LOC API, ~4,000 LOC web. Both apps typecheck clean. **No tests yet. No CI.**
Stack: NestJS 11, Prisma/Postgres, Redis/BullMQ, React 19, Vite, TanStack Query.

## 3. Coverage against the MD's list

Legend: Done / Partial / Missing.

### Backend — existing live systems
| # | Item | Status | Gap |
|---|---|---|---|
| 1 | Upload all repos | Partial | One-by-one connect; no org-wide/bulk import |
| 2 | Auto testing | Partial | Tests run only during a change; no scheduled full-suite run |
| 3 | Auto resolving | Partial | Maker retry (max 3) on rejection/failing tests; no autonomous repo fix |
| 4 | Auto deployment | Missing | Only opens a PR |
| 5 | AI maker/checker | Done | Real separation |
| 6 | Human maker/checker | Partial | Approval gates, but one person, no roles/four-eyes, no `approvedBy` |
| 7 | Notifications | Missing | In-app SSE only |
| 8 | Alerts | Missing | No alert rules/channels |
| 9 | Security | Partial | Guardrails only; no SAST/secret/dependency scanning |
| 10 | Health check | Partial | `/health` checks Postgres + Redis, not audited services |

### Backend — systems needing update
| # | Item | Status | Gap |
|---|---|---|---|
| 1 | Prompt for required update | Done | Free-text change request per module |
| 2 | AI reviews system + proposes actions | Partial | Health notes only; no recommendations engine |
| 3 | AI performs + requests review | Done | Maker → human approval |
| 4 | Integrate + regression testing | Partial | One command; no coverage/regression baseline |
| 5 | Human accept/reject/modify | Partial | Approve/revise/cancel; no inline edit of plan/diff |
| 6 | View functions modular | Partial | Modules/features/stories yes; no acceptance-criteria entity, no screens |
| 7 | Update current function | Partial | Via prompt only, not structured editor |
| 8 | Maintain versioning | Missing | Re-index deletes all modules; history destroyed |
| 9 | Test run update | Done | Verify step |
| 10 | Deployment | Missing | — |
| 11 | Live | Missing | — |
| 12 | Maker/checker | Done (AI) / Partial (human) | — |
| 13 | Security | Partial | — |

### Backend — new systems / features / projects
| # | Item | Status |
|---|---|---|
| 1 | Set up new requirements | Missing |
| 2 | Repos (create/scaffold) | Partial (connect only) |
| 3 | Documentation generation | Missing |
| 4 | User stories | Partial (index-generated) |
| 5 | Acceptance criteria | Partial (plan-level only) |
| 6 | Third-party API registry | Missing (endpoints not classified) |
| 7 | Detailed requirements | Missing |
| 8–10 | Build / test / integrate | Partial |
| 11 | Preview + security checks | Missing |
| 12 | Deployment | Missing |

### 22-row audit dashboard
**0% as a feature.** Only three underlying data points exist (endpoints, test files, health).
No scores, recommendations, assist, or re-run.

### Frontend assistant
~30%: modules/features/stories/endpoints are viewable. Missing: edit anything, rebuild at any
granularity, preview, activity log with actor/time, deploy, export/share, versioning, screens,
test cases/results as entities.

## 4. Structural blockers

1. **Destructive indexing.** `index.processor.ts` does `deleteMany` then recreate on every re-index.
   This destroys versioning, edit history, run links, and the audit re-run/compare story.
   Fix: upsert by slug + soft-delete + `ModuleVersion`.
2. **Catalog is JSON blobs.** `Module.features` / `Module.endpoints` are `Json`. Cannot edit a
   user story, attach acceptance criteria, track a screen, or version a feature.
   Fix: first-class `Feature`, `UserStory`, `AcceptanceCriterion`, `Screen`, `Endpoint`,
   `TestCase`, `TestResult`.
3. **No identity or audit log.** No auth, no `approvedBy`, no activity table. For a bank this is
   the first question. Fix: minimal auth + `AuditLog(actor, action, entity, before, after, at)`.

## 5. Demo plan (highest value first)

**P1 — Audit & Readiness Dashboard** (the MD's exact 22-row table)
- New read-only `audit` agent role + `AuditReport` / `AuditItem` models.
- One run produces all 22 rows: status, score %, comments/recommendation, evidence.
- "Assist" on a row → creates a normal change run from the recommendation → existing pipeline
  plans, makes, checks, tests, opens PR.
- "Re-run" after merge → new score.
- UI page `/repos/:id/audit`.

**P2 — cheap headline wins**
- Slack webhook notifications on awaiting-approval / failed / PR-opened.
- Deploy step: per-repo `deployCommand` + environment; run after approval; record result.
- Bulk repo import via `gh repo list`.
- Per-repo health check (configurable URL/command).
- Auth-lite: user identity + role, `approvedBy`, approver ≠ maker.
- `git init` + first commit (done 2026-11-25).

**Deferred:** new-project workflow, screen-level modeling, full versioning, preview
environments, export/share.

**Demo script:** connect repo → modules/stories/endpoints → run audit → 22-row scorecard →
Assist on a weak row → plan → approve → maker/checker/tests → PR → Slack → approve/deploy →
health green → re-run audit → score up.

## 6. Model strategy (free only)

### Build assistant (OpenCode free models, all $0)
| Model | Use for |
|---|---|
| `opencode/tidepool-alpha-free` | Architecture, hard debugging, audit engine, schema design (use `high`/`xhigh`) |
| `opencode/deepseek-v4.1-flash-free` | Bulk edits, docs, refactors, long mechanical work (current) |
| `opencode/flint-40b-free` | UI components / React work |
| `opencode/nemotron-3.5-super-vl-free` | Screenshots, visual review, image-bearing tasks |
| `opencode/mimo-v2.6-flash-free`, `hy4-flash-free`, `beam-free` | Fast small fixes, commit messages |

Rule of thumb: **Tidepool for thinking, DeepSeek for typing, Flint for UI.** Switch when a task
stalls twice on the current model or needs deeper reasoning than flash provides.

### Gantry runtime
Uses `@anthropic-ai/claude-agent-sdk`. The local machine is logged into a **Claude Pro
subscription** (`~/.claude.json`, `billingType: stripe_subscription`). Keep
`ANTHROPIC_API_KEY=` empty in `gantry-api/.env` so runs use that login — no per-token cash.
Free OpenCode models are **not** usable by the Claude Agent SDK; using them would require a
separate OpenAI-compatible adapter (optional later, not needed for the demo).

Per-role recommendation if/when a paid key is used: index = `claude-sonnet-5`,
plan/checker/audit = `claude-opus-5-5`, maker = `claude-sonnet-5` (escalate on retry).
For the demo keep `AGENT_MODEL=claude-opus-5-5`.

## 7. Risks before Thursday

- Docker was not running on 2026-11-25; start it and run `bun run infra:up`.
- Nothing was under git until 2026-11-25; now initialised and pushed.
- No seed data: pre-index a real repo the night before; keep the DB volume; record a backup video.
- Zero tests in Gantry itself — add at least one happy-path test before claiming "auto testing".
- Claude Pro usage limits: pre-run the demo flow so the live run is light.

## 8. Progress log

### 2026-11-25
- Audited the existing codebase against the MD's brief.
- Initialised git and pushed `main` to `github.com/kennygodin/engr-workbench`
  (commit `cf184c6`, 141 files; no `.env`, `node_modules` or `dist` committed).
- Commit author/committer is the human only — no AI attribution.
- Added `AGENTS.md` (conventions, no AI attribution) and this memory file.
- Decision: free-only tooling; Gantry runtime uses the existing Claude Pro login
  (`billingType: stripe_subscription`, `ANTHROPIC_API_KEY` stays empty).
- Next: P1 Audit & Readiness Dashboard.
