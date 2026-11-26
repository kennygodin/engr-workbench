-- P14: scheduled full-suite runs, a stored regression baseline and per-repo test cadence.
CREATE TYPE "test_run_status" AS ENUM ('pending', 'running', 'passed', 'failed', 'error');
CREATE TYPE "test_run_trigger" AS ENUM ('manual', 'scheduled');

ALTER TABLE "repos"
  ADD COLUMN "test_schedule_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "test_schedule_interval_minutes" INTEGER NOT NULL DEFAULT 1440,
  ADD COLUMN "last_test_at" TIMESTAMPTZ(3),
  ADD COLUMN "last_test_status" TEXT;

CREATE TABLE "test_suite_runs" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "status" "test_run_status" NOT NULL DEFAULT 'pending',
    "trigger" "test_run_trigger" NOT NULL DEFAULT 'manual',
    "command" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "output" TEXT,
    "error" TEXT,
    "coverage_percent" DOUBLE PRECISION,
    "tests_total" INTEGER,
    "tests_passed" INTEGER,
    "tests_failed" INTEGER,
    "failing_tests" TEXT[],
    "sha" TEXT,
    "duration_ms" INTEGER,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "test_suite_runs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "test_baselines" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "run_id" UUID NOT NULL,
    "coverage_percent" DOUBLE PRECISION,
    "tests_total" INTEGER,
    "tests_passed" INTEGER,
    "tests_failed" INTEGER,
    "failing_tests" TEXT[],
    "sha" TEXT,
    "actor" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "test_baselines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "test_suite_runs_repo_id_created_at_idx" ON "test_suite_runs"("repo_id", "created_at");
CREATE UNIQUE INDEX "test_baselines_repo_id_key" ON "test_baselines"("repo_id");
CREATE UNIQUE INDEX "test_baselines_run_id_key" ON "test_baselines"("run_id");

ALTER TABLE "test_suite_runs" ADD CONSTRAINT "test_suite_runs_repo_id_fkey"
    FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "test_baselines" ADD CONSTRAINT "test_baselines_repo_id_fkey"
    FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "test_baselines" ADD CONSTRAINT "test_baselines_run_id_fkey"
    FOREIGN KEY ("run_id") REFERENCES "test_suite_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
