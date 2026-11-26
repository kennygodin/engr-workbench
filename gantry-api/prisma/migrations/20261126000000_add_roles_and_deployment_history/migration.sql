-- P10: human four-eyes identity and deployment rollout/rollback history.

-- The deploy step has existed in the Prisma enum since P2 but was never added to Postgres.
ALTER TYPE "step_role" ADD VALUE IF NOT EXISTS 'deploy';

ALTER TABLE "repos" ADD COLUMN "rollback_command" TEXT;

ALTER TABLE "runs"
  ADD COLUMN "requested_by" TEXT,
  ADD COLUMN "plan_approved_at" TIMESTAMPTZ(3),
  ADD COLUMN "change_approved_at" TIMESTAMPTZ(3);

CREATE TABLE "deployments" (
  "id" UUID NOT NULL,
  "repo_id" UUID NOT NULL,
  "run_id" UUID,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "environment" TEXT,
  "command" TEXT NOT NULL,
  "sha" TEXT,
  "previous_sha" TEXT,
  "output" TEXT,
  "actor" TEXT NOT NULL,
  "approved_by" TEXT,
  "override" BOOLEAN NOT NULL DEFAULT false,
  "reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  "finished_at" TIMESTAMPTZ(3),
  "rolled_back_at" TIMESTAMPTZ(3),

  CONSTRAINT "deployments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "deployments_repo_id_created_at_idx" ON "deployments"("repo_id", "created_at");

ALTER TABLE "deployments"
  ADD CONSTRAINT "deployments_repo_id_fkey"
  FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
