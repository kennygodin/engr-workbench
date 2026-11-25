-- CreateTable
CREATE TABLE "audit_reports" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_items" (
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
CREATE UNIQUE INDEX "audit_items_report_id_index_key" ON "audit_items"("report_id", "index");

-- CreateIndex
CREATE INDEX "audit_reports_repo_id_created_at_idx" ON "audit_reports"("repo_id", "created_at");

-- AddForeignKey
ALTER TABLE "audit_reports" ADD CONSTRAINT "audit_reports_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_items" ADD CONSTRAINT "audit_items_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "audit_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
