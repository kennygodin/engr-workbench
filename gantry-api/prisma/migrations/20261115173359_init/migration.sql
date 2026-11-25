-- CreateEnum
CREATE TYPE "repo_status" AS ENUM ('pending', 'cloning', 'indexing', 'ready', 'failed');

-- CreateEnum
CREATE TYPE "module_health" AS ENUM ('good', 'warning', 'critical', 'unknown');

-- CreateEnum
CREATE TYPE "run_kind" AS ENUM ('index', 'change');

-- CreateEnum
CREATE TYPE "run_status" AS ENUM ('queued', 'indexing', 'planning', 'awaiting_plan_approval', 'making', 'checking', 'verifying', 'awaiting_change_approval', 'opening_pr', 'pr_opened', 'completed', 'failed', 'cancelled');

-- CreateEnum
CREATE TYPE "step_role" AS ENUM ('index', 'plan', 'maker', 'checker', 'verify', 'pr');

-- CreateEnum
CREATE TYPE "step_status" AS ENUM ('running', 'succeeded', 'failed');

-- CreateTable
CREATE TABLE "repos" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "default_branch" TEXT NOT NULL DEFAULT 'main',
    "local_path" TEXT,
    "status" "repo_status" NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "language" TEXT,
    "frameworks" TEXT[],
    "install_command" TEXT,
    "build_command" TEXT,
    "test_command" TEXT,
    "last_indexed_sha" TEXT,
    "last_indexed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "repos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "modules" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "paths" TEXT[],
    "health" "module_health" NOT NULL DEFAULT 'unknown',
    "health_note" TEXT,
    "features" JSONB NOT NULL,
    "endpoints" JSONB NOT NULL,
    "test_files" TEXT[],
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "runs" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "module_id" UUID,
    "kind" "run_kind" NOT NULL,
    "prompt" TEXT,
    "status" "run_status" NOT NULL DEFAULT 'queued',
    "branch" TEXT,
    "worktree_path" TEXT,
    "base_sha" TEXT,
    "plan" JSONB,
    "plan_feedback" TEXT,
    "checker_verdict" JSONB,
    "diff" TEXT,
    "verify_passed" BOOLEAN,
    "verify_output" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 0,
    "pr_url" TEXT,
    "cost_usd" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_steps" (
    "id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "role" "step_role" NOT NULL,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "status" "step_status" NOT NULL DEFAULT 'running',
    "summary" TEXT,
    "output" JSONB,
    "cost_usd" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "run_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "run_events" (
    "id" BIGSERIAL NOT NULL,
    "run_id" UUID NOT NULL,
    "step_id" UUID,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "run_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "repos_full_name_key" ON "repos"("full_name");

-- CreateIndex
CREATE UNIQUE INDEX "modules_repo_id_slug_key" ON "modules"("repo_id", "slug");

-- CreateIndex
CREATE INDEX "runs_repo_id_created_at_idx" ON "runs"("repo_id", "created_at");

-- CreateIndex
CREATE INDEX "run_steps_run_id_started_at_idx" ON "run_steps"("run_id", "started_at");

-- CreateIndex
CREATE INDEX "run_events_run_id_id_idx" ON "run_events"("run_id", "id");

-- AddForeignKey
ALTER TABLE "modules" ADD CONSTRAINT "modules_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runs" ADD CONSTRAINT "runs_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "runs" ADD CONSTRAINT "runs_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_steps" ADD CONSTRAINT "run_steps_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "run_events" ADD CONSTRAINT "run_events_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
