-- P12: runtime security check target/schedule and a kind marker on security reports.

ALTER TABLE "repos"
  ADD COLUMN "runtime_check_url" TEXT,
  ADD COLUMN "runtime_check_enabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "security_reports"
  ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'static',
  ADD COLUMN "target_url" TEXT;

CREATE INDEX "security_reports_repo_id_kind_created_at_idx"
  ON "security_reports"("repo_id", "kind", "created_at");
