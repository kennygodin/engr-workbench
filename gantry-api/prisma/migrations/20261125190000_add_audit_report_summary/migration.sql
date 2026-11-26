-- This summary column predates the recorded create-table migration. Create the
-- table first (no-op on databases that already have it) so a fresh database can
-- replay the whole migration history in timestamp order.
CREATE TABLE IF NOT EXISTS "audit_reports" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_reports_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "audit_reports_repo_id_created_at_idx" ON "audit_reports"("repo_id", "created_at");

ALTER TABLE "audit_reports" ADD COLUMN IF NOT EXISTS "summary" TEXT;
