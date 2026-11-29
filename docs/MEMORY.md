# Project memory — WayaBank Automation (Gantry)

> Durable state for the team and for agents. Update this file after every milestone.
> Last updated: **2026-11-29**

## 0. Resume here (fresh session)

### Phase 3 done (2026-11-29): single-human approval

Default: the AI maker and checker do the work and ONE signed-in person approves; the requester
may approve their own change, and any role may act (only user management needs an admin).
`REQUIRE_FOUR_EYES=true` restores the old rules (distinct approver, checker/admin role, admin-only
rollback/merge/rollout policy, audited override when `AUTH_DEMO_MODE=true`). The switch is
`approvalSettings` in `identity/approval-policy.ts`, set once at boot by `configureApprovals` in
`main.ts` and `worker.ts`; `evaluateApproval`, `authorizeRoute` and `checkOverrideAllowed` accept
`requireFourEyes` to override it (tests use `withFourEyes()`). `/auth/config` returns
`requireFourEyes`; the web hides the override UI unless four-eyes and demo mode are both on.
Phase 2 is complete (see Phase 6 progress for #40 and #42).

### Phase 4 done (2026-11-29): UI consistency (AUDIT #30–#35, #38)

Added shadcn `select`, `checkbox`, `switch`, `radio-group`, `alert-dialog` (base-lyra, Base UI).
All 19 native `<select>` now use `components/common/option-select.tsx` (`OptionSelect`,
`plainOptions`); `BranchSelect` wraps it. All 10 native checkboxes use `ui/checkbox`. Delete
story/criterion/test case, cancel run, Deploy now and Roll back go through
`components/common/confirm-action.tsx` (`ConfirmAction`). `api-client` has
`setUnauthorizedHandler`: a 401 on a non-`/auth/` call clears the session so `RequireAuth` sends
the person to `/login`; a non-JSON error body no longer throws `SyntaxError`. Live log batches
events per 100 ms, keeps the newest 2000, memoises lines and debounces the query invalidations
(`runs/api.ts`). Type scale `text-2xs`/`text-3xs` in `index.css` replaces `text-[11px]`/`[10px]`;
the two raw `<button>`s are `Button`. Empty-state titles read "No X yet" (`EmptyState` already
wraps `ui/empty`, so #34 needed only the wording). `RadioGroup`/`Switch` are installed but unused.
**Not done:** #36 (splitting `module-detail-page.tsx`, `requirements-panel.tsx`,
`repo-detail-page.tsx`; moved to phase 7). Typecheck, build and prettier pass. Checked in a
browser 2026-11-29: branch select, module select with the `""` "Whole repository" option, status
select, remove-story confirm dialog (Keep leaves the row), empty-state wording. The select popup
is `w-auto max-w-md min-w-(--anchor-width)` so long branch names are not clipped.

### Phase 5 progress (2026-11-29): end-to-end per repo type

Baseline: migrations applied, `bun run check` 169 pass. Single-human approval (no actor body; the
approve endpoints reject `actor`). Each run went plan → approve → maker → checker → verify →
awaiting change approval with free OpenCode models:
- **Local-only backend** (`POST /repos/local`, Node + `node --test`): indexed in about 1 min;
  plan 30 s; change + checker + verify about 1 min; approve → `pr_opened local:<path>#gantry/<id>`.
  The branch was pushed into the source folder; its `main` was untouched. PASS.
- **GitHub backend** (`kennygodin/nest-fintech`, NestJS + jest): `GET /health` + unit test, verify
  green (9 tests). Approved → PR opened: `kennygodin/nest-fintech#24` (base `main`, author the
  human, no attribution lines). PASS. Flaw: PR title and commit message are the prompt cut off
  mid-word ("…unit te…"); move to phase 6.
- **GitHub frontend** (`QUICKEX-CARD-PORTAL-FRONTEND`, Vite): README change, `npm run build`
  verify green. Cancelled before approval so no PR opens on a WAYA repo. PASS to that point.
Observation: the worker runs one run at a time (the second run waited about 4 min in `queued`).
Phase 5 done. Not covered: auto-fix after a failed verify, UI walk-through.

### Phase 6 progress (2026-11-29)

- PR title / commit subject: `pipeline/titles.ts` `shortTitle` cuts at a word boundary (test added).
- Minor list: `generating` added to `ACTIVE` (`runs.service.ts`); the `run_failed` alert now
  carries the run's error, not the status label; `exec()` keeps only the newest 4 MB per stream;
  `listRepos` limit is 1000. The `costUsd` note was stale (the engine already reads `step_finish`
  cost; free models report 0). #13 was already done (see "AUDIT #13" below).
- **#42 new project from a template:** `POST /repos/new` takes `type` (`frontend` | `backend`),
  `visibility`, `local`. Templates are fixed files in `modules/scaffold/templates.ts` (Vite + React
  + TS + Vitest; NestJS + Jest), installed, built and tested once to prove they work. The repo row
  gets the template's run config and `status: ready`; a `change` run with `scope.scaffold` and a
  pre-filled plan waits in `awaiting_plan_approval`. `PipelineService.scaffold` writes the files
  (no model, no checker), verifies, then waits for change approval → PR (GitHub) or a `gantry/*`
  branch in the folder (local). Local projects live in `~/.gantry/projects/<name>`. No indexing
  until the PR merges: re-index afterwards. Web: "New project" dialog on the repos page. Verified
  with a local backend end to end and a local frontend through the dialog up to plan approval.
  Not run against GitHub (it would create a real repo). The description is stored in the README
  only; adapting the template with the planner is not done.
- **#40 (e) done:** indexing is cancellable. `IndexProcessor.process` watches the DB for a cancel
  and aborts the clone/agent through `abortContext`; a cancelled index puts the repo back to
  `ready` (it was indexed before) or `failed: Cancelled` (never indexed). The repo page banner
  (`IndexProgress`) shows the latest log line and a Cancel button. Checked on nest-fintech: cancel
  after 25 s stopped the agent, run `cancelled`, repo `ready`.
- **#40 (b) and (f) closed as not needed:** (b) git uses the existing credential helper with
  `http.lowSpeedLimit` and timeouts, so no token handling; (f) indexing already starts with the
  clone, so a separate clone job would only add a queue hop.
- Test repos from phase 5/6 (`local/*`) were deleted from the DB, `~/.gantry` and worktrees.

### Closed out (2026-11-29)

Phases 1 to 6 and #36 are done. Branch `gantry/ci-integration` is pushed and PR #15 is open against
`main` (`kennygodin/engr-workbench`); it waits for a person to review and merge. The phase 5 test PR
`kennygodin/nest-fintech#24` was closed (its branch `gantry/9e82c8ec` is still on GitHub). Still open:
#43 (deferred), creating a GitHub repo from a template (untested), the auto-fix loop after a failed
verify (untested), the Waya AI gateway (untested). `.claude/settings.json` has local permission
changes and is intentionally not committed.

### Retry-loop check (2026-11-29)

Local repo with a test that can never pass (`double(2)` must equal 5) and a vague request: attempt 1
failed verify and the loop retried with the test output as feedback. Attempts 2 and 3 each hit the
20-minute agent timeout and the run ended `failed: Maker failed: Timed out after 20 minutes`, no
step left running. So the loop terminates cleanly, but a doomed task cost about 40 minutes. Fix:
`agents/agent-timeout.ts` `isAgentTimeout`; the pipeline now fails the run at the first maker
timeout instead of retrying it. Also seen: the maker's `bash` is not sandboxed to the worktree
(it listed `~/.gantry` and searched `/` while stuck). Not fixed: needs OS-level sandboxing or a
read-path deny list in the OpenCode agent config; add it to a later hardening phase.
Test repos from this check were deleted.

### Waya AI gateway check (2026-11-29)

`waya/platform` works for every role (index, plan, maker, checker). On a local repo: index 25 s,
a full change (plan, make, check, verify) in 54 s with the checker approving and tests green, cost
$0.0035 reported. Free OpenCode models took minutes for the same steps. To use it, set
`AGENT_MODEL_INDEX`, `AGENT_MODEL_PLAN`, `AGENT_MODEL_MAKER`, `AGENT_MODEL_CHECKER` and
`AGENT_MODEL_AUDIT` to `waya/platform` in `gantry-api/.env`. The provider is already in
`~/.config/opencode/opencode.json` with `apiKey` = `{env:WAYA_API_KEY}`, so **the worker process
must have `WAYA_API_KEY` in its environment**: it is exported in `~/.zshrc`, which a worker started
from a non-interactive shell or an IDE does not load (symptom: every run fails with a 401 "No valid
API key"). Start the worker from a terminal that has the variable.

What `waya/platform` is (from the Waya AI engineer setup guide, 24 Nov 2026, and calls made
2026-11-29): the WayaBank gateway (`ai-api.staging.wayabank.ng`) in front of a router. `platform`
tries free models first and falls back to paid DeepSeek; `paid-only` forces paid DeepSeek. Two
test calls were both answered by `paid/deepseek-flash` (the reply's `model` field shows who
answered). So code in Gantry prompts reaches WayaBank's gateway and then third-party providers
(free models, DeepSeek), not only WayaBank's own servers; the guide says no customer personal data,
card numbers, passwords or production secrets in prompts. Limits: the key's caller group sets the
rate (external-callers 60 requests/min, burst 10), and a call can take up to 3 minutes. A 429 is
retried by Gantry after 10/30/60 s. Cost: the simple JSON API returns `cost_usd` per call; the
OpenAI-style API that OpenCode uses returns token usage and no cost, so the figures in Gantry
(`Run.costUsd`, "Agent spend") are OpenCode's estimate from tokens, not the gateway's own number
and not a bill. Platform owners (Godswill Umoh, Taiwo Fasanya) hold the real usage.

### Catalog gaps fixed (2026-11-29): stories, criteria, screens, test cases

After a real index of WAYABANK-B2B-WEB the Stories, Screens and Test cases tabs were empty. Causes:
the index prompt never asked for module-level acceptance criteria or screens (the schema had
them); module user stories were only on features; and test cases were never read from code (only
manual entry; `testFiles` just lists paths). Fixes: the index prompt now asks for acceptance
criteria and, for frontends, screens (name, route path, title, description: catalog metadata,
nothing is rendered); module stories fall back to the features' stories (`storiesOf` in
`index.processor.ts`); test cases are read from the test files with static parsing, no model
(`indexing/test-cases.ts`: JS/TS describe/it/test, Python, Go, JUnit/xUnit/NUnit/Rust), run after
every index and rebuild, stored with `TestCase.source = 'index'` (migration
`20261129130000_add_test_case_source`; manual cases are never touched; results survive a re-scan).
`POST /modules/:id/test-cases/scan` and a "Scan test files" button re-read a module for free.
Scanning the existing B2B catalog gave 75 cases across 11 modules. Stories, criteria and screens
for already-indexed modules need a re-index (model call); the new test cases do not.

### Readable model errors (2026-11-29)

A run showed "Model unavailable ({"type":"step_start",...". That text was the first of the last
five stdout lines, not the error. `agents/opencode-errors.ts` `openCodeErrorMessage` now pulls the
`error` event (status, type, message) out of OpenCode's JSON output, so retry notes, run errors and
repo errors say e.g. "HTTP 503: ..." or "HTTP 401: provider.auth: No valid API key". The retry
itself is unchanged: transient failures (429, 5xx, network) retry after 10 s, 30 s and 60 s, and a
success carries on as if nothing happened.

### GitHub outage no longer loses an approved change (2026-11-29)

Run `d431a9ea` (B2B-WEB, loading spinner) was approved and then failed at `gh pr create` with
`HTTP 504 Gateway Timeout`. Two fixes. (1) `common/utils/retry.ts` `retryTransient`: the push and
the `gh pr list/create` calls retry gateway errors, rate limits and dropped connections after 5 s,
15 s and 45 s; after a failed create it looks for a PR that GitHub may have made anyway. (2)
`RunsService.retry` resumes at the PR step (`resumesAtPr`: change approved, branch and worktree
still there, verify not failed) instead of re-running the maker and checker; otherwise it starts
over and clears `changeApprovedAt` so the new result needs a new approval. The `pr` step is
closed as failed instead of staying "running". After a restart, Retry on that run opens the PR.

### Delete a repository (2026-11-29)

`DELETE /repos/:id` (admin only in every mode, `auth-policy.ts`) removes a repo and its data:
the DB row cascades to modules, runs, steps, events, requirements, documents, test cases, alerts,
deployments and so on (31 cascade links); then `WorkspacesService.removeRepoFiles` deletes the
clone, each run's worktree and a local project Gantry created under `~/.gantry/projects`. It
refuses (409) while a run is still working (`repo-delete-policy.ts`; runs waiting for approval
don't block), stops preview servers, and never touches the GitHub repo, open PRs or a folder the
user added (`isInside` guards every recursive delete). Web: Delete button with a confirm dialog on
the repo page, shown to admins only (`delete-repo-button.tsx`). Checked live: maker gets 403,
unknown id 404, admin 200 with rows and folder gone; and through the UI.

### Later phases (decided 2026-11-29)

- **Phase 6, leftovers (done 2026-11-29):** see "Phase 6 progress" below.
- **Phase 7, structure:** #36 done 2026-11-29 (below). #43 (several branches per repo) stays
  deferred unless per-branch catalogs are needed.

### AUDIT #36 done (2026-11-29): oversized page files split

Pure moves, no behaviour change. `module-detail-page.tsx` 1263 → 266 lines, with
`modules/components/` `stories-panel`, `versions-panel`, `editable-feature`, `module-tests-panel`,
`request-change-card` and `modules/actor.ts`. `repo-detail-page.tsx` 738 → 325 with
`repos/components/` `deploy-panel`, `run-config-form`, `branch-switcher`.
`requirements-panel.tsx` 728 → 39: `requirements-section` (417), `documents-section` (333) and a
`use-generation-redirect` hook. Typecheck, build and prettier pass; opened in a browser: module
tabs (features, versions, test cases), repo Requirements, Deploy and Run config tabs, no console
errors.

### Agent architecture (2026-11-29 refactor)

The pipeline only sees `AGENT_ADAPTER`, a `ResilientAgent` (`agents/resilient-agent.ts`: bad-JSON
retry in the same session, backoff on 429/network, no retry when cancelled) around one
`AgentEngine` (`agents/opencode.engine.ts` or `claude-sdk.engine.ts`, one attempt each; shared
output parsing in `structured-output.ts`). Config is `config.agent` (`driver`, `models.*`,
`timeoutMs`, `opencode.bin`; env names unchanged). A new model provider (Anthropic, Waya AI) is
a model string; a new engine is one class implementing `AgentEngine` plus an entry in
`agents.module.ts`. Earlier notes below that mention `opencode.adapter.ts` now live in
`opencode.engine.ts` / `resilient-agent.ts`.

### NEXT SESSION — start here (updated 2026-11-29)

**Goal of the next work:** full audit of gantry-api, the worker and gantry-web, then fix what it
finds. Work happens in phases; finish and record each phase here before starting the next.

1. **Audit (use Opus).** Write a ranked punch list to `docs/AUDIT.md` (reliability, slowness,
   UI consistency). Do not fix anything in this phase.
2. **Reliability.** Slow clone/index, free-model JSON failures, timeouts, retries, speed of
   applying changes.
3. **Single-human approval.** Product decision from the MD: the AI maker and AI checker are the
   default pipeline, and ONE signed-in person approves. Remove the need to log in as separate
   maker/checker/admin accounts. Keep four-eyes (distinct approvers) as an optional setting that
   is OFF by default, because the MD's list also names "human maker/checker".
4. **UI consistency.** Replace native `<select>` with the shadcn `Select`; check dialogs,
   buttons, spacing and empty states against the shadcn components already in use.
5. **End-to-end check** per repo type, then update this file.

**Phase 1 done (2026-11-29):** `docs/AUDIT.md` holds 43 ranked items (P0 governance → P3 UI)
plus a suggested phase-2 order. #39–#43 are new features added at the user's request: choose a
branch, fast and safe clone, add a repo from a local path, scaffold a new frontend or backend
project, and several branches or sources per repo. **Decision (2026-11-29): one catalog per repo**, indexed on
a new `workingBranch`; runs on other branches reuse it and show a warning; #43 deferred. Nothing fixed yet. Next: phase 2, starting
with AUDIT #1–#2.

**Phase 2 progress (2026-11-29):** AUDIT #1 and #2 done in `opencode.adapter.ts`. Role
`instructions` now lead the prompt (OpenCode has no system-prompt flag). Roles run on inline
agents passed through `OPENCODE_CONFIG_CONTENT`: `gantry-readonly` (index/plan/checker/audit)
denies edit/write/bash/webfetch/task, so the tools are removed even under `--auto`;
`gantry-maker` denies `git commit|push|checkout|switch|reset` and `gh`. Checked by hand:
read-only agent could not create files; maker wrote a file and could not commit. `effort` is
still ignored by this adapter. Next: #8–#10 + #40 (clone), then #39, #41, #13, as in
`docs/AUDIT.md` "Suggested order".

**Clone block (2026-11-29):** AUDIT #8, #9, #10 and #40 (a)(c)(d) done in `workspaces.service.ts`
and `exec.ts`. First clone is `git clone --filter=blob:none --depth 1` into `<repo>.cloning`,
renamed on success, 2 retries with backoff, 10 min cap. Every git call has a timeout and
git's low-speed cut-off; `gh pr create` has one too. `syncClone`, `createWorktree` and
`removeWorktree` share a per-repo in-process lock (not a Redis lock: it holds only while the
worker is one process; API-side callers aren't covered). `exec` now sends SIGKILL 5 s after
SIGTERM. Uses the existing git credential helper (no token passing). Not done: #40 (b) token
via `gh auth token`, (e) clone progress on the repo card, (f) separate `clone` job. Next: #39
(branch choice, fixes #12).

**AUDIT #39 + #12 (2026-11-29):** `Repo.workingBranch` (backfilled from `default_branch`; migration
`20261129090000_add_working_branch`, **not yet applied: DB was down, run `bun run db:deploy`**)
is the branch that is cloned, indexed and used as PR base; `defaultBranch` is informational.
`Run.baseBranch` (null = working branch) is set per change. Git fetches use an explicit refspec,
so switching branches needs no clone delete. Re-connect no longer overwrites the branch.
API: `GET /repos/:id/branches`, `GET /github/branches?repo=`, `PATCH /repos/:id {workingBranch}`
(re-indexes), `branch` on connect, `baseBranch` on change runs. Web: `BranchSelect` (native
select, swap in phase 4) in the connect dialog, repo header ("Switch and re-index"), change
form (warns when the catalog was indexed on another branch) and run page. One catalog per repo
holds. Not run end to end against GitHub yet. Next: #41 (local path), #13 (free-model failures).

**AUDIT #41 (2026-11-29):** add a repo from a folder. Migration `20261129100000_add_local_repo_source`
(applied locally): `Repo.sourcePath`, `Repo.localOnly`. `POST /repos/local {path, branch?}` and
`GET /repos/local/branches?path=` (checks it's a git repo, lists branches, reads origin).
Gantry clones from the folder with `git clone --local`; the folder is only read. GitHub origin:
behaves like a connected repo and attaches to the existing row if already connected (#43).
No GitHub origin: `localOnly`, named `local/<folder>`, no PR; `pushAndOpenPr` pushes
`gantry/*` back to the folder and stores `local:<path>#<branch>` in `run.prUrl` (the run page
shows it as text). Test: `workspaces.local.test.ts` (real git). Known limit: for a GitHub-linked
folder, a branch that exists only locally (never pushed) fails the first sync fetch. Web: "Local
folder" tab in the connect dialog. Next: #13 (free-model failures).

**AUDIT #13 (2026-11-29):** `opencode.adapter.ts` retries transient model failures (429, rate
limit, overload, 5xx, dropped connections; not timeouts) after 10 s / 30 s / 60 s, with a log
line per retry, and bad-JSON output twice (was once). In the pipeline a maker failure now costs
one attempt (feedback tells the next attempt to continue) instead of failing the run, and the
checker gets one extra try. The 20-minute timeout is still not retried. Test:
`opencode.adapter.test.ts`. Next in AUDIT order: #5, #6, #15 together (shared abort path),
then #3 and #4, then #25/#26 (speed).

**AUDIT #5, #6, #15 (2026-11-29):** `exec()` runs each child in its own process group, kills the
whole group on timeout (SIGTERM, then SIGKILL after 5 s) and reports `timedOut`/`aborted`; the
worker kills live children on exit/SIGINT/SIGTERM. `abortContext` (AsyncLocalStorage) lets a
job abort every exec inside it: `PipelineService.guard` polls the DB every 2 s and aborts when a
run is cancelled, so the agent, install and tests stop at once (the adapter doesn't retry an
aborted run). Status changes are atomic: `RunStateService.claim/setStatusIf` do a conditional
`updateMany`; approve plan/change, revise, retry and cancel claim the run first (loser gets
409), and plan/generate/execute finish with `setStatusIf` so they can't overwrite `cancelled`.
Tests: `exec.test.ts`. Not covered: the abort watcher is only in the pipeline `guard`, so cancel
doesn't yet stop index/test/security jobs; `dev:worker` still uses `--watch` (#16). Next: #3 and
#4 (diff edits reaching the PR; no deploy of the unmerged branch), then #25/#26.

**AUDIT #3, #4 (2026-11-29):** an edited diff now reaches the PR. `editDiff` rejects a patch that
doesn't apply to `baseSha` (`checkPatch`, throwaway index). `openPr` resets the worktree to
`baseSha`, applies `run.diff` as one commit (`replaceWithPatch`), re-runs verify, and if tests
fail returns the run to `awaiting_change_approval` with an error instead of pushing. `openPr`
no longer deploys the unmerged branch: deployment happens after the merge (rollout policy, P13)
or from the manual Deploy panel. Tests added to `workspaces.local.test.ts`. Not run end to end
with a real edited diff. Next: #25/#26 (speed), then #16-#24 reliability leftovers.

**AUDIT #25, #26 (2026-11-29):** a bad-JSON retry now continues the same OpenCode session
(`--session <id>`, checked that it works across `--standalone` runs) and only asks for the JSON,
instead of re-running the whole task. Dependency installs: `WorkspacesService.installDeps` keys
on the install command plus root manifests/lockfiles; a worktree skips the install when its
marker matches (verify runs it every attempt), and a new worktree with the same key is seeded
from `~/.gantry/cache/deps/<key>/node_modules` (copy-on-write clone on APFS; newest 5 kept).
Non-Node repos (no manifest) install as before. Test in `workspaces.local.test.ts`. Caveat:
a cached node_modules is reused as-is, so a postinstall that depends on the worktree path
could misbehave; delete `~/.gantry/cache/deps` if installs look wrong. Next: remaining
reliability items (#8 GitHubService timeouts, #14, #16-#24), #27/#28, then phase 3.

**Reliability leftovers (2026-11-29):** done: #8 every `gh` call in `GithubService` has a 60 s
timeout; #14 interactive transactions use `TX_OPTIONS` (10 s wait, 120 s timeout; not batched
into createMany); #16 `dev:worker` no longer uses `--watch` (`dev:worker:watch` does), and
pipeline/index/deploy jobs have `maxStalledCount: 0` plus a `failed` handler that marks the run
(or repo/deployment) failed; #17 index/rebuild steps are always finished on error and a missing
rebuild module no longer leaves the run pending; #18 `AuditReport.error` + "Audit failed" state;
#19 agent prompts go on stdin (`exec({stdin})`); #20 `RunEventsService.emit` never throws (no
batching); #21 manual deploy and rollback run on a new `deploy` queue (`DeployProcessor`,
`Deployment.rollbackOfId`), the API returns right away and the UI polls, and a second deploy
while one runs gets a 409; #22 SSE honours `Last-Event-ID`, ignores a bad `after`, and a bad
pub/sub payload is dropped; #23 PR creation reuses an open PR for the branch; #24 worktrees and
their local branch are removed once a PR is open and on cancel (kept after failure so Retry
works). Still synchronous: the rollout service's merge-and-deploy path and health checks (both
have timeouts). Migrations `20261129110000_add_audit_report_error` and
`20261129120000_add_deployment_rollback_of` applied locally.

**AUDIT #27, #28 (2026-11-29):** `ensureWorktree` now calls `WorkspacesService.ensureClone` (clone only
if missing) and `createWorktree` does the single fetch of the base branch; the full sync
(fetch + checkout + reset) is gone from the plan path. The index prompt includes
`repoOverview()` (directory tree with file counts + root manifests, ~3-14 KB), and indexing
runs on a `gantry-indexer` OpenCode agent with `steps: 40` (checked: OpenCode stops the tool
loop at the cap and the model answers). Plan still creates the worktree before approval (it needs
the code and the clone is shared). Not timed on a real repo. Next: phase 3 (single-human
approval), see the top of this file.

Use Sonnet for phases 2-5 once `docs/AUDIT.md` exists. Keep each fix small and run
`cd gantry-api && bun run check` and `cd gantry-web && bun run typecheck` after it.

**Fixes made on 2026-11-26/29 (all on `gantry/ci-integration`):**
- `opencode run --standalone`: the shared OpenCode background service ignored the run's cwd.
- `exec()` sets `PWD` to the given cwd. OpenCode reads `$PWD`, so the agent was exploring the
  worker's own folder instead of the clone.
- Structured output parser: tries final message, all text, fenced blocks, top-level `{}`
  objects and JSON the agent wrote to a file; tolerates unescaped backslashes (`\d`).
- Verify step: `node_modules/.bin` is on PATH, and a Node install command is guessed from the
  lockfile when the repo has none. The index prompt asks for commands a person types
  (`npm test`), not script bodies (`jest`).
- Sign out: clears the cache and loads `/login` (the header used to keep the old user).

**Known issues / not done:**
- No web UI to create a new project (`POST /repos/new` exists) or to choose a branch on connect.
  Workaround for a branch: update `repos.default_branch` in the DB and delete the clone.
- Free OpenCode models are slow and sometimes return prose instead of JSON; indexing takes
  minutes. Pre-index demo repos and rehearse one full change run before any demo.
- The `engr-workbench` checkout is 13 migrations behind `gantry-ci-integration`; both share
  one local DB. Work only in `gantry-ci-integration`.
- A slow connection to GitHub made clones time out. Pre-clone with
  `gh repo clone <owner>/<repo> ~/.gantry/repos/<owner>__<repo> -- --depth 1 --single-branch --branch <default> --no-tags`.
- Waya AI gateway (`waya/platform` in OpenCode): tested 2026-11-29, works (see "Waya AI gateway check" above).

**Demo repos:** `WAYA-MULTI-LINK/QUICKEX-CARD-PORTAL-FRONTEND` (default branch `staging`,
about 0.4 MB) is the primary; `WAYA-MULTI-LINK/WAYABANK-BVN-VERIFICATION-WEB` is the backup.

**State:** the core workbench is built, committed and pushed. Do **not** spend Claude Pro
tokens on Gantry runs — the user is reserving that quota for their own work. The runtime
must move to free models.

**State: all numbered gaps P11–P20 are implemented.** P20 is in the `gantry/ci-integration`
worktree from `origin/main` at `b63e3ba` (P19/PR #13 merged); committed and pushed, then opened
as PR #14 after approval. Do not invent new P numbers; add genuinely new gaps to §9 instead.
The remaining manual step is **branch protection on `main`** (admin-only, documented in
`docs/CI.md`). PR #14's first CI run caught a Linux-only case-sensitivity bug in the audit
file scanner; fixed and pushed to the same branch for a rerun.

**P20 — Gantry CI + integration tests: done in `gantry/ci-integration`** (see §8). PRs run
`.github/workflows/ci.yml` (`checks`: API format/lint/typecheck/151 unit tests + web
format/typecheck; `integration`: real API and worker against throwaway Postgres/Redis).
`bun run test:integration:local` is the one-command local equivalent. P19 (full login) is done:
password login, DB sessions and server-enforced roles.

**P19 — password login + server-side auth: done in `gantry/full-login`** (see §8). The header
actor switcher is gone: `/login` sets an httpOnly DB-backed session cookie, `/auth/me` and
`/auth/logout` manage it, and an admin-only `/users` page manages accounts. A global guard
requires a session, rewrites `actor`/`requestedBy`/`approvedBy` from the session identity,
enforces maker/checker/admin route rules, and allows the audited four-eyes override only with
`AUTH_DEMO_MODE=true`. Bootstrap accounts come from `AUTH_BOOTSTRAP_USERS`; no secrets are in
the repo. Committed and pushed, then opened as PR #13 after approval.

**P18 — third-party API registry: implemented in `gantry/api-registry`** (see §8). Endpoints
are classified internal vs consumed third-party and link to repo-scoped provider rows carrying
auth, owner and docs; deterministic suggestions can be applied by a person, and registry fields
survive re-indexing. Committed and pushed, then opened as PR #12 after approval.

**P17 — structured editing: done in `gantry/structured-editing`** (see §8). First-class
`Story`/`Criterion` rows with a module editor, a structured function-update path, and in-place
plan/diff edits before approval. The legacy module arrays remain a synchronized mirror for
existing prompts, version diffs and exports. Merged into `main` via PR #11 as `9247c43`.

**P16 — requirements + documentation: done in `gantry/requirements-docs`** (see §8). First-class
`Requirement`/`Document` rows with CRUD, exact user-story links, read-only generation runs on
the existing pipeline and a Requirements tab. Committed and pushed, then opened as PR #10 after
explicit approval. No agent wrote to the default branch.

**P15 — autonomous resolution: done in `gantry/autonomous-resolution`** (see §8). Bounded
auto-fix attempts on ordinary change runs, cost/turn/time caps, a recommendations engine from
health/test/security/audit/alert signals, and a human-only PR gate. Committed and pushed, then
opened as PR #9 after explicit approval. No agent wrote to the default branch.

**P14 — scheduled tests + regression baseline: done in `gantry/scheduled-tests`** (see §8).
Per-repo opt-in full-suite runs on a worker tick; deterministic parsing of test counts,
coverage and failing names; an accepted baseline with a per-run diff; and worker-only
scheduled re-sync of the connected repo list. Two new queues (`tests`, `repo_sync`), a Tests
tab and new alert triggers (`test_failed`, `test_regression`). Merged into `main` via PR #8
as `e700985`; no agent wrote to the default branch.

**P13 — automated rollout policy: done in `gantry/rollout-policy`** (see §8). A per-repo
policy auto-deploys after a green run's PR is recorded as merged, with a checker/admin
approver distinct from the maker, the P11 security gate and an optional health gate. Failed
health checks can auto-rollback through P10's `Deployment` history. No PR opened; no
default-branch writes.

**P12 — runtime security checks: done in `gantry/runtime-security`** (see §8). On-demand and
opt-in scheduled checks of a live URL produce `kind: 'runtime'` reports with deterministic
header/secret/debug/dependency findings. The Security page shows them with Assist reuse; the
P11 deploy gate remains static-only. Opened as PR #6; no default-branch writes.

**P11 — alert rules/channels + product security gate: done in `gantry/alerts-ci`** (see §5/§8).
Rules fire on run/verify failures, health-down and critical findings; in-app history and Slack
routing are deduped per entity. A configurable gate blocks manual deploy, rollback and the
post-PR pipeline deploy on unignored findings at/above the minimum severity. Merged via PR #5.

**P10 — human roles / four-eyes approvals + rollout/rollback: done** (see §5/§8). Human
identities (`user`/`checker`/`admin`), four-eyes enforcement on plan/change approvals with
an audited override, and a deployment history with a four-eyes-gated rollback. Still
auth-lite (no login).

**P2 — cheap headline wins: all done** (see §5): Slack webhooks, deploy step, bulk repo
import, per-repo health checks, auth-lite (User + `Run.approvedBy`).

**P1 (Audit & Readiness Dashboard) done:** audit models + migration, audit engine (read-only
`audit` role, `AuditReport`/`AuditItem`), `GET/POST /api/v1/repos/:id/audit` +
`POST /api/v1/repos/:id/audit/assist`, `/repos/:id/audit` page with Assist + Re-run actions.

**Adapter implementation checklist — all done (kept for reference; do not redo):**

- Add `gantry-api/src/modules/agents/opencode.adapter.ts` implementing `AgentAdapter`.
  Spawn `opencode run --model <model> --agent <agent> --format json --auto <prompt>` with
  `cwd` = the step's worktree/clone, parse stdout as JSON-lines, and map:
  `step_start` → ignore, `text` → `{ type: 'text', message }`,
  `tool_use` → `{ type: 'tool', message, data: { tool } }`,
  `step_finish` → accumulate `cost` (always 0) and tokens.
- Structured output: OpenCode has no `json_schema` flag. Append the JSON schema to the
  prompt, take the final text, strip ```json fences, `JSON.parse`, then validate with the
  existing Zod schemas (`indexSchema`, `planSchema`, `checkerSchema`). On parse failure,
  retry once with the parse error appended.
- Add `AGENT_DRIVER=opencode|claude` to `gantry.config.ts` + `env.validation.ts`, plus
  per-role model vars. Select the adapter in `agents.module.ts`. Keep the Claude adapter
  as a fallback; never require a paid key.
- Define project agents (read-only for index/plan/checker/audit, write+bash for maker).
  Built-in `plan` is already read-only; `build` can be the maker. Prefer explicit project
  agent files if the format supports permissions.
- Set pipeline concurrency to 1 for the OpenCode driver; add retry with backoff on
  rate-limit/429 errors.
- Test end-to-end on a tiny repo before touching the audit dashboard.

**Verified on 2026-11-25** (works):

```bash
opencode run --model opencode/deepseek-v4.1-flash-free --format json --auto \
  "Reply with exactly this JSON: {\"ok\":true}"
```

Output is JSON-lines: `step_start`, `tool_use` (`part.tool`, `part.state.input`), `text`
(`part.text`), `step_finish` (`part.cost` = 0, `part.tokens`). `opencode --version` = 2.4.1.
Free models list: `opencode models`.

**Do not:** put `ANTHROPIC_API_KEY` in `.env`; use Claude only if the user explicitly asks.
**Do not:** add AI attribution to commits or PRs (see `AGENTS.md`).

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

| Capability                                                                 | Status | Where                                               |
| -------------------------------------------------------------------------- | ------ | --------------------------------------------------- |
| Connect GitHub repo, clone, AI-index into modules                          | Done   | `gantry-api/src/modules/indexing/`                  |
| Modules → features → user stories → endpoints → test files → health        | Done   | `index.processor.ts`, `prisma/schema/gantry.prisma` |
| Plan → human approve/revise → maker → checker → tests → human approve → PR | Done   | `pipeline/pipeline.service.ts`                      |
| Separate AI maker vs checker (checker read-only)                           | Done   | `agents/agent-adapter.ts` (`ROLE_TOOLS`)            |
| Live run log (SSE), steps, cost, cancel, retry                             | Done   | `events/`, `run-detail-page.tsx`                    |
| Approval inbox, diff viewer, test output, PR link                          | Done   | `approvals-page.tsx`, `review-view.tsx`             |
| Guardrails: no default-branch writes, worktrees, budget/turn caps          | Done   | `workspaces.service.ts`, prompts                    |
| Dashboard: overview, repos, modules, runs                                  | Done   | `gantry-web/src/features/`                          |

Size: ~2,700 LOC API, ~4,000 LOC web. Both apps typecheck clean. 151 unit tests plus 5
API/worker integration tests; CI runs both on PRs (P20, `docs/CI.md`).
Stack: NestJS 11, Prisma/Postgres, Redis/BullMQ, React 19, Vite, TanStack Query.

## 3. Coverage against the MD's list

Legend: Done / Partial / Missing.

### Backend — existing live systems

| #   | Item                | Status     | Gap                                                                                                                              |
| --- | ------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Upload all repos    | Partial    | One-by-one + `gh repo list` bulk import (P2) and opt-in scheduled re-sync via `REPO_SYNC_INTERVAL_MINUTES` (P14); no GitHub webhooks |
| 2   | Auto testing        | Partial    | Tests run during changes plus opt-in scheduled full-suite runs with an accepted baseline and per-run diff (P14)                   |
| 3   | Auto resolving      | Partial    | Maker retry (max 3) plus bounded, opt-in autonomous fixes with cost/turn caps (P15); still human-approved before PR                                                     |
| 4   | Auto deployment     | Partial    | Post-PR deploy (P8), four-eyes rollback (P10) and auto rollout after a recorded green merge (P13); no merge webhook/polling, so a person still records the merge |
| 5   | AI maker/checker    | Done       | Real separation                                                                                                                  |
| 6   | Human maker/checker | Done       | Password login + DB sessions (P19) back the maker/checker/admin roles, four-eyes and audited demo-only override (P10)            |
| 7   | Notifications       | Done       | In-app SSE + Slack webhook on status changes and alert rules (P11)                                                               |
| 8   | Alerts              | Done (P11) | Rules, in-app inbox and deduped Slack routing for run/verify/health/critical findings                                            |
| 9   | Security            | Partial    | Guardrails, static scan (P7), product deploy gate (P11) and runtime/WAF-style URL checks (P12) and Gantry PR CI (P20)            |
| 10  | Health check        | Partial    | `/health` (infra) + per-repo checks with down alerts (P11); runtime checks have opt-in scheduling (P12), no continuous monitor loop |

### Backend — systems needing update

| #   | Item                                 | Status                      | Gap                                                                                                               |
| --- | ------------------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1   | Prompt for required update           | Done                        | Free-text change request per module                                                                               |
| 2   | AI reviews system + proposes actions | Partial                     | Signal-derived recommendations from health/test/security/audit/checker/verify (P15); no AI-authored prose review                                                                |
| 3   | AI performs + requests review        | Done                        | Maker → human approval                                                                                            |
| 4   | Integrate + regression testing       | Partial                     | One command plus scheduled full-suite runs with a coverage/regression baseline and per-run diff (P14)              |
| 5   | Human accept/reject/modify           | Done                        | Approve/revise/cancel plus in-place plan/diff edits before the approval gate (P17)                                 |
| 6   | View functions modular               | Done                        | Modules/features/screens plus first-class story/criterion rows (P17)                                              |
| 7   | Update current function              | Done                        | Structured function-update form builds a scoped change run (P17)                                                   |
| 8   | Maintain versioning                  | Done                        | `ModuleVersion` snapshots + read-only version diff (P8)                                                           |
| 9   | Test run update                      | Done                        | Verify step                                                                                                       |
| 10  | Deployment                           | Partial                     | Post-PR deploy + manual tab (P8), four-eyes history/rollback (P10), auto rollout after recorded green merge (P13); no merge webhook                  |
| 11  | Live                                 | Partial                     | Preview per change run, opt-in rollout environment/health gate (P13) and opt-in full-suite scheduling with baseline diff (P14); no continuous monitor loop |
| 12  | Maker/checker                        | Done                        | AI separation plus signed-in human maker/checker/admin with server-enforced permissions (P19)                    |
| 13  | Security                             | Partial                     | Static scan + assist (P7), deploy gate (P11) and runtime URL checks + assist (P12); Gantry PR CI (P20)                   |

### Backend — new systems / features / projects

| #    | Item                      | Status                                                                                 |
| ---- | ------------------------- | -------------------------------------------------------------------------------------- |
| 1    | Set up new requirements   | Done (P16: first-class `Requirement` CRUD + generation)                                |
| 2    | Repos (create/scaffold)   | Done (connect + `POST /repos/new`)                                                     |
| 3    | Documentation generation  | Done (P16: `Document` CRUD + read-only generation runs)                                |
| 4    | User stories              | Done (P17: editable first-class rows, manual rows survive re-index)                     |
| 5    | Acceptance criteria       | Done (P17: editable first-class rows mirrored for prompts/exports)                      |
| 6    | Third-party API registry  | Missing (endpoints not classified; P18)                                                |
| 7    | Detailed requirements     | Done (P16: body, story link, acceptance criteria, key/status/source)                   |
| 8–10 | Build / test / integrate  | Done (structured change path in P17; scheduled tests + baseline diff in P14)             |
| 11   | Preview + security checks | Partial (preview, static scan, runtime checks, product gate and Gantry PR CI done)     |
| 12   | Deployment                | Partial (post-PR + manual + four-eyes rollback + recorded-merge auto rollout; no merge webhook) |

### 22-row audit dashboard

**Done (P9):** a deterministic read-only engine produces all 22 rows with status, score,
evidence and a recommendation per non-good row, with no model call. "Assist to implement"
routes a row's recommendation through the change pipeline; Re-run regenerates the scorecard.

### Frontend assistant

~95%: modules/features/stories/criteria/endpoints/screens are viewable, features/endpoints,
module stories/criteria and test cases are editable, module/feature rebuild is one click,
results and an actor/time activity log are shown, plus version counts and a version diff (P8),
preview, export/share (P4), a security scan page with severity filters and assist (P7), a
manual Deploy tab with status/output (P8), and a 22-row audit scorecard with per-row assist
(P9), alert rules/inbox and gate status (P11), and a runtime-checks panel with Assist reuse
(P12), a Rollout tab with the policy, blockers and deployment history plus a "Record merge
& roll out" action on green runs (P13), and a Tests tab with schedule config, run history,
baseline acceptance and per-run diff (P14). Gantry CI now gates PRs (P20). Password login
replaced the header actor switcher (P19): approvals and rollout/rollback use the signed-in
identity, with an admin-only Accounts page. All numbered items P11–P20 are done; see §9.

## 4. Structural blockers

1. ✅ **Destructive indexing — FIXED.** Modules now upsert by slug and every re-index
   records a `ModuleVersion` row; modules the index stops mentioning are soft-deleted
   (`Module.isDeleted`) instead of destroyed. Smoke: re-index of
   `kennygodin/youtube-clone` left the previous modules soft-deleted and created new
   active modules at `version 1`; a second re-index added more `module_versions` rows.
   `saveIndex` rewritten in `index.processor.ts` (interactive `$transaction`).
2. ✅ **Catalog is JSON blobs — fixed for features/endpoints (P5).** `Feature`, `Endpoint`,
   `TestCase` and `TestResult` are first-class tables; the indexer writes them and the
   entity APIs are the edit path. `Module.features` / `Module.endpoints` JSON columns remain
   as denormalised snapshots for agent prompts and `ModuleVersion` history. Still blobs:
   `Module.userStories` / `acceptanceCriteria` string arrays.
3. ✅ **Identity + activity log — done (P5/P10/P19).** `User` + `Run.approvedBy` from P2, plus
   `ActivityLog(actor, action, entityType, entityId, summary, before, after, at)` covering
   catalog edits, test results, approvals and overrides. Four-eyes is enforced with an audited
   override (P10); P19 adds password login, DB sessions and server-side role enforcement, so
   the actor comes from the signed-in session rather than a header switcher. Auto-enrolled
   legacy names have no password and can only resolve to the maker role.

## 5. Demo plan (highest value first)

**P1 — Audit & Readiness Dashboard** (the MD's exact 22-row table)

- New read-only `audit` agent role + `AuditReport` / `AuditItem` models.
- One run produces all 22 rows: status, score %, comments/recommendation, evidence.
- "Assist" on a row → creates a normal change run from the recommendation → existing pipeline
  plans, makes, checks, tests, opens PR.
- "Re-run" after merge → new score.
- UI page `/repos/:id/audit`.

**P2 — cheap headline wins**

- Slack webhook notifications on awaiting-approval / failed / PR-opened. ✅ (`modules/notifications/`,
  hooked into `RunStateService.setStatus`; enable with `SLACK_WEBHOOK_URL`)
- Deploy step: per-repo `deployCommand` + environment; run after approval; record result. ✅
  (`Repo.deployCommand`/`deployEnvironment` + `lastDeployAt`/`lastDeployStatus`/`lastDeployOutput`;
  `PipelineService.deploy` runs after `openPr` in the run's worktree; `StepRole.deploy` step)
- Deploy step: per-repo `deployCommand` + environment; run after approval; record result.
- Bulk repo import via `gh repo list`. ✅ (`ReposService.importAll` → `POST /api/v1/repos/import`;
  Web: "Import all" button on ReposPage; smoke: connected ~70 repos to the dev DB)
- Per-repo health check (configurable URL/command). ✅ (`Repo.healthCheckUrl`/`healthCheckCommand`
  - `lastHealthAt`/`lastHealthStatus`/`lastHealthOutput`; `ReposService.checkHealth` →
    `POST /api/v1/repos/:id/health`; smoke: URL check returned `ok`, `HTTP 200`)
- Auth-lite: user identity + role, `approvedBy`, approver ≠ maker. ✅ (`User` model +
  `Run.approvedBy`/`approvedAt` + migration `20261125213600`; approve endpoints take an
  optional approver id and record it. Four-eyes enforcement was completed in P10.)
- `git init` + first commit (done 2026-11-25).

**P3 — new project + versioning (complete 2026-11-25):**

- `POST /repos/new` creates a private GitHub repo, connects it, starts indexing. ✅
- `ModuleVersion` + upsert-by-slug + soft-delete keep index history. ✅
- `Module.userStories` / `acceptanceCriteria` (+ version history). ✅
- `Screen` entity, emitted by `indexSchema`, shown on the module page. ✅

**P4 — preview + share (complete 2026-11-25):**

- `POST/GET/DELETE /runs/:id/preview` run `previewCommand` in a change worktree with `$PORT`,
  wait for HTTP, record URL/pid/output; buttons on the run page. ✅
- `GET /repos/:id/export?format=json|markdown` + public `POST /repos/:id/share` and
  `GET /public/share/:token`; repo page Export/Share buttons and `/share/:token` page. ✅
- Smoke: preview served HTTP 200 on port 4300 then stopped; export returned the markdown
  catalog; share link returned 4 modules + the latest audit.
- Follow-ups: first-class catalog entities, activity log, security scanning.

**P5 — first-class catalog + activity log (complete 2026-11-25):**

- Prisma: `Feature`, `Endpoint`, `TestCase`, `TestResult`, `ActivityLog` + migration
  `20261125232000_catalog_entities_and_activity`. Module responses expose entities as
  `features`/`endpoints` (with ids), plus `testCases` with recent results.
- Indexer writes features/endpoints as rows on every re-index; JSON columns are kept only
  as snapshots for prompts/version history.
- Edit APIs: `PATCH /features/:id`, `PATCH /endpoints/:id`, `POST/PATCH/DELETE /test-cases`,
  `POST /test-cases/:id/results`, `GET /repos/:id/activity`. Every write logs before/after.
- Plan and change approvals log to the same activity table.
- Web: module page edits features/endpoints inline, manages test cases and records results,
  and has an Activity tab; repo page has a repo-wide Activity tab.
- Smoke (API on :4101, dev DB): feature/endpoint PATCH, test-case create, result record and
  activity read all returned 200/201; smoke rows removed after the check.
- Next: P6 granular rebuild (module/feature), then security scanning.

**P6 — scoped rebuild (complete 2026-11-25):**

- Prisma: `RunKind.rebuild` + `Run.scope` (`{ moduleId, featureId?, actor? }`), migration
  `20261125234500_add_rebuild_runs`.
- `POST /modules/:id/rebuild` and `POST /features/:id/rebuild` create a `rebuild` run and
  enqueue the existing index worker. The worker uses `rebuildPrompt` / `REBUILD_INSTRUCTIONS`,
  asks for exactly one module, and applies only that module (or one feature) — other
  modules are never soft-deleted. Every rebuild bumps the module version and writes a
  `ModuleVersion` plus an activity entry.
- Web: "Rebuild module" in the module header and "Rebuild" on each feature card; both open
  the run's live log.
- Smoke (API :4101): both endpoints returned 201 with the right `kind`/`scope`, and
  `GET /runs/:id` round-tripped the scope; the temporary runs/feature were removed. The
  agent-backed worker path itself is unverified because the existing dev worker is on the
  old code and the OpenCode free-limit is still in effect.
- Next: P7 security scanning.

**P7 — static security scanning (complete 2026-11-25):**

- Prisma: `SecurityCategory` / `SecuritySeverity` enums, `SecurityReport` (status/summary/
  scannedSha/error) and `SecurityFinding` (category/severity/title/file/line/evidence/
  recommendation), migration `20261125235500_add_security_reports_and_findings`.
- Deterministic, read-only scanner (`security.rules.ts`): hard-coded AWS/GitHub/Google/Slack
  keys and credential literals (incl. `.env`), SAST sinks (`eval`, `new Function`, SQL/shell
  interpolation, `shell: true`, `innerHTML`, `document.write`), dependency hygiene (lockfile,
  wildcard versions) and config (missing `.gitignore`, unignored `.env`, no CI workflow).
  Skips `node_modules`/build dirs and large/binary files; caps at 200 findings. **No AI or
  network**, so it works while the free models are rate-limited.
- `POST /repos/:id/security` creates a report and enqueues `QUEUES.SECURITY`; the worker scans
  the clone, saves findings, records `scannedSha` and logs `security.scan_completed` activity.
  `GET /repos/:id/security` polls the latest report; `POST /repos/:id/security/assist` turns a
  finding into a normal change run.
- Web: `/repos/:repoId/security` page with severity/category filters, per-finding evidence and
  "Assist to implement"; Security tab on the repo detail page.
- Smoke (API :4101 + fresh worker): scan of `kennygodin/youtube-clone` went
  pending → scanning → completed in ~6s with 1 correct low finding (missing `.gitignore`);
  assist returned 201 and the activity row was written. All smoke rows removed afterwards.
- Decision: scanning stays deterministic; AI is only used _after_ a scan, via the existing
  change pipeline, to implement a fix.

**P8 — deploy UI, version diff and inline editing (complete 2026-11-25):**

- `POST /repos/:id/deploy` runs the repo's `deployCommand` in the clone (10-min timeout),
  records `lastDeployAt` / `lastDeployStatus` / `lastDeployOutput` and logs `repo.deployed`.
  The Deploy tab on the repo page shows the command, environment, last status/output and a
  "Deploy now" button. The post-PR deploy step from P2 remains unchanged.
- `GET /modules/:id/versions` lists index/rebuild snapshots; `GET /modules/:id/versions/diff?from=&to=`
  returns a deterministic diff of scalars (name/summary/health/note) and list fields (stories,
  criteria, features, endpoints, paths, test files). Web: Versions tab with two version
  pickers, added/removed lines and a change count. Snapshots stay faithful to what the indexer
  captured; inline edits affect only the current module.
- `PATCH /modules/:id` edits `userStories` / `acceptanceCriteria` in place, logs `module.updated`
  with before/after, and syncs nothing else. Web: Stories & criteria tab with add, inline
  edit-on-blur and remove per item.
- Smoke (API :4101): deploy of a harmless `printf` command returned `ok` with captured output;
  versions list/diff of a synthetic v2 returned 12 changes; module PATCH persisted and logged;
  all synthetic rows and activity were removed afterwards.

**P9 — deterministic 22-row audit scorecard (complete 2026-11-25):**

- Replaced the single `audit`-role model call with a read-only static engine (`audit.rules.ts`)
  that walks the clone and produces all 22 `AUDIT_CHECKS` rows in dashboard order: status,
  0–100 score, evidence and a recommendation for every non-good row. Reuses the P7 secret
  scanner for the "No hard-coded secrets" row. No AI, network or commands, so it works under
  free-model rate limits. Four new unit tests keep the row count, order and invariants honest.
- `AuditReport.summary` is now persisted (`20261125190000_add_audit_report_summary`) and shown
  on the page with good/warning/critical/unknown counts; the empty state reads "Audit running"
  while the worker fills the rows. `AuditService` no longer injects `AGENT_ADAPTER` and
  `AuditModule` no longer imports `AgentsModule`. "Assist to implement" still creates a normal
  change run from the recommendation, so the AI pipeline remains the fix path.
- Smoke (API :4101 + worker): `POST /repos/:id/audit` produced a 22-row scorecard with a
  persisted summary in ~1s; the smoke report was deleted afterwards.

**P10 — human roles / four-eyes approvals + rollout/rollback (complete 2026-11-26):**

- Identity: `IdentityService` resolves caller names to `User` rows (auto-enrolls unknown
  names with a default role); roles are `maker`/`checker`/`admin`. The web header has an
  "Acting as" switcher so one person can exercise both sides of a four-eyes check.
- Four-eyes: `Run.requestedBy` + separate `planApprovedAt` / `changeApprovedAt` stamps
  (migration `20261126000000_add_roles_and_deployment_history`); the pure
  `evaluateApproval` policy blocks self-approval and maker approvals, unless `override`
  plus a reason of ≥3 characters is supplied. Every override is written to `ActivityLog`
  as `approval.override`. `ApproveDto` now carries `approvedBy`/`override`/`reason`.
- Rollout/rollback: new `Deployment` table (kind, status, SHA, previous SHA, command,
  output, actor, approver, override, reason, timestamps). Manual and post-PR deploys
  create rows; `POST /repos/:id/deployments/:id/rollback` runs the repo's `rollbackCommand`
  with `$GANTRY_SHA` / `$GANTRY_PREVIOUS_SHA` / `$GANTRY_ENV`, requires a separate checker
  (or audited override), marks the target rolled back and logs `repo.rolled_back`.
  `evaluateRollback` is a pure guardrail; the missing `step_role` `'deploy'` enum value
  was added in the same migration.
- Web: actor switcher, approver/override controls on both approval gates, deployment
  history table with Roll back buttons, and a Rollback command field in Run config.
- Smoke (API :4101 + dev DB): self-approval returned 403; checker approval stamped both
  timestamps; override without reason 403, with reason recorded `approval.override`.
  Deploy recorded SHA/output, rollback by checker succeeded, self-rollback 403,
  override rollback succeeded. All synthetic repos/runs/deployments/activity removed and
  repo config restored. `bun run check` (31 tests) and Web typecheck/format clean.
- Next: P15 — autonomous resolution (done); P16 is the current item, full login remains optional.

**Demo script:** connect repo → modules/stories/endpoints → run audit → 22-row scorecard →
Assist on a weak row → plan → approve → maker/checker/tests → PR → Slack → approve/deploy →
health green → re-run audit → score up.

## 6. Model strategy (free only)

### Build assistant (OpenCode free models, all $0)

| Model                                                          | Use for                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `opencode/tidepool-alpha-free`                                 | Architecture, hard debugging, audit engine, schema design (use `high`/`xhigh`) |
| `opencode/deepseek-v4.1-flash-free`                            | Bulk edits, docs, refactors, long mechanical work (current)                    |
| `opencode/flint-40b-free`                                      | UI components / React work                                                     |
| `opencode/nemotron-3.5-super-vl-free`                          | Screenshots, visual review, image-bearing tasks                                |
| `opencode/mimo-v2.6-flash-free`, `hy4-flash-free`, `beam-free` | Fast small fixes, commit messages                                              |

Rule of thumb: **Tidepool for thinking, DeepSeek for typing, Flint for UI.** Switch when a task
stalls twice on the current model or needs deeper reasoning than flash provides.

### Gantry runtime — free via OpenCode (decided 2026-11-25)

The user's Claude Pro quota is low and reserved for their own work. Gantry must **not**
depend on it. Decision: add an **OpenCode CLI adapter** (option A) and make it the default
driver. The Claude adapter stays available behind `AGENT_DRIVER=claude` for an emergency
demo run, but is not required.

Why it works: the pipeline already talks to `AgentAdapter`, not to Claude directly.
OpenCode provides free models, the agent harness (read/edit/grep/bash), permissions, and
JSON-lines output at `cost: 0`. No new signup, no API key.

```
AGENT_DRIVER=opencode
OPENCODE_BIN=opencode
AGENT_MODEL_INDEX=opencode/deepseek-v4.1-flash-free
AGENT_MODEL_PLAN=opencode/tidepool-alpha-free
AGENT_MODEL_MAKER=opencode/deepseek-v4.1-flash-free
AGENT_MODEL_CHECKER=opencode/tidepool-alpha-free
```

Caveats: no native JSON-schema output (prompt + parse + Zod); ~2–5s process startup per
step (concurrency 1); free-model quality below Opus (rely on the existing retry loop);
rate limits (add backoff; fallback to Gemini free tier if needed).

**Fallback ladder if OpenCode free models are rate-limited or too weak:**

1. Google AI Studio Gemini free tier (free key, strong tool calling).
2. OpenRouter free tier (free key, more models).
3. Groq / Cerebras free tier (fast, free).
4. Local Ollama — not recommended on this machine (Intel i7, 16GB, no GPU).

The Claude adapter remains for reference. Claude model IDs valid in SDK 0.3.325:
`claude-opus-5-5`, `claude-opus-5`, `claude-sonnet-5`, `claude-opus-4-8`,
`claude-sonnet-4-6`. Per-role if ever used: index = `claude-sonnet-5`,
plan/checker/audit = `claude-opus-5-5`, maker = `claude-sonnet-5`.

## 7. Risks before Thursday

- Docker was not running on 2026-11-25; start it and run `bun run infra:up`.
- Nothing was under git until 2026-11-25; now initialised and pushed.
- No seed data: pre-index a real repo the night before; keep the DB volume; record a backup video.
- 151 unit tests in Gantry itself (P5 slugs, P7 security rules, P8 version diff, P9 audit
  rules, P10 approval/rollback policies, P18 registry and P19 auth policies) plus 5 API/worker
  integration tests on ephemeral Postgres/Redis (P20). Gantry's own CI is now enforced by
  GitHub Actions; branch protection on `main` is still a one-time admin step (`docs/CI.md`).
- Claude Pro quota is low and reserved for the user's own work — the demo must run on the
  OpenCode free adapter. Pre-run the flow; free models can rate-limit.

## 8. Progress log

### 2026-11-26 (P19 complete — password login + server-side auth)

- Branch `gantry/full-login` from `origin/main` at `50f922f` (merged P18/PR #12); local
  `main` was not touched and no AI attribution was added; PR #13 was opened after approval.
- Migration `20261126210000_add_auth_sessions`: `User.passwordHash` plus a `sessions` table
  storing only a SHA-256 token hash, user FK and expiry. Applied to the dev DB; Prisma client
  regenerated. Legacy auth-lite rows have no password and cannot sign in.
- Pure policy + 17 tests in `modules/auth/auth-policy.test.ts`: public routes, role gates
  (checker read-only except approvals; admin-only rollback/rollout/merge/user management),
  demo-only override, session-owned field rewriting, cookie parsing and bootstrap validation.
  Another 4 tests in `password.test.ts` cover scrypt hashing/verification and token hashing.
  The guard only injects `actor` into DTOs that declare it (ValidationPipe rejects unknown
  fields), while overwriting caller-supplied actors everywhere.
- API: `AuthModule` with `POST /auth/login` (httpOnly `gantry_session` cookie), `POST /auth/logout`,
  `GET /auth/me`, public `GET /auth/config` and admin-only `GET/POST /auth/users`. A global
  `SessionGuard` requires a session for every other route, stamps actor/approver fields from
  the session before validation, and rejects non-demo overrides. Unknown names resolved by
  `IdentityService` can no longer become checker/admin.
- Config: `AUTH_BOOTSTRAP_USERS` seeds maker/checker/admin accounts from the environment;
  `AUTH_DEMO_MODE=false` by default keeps the audited override off. No credentials are in the repo.
- Web: `/login`, session provider and protected routes replace the header actor switcher; the
  shell shows the signed-in user and Sign out; approvals, rollback and rollout use that identity;
  an admin-only `/users` page manages accounts. `api-client.ts` now sends cookies.
- Live smoke on :4101 with synthetic users: unauthenticated reads 401, bad login 401, checker
  writes 403, maker rollback 403, maker user listing 403 after a fix found by the smoke, admin
  user CRUD 200/201, override blocked with demo mode off, and a spoofed `requestedBy: "admin"`
  stored as the signed-in maker. With demo mode on, the override passed the guard. A follow-up
  smoke confirmed `PATCH /repos/:id/tests/schedule` (DTO without `actor`) returns 200 instead of
  400, and a catalog PATCH with injected `actor` reaches the handler. All synthetic users and the
  smoke run were deleted.
- API `bun run check` passed 151 tests; web typecheck/format are clean. Committed and pushed,
  then opened as PR #13 after approval.

### 2026-11-26 (P18 complete — third-party API registry)

- Branch `gantry/api-registry` from `origin/main` at `9247c43` (merged P17/PR #11); local
  `main` was not touched, no AI attribution, no default-branch writes, and PR #12 was opened
  only after explicit approval.
- Pure policy + 11 tests in `modules/api-registry/api-registry.policy.ts`: known-provider
  catalogue with auth/docs defaults, deterministic internal vs third-party classification from
  route text, provider slug/auth helpers, registry summary counts, and preservation of a
  person's fields across re-index. A further 2 tests in `endpoint-sync.test.ts` exercise the
  extracted indexer sync with a fake transaction, and 3 DTO tests cover blank docs URLs being
  converted to `null` while non-URLs are rejected.
- Migration `20261126194500_add_api_registry`: repo-scoped `api_providers` table (name/slug,
  auth, owner, docs URL, description, actor) plus `endpoints.kind`, `notes` and `provider_id`
  with a `SET NULL` FK. Applied to the dev DB; Prisma client regenerated.
- API: `ApiRegistryModule` with `GET /repos/:repoId/api-registry`, suggestion listing/apply,
  provider CRUD, and `PATCH /api-registry/endpoints/:id`. Suggestions are read-only until
  applied; applying one auto-registers a known provider from the catalogue. Cross-repo
  provider links are rejected; every write is audited through `ActivityService`. Export now
  includes providers and labels third-party routes in JSON/markdown.
- Indexing: endpoint rows are upserted by their unique `(moduleId, slug)` and stale slugs are
  deleted, so re-indexing refreshes method/path/description without discarding a human's
  classification, provider link or notes. Both full re-index and module rebuild use the same
  `syncIndexedEndpoints` helper.
- Web: `Endpoint` types extended and new registry types/hooks added; an APIs tab on repo detail
  plus a `/repos/:repoId/apis` deep link provide provider CRUD, summary counts, filterable
  endpoint classification, selectable suggestions and audited activity invalidation.
- Live smoke on :4101 + dev DB with a synthetic repo/module: 3 endpoints classified from text,
  suggestions applied (Stripe auto-registered), a custom provider linked manually with notes,
  markdown export verified, activity entries recorded, and a bad provider link rejected (400).
  The synthetic repo and all registry rows were deleted. API `bun run check` passed 129 tests
  (16 P18); web typecheck/format are clean.
- TypeScript 6 follow-up: `gantry-api/tsconfig.json` now sets `rootDir: "./src"` so an emitting
  `tsc -p tsconfig.json` no longer fails with TS5011 ("common source directory ... rootDir ...
  must be explicitly set"). `tsconfig.build.json` now excludes `**/*.test.ts` as well as
  `**/*.spec.ts`, so `bun run build` no longer tries to compile Bun test files. Verified API
  emit, `bun run build`, `bun run check`, and web typecheck/format/build after the change.

### 2026-11-26 (P17 complete — structured editing)

- Branch `gantry/structured-editing` from `origin/main` at `31a673e` (merged P16/PR #10);
  local `main` was not touched, no AI attribution, and no PR was opened without approval.
- Pure policy + 10 tests: catalog text normalization/merge (manual rows win over indexed text),
  plan/diff edit status gates, unified-patch validation, and the structured function-update
  prompt builder.
- Migration `20261126193000_add_structured_editing`: first-class `stories`/`criteria` tables
  backfilled from `Module.userStories`/`acceptanceCriteria`, plus `plan_edited_by/at` and
  `diff_edited_by/at` stamps on `runs`. Applied to the dev DB; Prisma client regenerated.
- API: `GET/POST /modules/:id/{stories,criteria}` and `PATCH/DELETE /{stories,criteria}/:id`
  with activity entries and a mirrored module array for prompts/exports; re-index replaces only
  index-sourced rows so human edits survive. Legacy `PATCH /modules/:id` now writes canonical
  rows too. `POST /runs/function-update` turns the structured form into a normal scoped change
  run. `PATCH /runs/:id/plan` and `PATCH /runs/:id/diff` allow in-place edits only while the
  matching approval is pending, validate the payload, stamp the editor and log before/after.
  A diff edit never touches the worktree or re-runs the checker. Committed and pushed; opened
  as PR #11 after approval.
- Web: module Stories/Acceptance criteria tabs now edit rows, a second card offers the structured
  function-update form, and run plan/changes tabs offer inline editors with edit stamps and
  warnings before approval.
- Live smoke on :4101 + dev DB with a synthetic repo/module: backfill rows, story CRUD, legacy
  PATCH coherence, plan edit (409 on wrong status; 400 on invalid schema), diff edit (400 on
  prose), and a function-update run with the expected prompt. Synthetic repo, rows, activity and
  the queued plan job were removed. API `bun run check` passed 113 tests (10 new) and web
  typecheck/format are clean.

### 2026-11-26 (P16 complete — requirements + documentation generation)

- Branch `gantry/requirements-docs` from `origin/main` at `d1127ba`; local `main` was not
  touched, no AI attribution in code or commits, and no PR was opened without approval.
- Pure policy + 11 tests in `modules/requirements/requirements-policy.ts`: key normalisation
  and collision-free allocation, exact/case-insensitive user-story linking (module snapshot
  plus feature stories), generated-vs-human merge that preserves status/actor/criteria,
  document-kind normalisation and a deterministic markdown fallback.
- Migration `20261126190000_add_requirements_and_documents`: new `run_kind='generate'`,
  `run_status='generating'`, `step_role='generate'`; `Requirement` (unique `repoId`+`key`,
  module/story/criteria/status/source/generation-run links) and `Document` (kind/content,
  requirement and generation-run links). Applied to the dev DB; Prisma client regenerated.
- API: `RequirementsService`/controller/module with `GET/POST /repos/:repoId/requirements`,
  `PATCH/DELETE /requirements/:id`, `GET/POST /repos/:repoId/documents`,
  `PATCH/DELETE /documents/:id` and `POST /repos/:repoId/{requirements,documents}/generate`;
  every write records an activity entry and generation requires an already-indexed repo.
- Pipeline: new `PIPELINE_JOBS.GENERATE` on the existing queue, handled by
  `PipelineService.generate` with a read-only `plan` agent on the default-branch clone. It
  validates structured output with `requirementsGenerationSchema`, writes requirements and
  documents in one transaction, finishes a `generate` step and returns to `completed` — no
  plan approval, maker, checker, commit, push or PR for generation. Custom BullMQ job IDs
  cannot contain `:`, so the job uses the run id directly (as index/tests/audit already do).
- Web: `Requirement`/`Document` types and query/mutation hooks, a Requirements tab on repo
  detail plus a `/repos/:repoId/requirements` deep link, with add/edit/delete forms, story
  datalist, generation buttons and navigation to the live run log. New run kinds/statuses are
  covered in badges/labels.
- Live smoke on :4101 + dev DB: a synthetic ready repo with a module produced manual
  requirements (explicit and auto keys), an approved edit, a linked document, an edited
  document, and two queued generation runs with the correct scope; activity actions recorded.
  The 500 from a `:`-containing job id was reproduced and fixed. All synthetic repos, rows
  and queue jobs were removed; API `bun run check` passed 103 tests (11 P16) and the worker
  booted with the new module wiring. Web typecheck/format clean. Committed and pushed, then
  opened as PR #10 after explicit approval.

### 2026-11-26 (P15 complete — autonomous resolution)

- Branch `gantry/autonomous-resolution` from `origin/main` at `e700985` (merged P14/PR #8);
  local `main` was not touched and no AI attribution was used in code or commits. Committed
  and pushed, then opened as PR #9 after explicit approval.
- Pure policy + 11 tests in `modules/autonomy/autonomy-policy.ts`: `buildRecommendations`
  dedupes by source/kind/entity and ranks by score/severity; `evaluateAutoFixBudget` refuses
  disabled repos, missing/default-branch worktrees and attempt/turn/cost/time overruns;
  `evaluateAutoFixPrGate` requires both human stamps, a checker-approved diff, green verify
  and a distinct checker/admin with **no** override. Pure signal layer + 6 tests in
  `autonomy-signals.ts` turns health/test/baseline/security/audit/alert/failed-run snapshots
  into signals; derived alerts are informational, never auto-fixed directly.
- Migration `20261126173000_add_autonomous_resolution`: `RecommendationStatus` /
  `AutoFixStatus`, `Repo.autoFixEnabled`, `Recommendation` (unique `repoId`+`dedupeKey`) and
  `AutoFixRun` (caps, telemetry, approval stamps) linked to an ordinary `Run`. Applied to the
  dev DB; Prisma client regenerated. Config: `AUTO_FIX_ENABLED`, `AUTO_FIX_MAX_ATTEMPTS=2`,
  `AUTO_FIX_MAX_TURNS=12`, `AUTO_FIX_MAX_COST_USD=2`, `AUTO_FIX_TIMEOUT_MS`,
  `RECOMMENDATION_REFRESH_MINUTES=0` (on demand by default).
- API: `AutonomyService`/controller/module with `GET/PATCH /repos/:repoId/autonomy`,
  `POST …/autonomy/refresh` and `POST …/autonomy/recommendations/:id/{accept,dismiss,fix}`;
  deterministic upserts preserve dismissals. A worker-only scheduler handles opt-in periodic
  refresh. Starting a fix creates a normal change run with a linked `AutoFixRun`, then follows
  the unchanged plan → human approve → maker/checker → verify → human approve → PR path.
- Pipeline: extra maker attempts only for `AutoFixRun`-linked runs (`pipelineMaxAttempts +
  maxAttempts`), with the budget checked before every extension; turn/cost telemetry persisted
  on the fix and checker usage returned from `check()`. `RunsService.approveChange` applies the
  PR gate, disallows overrides for auto-fix runs and stamps `approvedBy`/`approvedAt` on the
  fix; `PipelineService.openPr` marks it completed. PRs are still opened only after human approval.
- Web: Recommendations tab on repo detail with ranked backlog, per-repo opt-in, signal refresh,
  accept/dismiss/auto-fix actions and fix-history table with budget usage and approver.
- Live smoke on :4101 + dev DB: a synthetic repo with down health and a failed/regressed suite
  produced 3 ranked recommendations; fix created a change run; the gate returned 403 for a
  default-branch run, a missing checker stamp, failed verify and an override attempt; checker
  approval queued the PR and stamped the fix; disabling the repo blocked new fixes with 409.
  All synthetic rows, the smoke script and the server were removed. API `bun run check` passed
  92 tests (17 P15); web typecheck/format clean.

### 2026-11-26 (P14 complete — scheduled tests + regression baseline)

- Branch `gantry/scheduled-tests` from `origin/main` at `1a35b54` (merged P13/PR #7); local
  `main` was not touched and no AI attribution was used in code or commits. Opened as PR #8
  after approval and merged to `main` as `e700985`.
- Pure policy + 8 tests in `modules/tests/test-regression-policy.ts`: `parseTestOutput`
  handles Jest/Vitest (`Tests: …`), compact Pytest summaries, coverage.py/coverage table
  lines, ANSI colour and common failing-test line prefixes; `compareTests` reports coverage
  deltas (0.5 pp tolerance), pass/fail/total deltas, added/resolved failing names and an
  improved/regressed/unchanged verdict; `evaluateTestSchedule` gates on opt-in, a configured
  command, a sane interval, in-flight runs and elapsed time.
- Migration `20261126170000_add_scheduled_tests`: `TestSuiteRun` (status, trigger, command,
  actor, parsed metrics, SHA, duration, timestamps), a single `TestBaseline` per repo, and
  `Repo.testScheduleEnabled`, `testScheduleIntervalMinutes` (default 1440), `lastTestAt` and
  `lastTestStatus`. Applied to the dev DB; Prisma client regenerated.
- API: `TestsService`/controller with `GET /repos/:repoId/tests`, `GET …/tests/:runId`,
  `PATCH …/tests/schedule`, `POST …/tests/run` and `POST …/tests/:runId/baseline`; workers run
  the suite in a fresh sync of the repo clone, cap output at 20k chars and emit activity log
  entries plus new `test_failed` / `test_regression` alerts when matching rules exist.
  New `tests` and `repo_sync` BullMQ queues; both schedulers are worker-only and opt-in —
  `TEST_SCHEDULER_TICK_MINUTES` (default 5, 0 disables) drives per-repo cadences and
  `REPO_SYNC_INTERVAL_MINUTES` (default 0) re-imports the GitHub repo list through
  `ReposService.importAll()`. `ReposModule` now exports `ReposService`.
- Web: Tests tab with schedule toggles, run-now action, baseline card, run history table,
  selected-run output and per-run diff; new types and hooks; alert trigger values extended.
- Live smoke on :4101 with two synthetic repos: a manual run parsed 3/3 tests at 80% coverage;
  accepting it as baseline then running a regressed 2/3 / 70% suite produced `coverageDelta
  -10`, `failedDelta +1` and the new failing test name, and fired a `test_regression` alert;
  activity logged schedule/run/baseline changes; enabling a schedule queued a `scheduled` run
  on the next worker tick and it passed once the synthetic clone existed. Synthetic DB rows,
  local clones, temporary `.env`/script and server processes were removed. API `bun run check`
  passed 75 tests; web typecheck/format clean.

### 2026-11-26 (P13 complete — automated rollout policy)

- Branch `gantry/rollout-policy` from `origin/main` at `d69c84b` (merged P12/PR #6); local
  `main` was not touched, no PR opened and no AI attribution in code or commits.
- Pure policy + 14 tests in `modules/rollout/rollout-policy.ts`: `evaluateRollout` requires an
  enabled policy, `pr_opened` run with a PR URL, `verifyPassed`, both human approval stamps, a
  deploy command, a distinct checker/admin approver, an open P11 security gate and (when
  required) a configured green health check. `evaluateAutoRollback` reuses P10's
  `evaluateRollback` and the same four-eyes rule; automation never bypasses approvals.
- Migration `20261126150000_add_rollout_policy`: `Repo.autoDeployEnabled`,
  `autoDeployEnvironment`, `autoDeployApprovedBy`, `autoDeployApprovedAt`,
  `rolloutHealthGate` (default true) and `autoRollbackEnabled`; `Run.prMergedAt` /
  `prMergedBy`. Applied to the dev DB; Prisma client regenerated.
- API: `RolloutService`/controller with `GET /repos/:id/rollout`,
  `PATCH /repos/:id/rollout/policy` and `POST /runs/:id/merge`. The policy endpoint reports
  gate status and exact blockers; changing it is written to `ActivityLog`. Recording a merge
  syncs the clone to the merged default branch, writes the merge stamp, deploys under actor
  `auto` with the recorded approver, runs a post-deploy health probe and optionally rolls back.
  The shared `probeHealth` helper is also used by `ReposService.checkHealth`; a failed manual
  check can trigger the same automatic rollback. Deployments use P10's `Deployment` history and
  pass the P11 security gate; run steps get a new `deploy` attempt so the pipeline's earlier
  deploy is preserved. Merge detection stays manual (no webhook/polling yet).
- Web: new Rollout tab (policy, readiness blockers, security/health badges, environment and
  approver selectors, health-check action, deployment history) and a "Record merge & roll out"
  action on green `pr_opened` runs. Types updated; Web typecheck/format clean.
- Live smoke on :4101 with synthetic local repo/run: maker as approver rejected (403); green
  merge deployed `actor: auto` / `approvedBy: checker` to the chosen environment with the
  merged SHA and a second `deploy` run step; a red health gate blocked a later merge (409);
  a failed manual health check produced an approved automatic rollback that marked the target
  deployed; a repeated merge was rejected. Synthetic repos/runs/steps/events/deployments/
  activity were deleted and local test clones/processes removed. API `bun run check` passed
  67 tests; Web typecheck and format clean.

### 2026-11-26 (P12 complete — runtime security checks)

- Branch `gantry/runtime-security` from `origin/main` at `4b1b949` (merged P11). No default-branch
  writes, no AI attribution in code or commits; PR #6 opened after the commit.
- Pure rules + tests: `security/runtime-security.rules.ts` checks response headers, directory
  listings, stack traces, debug config and redacted secrets; an offline CVE catalog checks an
  exposed `/package.json`. 7 new rule tests plus a gate-policy test proving runtime reports
  cannot block deploys.
- Migration `20261126130000_add_runtime_security_checks`: `Repo.runtimeCheckUrl` /
  `runtimeCheckEnabled` and `SecurityReport.kind` (default `static`) / `targetUrl`, plus a
  `(repo_id, kind, created_at)` index. Applied to the dev DB; Prisma client regenerated.
- API: `GET/POST /repos/:repoId/security/runtime`, a `runtime_security` BullMQ queue and worker
  processor, per-repo run-config fields, and a worker-only scheduler driven by
  `RUNTIME_SECURITY_INTERVAL_MINUTES` (default `0`, on-demand only). Runtime reports reuse
  `SecurityFinding` rows so existing Assist/Ignore work; static `latest()`/`gate()` queries filter
  `kind: 'static'`. Critical runtime findings still emit the P11 alert signal.
- Web: Security page keeps the static section and adds a Runtime checks card with target/status,
  failed-report alert, findings table, Assist and Ignore/Restore; Run config gains a runtime URL
  and an enable checkbox. No new UI primitives; Web typecheck clean.
- Live smoke on :4101 with a synthetic local target and worker: one on-demand check produced 9
  findings across `config`/`secret`/`sast`/`dependency`; the secret was redacted (`AKIA…CDEF`).
  The deploy gate stayed `no_scan`/allowed despite critical runtime findings, and the static
  report endpoint was unchanged. With `RUNTIME_SECURITY_INTERVAL_MINUTES=1` and the repo opted in,
  a second completed report appeared after a tick; in-flight reports were not duplicated.
  Synthetic reports, findings, activity and repo config were cleaned up and verified (runtime
  endpoint null, `runtimeCheckUrl: null`, `runtimeCheckEnabled: false`). API `bun run check`
  passed 53 tests.

### 2026-11-26 (P11 complete — alert rules/channels + product security gate)

- Branch `gantry/alerts-ci` from `b74ea50` (`gantry/roles-rollback` + roadmap docs); PR #4 to
  `main` is still open, so this branch should be rebased onto `main` after #4 merges to keep
  the P11 PR limited to P11 commits. No PR opened for P11; no AI attribution in code or commits.
- Pure policies + tests: `alerts/alert-policy.ts` (trigger/severity match, per-entity dedupe,
  channel filtering) and `security/security-gate-policy.ts` (real scan severities
  `info/low/medium/high/critical`, ignored findings, optional `requireScan`).
- Migration `20261126120000_add_alerts_and_security_gate`: `alert_rules`, `alerts` and
  `SecurityFinding.ignored`/`ignored_at`; applied to the dev DB and client regenerated.
- API: `AlertsModule` (rule CRUD, alert history/resolve, Slack via `NotificationsService`),
  hooks in `RunStateService` (run failed, verify failed), `ReposService.checkHealth` and
  `SecurityService.runScan` (critical findings). Gate config `SECURITY_GATE_MIN_SEVERITY`
  (default `critical`) and `SECURITY_GATE_REQUIRE_SCAN` (default `false`). `assertDeployAllowed`
  blocks manual deploy, rollback and the post-PR pipeline deploy; the Security page exposes
  `GET /repos/:repoId/security/gate` and `PATCH .../findings/:findingId/ignore`.
- Web: new Alerts tab (rule CRUD + inbox/resolve), gate badge in repo header, gate banner on
  Security and Deploy views, Ignore/Restore on findings, and disabled deploy/rollback buttons
  while the gate is blocked.
- Live smoke on :4101 with synthetic report/finding/rule: rule CRUD 201/200, gate blocked on
  an unignored critical finding, deploy returned 403 before any shell ran, ignoring the finding
  reopened the gate; a failing health check created an `in_app` `health_down` alert. All
  synthetic reports/alerts/rules/activity were deleted and repo deploy/health config restored
  (verified by GET). API `bun run check` (45 tests) and Web typecheck/format clean.

### 2026-11-26 (roadmap documented)

- Added §9: every remaining gap from §3/§7 is now numbered P11–P20, with P11 (alert rules +
  CI security gate) marked as the next task in §0. Added P references to the §3 tables.
- Marked stale checklist rows done (OpenCode adapter / `AGENT_DRIVER`, bulk `gh repo list`
  import) and corrected "no tests yet" to 31 unit tests + no CI (P20). Docs-only change;
  no code or migration.

### 2026-11-26 (P10 complete — four-eyes approvals + rollout/rollback)

- Branch `gantry/roles-rollback` from `origin/main` (local `main` was 10 commits behind;
  not touched). No PR opened; no AI attribution in code or commits.
- API: `modules/identity/` (policy + `IdentityService`), `modules/deployments/`
  (pure rollback guardrail), `Run.requestedBy`/split approval stamps, `ApproveDto`
  override/reason, `Deployment` history + deploy/rollback endpoints, pipeline deploy
  records a deployment and activity entry, `runShell` accepts extra env vars.
- Migration `20261126000000_add_roles_and_deployment_history` applied to the dev DB;
  adds `deployments`, repo `rollback_command`, run identity/approval columns and the
  missing `step_role` `'deploy'` enum value.
- Web: header identity switcher (`features/identity/actor.tsx`), approval controls with
  override reason on both gates, deployment history with Roll back action, rollback
  command config, new `Deployment`/identity types.
- Live smoke on :4101: self-approval 403, checker approval stamped plan/change times,
  override enforcement and audit entries, deploy SHA capture, checker rollback 201,
  self-rollback 403, override rollback 201. All smoke rows removed; repo config restored.
- API `bun run check` 31 tests; Web `typecheck`/`format:check` clean. Note: `gantry-api`
  `package.json` has no dependency declarations (only `bun.lock`), so this worktree uses
  a local symlink to the installed `node_modules` from the main worktree.

### 2026-11-25 (P9 complete — deterministic 22-row audit scorecard)

- Branch `gantry/audit-scorecard` from `main`; P9 landed via PR #3 (commit `242dd6e`).
- API: new `audit.rules.ts` (static engine) + 4 unit tests; `AuditService.runReport` now calls
  it instead of the model, persists `summary`, and drops the `AGENT_ADAPTER` injection;
  `AuditModule` drops `AgentsModule`; `AuditReport.summary` migration + Prisma regenerate.
- Web: `AuditReport.summary` type, status counts and a "Audit running" empty state on the
  audit page.
- API `bun run check` (17 tests) and web format/typecheck/build clean; live smoke with API
  :4101 + worker produced a 22-row scorecard in ~1s, then the smoke report was deleted.

### 2026-11-25 (P8 complete — deploy UI, version diff, inline editing)

- P5–P7 landed on `main` via PR #1 (merge commit `52bacbf`); P8 landed via PR #2 from
  `gantry/deploy-history-edits` (commit `dadf609`).
- API: `POST /repos/:id/deploy` (`ReposService.deploy` + `ActivityModule` import);
  `PATCH /modules/:id`, `GET /modules/:id/versions` and `.../versions/diff` in the catalog
  controller/service. Added pure `version-diff.ts` with five unit tests.
- Web: `Repo` deploy result fields and `useDeployRepo`; `useModuleVersions`, `useVersionDiff`,
  `useUpdateModule`; Deploy tab on the repo page; Stories & criteria and Versions tabs on the
  module page.
- API `bun run check` (13 tests) and web typecheck/build clean; live smoke of all three flows
  on port 4101, with all temporary data removed.

### 2026-11-25 (P7 complete — static security scanning)

- Committed P6 on `gantry/catalog-activity` as `4fdfebb` (no PR, no AI attribution).
- Added `modules/security/`: pure `security.rules.ts` scanner + six unit tests, DTO,
  controller, service, BullMQ processor and API/worker modules. Added `QUEUES.SECURITY` and
  wired `SecurityModule` / `SecurityWorkerModule` into `AppModule` / `WorkerModule`.
- Migration applied to the dev DB and Prisma client regenerated; API `bun run check` (8 tests)
  and Web format/typecheck/build clean.
- Web: `features/security/` hooks + page, route `/repos/:repoId/security`, and a Security tab
  on the repo detail page. Types added to `lib/types.ts`.
- Real smoke with a fresh API/worker on port 4101 verified the full queue → scan → persist →
  activity flow and the assist endpoint; temporary run/report/findings/activity rows removed.

### 2026-11-25 (P6 complete — scoped module/feature rebuild)

- Committed P5 on `gantry/catalog-activity` as `afa2089` (no PR, no AI attribution).
- Added `RunKind.rebuild`, `Run.scope`, and migration `20261125234500_add_rebuild_runs`;
  applied it to the dev DB and regenerated the client.
- `IndexProcessor.processRebuild` + `applyRebuild`: syncs the clone, runs the scoped index
  prompt, updates one module/feature, bumps `ModuleVersion`, logs activity; full-repo
  indexing and soft-delete logic remain untouched.
- `IndexingService.startRebuild`; `CatalogService.rebuildModule/rebuildFeature`;
  `ActivityModule` imported into `IndexingWorkerModule` and `IndexingModule` into
  `CatalogModule`.
- `REBUILD_INSTRUCTIONS` / `rebuildPrompt` added to `pipeline/prompts.ts`.
- Web: rebuild hooks + buttons, and fixed the P5 invalidation key (module id, not repo id).
- API `bun run check` and Web typecheck/build clean. Smoke verified endpoint/queue/scope;
  worker execution still needs a working free model and the updated worker process.

### 2026-11-25 (P5 complete — first-class catalog entities + activity log)

- Worktree `gantry/catalog-activity` (`/Users/apple/Documents/Projects/gantry-catalog-activity`);
  not merged to main and no PR opened.
- Added `modules/catalog/` (DTOs, service, controller) and `modules/activity/`; wired both
  into `AppModule`, and `ActivityModule` into `RunsModule` for approval logging.
- `saveIndex` now recreates `Feature`/`Endpoint` rows alongside the JSON snapshot;
  `ModulesController` returns them with ids and includes test cases/results.
- `ActivityService.log` uses `Prisma.JsonNull` for missing before/after values (Prisma 7).
- Web: `features/activity/api.ts` + `activity-list.tsx`; module page inline edit forms,
  test-case management and result recording; repo page Activity tab.
- `prisma migrate deploy` applied to the dev DB; API `bun run check` (now including the first
  two unit tests, for catalog slugs), Web typecheck and production build all clean.
- Real smoke on port 4101 verified all new endpoints and the activity trail, then removed
  the temporary entities/results/activity rows.
- Decision: JSON columns stay as a compatibility snapshot (prompts + version history);
  the first-class tables are the edit surface.

### 2026-11-25 (fix — new-project empty repo)

- Worker failure on the P3 smoke repo: `gh repo create` leaves an empty repo, so
  `gh repo view --json defaultBranchRef` returned an empty name and the clone used
  `--branch ` → `fatal: Remote branch not found`.
- `GithubService.ensureInitialCommit(fullName, description)` seeds `README.md` through
  the GitHub contents API on the repo's `default_branch` before indexing;
  `toRepo` now treats a blank `defaultBranchRef.name` as missing (`main`).
- Smoke: seeded the existing smoke repo → `viewRepo` returned `"main"`, 1 commit,
  and a shallow clone with `--branch main` succeeded.
- Removed the failed smoke repo + run from the dev DB; the GitHub repo still exists
  (token needs `delete_repo`: `gh auth refresh -h github.com -s delete_repo`).

### 2026-11-25 (P4 complete — preview environments + export/share)

- Prisma: `Repo.previewCommand`/`previewPort`; `Run.previewUrl`/`previewStatus`/
  `previewPid`/`previewPort`/`previewOutput`; new `ShareLink` model. Migration
  `20261125223000_add_preview_and_share`.
- `modules/preview/`: detached `sh -c` in the run worktree with `$PORT`, free-port scan from
  4300, 15s HTTP readiness check, process-group kill on stop. Wired into `RunsController`
  and `PreviewModule`.
- `modules/export/`: snapshot of repo + active modules (screens, stories, criteria,
  endpoints) + latest audit; JSON/Markdown download via `GET /repos/:id/export`;
  random share token via `POST /repos/:id/share`, public `GET /public/share/:token`.
- Web: preview controls on the run page, preview command/port in repo run config,
  Export JSON + Share buttons, `/share/:token` read-only page, `api.delete`.
- Smoke: preview HTTP 200 then stopped; markdown export rendered; share returned
  `kennygodin/youtube-clone` with 4 modules and the latest audit.
- `format`/`lint`/`typecheck` clean (API + Web).

### 2026-11-25 (P3 complete — screen-level modeling)

- Prisma `Screen` model (`screens`, unique `[moduleId, slug]`, FK cascade) + migration
  `20261125214000_add_screens`; `indexSchema` modules accept optional `screens` with
  `name`/`path`/`title`/`description`.
- `saveIndex` replaces a module's screens on every re-index (`deleteMany` + create);
  `screens` are destructured out of the module upsert so Prisma only sees scalar fields.
- `GET /repos/:repoId/modules` and `GET /modules/:id` now include `screens`; web `Screen`
  type, module page "Screens" tab, and repo-detail "Screens" count column.
- `format`/`lint`/`typecheck` clean (API + Web). Existing modules have no screens until
  the next index run (blocked by the OpenCode free-limit on the audit job).

### 2026-11-25 (P3 — user stories + acceptance criteria on modules)

- Prisma: `Module.userStories` + `Module.acceptanceCriteria` (migrations
  `20261125213800_add_module_user_stories_and_criteria`, `20261125213900_module_versions_user_stories`
  — the second also adds the same columns to `ModuleVersion` so version history keeps them).
- `indexSchema` modules gain optional `userStories` + `acceptanceCriteria`; `saveIndex`
  upserts/creates with `?? []` so the columns stay populated per version.
- Web `Module` type + repo-detail modules table: "Stories"/"Criteria" columns.
- `format`/`lint`/`typecheck` clean (API + Web).

### 2026-11-25 (P3 — new-project workflow: repo creation)

- `CreateProjectDto` (`POST /repos/new`) + `ReposService.createNewProject`:
  `gh repo create <name> --private [-d description]` → upserts the repo →
  `indexing.start`. Smoke: HTTP 201; `{ repo: { status: "pending" }, run: { kind: "index",
status: "queued" } }`; smoke repo deleted from GitHub after the check.

### 2026-11-25 (P3 — versioning: destructive indexing fix)

- Prisma: `Module.version` + `Module.isDeleted`; new `ModuleVersion` model
  (`module_versions`, unique on [moduleId, version]).
- `index.processor.saveIndex`: upserts modules by `(repoId, slug)`, sets
  `version = previous + 1`, creates a `ModuleVersion` per write, soft-deletes
  modules the new index doesn't mention (no more `deleteMany`).
- Migration `20261125213700_module_versions`; client regenerated; migrated + applied.
- Smoke: re-indexed youtube-clone twice via the worker — old modules show
  `is_deleted = true`, new ones `version = 1`, and `module_versions` grows per run.
- Web `Module` type: `version`, `isDeleted`.

### 2026-11-25 (P2 — auth-lite, fifth cheap win)

- `User` model (id, name, role, createdAt) + migration `20261125213600_add_users_and_run_approvals`;
  `Run.approvedBy`/`Run.approvedAt` + `Run.approver` relation.
- `ApproveDto` on the approve endpoints (`POST /runs/:id/plan/approve`, `POST /runs/:id/change/approve`):
  optional `approvedBy` (user id); `RunsService.approvePlan/approveChange` connect it via the
  `approver` relation. Web `Run` type updated.
- `format`/`lint`/`typecheck` clean (API + Web).

### 2026-11-25 (P2 — per-repo health check, fourth cheap win)

- `Repo` gains `healthCheckUrl`, `healthCheckCommand`, `lastHealthAt`, `lastHealthStatus`,
  `lastHealthOutput`; `ReposService.checkHealth(id)` GETs the URL (5 min timeout, ok = 2xx)
  or runs the command in the repo's clone; `POST /api/v1/repos/:id/health` returns the updated repo.
- Web types updated (`Repo`). Smoke: PATCHed `healthCheckUrl` on a repo, `POST .../health`
  returned `lastHealthStatus: "ok"`, `lastHealthOutput: "HTTP 200"`.
- Migration `20261125213500_add_repo_health_fields`; `ReposModule` imports `WorkspacesModule`.

### 2026-11-25 (P2 — bulk repo import, third cheap win)

- `ReposService.importAll()`: `gh repo list` (via `GithubService`), upserts repos that aren't
  already connected; `POST /api/v1/repos/import` returns `{ created, total }`.
- Web: "Import all" button on ReposPage header (`useImportAll` in `features/repos/api.ts`).
- Migration `20261125213000_add_repo_deploy_fields` applied to dev DB.
- Smoke: POST returned the created list; `GET /api/v1/repos` went from 2 to 72 repos.

### 2026-11-25 (P2 — deploy step, second cheap win)

- `Repo` gains `deployCommand`, `deployEnvironment`, `lastDeployAt`, `lastDeployStatus`,
  `lastDeployOutput` (+ migration `20261125213000_add_repo_deploy_fields`, `StepRole.deploy`).
- `PipelineService.deploy(run, worktree)` — runs `run.repo.deployCommand` in the worktree via
  `runShell` (10 min timeout), records status/output on the repo, emits a `deploy` step;
  called from `openPr` after the PR opens.
- Web: `RepoDetailPage` "Run config" form gets "Deploy command" + "Deploy environment" fields
  (`RunConfig` in `repos/api.ts`, `lib/types.ts` `Repo` + `StepRole`).
- `format`/`lint`/`typecheck` clean (API + Web).

### 2026-11-25 (P2 — Slack webhooks, first cheap win)

- New `modules/notifications/`: `NotificationsService` — Slack POST via `fetch` on
  `awaiting_plan_approval`, `awaiting_change_approval`, `failed`, `pr_opened`; no-op without
  `SLACK_WEBHOOK_URL`; logs failures instead of throwing.
- Hooked into `RunStateService.setStatus` (the central status hook); `EventsModule` (global)
  imports `NotificationsModule`; `SLACK_WEBHOOK_URL` added to `gantry.config.ts`,
  `env.validation.ts` and `.env.example`.
- `format`/`lint`/`typecheck` clean in `gantry-api`.

### 2026-11-25

- Audited the existing codebase against the MD's brief.
- Initialised git and pushed `main` to `github.com/kennygodin/engr-workbench`
  (commit `cf184c6`, 141 files; no `.env`, `node_modules` or `dist` committed).
- Commit author/committer is the human only — no AI attribution.
- Added `AGENTS.md` (conventions, no AI attribution) and this memory file.
- Decision: free-only tooling. Gantry runtime will use an **OpenCode CLI adapter** on free
  models (`$0`), not the Claude Pro login — that quota is reserved for the user's work.
- Verified the adapter approach: `opencode run --format json --auto` works, emits JSON-lines,
  handles tools, reports `cost: 0`. OpenCode v2.4.1.
- **2026-11-25 (adapter implemented):** added `gantry-api/src/modules/agents/opencode.adapter.ts`
  implementing `AgentAdapter`. It spawns `opencode run --model <model> --agent <agent>
--format json --auto <prompt>` with the step's worktree/clone as `cwd`, maps `text` →
  `{ type: 'text', message }`, `tool_use` → `{ type: 'tool', message, data: { tool } }`
  (`part.tool` + `part.state.input`), `step_start` → ignore, accumulates `step_finish`
  `cost`/tokens, and returns `numTurns` as the step count. Structured steps append the
  JSON schema to the prompt, take the final text, strip ```json fences, `JSON.parse`,
  validate with the Zod schemas (`indexSchema`, `planSchema`, `checkerSchema`), and retry
  once with the parse error appended on failure. OpenCode agents: `plan` (read-only) for
  index/plan/checker, `build` for maker.
- Added `AGENT_DRIVER=opencode|claude` (default `opencode`) + per-role model vars
  (`AGENT_MODEL_INDEX/PLAN/MAKER/CHECKER`) to `gantry.config.ts` + `env.validation.ts`;
  `AgentsModule` selects the adapter (`useFactory`), the Claude adapter stays as a fallback.
- Pipeline worker concurrency is now 1 for the OpenCode driver
  (`pipeline.processor.ts`). Updated `gantry-api/.env.example`.
- Smoke-tested the adapter end-to-end (temp script, since deleted): maker role ran and
  streamed text; plan role produced `planSchema`-valid structured output.
- Worktree: `gantry/opencode-adapter` (/Users/apple/Documents/Projects/gantry-opencode-adapter).

### 2026-11-25 (P1 — Audit & Readiness Dashboard)

- **P1 done.** Prisma: `AuditReport` + `AuditItem` models + migration
  `prisma/migrations/20261125212500_add_audit_reports_and_items/` (client regenerated).
- Backend: new `modules/audit/` — `audit.service.ts` (`start`, `latest`, `assist`,
  `runReport`), `audit.processor.ts` (`@Processor(QUEUES.AUDIT, concurrency 1)`),
  `audit.controller.ts` (`GET /repos/:id/audit`, `POST /repos/:id/audit`,
  `POST /repos/:id/audit/assist`), `audit.prompts.ts` (22 readiness checks, `auditSchema`).
- Roles/config: added `audit` to `AgentRole` + `ROLE_TOOLS` + `OPENCODE_AGENTS` (plan) +
  `roleSchema` + `modelFor` + `agentModelAudit` (`AGENT_MODEL_AUDIT` default
  `opencode/tidepool-alpha-free`); `AuditModule` (API) + `AuditWorkerModule` wired into
  `app.module.ts`/`worker.module.ts`; `QUEUES.AUDIT` registered in `QueueModule`.
- Web: `features/audit/api.ts` (`useAudits` 5s poll, `useStartAudit`, `useAssistAudit`),
  `features/audit/pages/audit-page.tsx` (Item / Status / Score / Comments / Action table with
  "Assist to implement" → navigates to the change run, "Re-run after implementation" →
  new audit), route `/repos/:repoId/audit`, and an "Audit" tab on `repo-detail-page.tsx`.
- `RunsModule` now exports `RunsService` (needed by `AuditService`).
- Smoke test (real infra, worker + API on :4100/:5452, gh auth OK): migration applied, worker
  and API booted ("Gantry worker started"), `GET /api/v1/repos` works. `POST
/repos/c6a0ae1a…/audit` returned the report (`id: c28f2be1…`); `GET
/repos/:id/audit` returns it with `items: []` while the worker runs.
  **Limitation:** the audit job runs via `opencode run --model opencode/tidepool-alpha-free`
  (retried as `opencode/deepseek-v4.1-flash-free`) but OpenCode's account free-limit was hit
  (`provider.free-limit`, 429, retryAfterMs ≈ 51 min). Flow up to the provider call is
  verified; full item generation still needs a working model (see fallback ladder, §6).

### 2026-11-26 (P20 complete — Gantry CI + integration tests)
- Branch `gantry/ci-integration` from `origin/main` at `b63e3ba`; local `main` untouched. No
  PR opened and no AI attribution in commits.
- Restored the API dependency manifest (it had no `dependencies`/`devDependencies` at all) and
  regenerated `bun.lock`; `bun install --frozen-lockfile` now works, so CI can install.
- Added `.github/workflows/ci.yml` with required jobs `checks` (API format/lint/typecheck/151
  unit tests + web format/typecheck) and `integration` (API + worker with ephemeral
  Postgres/Redis). `docs/CI.md` documents the checks and the admin-only branch protection step.
- Added `gantry-api/docker-compose.test.yml` (tmpfs Postgres :5542, Redis :6502, no named
  volumes), `scripts/run-integration.ts` (up → `prisma migrate deploy` → integration tests →
  `down -v`; `KEEP_INFRA=1` keeps containers) and `test/integration/{api,worker}.test.ts`
  (5 tests: health, session auth/logout, role gate, Prisma update, queued BullMQ test suite
  executed by the real worker against an offline git fixture). Tests skip unless
  `GANTRY_INTEGRATION=1`, so `bun run check` still needs no Docker.
- CI exposed two latent defects, both fixed: the checked-in migration history tried to add
  `audit_reports.summary` before the table existed (made the two audit migrations idempotent
  so a fresh DB replays all 24 migrations), and a Playwright-style assertion used a
  `PrismaPromise` (test-only fix).
- Verified locally: API `bun run check` (151 pass), web `format:check` + `typecheck`,
  `bun run test:integration:local` (5 pass, containers torn down). No agent models were used.
  Committed and pushed, then opened as PR #14 after approval; no default-branch writes.
- PR #14's first `checks` run failed on Linux: `auditRepository` lowercased file paths for
  matching **and then used them to read files**. macOS resolved `readme.md` → `README.md`, but
  Linux could not, so uppercase files were silently dropped from audits. Fixed `collect()` to
  keep a lowercase key for matching and the real relative path for `stat`/`readFile`, and added
  an evidence assertion to the audit test. Verified with the same Bun 1.2.18 image on Linux
  (151 pass) and locally (151 pass); pushed to the PR branch for CI rerun.

## 9. Numbered P items (all shipped P11–P20)

Every gap in §3/§7 was numbered P11–P20 and is now done. Future work should be added as a new
row here rather than reusing a P number. Pattern used by each item: pure policy + unit tests →
API → web → live smoke → update this file → commit and push, always from a `gantry/*` worktree
off `origin/main`. **Do not open a PR without a person's approval.** Do not touch `main`.

| P              | Item                                                        | Done when                                                                                                                                                                                                                                                                                                                                                                                                                   | Gap source (§3 unless noted)                                          |
| -------------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **P11 (done)** | Alert rules + CI security gate                              | Delivered in `gantry/alerts-ci`: rule CRUD, in-app alert history, Slack routing and per-entity dedupe for run/verify failures, health-down and critical findings; dismissal of false positives; a configurable gate blocking manual deploy, rollback and post-PR pipeline deploy with gate status in the repo header, Security page and Deploy panel. This is the _product_ gate for scanned repos; Gantry's own CI is P20. | existing #7/#8/#9, update #13, new #11, Frontend "CI gating"          |
| **P12 (done)** | Runtime security checks                                     | Delivered in `gantry/runtime-security`: on-demand and worker-scheduled live URL checks with deterministic header/secret/debug/dependency rules, `kind: 'runtime'` reports reusing findings/Assist, a Security panel and run-config toggle, and a static-only product gate.                                                                                                                                                  | existing #9, update #13, Frontend "runtime security checks"           |
| **P13 (done)** | Automated rollout policy                                    | Delivered in `gantry/rollout-policy`: per-repo auto-deploy after a recorded green PR merge with a chosen environment, optional pre-deploy health gate and a recorded checker/admin approver distinct from the maker; failed health checks can auto-rollback through P10's `Deployment` history. Merge detection remains manual; no webhook/polling.                                                                                      | existing #4, update #10/#11, new #12, Frontend "no automated rollout" |
| **P14 (done)** | Scheduled tests + regression baseline                       | Delivered in `gantry/scheduled-tests`: per-repo opt-in full-suite runs on a worker tick, deterministic coverage/failure parsing, a stored baseline with per-run diff and alerts, a Tests tab, and opt-in scheduled re-sync of the connected repo list.                                                                                                                                                                                                                                              | existing #1/#2, update #4, new #8–10                                  |
| **P15 (done)** | Autonomous resolution                                       | Delivered in `gantry/autonomous-resolution`: signal-derived recommendations, opt-in bounded extra maker attempts with turn/cost/time caps and telemetry, and a human-only PR gate (distinct checker/admin, no override, no default branch). Committed and pushed; opened as PR #9.                                                                                                                                                                                               | existing #3, update #2                                                |
| **P16 (done)** | Requirements + documentation generation                     | Delivered in `gantry/requirements-docs`: first-class `Requirement`/`Document` rows with CRUD and activity logging, exact story links, read-only generation runs on the existing pipeline (`generate` kind/status/role, structured output persisted as DB rows), and a Requirements tab/deep link. No commits, pushes or PRs from generation. Committed and pushed; opened as PR #10 after approval.                                    | new #1/#3/#7                                                          |
| **P17 (done)** | Structured editing (stories, criteria, function, plan/diff) | Delivered in `gantry/structured-editing`: first-class `Story`/`Criterion` rows with CRUD/activity and a synchronized legacy array mirror, a structured function-update run path, and audited in-place plan/diff edits gated to the matching approval state. Committed and pushed; opened as PR #11 after approval.                                                                                                                | update #5/#6/#7, new #4/#5, §4.2                                      |
| **P18 (done)** | Third-party API registry                                    | Delivered in `gantry/api-registry`: endpoints classified internal vs consumed third-party and linked to repo-scoped providers with auth/owner/docs/notes, deterministic suggestions applied only by a person, audited CRUD, export output, and registry fields preserved across re-index. Committed and pushed; opened as PR #12 after approval.                                                                                                   | new #6                                                                |
| **P19 (done)** | Full login / server-side auth                               | Delivered in `gantry/full-login`: password accounts seeded from `AUTH_BOOTSTRAP_USERS` or created by an admin, httpOnly DB-backed sessions, `/login`/`/me`/`/logout`, a global guard that rewrites actor/approver fields and enforces maker/checker/admin routes, and a demo-only audited override. Committed and pushed; opened as PR #13 after approval. | update #6/#12, Frontend "full login", §4.3                            |
| **P20 (done)** | Gantry CI + integration tests                               | Delivered in `gantry/ci-integration`: `.github/workflows/ci.yml` runs API `bun run check` and web format/typecheck on PRs, plus an `integration` job with real API/worker against ephemeral Postgres/Redis; `docs/CI.md` documents the one-command local runner and the admin-only branch protection step. Also repaired the API dependency manifest and the out-of-order audit migrations so a fresh database can replay all 24 migrations. Committed and pushed, then opened as PR #14 after approval. | §2 "no CI", §7                                                        |

**All P items are shipped.** The only outstanding action is the one-time admin step to require
`checks` and `integration` on `main` (see `docs/CI.md`); no further P work is planned.

**Standing constraints for all P items (from `AGENTS.md` and §6):** no paid model keys and no
Claude Pro quota for Gantry runs; no default-branch writes; keep the checker read-only and
separate from the maker; no AI attribution in commits or PRs; `.env` stays gitignored.
