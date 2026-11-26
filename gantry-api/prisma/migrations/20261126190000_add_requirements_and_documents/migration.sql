-- P16: first-class requirements and documents, plus a read-only generation run
-- on the existing pipeline queue. No agent writes to a default branch here.
ALTER TYPE "run_kind" ADD VALUE IF NOT EXISTS 'generate';
ALTER TYPE "run_status" ADD VALUE IF NOT EXISTS 'generating';
ALTER TYPE "step_role" ADD VALUE IF NOT EXISTS 'generate';

CREATE TABLE "requirements" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "module_id" UUID,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "story" TEXT,
    "acceptance_criteria" TEXT[] DEFAULT '{}',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "source" TEXT NOT NULL DEFAULT 'manual',
    "generated_by_run_id" UUID,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "requirements_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "repo_id" UUID NOT NULL,
    "module_id" UUID,
    "requirement_id" UUID,
    "generated_by_run_id" UUID,
    "kind" TEXT NOT NULL DEFAULT 'requirements',
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "actor" TEXT NOT NULL DEFAULT 'user',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "requirements_repo_id_key_key" ON "requirements"("repo_id", "key");
CREATE INDEX "requirements_repo_id_created_at_idx" ON "requirements"("repo_id", "created_at");
CREATE INDEX "documents_repo_id_created_at_idx" ON "documents"("repo_id", "created_at");

ALTER TABLE "requirements" ADD CONSTRAINT "requirements_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "requirements" ADD CONSTRAINT "requirements_generated_by_run_id_fkey" FOREIGN KEY ("generated_by_run_id") REFERENCES "runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_repo_id_fkey" FOREIGN KEY ("repo_id") REFERENCES "repos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "modules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "documents" ADD CONSTRAINT "documents_generated_by_run_id_fkey" FOREIGN KEY ("generated_by_run_id") REFERENCES "runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
