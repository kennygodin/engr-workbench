-- P15: signal-derived recommendations, a bounded autonomous fix loop, and a
-- human-only PR gate. Automation never writes to the default branch.
CREATE TYPE "recommendation_status" AS ENUM ('open', 'accepted', 'dismissed');
CREATE TYPE "auto_fix_status" AS ENUM ('pending', 'running', 'awaiting_approval', 'completed', 'failed');

ALTER TABLE "repos"
  ADD COLUMN "auto_fix_enabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "recommendations" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "auto_fixable" BOOLEAN NOT NULL DEFAULT true,
    "entity_type" TEXT NOT NULL DEFAULT 'repo',
    "entity_id" TEXT,
    "dedupe_key" TEXT NOT NULL,
    "status" "recommendation_status" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auto_fix_runs" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "recommendation_id" UUID NOT NULL,
    "run_id" UUID,
    "status" "auto_fix_status" NOT NULL DEFAULT 'pending',
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "max_attempts" INTEGER NOT NULL,
    "turns" INTEGER NOT NULL DEFAULT 0,
    "max_turns" INTEGER NOT NULL,
    "cost_usd" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "max_cost_usd" DECIMAL(10,4) NOT NULL,
    "elapsed_ms" INTEGER NOT NULL DEFAULT 0,
    "max_duration_ms" INTEGER NOT NULL,
    "branch" TEXT,
    "base_sha" TEXT,
    "requested_by" TEXT,
    "approved_by" TEXT,
    "approved_at" TIMESTAMPTZ(3),
    "checker_approved" BOOLEAN NOT NULL DEFAULT false,
    "verify_passed" BOOLEAN,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auto_fix_runs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recommendations_repo_id_dedupe_key_key" ON "recommendations"("repo_id", "dedupe_key");
CREATE INDEX "recommendations_repo_id_status_created_at_idx" ON "recommendations"("repo_id", "status", "created_at");
CREATE INDEX "auto_fix_runs_repo_id_created_at_idx" ON "auto_fix_runs"("repo_id", "created_at");
CREATE INDEX "auto_fix_runs_recommendation_id_created_at_idx" ON "auto_fix_runs"("recommendation_id", "created_at");

ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_repo_id_fkey"
    FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auto_fix_runs" ADD CONSTRAINT "auto_fix_runs_repo_id_fkey"
    FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auto_fix_runs" ADD CONSTRAINT "auto_fix_runs_recommendation_id_fkey"
    FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auto_fix_runs" ADD CONSTRAINT "auto_fix_runs_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
