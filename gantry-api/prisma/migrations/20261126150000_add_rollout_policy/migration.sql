-- P13: per-repo automated rollout policy and the recorded PR merge that triggers it.

ALTER TABLE "repos"
  ADD COLUMN "auto_deploy_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "auto_deploy_environment" TEXT,
  ADD COLUMN "auto_deploy_approved_by" TEXT,
  ADD COLUMN "auto_deploy_approved_at" TIMESTAMPTZ(3),
  ADD COLUMN "rollout_health_gate" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "auto_rollback_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "runs"
  ADD COLUMN "pr_merged_at" TIMESTAMPTZ(3),
  ADD COLUMN "pr_merged_by" TEXT;
