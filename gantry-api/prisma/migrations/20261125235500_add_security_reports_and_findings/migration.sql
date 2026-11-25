-- P7: static security scanning (SAST / secrets / dependencies / config).
CREATE TYPE "security_category" AS ENUM ('secret', 'sast', 'dependency', 'config');
CREATE TYPE "security_severity" AS ENUM ('critical', 'high', 'medium', 'low', 'info');

CREATE TABLE "security_reports" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "summary" TEXT,
    "scanned_sha" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "security_reports_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "security_findings" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "category" "security_category" NOT NULL,
    "severity" "security_severity" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "file" TEXT,
    "line" INTEGER,
    "evidence" TEXT,
    "recommendation" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "security_findings_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "security_reports_repo_id_created_at_idx" ON "security_reports"("repo_id", "created_at");
CREATE INDEX "security_findings_report_id_severity_idx" ON "security_findings"("report_id", "severity");

ALTER TABLE "security_reports" ADD CONSTRAINT "security_reports_repo_id_fkey"
    FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "security_findings" ADD CONSTRAINT "security_findings_report_id_fkey"
    FOREIGN KEY ("report_id") REFERENCES "security_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
