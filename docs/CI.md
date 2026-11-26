# CI, integration tests and branch protection (P20)

## What runs on every PR

`.github/workflows/ci.yml` has two required checks:

| Check | What it does |
| --- | --- |
| `checks` | API `bun run check` (format, lint, typecheck, unit tests) and web `format:check` + `typecheck` |
| `integration` | Boots the real API and BullMQ worker against throwaway Postgres/Redis, applies migrations and runs `test/integration` |

Both jobs use `bun install --frozen-lockfile`, so a lockfile that does not match
`package.json` fails the build. The generated Prisma client is built by the API
`postinstall` step. Integration tests never call an agent model: they exercise
HTTP/session auth, Prisma persistence, BullMQ queueing and the offline test-suite
worker.

## Run it locally

```bash
cd gantry-api
bun install --frozen-lockfile
bun run check                  # format:check + lint + typecheck + unit tests

# Ephemeral infra (ports 5542/6502, tmpfs, no named volumes):
bun run test:integration:local # docker compose up --wait → migrate → test → down -v

# Keep the containers for debugging:
KEEP_INFRA=1 bun run test:integration:local

# Reuse infra that is already up:
DATABASE_URL=postgresql://gantry:gantry@127.0.0.1:5542/gantry_test \
REDIS_HOST=127.0.0.1 REDIS_PORT=6502 \
bun run test:integration
```

Override `TEST_DB_PORT` / `TEST_REDIS_PORT` if the default ports are in use.
`bun test src` (the unit suite) never needs Docker: integration tests live in
`test/integration` and skip unless `GANTRY_INTEGRATION=1`, which the runner sets.

## Protect the default branch

This must be done once by a repository admin in GitHub (a workflow file cannot
set it). In **Settings → Branches → Branch protection rules**, add a rule for
`main` and require:

- a pull request with at least one approving review, and dismissal of stale approvals;
- status checks `checks` and `integration`, with "Require branches to be up to date";
- no force pushes and no deletion of `main`.

Admin-equivalent CLI (run only by an admin, never by an agent):

```bash
gh api -X PUT repos/kennygodin/engr-workbench/branches/main/protection --input - <<'JSON'
{
  "required_status_checks": {
    "strict": true,
    "checks": [{ "context": "checks" }, { "context": "integration" }]
  },
  "enforce_admins": false,
  "required_pull_request_reviews": {
    "dismiss_stale_reviews": true,
    "required_approving_review_count": 1
  },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
```
