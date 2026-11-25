-- AlterEnum
ALTER TYPE "step_role" ADD VALUE 'deploy';

-- CreateTable
-- Deploy fields are columns on the repos table; the status is recorded after each run.
ALTER TABLE "repos" ADD COLUMN "deploy_command" TEXT,
ADD COLUMN "deploy_environment" TEXT,
ADD COLUMN "last_deploy_at" TIMESTAMPTZ(3),
ADD COLUMN "last_deploy_status" TEXT,
ADD COLUMN "last_deploy_output" TEXT;
