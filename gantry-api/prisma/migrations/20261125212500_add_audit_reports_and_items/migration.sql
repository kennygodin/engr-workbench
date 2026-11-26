-- CreateTable (guarded: the table may already exist from the earlier summary migration)
CREATE TABLE IF NOT EXISTS "audit_reports" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "audit_items" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "index" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" "module_health" NOT NULL,
    "score" INTEGER NOT NULL,
    "recommendation" TEXT,
    "evidence" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "audit_items_report_id_index_key" ON "audit_items"("report_id", "index");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "audit_reports_repo_id_created_at_idx" ON "audit_reports"("repo_id", "created_at");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_reports_repo_id_fkey') THEN
        ALTER TABLE "audit_reports" ADD CONSTRAINT "audit_reports_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'audit_items_report_id_fkey') THEN
        ALTER TABLE "audit_items" ADD CONSTRAINT "audit_items_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "audit_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
